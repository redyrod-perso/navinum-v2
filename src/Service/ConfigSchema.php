<?php

namespace App\Service;

/**
 * Outils autour du JSON Schema de configuration d'un interactif (champ Interactif::variable).
 *
 * L'interactif décrit lui-même ses réglages : le schéma sert à la fois
 *  - à générer le formulaire générique de l'admin,
 *  - à fournir la configuration par défaut (mots-clés `default`),
 *  - à valider la configuration saisie pour un parcours.
 *
 * Sous-ensemble supporté (draft-07) : type, properties, required, items, enum,
 * minimum, maximum, minLength, maxLength, minItems, maxItems, default. Tout autre mot-clé est ignoré (voir
 * docs/projet/kit-developpeur.md, « Ce que Navinum valide » ; validation complète : #19).
 *
 * **Champs secrets (#98)** : un nœud marqué `"x-navinum": { "secret": true }` (ex. positions à trouver, solutions
 * attendues) n'est jamais envoyé au navigateur (`sansSecrets()`) ; l'interactif demande au serveur si une réponse est
 * juste (`App\Partie\Verification`). Un secret ne peut pas avoir de `default` non vide (le manifeste est public).
 */
final class ConfigSchema
{
    /** Le tableau ressemble-t-il à un JSON Schema (et non à un JSON de valeurs) ? */
    public static function isSchema(array $data): bool
    {
        return isset($data['$schema'])
            || (isset($data['type']) && \is_string($data['type']) && isset($data['properties']))
            || (isset($data['type']) && 'object' === $data['type']);
    }

    /**
     * Valeurs par défaut décrites par le schéma.
     * Un `default` explicite l'emporte ; sinon un objet est construit à partir des propriétés.
     */
    public static function defaults(array $schema): mixed
    {
        if (\array_key_exists('default', $schema)) {
            return $schema['default'];
        }
        if ('object' === ($schema['type'] ?? null) || isset($schema['properties'])) {
            $out = [];
            foreach ($schema['properties'] ?? [] as $name => $sub) {
                if (!\is_array($sub)) {
                    continue;
                }
                $value = self::defaults($sub);
                if (null !== $value) {
                    $out[$name] = $value;
                }
            }

            return $out;
        }

        return null;
    }

    /** Le nœud du schéma est-il un secret (`x-navinum.secret`) ? */
    public static function estSecret(array $schema): bool
    {
        return true === ($schema['x-navinum']['secret'] ?? false);
    }

    /**
     * La configuration sans ses champs secrets : ce qui peut être envoyé au navigateur (lancement, mode autonome,
     * mise à jour à chaud). Les objets perdent la clé secrète ; un secret à la racine donne null.
     */
    public static function sansSecrets(array $schema, mixed $valeur): mixed
    {
        if (self::estSecret($schema)) {
            return null;
        }
        if (\is_array($valeur) && array_is_list($valeur) && [] !== $valeur) {
            $items = \is_array($schema['items'] ?? null) ? $schema['items'] : [];

            return array_map(fn ($v) => self::sansSecrets($items, $v), $valeur);
        }
        if (\is_array($valeur) && \is_array($schema['properties'] ?? null)) {
            foreach ($schema['properties'] as $nom => $sous) {
                if (!\array_key_exists($nom, $valeur) || !\is_array($sous)) {
                    continue;
                }
                if (self::estSecret($sous)) {
                    unset($valeur[$nom]);
                } else {
                    $valeur[$nom] = self::sansSecrets($sous, $valeur[$nom]);
                }
            }
        }

        return $valeur;
    }

    /**
     * Le secret désigné par un pointeur JSON (`/scenes/0/zones`) : son schéma et sa valeur. Null si le chemin
     * n'existe pas ou ne mène pas à un nœud secret (on ne vérifie jamais autre chose qu'un secret déclaré).
     *
     * @return array{schema: array, valeur: mixed}|null
     */
    public static function secret(array $schema, mixed $config, string $pointeur): ?array
    {
        $noeud = self::noeud($schema, $config, $pointeur);

        return null !== $noeud && self::estSecret($noeud['schema']) ? $noeud : null;
    }

