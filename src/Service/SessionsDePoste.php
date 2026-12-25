<?php

namespace App\Service;

use App\Entity\Poste;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use App\TempsReel\TempsReel;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Query;
use Doctrine\ORM\QueryBuilder;
use Psr\Clock\ClockInterface;

/**
 * Session d'un joueur sur un écran du musée (#5), tenue par le serveur : badge, invité ou compte. Seul endroit qui
 * applique « un joueur à la fois par écran ».
 *
 * Tout changement passe par {@see sousVerrou()} : un seul verrou pour les postes et les badges, donc deux passages en même
 * temps se suivent, sans interblocage possible entre un poste, un joueur et un badge.
 */
final class SessionsDePoste
{
    /** Le joueur continue sur un autre écran. */
    public const AUTRE_ECRAN = 'autre_ecran';
    /** Session fermée par le musée : badge remis à zéro, poste révoqué… */
    public const TERMINEE = 'terminee';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ClockInterface $clock,
        private readonly TempsReel $tempsReel,
    ) {
    }

    /** Canal privé d'un poste : `session.fermee` `{motif}`, sans identité. */
    public static function topic(Poste $poste): string
    {
        return '/navinum/poste/'.$poste->getId()->toRfc4122();
    }

    /**
     * Ce qu'une page ouverte sur ce poste doit savoir : durées de « Toujours là ? », lecteur de badges, canal privé.
     *
     * @return array<string, mixed>
     */
    public function reglages(Poste $poste): array
    {
        return [
            'delaiPresence' => $poste->getDelaiPresence(),
            'delaiFermeture' => $poste->getDelaiFermeture(),
            'lecteurBadge' => $poste->hasLecteurBadge(),
            'mercure' => $this->tempsReel->abonnement([$topic = self::topic($poste)], expire: $this->clock->now()->modify('+12 hours')) + ['topic' => $topic],
        ];
    }

    /**
     * Exécute l'action seule sur les postes et les badges, dans une transaction, puis prévient les écrans fermés.
     *
     * @template T
     *
     * @param callable(Fermetures): T $action
     *
     * @return T
     */
    public function sousVerrou(callable $action): mixed
    {
        $fermetures = new Fermetures();
        $resultat = $this->em->getConnection()->transactional(function () use ($action, $fermetures): mixed {
            $this->em->getConnection()->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', ['badges']);
            $resultat = $action($fermetures);
            $this->em->flush();

            return $resultat;
        });
        foreach ($fermetures->motifs as $poste => $motif) {
            $this->tempsReel->publier('/navinum/poste/'.$poste, 'session.fermee', ['motif' => $motif]);
        }

        return $resultat;
    }

    /** Session en cours sur ce poste, relue en base ; null : l'écran est libre. */
    public function enCours(Poste $poste): ?VisiteurAppareil
    {
        return $poste->isRevoked() ? null : $this->enCoursSur()->andWhere('a.poste = :poste')->setParameter('poste', $poste->getId(), 'uuid')
            ->orderBy('a.posteDepuis', \SortDirection::Descending)->setMaxResults(1)
            ->getQuery()->setHint(Query::HINT_REFRESH, true)->getOneOrNullResult();
    }

    /**
     * Parmi ces postes, ceux où un joueur est en place (liste de l'admin, en une requête).
     *
     * @param list<Poste> $postes
     *
     * @return array<string, true> par identifiant
     */
    public function occupes(array $postes): array
    {
        $lignes = [] === $postes ? [] : $this->enCoursSur()->select('DISTINCT IDENTITY(a.poste) AS poste')->andWhere('a.poste IN (:postes)')
            ->setParameter('postes', array_map(static fn (Poste $p): string => $p->getId()->toRfc4122(), $postes))->getQuery()->getArrayResult();

        return array_fill_keys(array_map(static fn (array $l): string => (string) $l['poste'], $lignes), true);
    }

    /**
     * Le joueur prend l'écran. Se ferment : la session précédente du poste, et celle ouverte par le badge du même visiteur
     * sur un autre poste. Son téléphone n'est pas touché. Sous verrou.
     */
    public function installer(VisiteurAppareil $appareil, Poste $poste, Fermetures $fermetures): void
    {
        $this->fermer($poste, sauf: $appareil);
        $ailleurs = $this->ouvertes()->andWhere('a.visiteur = :visiteur AND a.poste IS NOT NULL AND a.poste <> :poste AND a.portee = :jeu')
            ->setParameter('visiteur', $appareil->getVisiteur()->getId(), 'uuid')->setParameter('poste', $poste->getId(), 'uuid')
            ->setParameter('jeu', VisiteurAppareil::PORTEE_JEU);
        $this->revoquer($ailleurs, $fermetures, self::AUTRE_ECRAN);
        $poste->oublierAttente();
        $this->em->persist($appareil->installer($poste, $this->clock->now()));
        $this->em->flush();
    }

    /**
     * Session ouverte par une connexion ordinaire (invité, compte) : elle prend l'écran si la demande vient d'un poste.
     *
     * @return bool la session est celle d'un poste
     */
    public function accueillir(VisiteurAppareil $appareil, ?Poste $poste): bool
    {
        if (null === $poste) {
            return false;
        }
        $this->sousVerrou(function (Fermetures $f) use ($appareil, $poste): void {
            $this->em->refresh($poste);
            $poste->isRevoked() || $this->installer($appareil, $poste, $f);
        });

        return true;
    }

    /**
     * Ferme la session du poste et oublie le premier passage en cours. Sous verrou.
     *
     * @param Fermetures|null $fermetures donné : l'écran est prévenu (il n'est pas à l'origine de la fermeture)
     */
    public function fermer(Poste $poste, ?Fermetures $fermetures = null, ?VisiteurAppareil $sauf = null): void
    {
        $qb = $this->ouvertes()->andWhere('a.poste = :poste')->setParameter('poste', $poste->getId(), 'uuid');
        if (null !== $sauf) {
            $qb->andWhere('a.id <> :sauf')->setParameter('sauf', $sauf->getId(), 'uuid');
        }
        $this->revoquer($qb, $fermetures, self::TERMINEE);
        $poste->oublierAttente();
        $this->em->flush();
    }

    /**
     * Badge rendu, remis à zéro ou désactivé : ferme les sessions qu'il avait ouvertes. Sous verrou.
     *
     * @param list<string> $visiteurs identifiants
     */
    public function fermerParBadge(array $visiteurs, Fermetures $fermetures): void
    {
        if ([] !== $visiteurs) {
            $this->revoquer($this->ouvertes()->andWhere('a.visiteur IN (:visiteurs) AND a.portee = :jeu')
                ->setParameter('visiteurs', $visiteurs)->setParameter('jeu', VisiteurAppareil::PORTEE_JEU), $fermetures, self::TERMINEE);
        }
    }

    /** « Déconnecter partout », compte supprimé : ferme toutes les sessions du visiteur sur des écrans du musée ; rend leur nombre. */
    public function fermerDuVisiteur(Visiteur $visiteur): int
    {
        return $this->sousVerrou(fn (Fermetures $f) => $this->revoquer($this->ouvertes()->andWhere('a.visiteur = :visiteur AND a.poste IS NOT NULL')
            ->setParameter('visiteur', $visiteur->getId(), 'uuid'), $f, self::TERMINEE));
    }

    private function revoquer(QueryBuilder $sessions, ?Fermetures $fermetures, string $motif): int
    {
        /** @var list<VisiteurAppareil> $appareils */
        $appareils = $sessions->getQuery()->setHint(Query::HINT_REFRESH, true)->getResult();
        foreach ($appareils as $appareil) {
            $appareil->revoke($this->clock->now());
            if (null !== $poste = $appareil->getPoste()) {
                $fermetures?->ajouter($poste->getId()->toRfc4122(), $motif);
            }
        }
        $this->em->flush();

        return \count($appareils);
    }

    private function ouvertes(): QueryBuilder
    {
        return $this->em->createQueryBuilder()->select('a')->from(VisiteurAppareil::class, 'a')->where('a.revokedAt IS NULL');
    }

    /** Sessions encore valables : actives depuis moins de 30 min, ouvertes depuis moins de 12 h, badge toujours au joueur. */
    private function enCoursSur(): QueryBuilder
    {
        $maintenant = $this->clock->now();

        return $this->ouvertes()->innerJoin('a.visiteur', 'v')->addSelect('v')
            ->andWhere('v.is_active = true AND a.lastSeenAt > :actif AND a.posteDepuis > :debut')->andWhere(VisiteurToken::BADGE_VALABLE)
            ->setParameter('actif', $maintenant->modify(\sprintf('-%d seconds', VisiteurToken::INACTIVITE)), 'datetime_immutable')
            ->setParameter('debut', $maintenant->modify(\sprintf('-%d seconds', VisiteurToken::DUREE_MAX)), 'datetime_immutable');
    }
}
