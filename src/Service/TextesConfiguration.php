<?php

namespace App\Service;

/**
 * Champs `"format": "navinum-texte"` (#578) d'une configuration d'interactif, trouvés d'après son JSON Schema.
 *
 * Nettoyés à chaque écriture, quel que soit le chemin (admin, import d'un manifeste, jeu de données, API) : les entités
 * passent par `nettoyer()` et `nettoyerDefauts()` dans leurs setters. Un champ n'est accepté que là où le parcours commun
 * le trouve ({@see ParcoursSchema}) : ailleurs (`oneOf`…), il échapperait au nettoyage, donc `erreursDuSchema()` refuse
 * le schéma.
 *
 * Mots variables : `"x-navinum": { "variables": { "personnage": "Nom du personnage" } }` sur le champ ; le jeu remplace
 * `{personnage}` par du texte brut à l'affichage (librairie, `api.texte`).
 */
final class TextesConfiguration
{
    public const VARIABLES_MAX = 20;

    public static function estTexte(array $noeud): bool
    {
        return TexteMisEnForme::FORMAT === ($noeud['format'] ?? null);
    }

    /** Le schéma a-t-il au moins un texte mis en forme, où que ce soit ? (l'admin charge alors l'éditeur, #580) */
    public static function present(array $schema): bool
    {
        if (self::estTexte($schema)) {
            return true;
        }
        foreach ($schema as $valeur) {
            if (\is_array($valeur) && self::present($valeur)) {
                return true;
            }
        }

        return false;
    }

    /** @return array<string, string>|null mots variables déclarés par le champ : nom → libellé pour le musée */
    public static function variables(array $noeud): ?array
    {
        $variables = $noeud['x-navinum']['variables'] ?? null;

        return \is_array($variables) ? $variables : null;
    }

    /**
     * Applique `$f` à chaque texte mis en forme de la valeur ; le reste est inchangé.
     *
     * @param array                                         $racine   schéma complet (résolution des `$ref`)
     * @param array                                         $schema   schéma de la valeur
     * @param callable(string, array, list<string>): string $f        texte, nœud du schéma, chemin
     * @param list<string>                                  $segments
     */
    public static function parcourir(array $racine, array $schema, mixed $valeur, callable $f, array $segments = []): mixed
    {
        $schema = ParcoursSchema::resoudre($racine, $schema);
        if (\is_string($valeur)) {
            return self::estTexte($schema) ? $f($valeur, $schema, $segments) : $valeur;
        }
        foreach (\is_array($valeur) ? ParcoursSchema::enfants($racine, $schema, $valeur) : [] as $cle => $sous) {
            $valeur[$cle] = self::parcourir($racine, $sous, $valeur[$cle], $f, [...$segments, (string) $cle]);
        }

        return $valeur;
    }

    /** La configuration, ses textes mis en forme nettoyés. */
    public static function nettoyer(array $schema, array $config): array
    {
        return self::parcourir($schema, $schema, $config, TexteMisEnForme::nettoyer(...));
    }

    /** Le schéma, les textes mis en forme de ses valeurs par défaut nettoyés. */
    public static function nettoyerDefauts(array $schema): array
    {
        return self::surDefauts($schema, $schema, TexteMisEnForme::nettoyer(...));
    }

    /**
     * Identifiants des images citées par les textes d'une configuration.
     *
     * @return list<string>
     */
    public static function medias(array $schema, array $config): array
    {
        $ids = [];
        self::parcourir($schema, $schema, $config, static function (string $texte) use (&$ids): string {
            array_push($ids, ...TexteMisEnForme::medias($texte));

            return $texte;
        });

        return array_values(array_unique($ids));
    }

    /**
     * Identifiants des images citées par les valeurs par défaut d'un schéma.
     *
     * @return list<string>
     */
    public static function mediasDesDefauts(array $schema): array
    {
        $ids = [];
        self::surDefauts($schema, $schema, static function (string $texte) use (&$ids): string {
            array_push($ids, ...TexteMisEnForme::medias($texte));

            return $texte;
        });

        return array_values(array_unique($ids));
    }