    /**
     * Schéma et valeur d'un nœud de la configuration désigné par un pointeur JSON (RFC 6901), ou null s'il n'existe pas.
     *
     * @return array{schema: array, valeur: mixed}|null
     */
    public static function noeud(array $schema, mixed $config, string $pointeur): ?array
    {
        if ('' === $pointeur || '/' !== $pointeur[0]) {
            return null;
        }
        foreach (\array_slice(explode('/', $pointeur), 1) as $segment) {
            $segment = str_replace(['~1', '~0'], ['/', '~'], $segment);
            if (!\is_array($config) || !\array_key_exists(array_is_list($config) && ctype_digit($segment) ? (int) $segment : $segment, $config)) {
                return null;
            }
            if (array_is_list($config)) {
                if (!ctype_digit($segment)) {
                    return null;
                }
                $config = $config[(int) $segment];
                $schema = \is_array($schema['items'] ?? null) ? $schema['items'] : [];
            } else {
                $config = $config[$segment];
                $schema = \is_array($schema['properties'][$segment] ?? null) ? $schema['properties'][$segment] : [];
            }
        }

        return ['schema' => $schema, 'valeur' => $config];
    }

    /**
     * Erreurs d'un JSON Schema de configuration (#226) : la même validation pour l'import d'un manifeste
     * (`configSchema`) et pour le champ « Configuration (JSON Schema) » de l'admin. Un objet JSON Schema (`isSchema`),
     * sans valeur par défaut sur un champ secret.
     *
     * @return list<string> messages d'erreur (vide si le schéma est accepté)
     */
    public static function erreursDuSchema(mixed $schema): array
    {
        if (!\is_array($schema) || array_is_list($schema) || !self::isSchema($schema)) {
            return ['La configuration doit être un JSON Schema (objet avec "type": "object").'];
        }

        return self::erreursSecrets($schema);
    }

    /**
     * Erreurs de déclaration des secrets : un secret avec un `default` non vide serait publié par le manifeste.
     *
     * @return list<string>
     */
    public static function erreursSecrets(array $schema, string $chemin = ''): array
    {
        $erreurs = [];
        if (self::estSecret($schema) && !empty($schema['default'])) {
            $erreurs[] = ('' === $chemin ? 'configuration' : $chemin).' : un champ secret ne peut pas avoir de valeur par défaut (le manifeste est public)';
        }
        foreach (\is_array($schema['properties'] ?? null) ? $schema['properties'] : [] as $nom => $sous) {
            if (\is_array($sous)) {
                array_push($erreurs, ...self::erreursSecrets($sous, '' === $chemin ? (string) $nom : "$chemin.$nom"));
            }
        }
        if (\is_array($schema['items'] ?? null)) {
            array_push($erreurs, ...self::erreursSecrets($schema['items'], "{$chemin}[]"));
        }

        return $erreurs;
    }

    /**
     * Fusion récursive : les objets sont fusionnés clé par clé, les listes et scalaires sont remplacés.
     */
    /**
     * Ce qui, dans `$valeur`, diffère de `$base` (inverse de `merge` : `merge($base, difference($base, $valeur))`
     * redonne `$valeur` pour les clés présentes). Objets comparés clé par clé, listes en entier. Sert à n'enregistrer
     * que les réglages modifiés (#97) : un changement du niveau du dessous (défauts, interactif) s'applique ensuite
     * aux clés non modifiées.
     */
    public static function difference(array $base, array $valeur): array
    {
        $ecarts = [];
        foreach ($valeur as $cle => $v) {
            if (!\array_key_exists($cle, $base)) {
                $ecarts[$cle] = $v;
            } elseif (\is_array($v) && !array_is_list($v) && [] !== $v && \is_array($base[$cle]) && !array_is_list($base[$cle])) {
                if ([] !== ($sous = self::difference($base[$cle], $v))) {
                    $ecarts[$cle] = $sous;
                }
            } elseif ($v !== $base[$cle]) {
                $ecarts[$cle] = $v;
            }
        }

        return $ecarts;
    }

    public static function merge(array $base, array $override): array
    {
        foreach ($override as $key => $value) {
            if (\is_array($value) && !array_is_list($value)
                && isset($base[$key]) && \is_array($base[$key]) && !array_is_list($base[$key])) {
                $base[$key] = self::merge($base[$key], $value);
            } else {
                $base[$key] = $value;
            }
        }

        return $base;
    }

