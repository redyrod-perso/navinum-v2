<?php

namespace App\Service;

/**
 * Parcours commun du JSON Schema de configuration d'un interactif (#589) : la seule façon de trouver le schéma d'un
 * champ, donc ses options `x-navinum` (secret, épreuve, répartition, titre…) et son `format` (texte mis en forme, image
 * de la médiathèque). Un champ se déclare :
 *
 * - dans `properties`, `items` (un schéma, ou une liste de schémas par rang) ou `additionalProperties` ;
 * - dans une définition (`definitions`, `$defs`) appelée par une `$ref` interne à l'un de ces endroits.
 *
 * Partout ailleurs (`oneOf`, `if`, `patternProperties`, mot-clé inconnu…), son contenu dépend de la valeur ou n'est pas
 * lu : `declarations()` le signale « hors de portée », et l'import refuse le schéma ({@see ConfigSchema::erreursSecrets()},
 * {@see TextesConfiguration::erreursDuSchema()}, {@see MediasConfiguration::erreursDuSchema()}). Une nouvelle option de
 * champ se lit avec ces fonctions, jamais en lisant `$schema['properties']` soi-même.
 *
 * Fonctions pures. Les nœuds rendus sont résolus : leur `$ref` est suivie, celles de leurs enfants non.
 */
final class ParcoursSchema
{
    private const DEFINITIONS = ['definitions', '$defs'];
    /** Mots-clés dont la valeur n'est pas un schéma. */
    private const DONNEES = ['default', 'enum', 'const', 'examples', 'x-navinum'];
    /** Objets de schémas, un par nom (libre : il peut être celui d'un mot-clé). */
    private const PAR_NOM = ['patternProperties', 'dependencies', 'dependentSchemas'];
    /** Écrits à côté d'une `$ref`, ils complètent ceux de la définition ; le reste y est ignoré (draft-07). */
    private const ANNOTATIONS = ['title', 'description', 'x-navinum'];

    /**
     * Suit la `$ref` interne d'un nœud, et celles où elle mène ; le nœud tel quel s'il n'en a pas. Une option écrite à
     * côté de la `$ref` l'emporte sur celle de la définition, sauf `secret` : déclaré à l'un des deux endroits, il vaut.
     * Référence introuvable, externe ou en boucle : il ne reste que ce qui est écrit à côté.
     */
    public static function resoudre(array $racine, array $noeud): array
    {
        $vues = [];
        $annotations = [];
        while (\is_string($ref = $noeud['$ref'] ?? null)) {
            $annotations = self::completer($annotations, array_intersect_key($noeud, array_flip(self::ANNOTATIONS)));
            $cible = isset($vues[$ref]) ? null : self::cible($racine, $ref);
            $vues[$ref] = true;
            $noeud = \is_array($cible) ? $cible : [];
        }

        return [] === $annotations ? $noeud : self::completer($annotations, $noeud);
    }

    /** Ce que désigne une `$ref` interne (« #/definitions/… »), ou null si elle est externe ou ne mène à rien. */
    public static function cible(array $racine, string $ref): mixed
    {
        if (!str_starts_with($ref, '#')) {
            return null;
        }
        $cible = $racine;
        foreach (array_filter(explode('/', substr($ref, 1)), static fn (string $s): bool => '' !== $s) as $s) {
            $s = str_replace(['~1', '~0'], ['/', '~'], rawurldecode($s));
            if (!\is_array($cible) || !\array_key_exists($s, $cible)) {
                return null;
            }
            $cible = $cible[$s];
        }

        return $cible;
    }

    /**
     * La valeur est-elle une liste pour ce nœud ? PHP ne distingue pas `["a"]` de `{"0": "a"}` : le `type` tranche, à
     * défaut la présence d'`items`.
     */
    public static function enListe(array $noeud, array $valeur): bool
    {
        if (!array_is_list($valeur)) {
            return false;
        }
        $types = (array) ($noeud['type'] ?? []);
        $liste = \in_array('array', $types, true);

        return $liste !== \in_array('object', $types, true) ? $liste : \is_array($noeud['items'] ?? null);
    }

    /**
     * Schéma résolu de l'élément `$cle` d'une valeur, ou `[]` si le schéma n'en dit rien.
     *
     * @param array $noeud schéma résolu de `$valeur`
     */
    public static function enfant(array $racine, array $noeud, array $valeur, int|string $cle): array
    {
        if (self::enListe($noeud, $valeur)) {
            $items = \is_array($noeud['items'] ?? null) ? $noeud['items'] : [];
            $sous = array_is_list($items) ? ($items[$cle] ?? null) : $items;
        } else {
            $sous = $noeud['properties'][$cle] ?? $noeud['additionalProperties'] ?? null;
        }

        return \is_array($sous) ? self::resoudre($racine, $sous) : [];
    }