    /**
     * Erreurs de déclaration des champs `navinum-texte` d'un schéma, avec leur chemin (`ecrans[].texte`).
     *
     * @return list<string>
     */
    public static function erreursDuSchema(array $schema): array
    {
        $erreurs = [];
        ParcoursSchema::declarations($schema, static function (array $noeud, string $chemin, bool $horsPortee, array $ecrit) use (&$erreurs): null {
            array_push($erreurs, ...self::erreursDuChamp($noeud, '' === $chemin ? 'configuration' : $chemin, $horsPortee, $ecrit));

            return null;
        });
        if ([] === $erreurs) {
            self::surDefauts($schema, $schema, static function (string $texte, array $noeud) use (&$erreurs): string {
                foreach (TexteMisEnForme::erreurs($texte, self::variables($noeud)) as $e) {
                    $titre = \is_string($noeud['title'] ?? null) ? $noeud['title'] : TexteMisEnForme::FORMAT;
                    $erreurs[] = \sprintf('valeur par défaut de « %s » : %s', $titre, ConfigSchema::regleLisible($e['regle'], $e['valeur']));
                }

                return $texte;
            });
        }

        return array_values(array_unique($erreurs));
    }

    /**
     * @param array $ecrit nœud tel qu'écrit, avant de suivre sa `$ref`
     *
     * @return list<string>
     */
    private static function erreursDuChamp(array $noeud, string $ici, bool $horsPortee, array $ecrit): array
    {
        $erreurs = [];
        if (isset($ecrit['$ref']) && self::estTexte($ecrit)) {
            $erreurs[] = "$ici : « format » est ignoré à côté de « \$ref », à placer dans la définition";
        }
        if (self::estTexte($noeud)) {
            if ($horsPortee) {
                $erreurs[] = "$ici : un champ « ".TexteMisEnForme::FORMAT.' » se déclare dans « properties » ou « items », pas dans une règle (oneOf, anyOf, allOf, if…)';
            }
            if ('string' !== ($noeud['type'] ?? null)) {
                $erreurs[] = "$ici : un champ « ".TexteMisEnForme::FORMAT.' » doit être de type « string »';
            }
            if (\array_key_exists('variables', \is_array($noeud['x-navinum'] ?? null) ? $noeud['x-navinum'] : []) && !self::variablesValides($noeud['x-navinum']['variables'])) {
                $erreurs[] = \sprintf('%s : « x-navinum.variables » est un objet { "nom": "libellé" }, %d mots au plus (nom : une lettre, puis lettres, chiffres ou _, 40 caractères au plus)', $ici, self::VARIABLES_MAX);
            }
        }

        return $erreurs;
    }

    private static function variablesValides(mixed $variables): bool
    {
        if (!\is_array($variables) || [] === $variables || \count($variables) > self::VARIABLES_MAX) {
            return false;
        }
        foreach ($variables as $nom => $libelle) {
            if (1 !== preg_match('/^[A-Za-z][A-Za-z0-9_]{0,39}$/D', (string) $nom) || !\is_string($libelle) || '' === trim($libelle)) {
                return false;
            }
        }

        return true;
    }

    /** Applique `$f` aux textes de chaque `default`, à tous les niveaux du schéma (définitions comprises). */
    private static function surDefauts(array $racine, array $noeud, callable $f): array
    {
        foreach ($noeud as $cle => $valeur) {
            if ('default' === $cle) {
                $noeud[$cle] = self::parcourir($racine, $noeud, $valeur, $f);
            } elseif (\in_array($cle, ['properties', 'definitions', '$defs'], true) && \is_array($valeur)) {
                $noeud[$cle] = array_map(static fn (mixed $sous): mixed => \is_array($sous) ? self::surDefauts($racine, $sous, $f) : $sous, $valeur);
            } elseif (\in_array($cle, ['items', 'additionalProperties'], true) && \is_array($valeur)) {
                $noeud[$cle] = array_is_list($valeur)
                    ? array_map(static fn (mixed $sous): mixed => \is_array($sous) ? self::surDefauts($racine, $sous, $f) : $sous, $valeur)
                    : self::surDefauts($racine, $valeur, $f);
            }
        }

        return $noeud;
    }
}