    /**
     * Valide une donnée contre le schéma.
     *
     * @return list<string> messages d'erreur (vide si valide), préfixés par le chemin (ex. "niveaux[0].libelle")
     */
    public static function validate(array $schema, mixed $data, string $path = ''): array
    {
        return array_map(static fn (array $e): string => ('' === $e['chemin'] ? 'configuration' : $e['chemin']).' : '.match ($e['regle']) {
            'type' => "type attendu « {$e['valeur']} »",
            'enum' => 'valeur non autorisée',
            'minimum' => "doit être ≥ {$e['valeur']}",
            'maximum' => "doit être ≤ {$e['valeur']}",
            'minLength' => "au moins {$e['valeur']} caractère(s)",
            'maxLength' => "au plus {$e['valeur']} caractère(s)",
            'minItems' => "au moins {$e['valeur']} élément(s)",
            'maxItems' => "au plus {$e['valeur']} élément(s)",
            'required' => 'obligatoire',
        }, self::erreurs($schema, $data, $path, []));
    }

    /**
     * Les mêmes erreurs que validate(), écrites pour la personne qui remplit le formulaire de l'admin (#225) : le champ
     * est nommé par son `title` (à défaut, par sa clé), avec où il se trouve, sans chemin technique.
     * Ex. « Durée » (Étape 2 › Élément 3) : un nombre entier attendu.
     *
     * @return list<string>
     */
    public static function messages(array $schema, mixed $data): array
    {
        return array_map(static function (array $e): string {
            $titres = $e['titres'];
            $champ = array_pop($titres);
            $nom = null === $champ ? 'La configuration' : "« $champ »";
            $ou = [] === $titres ? '' : ' ('.implode(' › ', $titres).')';

            return $nom.$ou.' : '.match ($e['regle']) {
                'type' => implode(' ou ', array_map(static fn (string $t): string => self::TYPES_LISIBLES[$t] ?? $t, explode('|', (string) $e['valeur']))).' attendu',
                'enum' => 'valeur non autorisée',
                'minimum' => "doit valoir au moins {$e['valeur']}",
                'maximum' => "doit valoir au plus {$e['valeur']}",
                'minLength' => "au moins {$e['valeur']} caractère(s)",
                'maxLength' => "au plus {$e['valeur']} caractère(s)",
                'minItems' => "au moins {$e['valeur']} élément(s)",
                'maxItems' => "au plus {$e['valeur']} élément(s)",
                'required' => 'obligatoire',
            }.'.';
        }, self::erreurs($schema, $data, '', []));
    }

    /** Nom des types JSON pour la personne qui remplit le formulaire. */
    private const TYPES_LISIBLES = [
        'object' => 'un groupe de réglages', 'array' => 'une liste', 'string' => 'un texte', 'integer' => 'un nombre entier',
        'number' => 'un nombre', 'boolean' => 'oui ou non', 'null' => 'une valeur vide',
    ];

    /**
     * Champs du schéma sans `title` (#225) : l'admin n'aurait que leur nom technique à afficher. Chemins au format de
     * validate(), `[]` pour les éléments d'une liste (ex. `etapes[].elements[].duree`).
     *
     * @return list<string>
     */
    public static function champsSansTitre(array $schema, string $chemin = ''): array
    {
        $manquants = [];
        foreach (\is_array($schema['properties'] ?? null) ? $schema['properties'] : [] as $nom => $sous) {
            if (!\is_array($sous)) {
                continue;
            }
            $ici = '' === $chemin ? (string) $nom : "$chemin.$nom";
            if (!\is_string($sous['title'] ?? null) || '' === trim($sous['title'])) {
                $manquants[] = $ici;
            }
            array_push($manquants, ...self::champsSansTitre($sous, $ici));
        }
        if (\is_array($schema['items'] ?? null)) {
            array_push($manquants, ...self::champsSansTitre($schema['items'], "{$chemin}[]"));
        }

        return $manquants;
    }

