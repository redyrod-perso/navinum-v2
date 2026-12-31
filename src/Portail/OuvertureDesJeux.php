<?php

namespace App\Portail;

use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\Visiteur;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Jeux d'un parcours ouverts l'un après l'autre (#818), si l'organisateur l'a choisi ({@see \App\Entity\Parcours::isSuccessif()}).
 *
 * Un jeu s'ouvre quand le joueur a fini au moins une fois ({@see LogVisite::FIN}) tous ceux qui le précèdent. Déjà commencé, il
 * reste ouvert : l'ordre a pu changer depuis. Un jeu sans adresse, qui ne se lance pas, ne bloque pas les suivants. Un écran du
 * musée réglé sur ce jeu l'ouvre toujours : l'organisateur l'a choisi. Un visiteur sans joueur n'a que le premier.
 *
 * Contrôlé par le serveur à chaque lancement ; le portail reçoit `apres` ({@see avant()}) pour dire quel jeu finir d'abord.
 */
final class OuvertureDesJeux
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /**
     * Jeux à finir avant celui-ci, dans l'ordre ; aucun dans un parcours libre.
     *
     * @return list<ParcoursInteractif>
     */
    public static function avant(ParcoursInteractif $etape): array
    {
        if (!$etape->getParcours()->isSuccessif()) {
            return [];
        }
        $avant = [];
        foreach ($etape->getParcours()->getEtapesTriees() as $autre) {
            if ($autre === $etape) {
                break;
            }
            if (null !== $autre->getInteractif()->getAdresseLancement()) {
                $avant[] = $autre;
            }
        }

        return $avant;
    }

    /** Premier jeu que ce joueur doit encore finir pour ouvrir celui-ci ; null : il est ouvert. */
    public function aFinirAvant(ParcoursInteractif $etape, ?Visiteur $joueur, ?Poste $poste = null): ?ParcoursInteractif
    {
        $avant = self::avant($etape);
        if ([] === $avant || $poste?->getEtapeOuverte() === $etape) {
            return null;
        }
        $jouees = null === $joueur ? [] : $this->jouees($joueur, [...$avant, $etape]);
        if (isset($jouees[$etape->getId()->toRfc4122()])) {
            return null;
        }

        return array_find($avant, static fn (ParcoursInteractif $e): bool => !($jouees[$e->getId()->toRfc4122()] ?? false));
    }

    /**
     * Parmi ces étapes, celles que le joueur a ouvertes.
     *
     * @param list<ParcoursInteractif> $etapes
     *
     * @return array<string, bool> par identifiant : l'a-t-il finie au moins une fois ?
     */
    private function jouees(Visiteur $joueur, array $etapes): array
    {
        // Journal d'une visite : connection « launch:<16 premiers caractères du lancement>[:<joueur>] »
        $lignes = $this->em->createQuery('SELECT IDENTITY(t.parcoursInteractif) AS etape, MAX(CASE WHEN l.fini = true THEN 1 ELSE 0 END) AS fini
            FROM '.LogVisite::class.' l, '.LaunchToken::class.' t
            WHERE l.visiteur = :joueur AND l.connection LIKE :lancement AND SUBSTRING(l.connection, 8, 16) = SUBSTRING(t.token, 1, 16)
            AND t.parcoursInteractif IN (:etapes) GROUP BY t.parcoursInteractif')
            ->setParameter('joueur', $joueur->getId(), 'uuid')->setParameter('lancement', 'launch:%')
            ->setParameter('etapes', array_map(static fn (ParcoursInteractif $e): string => $e->getId()->toRfc4122(), $etapes))
            ->getArrayResult();

        return array_map(static fn (mixed $fini): bool => 1 === (int) $fini, array_column($lignes, 'fini', 'etape'));
    }
}
