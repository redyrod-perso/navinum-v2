<?php

namespace App\Partie;

/**
 * Vérification d'une réponse contre un secret de la configuration (#98) : logique pure, commune à tous les jeux
 * (voir `src/Partie/Epreuve/` pour les règles d'une partie).
 *
 * Le secret est déclaré dans le JSON Schema de l'interactif :
 *
 * ```json
 * "zones": { "type": "array", "items": { … },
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
        $meilleur = null;
        $plusPetit = \INF;
        foreach (self::elements($valeur) as $i => $element) {
            $ecart = self::ecart($schema, $element, $reponse);
            if (null !== $ecart && $ecart < $plusPetit) {
                $meilleur = $i;
                $plusPetit = $ecart;
            }
        }

        return $meilleur;
    }

    /**
     * Écart entre une réponse et un élément du secret : null si la réponse est fausse, sinon 0 (égalité) ou la
     * distance au centre de la zone (pour départager des zones qui se chevauchent). Une liste de valeurs vaut « l'une
     * d'elles ».
     */
    public static function ecart(array $schema, mixed $element, mixed $reponse): ?float
    {
        return match (self::comparateur($schema)) {
            'egalite' => self::egalite(self::elements($element), $reponse),
            'zone' => self::zone($element, $reponse, (float) ($schema['x-navinum']['verification']['tolerance'] ?? 0)),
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
     * Indice pour un élément : zone élargie (trois fois le rayon) autour de lui. Seulement pour le comparateur `zone`
     * (null sinon).
     *
     * @return array{x: float, y: float, r: float}|null
     */
    public static function indice(array $schema, mixed $element): ?array
    {
        if ('zone' !== self::comparateur($schema) || !self::estZone($element)) {
            return null;
        }

        return ['x' => (float) $element['x'], 'y' => (float) $element['y'], 'r' => 3 * (float) $element['r']];
    }

    private static function egalite(array $attendus, mixed $reponse): ?float
    {
        if (null === $reponse || \is_array($reponse)) {
            return null;
        }
        foreach ($attendus as $attendu) {
            if (\is_scalar($attendu) && self::normaliser($attendu) === self::normaliser($reponse)) {
                return 0.0;
            }
        }

        return null;
    }

    /** Forme comparable d'une valeur (texte sans casse ni espaces autour), comme la compare `egalite`. */
    public static function normaliser(mixed $v): string
    {
        return \is_string($v) ? mb_strtolower(trim($v)) : json_encode($v);
    }

    private static function zone(mixed $zone, mixed $reponse, float $tolerance): ?float
    {
        if (!self::estZone($zone) || !\is_array($reponse) || !is_numeric($reponse['x'] ?? null) || !is_numeric($reponse['y'] ?? null)) {
            return null;
        }
        $d = hypot((float) $reponse['x'] - (float) $zone['x'], (float) $reponse['y'] - (float) $zone['y']);

        return $d <= (float) $zone['r'] + max(0.0, $tolerance) ? $d : null;
    }

    private static function estZone(mixed $zone): bool
    {
        return \is_array($zone) && is_numeric($zone['x'] ?? null) && is_numeric($zone['y'] ?? null) && is_numeric($zone['r'] ?? null);
    }
}