    /**
     * Erreurs de validation, structurées : chemin technique, titres lisibles du champ (vide à la racine), règle
     * enfreinte et sa valeur.
     *
     * @param list<string> $titres titres des nœuds parents (déjà mis en forme)
     *
     * @return list<array{chemin: string, titres: list<string>, regle: string, valeur: mixed}>
     */
    private static function erreurs(array $schema, mixed $data, string $path, array $titres): array
    {
        $erreur = static fn (string $regle, mixed $valeur = null): array => ['chemin' => $path, 'titres' => $titres, 'regle' => $regle, 'valeur' => $valeur];

        if (isset($schema['type']) && !self::matchesType($schema['type'], $data)) {
            return [$erreur('type', \is_array($schema['type']) ? implode('|', $schema['type']) : $schema['type'])];
        }

        $errors = [];
        if (isset($schema['enum']) && \is_array($schema['enum']) && !\in_array($data, $schema['enum'], true)) {
            $errors[] = $erreur('enum');
        }

        if (\is_int($data) || \is_float($data)) {
            if (isset($schema['minimum']) && $data < $schema['minimum']) {
                $errors[] = $erreur('minimum', $schema['minimum']);
            }
            if (isset($schema['maximum']) && $data > $schema['maximum']) {
                $errors[] = $erreur('maximum', $schema['maximum']);
            }
        }

        if (\is_string($data)) {
            $len = mb_strlen($data);
            if (isset($schema['minLength']) && $len < $schema['minLength']) {
                $errors[] = $erreur('minLength', $schema['minLength']);
            }
            if (isset($schema['maxLength']) && $len > $schema['maxLength']) {
                $errors[] = $erreur('maxLength', $schema['maxLength']);
            }
        }

        if (\is_array($data) && array_is_list($data) && ($schema['type'] ?? null) === 'array') {
            $count = \count($data);
            if (isset($schema['minItems']) && $count < $schema['minItems']) {
                $errors[] = $erreur('minItems', $schema['minItems']);
            }
            if (isset($schema['maxItems']) && $count > $schema['maxItems']) {
                $errors[] = $erreur('maxItems', $schema['maxItems']);
            }
            if (isset($schema['items']) && \is_array($schema['items'])) {
                // Un élément : « Scène 3 » (titre des éléments), sinon « Scènes n° 3 » (titre de la liste) à sa place
                $liste = $titres;
                $titreListe = array_pop($liste) ?? 'Élément';
                foreach ($data as $i => $item) {
                    $titreItem = self::titre($schema['items']);
                    $segment = null !== $titreItem ? $titreItem.' '.($i + 1) : $titreListe.' n° '.($i + 1);
                    $errors = [...$errors, ...self::erreurs($schema['items'], $item, "{$path}[{$i}]", [...$liste, $segment])];
                }
            }
        }

        if (\is_array($data) && (!array_is_list($data) || [] === $data) && isset($schema['properties'])) {
            foreach ($schema['required'] ?? [] as $required) {
                if (!\array_key_exists($required, $data)) {
                    $sous = \is_array($schema['properties'][$required] ?? null) ? $schema['properties'][$required] : [];
                    $errors[] = ['chemin' => ('' === $path ? '' : "$path.").$required, 'titres' => [...$titres, self::titre($sous) ?? (string) $required],
                        'regle' => 'required', 'valeur' => null];
                }
            }
            foreach ($schema['properties'] as $name => $sub) {
                if (\array_key_exists($name, $data) && \is_array($sub)) {
                    $errors = [...$errors, ...self::erreurs($sub, $data[$name], '' === $path ? (string) $name : "$path.$name", [...$titres, self::titre($sub) ?? (string) $name])];
                }
            }
        }

        return $errors;
    }

    /** `title` d'un nœud du schéma, ou null. */
    private static function titre(array $schema): ?string
    {
        return \is_string($schema['title'] ?? null) && '' !== trim($schema['title']) ? trim($schema['title']) : null;
    }

    private static function matchesType(string|array $type, mixed $data): bool
    {
        foreach ((array) $type as $t) {
            $ok = match ($t) {
                'object' => \is_array($data) && (!array_is_list($data) || [] === $data),
                'array' => \is_array($data) && array_is_list($data),
                'string' => \is_string($data),
                'integer' => \is_int($data),
                'number' => \is_int($data) || \is_float($data),
                'boolean' => \is_bool($data),
                'null' => null === $data,
                default => true,
            };
            if ($ok) {
                return true;
            }
        }

        return false;
    }
}
