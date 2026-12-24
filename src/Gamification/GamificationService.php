<?php

namespace App\Gamification;

use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Entity\Typologie;
use App\Entity\Visiteur;
use App\Entity\VisiteurMedaille;
use App\Entity\Xp;
use App\Service\AdressesMedias;
use App\Service\XpService;
use App\Webhook\Webhooks;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/**
 * Applique les règles de gamification d'un interactif à un événement : enregistre les XP
 * (une ligne Xp par gain) et les médailles (VisiteurMedaille), puis renvoie le résumé
 * destiné à l'interactif.
 *
 * Fonctionne entièrement dans Navinum (sans n8n ni Internet). Sans visiteur identifié,
 * rien n'est attribué.
 */
final class GamificationService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly GamificationEngine $engine,
        private readonly XpService $xpService,
        private readonly LoggerInterface $logger,
        private readonly Webhooks $webhooks,
        private readonly AdressesMedias $adresses,
    ) {
    }

    /** Webhook `medaille.obtenue` (#10) ; `source` : regle, interactif ou integration. */
    private function publierMedaille(Visiteur $visiteur, Medaille $medaille, string $source, ?Interactif $interactif): void
    {
        $this->webhooks->publier('medaille.obtenue', [
            'medaille' => ['libelle' => $medaille->getLibelle(), 'description' => $medaille->getDescription(), 'image' => $this->adresses->absolue($medaille->getImage())],
            'visiteur' => Webhooks::visiteur($visiteur),
            'interactif' => $interactif?->getLibelle(),
            'source' => $source,
        ]);
    }

    /**
     * @param bool $compte faux : l'événement ne rapporte rien (découverte déjà comptée, résultat sans partie : #587) ;
     *                     la réponse garde la même forme, avec le total du joueur
     *
     * @return array{xp: list<array{typologie: string, points: int}>, medailles: list<array{libelle: string, description: ?string, image: ?string}>, totalXp: int}|null
     *         null si aucun visiteur n'est identifié ou si l'interactif n'a pas de règles
     */
    public function apply(Interactif $interactif, ?Visiteur $visiteur, string $type, array $payload, string $connection, bool $compte = true): ?array
    {
        if (null === $visiteur || null === $interactif->getGamification()) {
            return null;
        }

        $awards = $compte ? $this->engine->evaluate($interactif->getGamification(), $type, $payload) : ['xp' => [], 'medailles' => []];

        $xp = [];
        foreach ($awards['xp'] as $gain) {
            $this->em->persist((new Xp())
                ->setVisiteur($visiteur)
                ->setTypologie($this->typologie($gain['typologie']))
                ->setScore($gain['points'])
                ->setConnection($connection));
            $xp[] = $gain;
        }

        $medailles = [];
        $obtenues = [];
        foreach ($awards['medailles'] as $libelle) {
            $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $libelle]);
            if (null === $medaille) {
                $this->logger->warning('Règle de gamification : médaille inconnue', ['medaille' => $libelle, 'interactif' => $interactif->getLibelle()]);
                continue;
            }
            if ($medaille->isUnique() && $this->alreadyHas($visiteur, $medaille)) {
                continue;
            }
            $this->em->persist((new VisiteurMedaille())
                ->setVisiteur($visiteur)
                ->setMedaille($medaille)
                ->setConnection($connection));
            $medailles[] = [
                'libelle' => $medaille->getLibelle(),
                'description' => $medaille->getDescription(),
                'image' => $this->adresses->absolue($medaille->getImage()),
            ];
            $obtenues[] = $medaille;
        }

        $this->em->flush();
        foreach ($obtenues as $medaille) {
            $this->publierMedaille($visiteur, $medaille, 'regle', $interactif);
        }

        return [
            'xp' => $xp,
            'medailles' => $medailles,
            'totalXp' => $this->xpService->getTotalByVisiteur($visiteur->getId())['total'],
        ];
    }

    /** Typologie par libellé, créée si elle n'existe pas encore (ex. « Général »). */
    private function typologie(string $libelle): Typologie
    {
        $repo = $this->em->getRepository(Typologie::class);
        $typologie = $repo->findOneBy(['libelle' => $libelle]);
        if (null === $typologie) {
            foreach ($this->em->getUnitOfWork()->getScheduledEntityInsertions() as $pending) {
                if ($pending instanceof Typologie && $pending->getLibelle() === $libelle) {
                    return $pending;
                }
            }
            $typologie = (new Typologie())->setLibelle($libelle);
            $this->em->persist($typologie);
        }

        return $typologie;
    }

    /**
     * Médaille demandée par l'interactif lui-même (ex. « Explorateur » quand le joueur a tout visité).
     *
     * Anti-triche : seules les médailles listées dans `attribuables` des règles de l'interactif sont accordées.
     * Idempotent : une médaille unique ne s'obtient qu'une fois par visiteur, une autre au plus une fois par
     * partie (`$connection`).
     *
     * @return array{medaille: array{libelle: string, description: ?string, image: ?string}, nouvelle: bool, totalXp: int}
     *
     * @throws MedailleRefusee code MEDAILLE_NON_ATTRIBUABLE ou MEDAILLE_INCONNUE
     */
    public function demanderMedaille(Interactif $interactif, Visiteur $visiteur, string $libelle, string $connection): array
    {
        $attribuables = $interactif->getGamification()['attribuables'] ?? [];
        if (!\is_array($attribuables) || !\in_array($libelle, $attribuables, true)) {
            throw new MedailleRefusee('MEDAILLE_NON_ATTRIBUABLE', \sprintf('La médaille « %s » ne peut pas être attribuée par cet interactif.', $libelle));
        }
        return $this->attribuer($visiteur, $libelle, $connection, 'interactif', $interactif);
    }

    /**
     * Attribue une médaille existante à un visiteur (`VisiteurMedaille`), sans contrôle d'« attribuable » : réservé
     * au serveur (médaille demandée par l'interactif après contrôle, clé d'intégration avec le droit « medailles »).
     * Idempotent : médaille unique une fois par visiteur, autre médaille une fois par `$connection`.
     *
     * @return array{medaille: array{libelle: string, description: ?string, image: ?string}, nouvelle: bool, totalXp: int}
     *
     * @throws MedailleRefusee code MEDAILLE_INCONNUE
     */
    public function attribuer(Visiteur $visiteur, string $libelle, string $connection, string $source = 'integration', ?Interactif $interactif = null): array
    {
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $libelle]);
        if (null === $medaille) {
            throw new MedailleRefusee('MEDAILLE_INCONNUE', \sprintf('La médaille « %s » n\'existe pas.', $libelle));
        }

        $deja = $this->em->getRepository(VisiteurMedaille::class)->findOneBy(
            $medaille->isUnique()
                ? ['visiteur' => $visiteur, 'medaille' => $medaille]
                : ['visiteur' => $visiteur, 'medaille' => $medaille, 'connection' => $connection],
        );
        if (null === $deja) {
            $this->em->persist((new VisiteurMedaille())->setVisiteur($visiteur)->setMedaille($medaille)->setConnection($connection));
            $this->em->flush();
            $this->publierMedaille($visiteur, $medaille, $source, $interactif);
        }

        return [
            'medaille' => [
                'libelle' => $medaille->getLibelle(),
                'description' => $medaille->getDescription(),
                'image' => $this->adresses->absolue($medaille->getImage()),
            ],
            'nouvelle' => null === $deja,
            'totalXp' => $this->xpService->getTotalByVisiteur($visiteur->getId())['total'],
        ];
    }

    /**
     * Médailles d'un interactif, pour l'afficher au joueur : celles rattachées à l'interactif et celles que ses règles
     * citent (règles de médaille, `attribuables`). Avec un visiteur : obtenue ou non, et depuis quand.
     *
     * @return list<array{libelle: string, description: ?string, image: ?string, condition: ?string, unique: bool,
     *                    attribuable: bool, obtenue: ?bool, obtenueLe: ?string}>
     */
    public function medaillesDe(Interactif $interactif, ?Visiteur $visiteur): array
    {
        $attribuables = self::attribuables($interactif);

        $repo = $this->em->getRepository(Medaille::class);
        $medailles = [];
        foreach ($repo->findBy(['interactif' => $interactif]) as $medaille) {
            $medailles[$medaille->getLibelle()] = $medaille;
        }
        foreach (self::medaillesCitees($interactif) as $libelle) {
            $medailles[$libelle] ??= $repo->findOneBy(['libelle' => $libelle]);
        }
        $medailles = array_filter($medailles);
        ksort($medailles, \SORT_NATURAL | \SORT_FLAG_CASE);

        $obtenues = [];
        if (null !== $visiteur && [] !== $medailles) {
            foreach ($this->em->getRepository(VisiteurMedaille::class)->findBy(['visiteur' => $visiteur, 'medaille' => array_values($medailles)], ['createdAt' => \SortDirection::Ascending]) as $vm) {
                $obtenues[$vm->getMedaille()->getLibelle()] ??= $vm->getCreatedAt()->format(\DATE_ATOM);
            }
        }

        return array_values(array_map(fn (Medaille $m) => [
            'libelle' => (string) $m->getLibelle(),
            'description' => $m->getDescription(),
            'image' => $this->adresses->absolue($m->getImage()),
            'condition' => $m->getConditionObtention(),
            'unique' => $m->isUnique(),
            'attribuable' => \in_array($m->getLibelle(), $attribuables, true),
            'obtenue' => null === $visiteur ? null : isset($obtenues[$m->getLibelle()]),
            'obtenueLe' => $obtenues[$m->getLibelle()] ?? null,
        ], $medailles));
    }

    /** @return list<string> médailles que l'interactif peut demander lui-même */
    private static function attribuables(Interactif $interactif): array
    {
        return array_values(array_filter((array) ($interactif->getGamification()['attribuables'] ?? []), 'is_string'));
    }

    /** @return list<string> libellés des médailles que les règles de l'interactif peuvent donner */
    public static function medaillesCitees(Interactif $interactif): array
    {
        $regles = array_map(
            static fn ($r) => \is_array($r) ? (string) ($r['medaille'] ?? '') : '',
            (array) ($interactif->getGamification()['medailles'] ?? []),
        );

        return array_values(array_unique(array_filter([...self::attribuables($interactif), ...$regles])));
    }

    private function alreadyHas(Visiteur $visiteur, Medaille $medaille): bool
    {
        return null !== $this->em->getRepository(VisiteurMedaille::class)->findOneBy(['visiteur' => $visiteur, 'medaille' => $medaille]);
    }
}