    /**
     * Schémas résolus de tous les éléments d'une valeur, dans l'ordre du schéma (`properties`), puis de la valeur.
     *
     * @param array $noeud schéma résolu de `$valeur`
     *
     * @return array<int|string, array> clé de la valeur → schéma (`[]` si le schéma n'en dit rien)
     */
    public static function enfants(array $racine, array $noeud, array $valeur): array
    {
        $proprietes = \is_array($noeud['properties'] ?? null) && !self::enListe($noeud, $valeur) ? $noeud['properties'] : [];
        $enfants = [];
        foreach (array_intersect_key($proprietes, $valeur) + $valeur as $cle => $_) {
            $enfants[$cle] = self::enfant($racine, $noeud, $valeur, $cle);
        }

        return $enfants;
    }

    /**
     * Toutes les déclarations du schéma, sans valeur : `$f(nœud résolu, chemin, hors de portée, nœud tel qu'écrit)`.
     * `$f` rend `false` pour ne pas descendre dans le nœud. Une définition n'est visitée que là où elle est appelée, et
     * son contenu une seule fois en portée et une hors de portée : un schéma récursif s'arrête.
     *
     * @param callable(array, string, bool, array): ?bool $f
     * @param array|null                                  $noeud départ (défaut : la racine)
     */
    public static function declarations(array $racine, callable $f, ?array $noeud = null): void
    {
        $vues = [];
        self::visiter($racine, $noeud ?? $racine, '', false, $f, $vues);
    }

    /**
     * Le nœud, avec `$f` appliquée au schéma de chacun de ses enfants, tel qu'écrit, là où un champ se déclare
     * (définitions comprises : json-editor suit les `$ref`).
     *
     * @param callable(array): array $f
     */
    public static function surSousSchemas(array $noeud, callable $f): array
    {
        foreach (['items', 'additionalProperties', 'properties', ...self::DEFINITIONS] as $cle) {
            $sous = $noeud[$cle] ?? null;
            if (\is_array($sous) && [] !== $sous) {
                $unSeul = \in_array($cle, ['items', 'additionalProperties'], true) && !array_is_list($sous);
                $noeud[$cle] = $unSeul ? $f($sous) : array_map(static fn (mixed $s): mixed => \is_array($s) ? $f($s) : $s, $sous);
            }
        }

        return $noeud;
    }

    /** Refus d'un champ déclaré à un endroit que Navinum ne lit pas ; `$quoi` : l'option ou le format en cause. */
    public static function messageHorsPortee(string $chemin, string $quoi): string
    {
        return "$chemin : « $quoi » n'est pas lu à cet endroit ; déclarer ce champ dans « properties », « items », « additionalProperties », ou dans une définition (« definitions ») appelée de là par « \$ref »";
    }

    /** @param array<string, true> $vues `$ref` déjà suivies */
    private static function visiter(array $racine, array $ecrit, string $chemin, bool $hors, callable $f, array &$vues): void
    {
        $noeud = self::resoudre($racine, $ecrit);
        if (false === $f($noeud, $chemin, $hors, $ecrit)) {
            return;
        }
        if (\is_string($ecrit['$ref'] ?? null)) {
            // À côté d'une `$ref`, seules les annotations sont lues : un champ déclaré là est hors de portée
            self::descendre($racine, array_diff_key($ecrit, ['$ref' => true]), $chemin, true, $f, $vues);
            $cle = $ecrit['$ref'].($hors ? '!' : '');
            if (isset($vues[$cle])) {
                return;
            }
            $vues[$cle] = true;
        }
        self::descendre($racine, $noeud, $chemin, $hors, $f, $vues);
    }

    /** @param array<string, true> $vues */
    private static function descendre(array $racine, array $noeud, string $chemin, bool $hors, callable $f, array &$vues): void
    {
        foreach ($noeud as $cle => $valeur) {
            if (!\is_array($valeur) || \in_array($cle, self::DONNEES, true) || \in_array($cle, self::DEFINITIONS, true)) {
                continue;
            }
            $parNom = 'properties' === $cle || \in_array($cle, self::PAR_NOM, true);
            foreach ($parNom || array_is_list($valeur) ? $valeur : [$valeur] as $nom => $sous) {
                if (\is_array($sous)) {
                    $ici = match ($cle) {
                        'properties' => ltrim("$chemin.$nom", '.'),
                        'items' => $chemin.'[]',
                        default => ltrim("$chemin.$cle", '.'),
                    };
                    self::visiter($racine, $sous, $ici, $hors || !\in_array($cle, ['properties', 'items', 'additionalProperties'], true), $f, $vues);
                }
            }
        }
    }

    /** `$noeud` complété par `$dessous` : `$noeud` l'emporte, options `x-navinum` fusionnées une à une. */
    private static function completer(array $noeud, array $dessous): array
    {
        $options = array_filter([$noeud['x-navinum'] ?? null, $dessous['x-navinum'] ?? null], \is_array(...));
        $noeud += $dessous;
        if ([] !== $options) {
            $secret = \in_array(true, array_column($options, 'secret'), true);
            $noeud['x-navinum'] = ($secret ? ['secret' => true] : []) + array_reduce($options, static fn (array $tout, array $o): array => $tout + $o, []);
        }

        return $noeud;
    }
}
