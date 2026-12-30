<?php

namespace App\Partie;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\ParcoursInteractif;
use App\Entity\RendezVous;
use App\Entity\Visiteur;
use App\Service\CompteVisiteur;
use App\Service\ProfilVisiteur;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Parties ouvertes (#401, #498) : une partie en lobby que son hôte a ouverte aux autres visiteurs, listée sur le portail
 * et rejointe sans code. Générique : aucun nom ni comportement de jeu.
 *
 * - Cercle (décision du porteur, 17/12) : seuls les **comptes qui se montrent aux autres** (#400) ouvrent une partie, la
 *   voient dans la liste et la rejoignent. Les autres ne connaissent que le nombre ({@see nombres()}).
 * - La partie porte `ouverte: { id, depuis }` tant qu'elle est ouverte : `id` est un identifiant opaque, tiré au hasard,
 *   qui désigne la partie dans la liste et pour la rejoindre (`?nvouverte=<id>`). Jamais le code ni l'identifiant d'un
 *   visiteur dans la liste.
 * - Listée ({@see listable()}) : en lobby, ouverte, non pleine, active depuis moins de ACTIVITE secondes, hôte présent ;
 *   à la lecture, l'hôte doit encore se montrer aux autres. Exception : la partie d'un rendez-vous programmé (#501), sans
 *   hôte, est listée tant qu'elle attend son premier joueur ({@see AttenteRendezVous}).
 * - Temps réel : `partie.ouverte` / `partie.fermee` sur le canal de présence du portail, sans donnée personnelle
 *   ({@see suivre()} dit quand ; le portail relit la liste).
 */
final class PartiesOuvertes
{
    /** Partie sans activité depuis ce délai (secondes) : plus listée. */
    public const ACTIVITE = 30 * 60;

    /** Partie enregistrée depuis plus longtemps (secondes) : jamais listée, même celle d'un rendez-vous qui attend. */
    public const FENETRE = RendezVous::OUVERTURE_MAX * 60 + AttenteRendezVous::DELAI + 60;

    /** Parties rendues au plus par {@see liste()}, les plus récentes d'abord ; `total` dit combien il y en a. */
    public const LIMITE = 50;

    public function __construct(
        private readonly Parties $parties,
        private readonly EntityManagerInterface $em,
        private readonly ProfilVisiteur $profils,
        private readonly UrlGeneratorInterface $urls,
        private readonly EtapePartie $etapes,
    ) {
    }

    /** Ouvre la partie (le même identifiant si elle l'est déjà). */
    public static function ouvrir(array $session, int $maintenant): array
    {
        if (!\is_array($session['ouverte'] ?? null)) {
            $session['ouverte'] = ['id' => bin2hex(random_bytes(12)), 'depuis' => $maintenant];
        }

        return $session;
    }

    public static function fermer(array $session): array
    {
        $session['ouverte'] = null;

        return $session;
    }

    /**
     * La partie est-elle listée ? En lobby, ouverte, avec une place libre (invitations nominatives comprises), active
     * depuis moins de ACTIVITE, et son hôte toujours là ; ou rendez-vous qui attend son premier joueur (#501). Pure : la visibilité de l'hôte se vérifie à la lecture.
     */
    public static function listable(array $session, int $maintenant, int $maxDefaut = Places::DEFAUT): bool
    {
        if (\is_array($session['ouverte'] ?? null) && AttenteRendezVous::sansHote($session, $maintenant)) {
            return true;
        }
        if ('lobby' !== ($session['status'] ?? null) || !\is_array($session['ouverte'] ?? null)
            || $maintenant - (int) ($session['lastUpdate'] ?? $maintenant) > self::ACTIVITE) {
            return false;
        }
        if (InvitationsNominatives::placesPrises($session, $maintenant) >= ($session['maxPlayers'] ?? $maxDefaut)) {
            return false;
        }

        return null !== self::hote($session);
    }

    /**
     * Suit le passage de la partie dans la liste ou hors d'elle, à chaque enregistrement : rend la partie (avec le
     * dernier état annoncé, `ouverteAnnoncee`) et l'événement à publier, `partie.ouverte`, `partie.fermee` ou null.
     *
     * @return array{0: array<string, mixed>, 1: ?string}
     */
    public static function suivre(array $session, int $maintenant, int $maxDefaut = Places::DEFAUT): array
    {
        $listee = self::listable($session, $maintenant, $maxDefaut);
        if ($listee === (true === ($session['ouverteAnnoncee'] ?? false))) {
            return [$session, null];
        }
        $session['ouverteAnnoncee'] = $listee;

        return [$session, $listee ? 'partie.ouverte' : 'partie.fermee'];
    }

    /** Données d'un événement `partie.ouverte` / `partie.fermee` : où, jamais qui. */
    public static function evenement(array $session): array
    {
        return [
            'interactif' => \is_string($session['interactif'] ?? null) ? $session['interactif'] : null,
            'exposition' => \is_string($session['exposition'] ?? null) ? $session['exposition'] : null,
        ];
    }

    /** Le visiteur a-t-il un compte actif qui se montre aux autres ? */
    public function seMontre(?string $visiteur): bool
    {
        if (null === $visiteur || !Uuid::isValid($visiteur)) {
            return false;
        }
        $v = $this->em->find(Visiteur::class, Uuid::fromString($visiteur));

        return $v instanceof Visiteur && CompteVisiteur::TYPE === $v->getType() && $v->isActive() && $v->isMontrerAuxAutres();
    }

    /** Partie ouverte et listée dont l'identifiant opaque est `$id`, ou null. */
    public function parId(string $id): ?array
    {
        if (1 !== preg_match('/^[0-9a-f]{24}$/', $id)) {
            return null;
        }
        foreach ($this->listees() as $session) {
            if (hash_equals((string) $session['ouverte']['id'], $id)) {
                return $session;
            }
        }

        return null;
    }

    /**
     * Nombre de parties listées (pour tous, borne comprise), filtré par exposition ou interactif : en tout, et par étape
     * (#500 ; une partie lancée hors d'une étape ne compte que dans `total`).
     *
     * @return array{total: int, parEtape: array<string, int>}
     */
    public function nombres(mixed $exposition = null, mixed $interactif = null): array
    {
        $parties = $this->filtrees($exposition, $interactif);

        return ['total' => \count($parties), 'parEtape' => array_count_values(array_filter(array_column($parties, 'etape'), \is_string(...)))];
    }

    /**
     * Parties listées, vues par un compte qui se montre (le demandeur ne voit pas celles où il joue déjà), les plus
     * récentes d'abord, LIMITE au plus.
     *
     * @return array{total: int, parties: list<array<string, mixed>>}
     */
    public function liste(string $demandeur, mixed $exposition = null, mixed $interactif = null): array
    {
        $parties = [];
        foreach ($this->filtrees($exposition, $interactif) as $session) {
            if (\in_array($demandeur, array_column($session['players'] ?? [], 'visiteur'), true)) {
                continue;
            }
            $parties[] = $this->decrire($session);
        }
        usort($parties, static fn (array $a, array $b) => $b['depuis'] <=> $a['depuis']);

        return ['total' => \count($parties), 'parties' => \array_slice($parties, 0, self::LIMITE)];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function filtrees(mixed $exposition, mixed $interactif): array
    {
        $exposition = self::uuid($exposition);
        $interactif = self::uuid($interactif);

        return array_values(array_filter($this->listees(), static fn (array $s) => (null === $exposition || ($s['exposition'] ?? null) === $exposition)
            && (null === $interactif || ($s['interactif'] ?? null) === $interactif)));
    }

    /**
     * Parties listables dont l'hôte se montre encore aux autres (ou rendez-vous sans hôte), hors expositions en préparation (#818).
     *
     * @return list<array<string, mixed>>
     */
    private function listees(): array
    {
        $maintenant = time();
        $parties = array_filter($this->parties->ouvertes($maintenant - max(self::ACTIVITE, self::FENETRE)), static fn (array $s) => self::listable($s, $maintenant));
        $cachees = $this->em->getRepository(ParcoursInteractif::class)->enPreparation(array_values(array_filter(array_column($parties, 'etape'), \is_string(...))));
        $parties = array_filter($parties, static fn (array $s) => !\is_string($s['etape'] ?? null) || !isset($cachees[$s['etape']]));
        $hotes = [];
        foreach ($parties as $session) {
            if (null !== $hote = self::hote($session)) {
                $hotes[(string) $hote['visiteur']] = true;
            }
        }
        $montres = $this->montres(array_keys($hotes));

        return array_values(array_filter($parties, static fn (array $s) => null === self::hote($s) || isset($montres[(string) self::hote($s)['visiteur']])));
    }

    /** Ce que la liste dit d'une partie : jamais son code, ni l'identifiant d'un visiteur. */
    private function decrire(array $session): array
    {
        $hote = self::hote($session);
        $visiteur = null === $hote ? null : $this->em->find(Visiteur::class, Uuid::fromString((string) $hote['visiteur']));
        $profil = $visiteur instanceof Visiteur ? $this->profils->lire($visiteur) : ['pseudo' => (string) ($hote['name'] ?? ''), 'avatar' => null];
        $interactif = \is_string($session['interactif'] ?? null) && Uuid::isValid($session['interactif']) ? $this->em->find(Interactif::class, Uuid::fromString($session['interactif'])) : null;

        return [
            'id' => $session['ouverte']['id'],
            'interactif' => $session['interactif'] ?? null,
            'etape' => $session['etape'] ?? null,
            'exposition' => $session['exposition'] ?? null,
            'jeu' => $interactif?->getLibelle(),
            'titre' => $this->etapes->titre($session), // #591 : le même jeu peut être placé dans plusieurs étapes
            // Rendez-vous (#501) : titre et heure ; sans hôte tant que personne n'est arrivé
            'rendezVous' => $this->rendezVous($session),
            'hote' => null === $hote ? null : ['pseudo' => $profil['pseudo'], 'avatar' => $profil['avatar'] ?? null, 'avatarReglages' => $profil['avatarReglages'] ?? null],
            'joueurs' => \count(Retour::presents($session)),
            'max' => $session['maxPlayers'] ?? Places::DEFAUT,
            'depuis' => (new \DateTimeImmutable('@'.(int) $session['ouverte']['depuis']))->format(\DATE_ATOM),
            'lien' => $this->lien($session),
        ];
    }

    /** @return array{titre: string, heure: string}|null */
    private function rendezVous(array $session): ?array
    {
        $rendezVous = AttenteRendezVous::publique($session);

        return null === $rendezVous ? null : ['titre' => $rendezVous['titre'], 'heure' => (new \DateTimeImmutable('@'.$rendezVous['heure']))->format(\DATE_ATOM)];
    }

    /** Adresse de l'étape sur le portail avec `?nvouverte=<id>`, ou null si la partie n'a pas été lancée d'une étape. */
    private function lien(array $session): ?string
    {
        $etape = \is_string($session['etape'] ?? null) && Uuid::isValid($session['etape']) ? $this->em->find(ParcoursInteractif::class, Uuid::fromString($session['etape'])) : null;
        $exposition = \is_string($session['exposition'] ?? null) && Uuid::isValid($session['exposition']) ? $this->em->find(Exposition::class, Uuid::fromString($session['exposition'])) : null;
        if (!$etape instanceof ParcoursInteractif || !$exposition instanceof Exposition) {
            return null;
        }

        return $this->urls->generate('portail_etape', [
            'exposition' => $exposition->getSlug(),
            'parcours' => $etape->getParcours()->getSlug(),
            'etape' => $etape->getSlug(),
            'nvouverte' => $session['ouverte']['id'],
        ], UrlGeneratorInterface::ABSOLUTE_URL);
    }

    /** Hôte présent de la partie (joueur dont le nom est `leader`, pas parti), ou null. */
    private static function hote(array $session): ?array
    {
        foreach ($session['players'] ?? [] as $joueur) {
            if (\is_array($joueur) && ($joueur['name'] ?? null) === ($session['leader'] ?? null) && \is_string($joueur['visiteur'] ?? null) && !Retour::parti($joueur)) {
                return $joueur;
            }
        }

        return null;
    }

    /**
     * Comptes actifs qui se montrent aux autres, parmi `$ids` : identifiant => vrai.
     *
     * @param list<string> $ids
     *
     * @return array<string, true>
     */
    private function montres(array $ids): array
    {
        $ids = array_values(array_filter($ids, static fn (string $id) => Uuid::isValid($id)));
        if ([] === $ids) {
            return [];
        }
        $lignes = $this->em->createQueryBuilder()->select('v.id')->from(Visiteur::class, 'v')
            ->where('v.id IN (:ids)')->andWhere('v.montrer_aux_autres = true')->andWhere('v.type = :compte')->andWhere('v.is_active = true')
            ->setParameter('ids', $ids, \Doctrine\DBAL\ArrayParameterType::STRING)->setParameter('compte', CompteVisiteur::TYPE)
            ->getQuery()->getArrayResult();
        $montres = [];
        foreach ($lignes as $ligne) {
            $montres[$ligne['id'] instanceof Uuid ? $ligne['id']->toRfc4122() : (string) $ligne['id']] = true;
        }

        return $montres;
    }

    private static function uuid(mixed $valeur): ?string
    {
        return \is_string($valeur) && Uuid::isValid($valeur) ? Uuid::fromString($valeur)->toRfc4122() : null;
    }
}
