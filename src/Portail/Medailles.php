<?php

namespace App\Portail;

use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Entity\Visiteur;
use App\Entity\VisiteurMedaille;
use App\Gamification\GamificationEngine;
use App\Gamification\GamificationService;
use App\Partie\Difficultes;
use App\Service\AdressesMedias;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Médailles d'un visiteur, pour son profil (#603) : celles qu'il a, puis celles qu'il peut encore gagner dans les expositions
 * ouvertes.
 */
final class Medailles
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly Portail $portail,
        private readonly AdressesMedias $adresses,
        private readonly GamificationEngine $regles,
    ) {
    }

    /**
     * Obtenues : toutes, la plus récente d'abord, chacune une fois. À gagner : dans l'ordre des expositions, puis celles du
     * musée (sans exposition ni interactif), seulement si leur condition est écrite. Une médaille citée par des règles n'y est
     * que si un jeu du portail peut la donner (#641).
     *
     * @return list<array{libelle: string, description: ?string, image: ?string, condition: ?string, interactif: ?string, exposition: ?string, obtenue: bool, obtenueLe: ?string}>
     */
    public function pour(Visiteur $visiteur): array
    {
        $obtenues = [];
        $dates = [];
        $lignes = $this->em->createQuery('SELECT vm, m FROM '.VisiteurMedaille::class.' vm JOIN vm.medaille m WHERE vm.visiteur = :visiteur ORDER BY vm.createdAt DESC')
            ->setParameter('visiteur', $visiteur)->getResult();
        foreach ($lignes as $ligne) {
            $id = $ligne->getMedaille()->getId()->toRfc4122();
            $obtenues[$id] ??= $ligne->getMedaille();
            $dates[$id] ??= $ligne->getCreatedAt()->format(\DATE_ATOM);
        }

        // Rang de chaque exposition et de chaque interactif sur le portail
        $rangs = [];
        $jeux = [];
        $citees = []; // par médaille, les jeux du portail dont les règles la citent
        $donneurs = []; // parmi eux, ceux dont une règle peut la donner (#641)
        foreach ($this->portail->expositions() as $rang => $exposition) {
            $rangs[$exposition->getId()->toRfc4122()] = $rang;
            foreach ($exposition->getParcours() as $parcours) {
                foreach ($parcours->getParcoursInteractifs() as $etape) {
                    $interactif = $etape->getInteractif();
                    $id = $interactif->getId()->toRfc4122();
                    if (isset($jeux[$id])) {
                        continue;
                    }
                    $jeux[$id] = $rang;
                    foreach (GamificationService::medaillesCitees($interactif) as $libelle) {
                        $citees[$libelle][] = $interactif;
                    }
                    $niveaux = null !== Difficultes::declaration($interactif->getConfigSchema());
                    foreach ($this->regles->medaillesPossibles($interactif->getGamification(), $niveaux) as $libelle) {
                        $donneurs[$libelle][] = $interactif;
                    }
                }
            }
        }
        // Citée seulement par un jeu qui n'est pas sur le portail : aucun jeu proposé ne la donne
        foreach ($this->em->getRepository(Interactif::class)->findAll() as $interactif) {
            foreach (GamificationService::medaillesCitees($interactif) as $libelle) {
                $citees[$libelle] ??= [];
            }
        }

        $aGagner = [];
        foreach ($this->em->getRepository(Medaille::class)->findBy([], ['libelle' => \SortDirection::Ascending]) as $medaille) {
            $libelle = (string) $medaille->getLibelle();
            $exposition = $medaille->getExposition()?->getId()->toRfc4122();
            $interactif = $medaille->getInteractif()?->getId()->toRfc4122();
            $gagnable = match (true) {
                isset($citees[$libelle]) => isset($donneurs[$libelle]),
                // Aucune règle ne la cite : elle peut être donnée autrement (admin, clé d'intégration)
                null !== $interactif => isset($jeux[$interactif]),
                default => null !== $exposition || '' !== trim((string) $medaille->getConditionObtention()),
            };
            if ($gagnable && (null === $exposition || isset($rangs[$exposition])) && !isset($obtenues[$medaille->getId()->toRfc4122()])) {
                $jeu = self::jeu($medaille, $donneurs[$libelle] ?? []) ?? $donneurs[$libelle][0] ?? null;
                $aGagner[$rangs[$exposition ?? ''] ?? $jeux[$jeu?->getId()->toRfc4122() ?? ''] ?? \PHP_INT_MAX][] = $medaille;
            }
        }
        ksort($aGagner);

        return array_map(function (Medaille $m) use ($dates, $citees, $donneurs) {
            $date = $dates[$m->getId()->toRfc4122()] ?? null;
            $libelle = (string) $m->getLibelle();

            return [
                'libelle' => $libelle,
                'description' => $m->getDescription(),
                'image' => $this->adresses->absolue($m->getImage()),
                'condition' => $m->getConditionObtention(),
                'interactif' => (null === $date ? self::jeu($m, $donneurs[$libelle] ?? []) : $m->getInteractif() ?? self::jeu($m, $citees[$libelle] ?? []))?->getLibelle(),
                'exposition' => $m->getExposition()?->getLibelle(),
                'obtenue' => null !== $date,
                'obtenueLe' => $date,
            ];
        }, array_merge(array_values($obtenues), ...$aGagner));
    }

    /**
     * Jeu à nommer pour cette médaille, parmi ceux qui la donnent : le sien s'il en est (ou si aucun ne la donne), sinon le
     * seul qui la donne ; null si elle est commune à plusieurs (#502).
     *
     * @param list<Interactif> $jeux
     */
    private static function jeu(Medaille $medaille, array $jeux): ?Interactif
    {
        $sien = $medaille->getInteractif();
        if (null !== $sien && ([] === $jeux || \in_array($sien, $jeux, true))) {
            return $sien;
        }

        return 1 === \count($jeux) ? $jeux[0] : null;
    }
}
