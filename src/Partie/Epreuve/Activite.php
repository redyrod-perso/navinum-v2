<?php

namespace App\Partie\Epreuve;

/**
 * Activité (#850, règle `activite` de l'épreuve) : élément sans réponse à trouver, que le joueur réussit en jouant dans son
 * navigateur (jeu d'adresse, manipulation…). Le serveur ne peut pas juger la partie : il contrôle ce qu'il sait.
 *
 * Déclaration : `"activite": { "champ": "type", "valeur": "atelier", "dureeMin": 15 }`. Un élément est une activité quand son
 * champ public `champ` vaut `valeur` ; `dureeMin` : la plus courte réussite possible, en secondes (défaut 0, au plus
 * {@see DUREE_MAX}). La solution de l'élément, s'il en a une, est ignorée.
 *
 * - **À son tour** : tous les éléments joués d'avant sont réglés pour le joueur ({@see aSonTour()}).
 * - **Partie commencée** : `commencer` note l'heure de chaque nouvel essai (contrairement à un élément ordinaire, dont le premier
 *   début reste) ; une réussite sans début, ou arrivée avant `dureeMin`, est refusée ({@see attente()}).
 * - **Réussie** : `verifier` avec la réponse `true` ; toute autre réponse est un essai perdu, qui ne règle rien : ni le nombre
 *   d'essais (`essais`) ni le temps limité par élément (`limite`) ne s'appliquent à une activité.
 * - **Jamais bloquante** : `passer` est toujours permis pour une activité, même sans la règle `passer`. Passée, elle est réglée
 *   sans point, et comptée à part ({@see comptes()}).
 *
 * État ajouté à l'épreuve : `activites` (rang → durée la plus courte, ms), fixé au démarrage et publié.
 */
final class Activite
{
    public const DUREE_MAX = 600;

    /**
     * Activités parmi les éléments : rang → durée la plus courte (ms).
     *
     * @param list<array{element: mixed}> $elements
     *
     * @return array<int, int>
     */
    public static function regle(mixed $declaration, array $elements): array
    {
        if (!\is_array($declaration) || !\is_string($declaration['champ'] ?? null) || !\is_scalar($declaration['valeur'] ?? null)) {
            return [];
        }
        $duree = $declaration['dureeMin'] ?? 0;
        $duree = \is_int($duree) || \is_float($duree) ? (int) round(1000 * min(self::DUREE_MAX, max(0, $duree))) : 0;
        $activites = [];
        foreach ($elements as $i => $element) {
            if (\is_array($element['element']) && ($element['element'][$declaration['champ']] ?? null) === $declaration['valeur']) {
                $activites[$i] = $duree;
            }
        }

        return $activites;
    }

    /** Rangs des activités de l'épreuve. @return list<int> */
    public static function rangs(array $session): array
    {
        return array_map('intval', array_keys((array) ($session['epreuve']['activites'] ?? [])));
    }

    public static function est(array $session, int $element): bool
    {
        return \in_array($element, self::rangs($session), true);
    }

    /**
     * Les éléments joués avant celui-ci sont-ils tous réglés pour ce joueur ? `$avec` : rangs réglés dans le même appel.
     *
     * @param list<int> $avec
     */
    public static function aSonTour(array $session, int $joueur, int $element, array $avec = []): bool
    {
        for ($i = 0; $i < $element; ++$i) {
            if (Tirage::joue($session, $i) && !\in_array($i, $avec, true) && !Verdict::resolu($session, $joueur, $i)) {
                return false;
            }
        }

        return true;
    }

    /** Temps (ms) avant qu'une réussite soit possible pour ce joueur : 0, elle l'est ; null, aucun essai n'a commencé. */
    public static function attente(array $session, int $joueur, int $element, int $maintenant): ?int
    {
        $debut = ((array) ($session['players'][$joueur]['debuts'] ?? []))[(string) $element] ?? null;
        $duree = ((array) $session['epreuve']['activites'])[(string) $element] ?? 0;

        return \is_int($debut) ? max(0, $debut + $duree - $maintenant) : null;
    }

    /**
     * Activités réussies et passées, par le groupe (épreuve partagée) ou par ce joueur.
     *
     * @return array{reussies: int, passees: int}
     */
    public static function comptes(array $session, int $joueur): array
    {
        $activites = self::rangs($session);
        if ($session['epreuve']['partage'] ?? true) {
            $reussies = array_keys((array) ($session['epreuve']['resolus'] ?? []));
            $passees = array_keys((array) ($session['epreuve']['passes'] ?? []));
        } else {
            $passees = $session['players'][$joueur]['passes'] ?? [];
            $reussies = array_diff($session['players'][$joueur]['resolus'] ?? [], $passees);
        }

        return ['reussies' => \count(array_intersect($activites, $reussies)), 'passees' => \count(array_intersect($activites, $passees))];
    }
}
