<?php

namespace App\Partie\Epreuve;

/**
 * Temps limité par élément (#586, règle `limite` de l'épreuve) : une seule règle de temps pour le jeu et le serveur.
 *
 * Déclaration : `"limite": { "duree": "/tempsParElement", "tolerance": 3 }`. `duree` et `tolerance` sont des secondes, ou des
 * pointeurs vers la configuration. Durée absente ou nulle : pas de limite, rien ne change. Tolérance absente :
 * {@see TOLERANCE_DEFAUT} (le temps qu'une réponse envoyée à temps traverse un réseau lent), au plus {@see TOLERANCE_MAX}.
 *
 * - La règle est lue au démarrage de l'épreuve et gardée dans la partie (`epreuve.limite`, publiée : le jeu règle son
 *   minuteur dessus ; `epreuve.tolerance`, interne au serveur) : une configuration changée en pleine partie n'y touche pas.
 * - Le temps court depuis le début de l'élément pour ce joueur (`Deroulement::commencer()`, #566), à l'heure du serveur.
 *   Un élément pas encore montré n'a pas de début : le joueur qui revient dans la partie a tout son temps.
 * - Réponse après le temps et la tolérance : elle ne compte pas, et l'élément est réglé sans point pour le joueur
 *   (`regler()`), comme un élément laissé sans réponse. L'épreuve avance : personne n'attend un élément qui ne peut plus l'être.
 *
 * Chaque joueur a son propre début : la règle vaut pour une épreuve où chacun joue pour lui (`partage: false`), et est
 * ignorée dans une épreuve partagée (temps commun au groupe : `duree` de l'épreuve).
 */
final class Limite
{
    /** Tolérance (s) quand la règle n'en donne pas : une réponse partie à temps arrive malgré une nouvelle tentative (2 s). */
    public const TOLERANCE_DEFAUT = 3;

    public const TOLERANCE_MAX = 30;

    /**
     * Règle déclarée, ou null (absente, sans durée, ou épreuve partagée).
     *
     * @param callable(string): mixed $lire valeur d'un pointeur de la configuration
     *
     * @return array{duree: int, tolerance: int}|null secondes
     */
    public static function regle(mixed $declaration, bool $partage, callable $lire): ?array
    {
        if ($partage || !\is_array($declaration)) {
            return null;
        }
        $secondes = static function (mixed $valeur) use ($lire): ?int {
            $valeur = \is_string($valeur) ? $lire($valeur) : $valeur;

            return \is_int($valeur) || \is_float($valeur) ? max(0, (int) round($valeur)) : null;
        };
        $duree = $secondes($declaration['duree'] ?? null) ?? 0;

        return $duree > 0 ? [
            'duree' => $duree,
            'tolerance' => min(self::TOLERANCE_MAX, $secondes($declaration['tolerance'] ?? null) ?? self::TOLERANCE_DEFAUT),
        ] : null;
    }

    /** L'épreuve en cours limite-t-elle le temps de chaque élément ? */
    public static function active(array $session): bool
    {
        return \is_int($session['epreuve']['limite'] ?? null);
    }

    /** L'élément a-t-il commencé pour ce joueur ? */
    public static function commence(array $session, int $joueur, int $element): bool
    {
        return null !== self::debut($session, $joueur, $element);
    }

    /** Le temps de l'élément est-il passé pour ce joueur, tolérance comprise ? */
    public static function depassee(array $session, int $joueur, int $element, int $maintenant): bool
    {
        $debut = self::debut($session, $joueur, $element);

        return self::active($session) && null !== $debut
            && $maintenant > $debut + 1000 * ($session['epreuve']['limite'] + (int) ($session['epreuve']['tolerance'] ?? 0));
    }

    /** L'élément a-t-il été réglé par une réponse hors délai ? Un nouvel envoi de cette réponse reçoit la même erreur. */
    public static function horsDelai(array $session, int $joueur, int $element): bool
    {
        return \in_array($element, $session['players'][$joueur]['horsDelai'] ?? [], true);
    }

    /**
     * Règle l'élément sans point pour le joueur, compté comme une erreur (élément sans réponse). `$horsDelai` : une
     * réponse est arrivée trop tard. Termine l'épreuve si tout est réglé.
     */
    public static function regler(array $session, int $joueur, int $element, bool $horsDelai, int $maintenant): array
    {
        $session['players'][$joueur]['erreurs'] = (int) ($session['players'][$joueur]['erreurs'] ?? 0) + 1;
        $session['players'][$joueur]['resolus'][] = $element;
        if ($horsDelai) {
            $session['players'][$joueur]['horsDelai'][] = $element;
        }

        return Deroulement::fini($session) ? Deroulement::terminer($session, $maintenant) : $session;
    }

    private static function debut(array $session, int $joueur, int $element): ?int
    {
        $debut = ((array) ($session['players'][$joueur]['debuts'] ?? []))[(string) $element] ?? null;

        return \is_int($debut) ? $debut : null;
    }
}
