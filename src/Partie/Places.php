<?php

namespace App\Partie;

/**
 * Places d'une partie (#426) : nombre de joueurs minimum et maximum, et « jouer seul ».
 *
 * Déclarés par l'interactif à la racine de son `configSchema` :
 * `"x-navinum": { "joueurs": { "min": 2, "max": 6, "seul": true } }` (tout est facultatif).
 * - `max` : places de la partie ; le champ `joueursMax` de la configuration de l'étape ne peut que le réduire. Sans
 *   déclaration, `joueursMax` (sinon DEFAUT) fait foi, comme avant ;
 * - `min` : joueurs nécessaires pour lancer la partie (1 par défaut) ;
 * - `seul` : le jeu se joue aussi seul ; une partie d'un seul joueur se lance alors même sous le minimum.
 */
final class Places
{
    /** Places d'une partie dont ni l'interactif ni la configuration ne disent rien. */
    public const DEFAUT = 8;

    /** Places au plus, quoi qu'en disent l'interactif ou la configuration. */
    public const LIMITE = 50;

    /**
     * Déclaration de l'interactif (`x-navinum.joueurs` de son `configSchema`) ; une valeur absente ou invalide est null.
     *
     * @return array{min: ?int, max: ?int, seul: bool}
     */
    public static function declarees(?array $schema): array
    {
        $joueurs = $schema['x-navinum']['joueurs'] ?? null;
        $joueurs = \is_array($joueurs) ? $joueurs : [];
        $entier = static fn (mixed $v): ?int => \is_int($v) && $v >= 1 ? $v : null;

        return ['min' => $entier($joueurs['min'] ?? null), 'max' => $entier($joueurs['max'] ?? null), 'seul' => true === ($joueurs['seul'] ?? false)];
    }

    /**
     * Places appliquées à une partie : maximum déclaré, réduit par `joueursMax` de la configuration ; minimum déclaré,
     * jamais au-dessus du maximum. Tout est borné à 1..LIMITE.
     *
     * @param array{min: ?int, max: ?int, seul: bool} $declarees {@see declarees()}
     * @param mixed                                   $configure `joueursMax` de la configuration (null si absent)
     *
     * @return array{min: int, max: int, seul: bool}
     */
    public static function reglees(array $declarees, mixed $configure): array
    {
        $configure = is_numeric($configure) ? (int) $configure : null;
        $max = $declarees['max'] ?? $configure ?? self::DEFAUT;
        if (null !== $declarees['max'] && null !== $configure) {
            $max = min($declarees['max'], $configure);
        }
        $max = max(1, min(self::LIMITE, $max));

        return ['min' => max(1, min($max, $declarees['min'] ?? 1)), 'max' => $max, 'seul' => $declarees['seul']];
    }

    /**
     * La partie peut-elle être lancée avec `$joueurs` joueurs ? Oui à partir du minimum, ou seul si le jeu le permet.
     * Une partie sans places connues (créée avant #426) se lance toujours.
     */
    public static function lancable(array $session, int $joueurs): bool
    {
        $min = \is_int($session['minPlayers'] ?? null) ? $session['minPlayers'] : 1;

        return $joueurs >= $min || (1 === $joueurs && true === ($session['seul'] ?? false));
    }
}
