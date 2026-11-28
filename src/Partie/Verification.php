<?php

namespace App\Partie;

/**
 * Vérification d'une réponse contre un secret de la configuration (#98, simplifié) : logique pure.
 *
 * Le secret est déclaré dans le JSON Schema de l'interactif :
 *
 * ```json
 * "differences": { "type": "array", "items": { … },
 *   "x-navinum": { "secret": true, "verification": { "type": "zone", "tolerance": 12 }, "revele": ["x", "y", "r", "anecdote"] } }
 * ```
 *
 * - `egalite` : le secret est une valeur (ou une liste de valeurs) ; la réponse doit lui être égale.
 * - `zone` : le secret est une liste de zones `{ x, y, r }` (pixels de l'image de référence) ; la réponse `{ x, y }` est
 *   juste si elle tombe dans un cercle (rayon + `tolerance`). La zone la plus proche l'emporte.
 * - `revele` : champs de l'élément trouvé renvoyés au joueur (position, anecdote…), jamais le reste du secret.
 */
final class Verification
{
    public const COMPARATEURS = ['egalite', 'zone'];

    /** Comparateur déclaré, ou null s'il est absent ou inconnu. */
    public static function comparateur(array $schema): ?string
    {
        $type = $schema['x-navinum']['verification']['type'] ?? null;

        return \in_array($type, self::COMPARATEURS, true) ? $type : null;
    }

    /** Éléments du secret (un secret simple compte pour une liste d'un élément). */
    public static function elements(mixed $valeur): array
    {
        return \is_array($valeur) && array_is_list($valeur) ? $valeur : [$valeur];
    }

    /**
     * Indice de l'élément du secret que la réponse désigne, ou null si elle est fausse (ou mal formée).
     */
    public static function comparer(array $schema, mixed $valeur, mixed $reponse): ?int
    {
        $elements = self::elements($valeur);

        return match (self::comparateur($schema)) {
            'egalite' => self::egalite($elements, $reponse),
            'zone' => self::zone($elements, $reponse, (float) ($schema['x-navinum']['verification']['tolerance'] ?? 0)),
            default => null,
        };
    }

    /** Champs révélés d'un élément trouvé (`x-navinum.revele`). */
    public static function revele(array $schema, mixed $element): array
    {
        $champs = $schema['x-navinum']['revele'] ?? [];
        if (!\is_array($element) || !\is_array($champs)) {
            return [];
        }

        return array_intersect_key($element, array_flip(array_filter($champs, 'is_string')));
    }

    /**
     * Indice pour un élément pas encore trouvé : zone élargie (trois fois le rayon) autour de lui. Seulement pour le
     * comparateur `zone` ; null sinon, ou si tout a été trouvé.
     *
     * @param list<int> $trouves
     *
     * @return array{x: float, y: float, r: float, index: int}|null
     */
    public static function indice(array $schema, mixed $valeur, array $trouves): ?array
    {
        if ('zone' !== self::comparateur($schema)) {
            return null;
        }
        foreach (self::elements($valeur) as $i => $zone) {
            if (!\in_array($i, $trouves, true) && self::estZone($zone)) {
                return ['x' => (float) $zone['x'], 'y' => (float) $zone['y'], 'r' => 3 * (float) $zone['r'], 'index' => $i];
            }
        }

        return null;
    }

    private static function egalite(array $elements, mixed $reponse): ?int
    {
        if (null === $reponse || \is_array($reponse)) {
            return null;
        }
        foreach ($elements as $i => $attendu) {
            if (\is_scalar($attendu) && self::normaliser($attendu) === self::normaliser($reponse)) {
                return $i;
            }
        }

        return null;
    }

    private static function normaliser(mixed $v): string
    {
        return \is_string($v) ? mb_strtolower(trim($v)) : json_encode($v);
    }

    private static function zone(array $zones, mixed $reponse, float $tolerance): ?int
    {
        if (!\is_array($reponse) || !is_numeric($reponse['x'] ?? null) || !is_numeric($reponse['y'] ?? null)) {
            return null;
        }
        $meilleur = null;
        $distance = \INF;
        foreach ($zones as $i => $zone) {
            if (!self::estZone($zone)) {
                continue;
            }
            $d = hypot((float) $reponse['x'] - (float) $zone['x'], (float) $reponse['y'] - (float) $zone['y']);
            if ($d <= (float) $zone['r'] + max(0.0, $tolerance) && $d < $distance) {
                $meilleur = $i;
                $distance = $d;
            }
        }

        return $meilleur;
    }

    private static function estZone(mixed $zone): bool
    {
        return \is_array($zone) && is_numeric($zone['x'] ?? null) && is_numeric($zone['y'] ?? null) && is_numeric($zone['r'] ?? null);
    }
}
