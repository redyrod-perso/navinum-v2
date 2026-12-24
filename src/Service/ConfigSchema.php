<?php

namespace App\Service;

use App\Gamification\Decouvertes;
use App\Partie\Bots;
use App\Partie\Difficultes;
use App\Portail\Scenes;
use JsonSchema\Constraints\Constraint;
use JsonSchema\Constraints\Factory;
use JsonSchema\DraftIdentifiers;
use JsonSchema\SchemaStorage;
use JsonSchema\Uri\Retrievers\PredefinedArray;
use JsonSchema\Uri\UriResolver;
use JsonSchema\Uri\UriRetriever;
use JsonSchema\Validator;

/**
 * Outils autour du JSON Schema de configuration d'un interactif (champ Interactif::variable).
 *
 * L'interactif décrit lui-même ses réglages : le schéma sert à la fois
 *  - à générer le formulaire générique de l'admin,
 *  - à fournir la configuration par défaut (mots-clés `default`),
 *  - à valider la configuration saisie pour un parcours.
 *
 * Validation complète (#19) par `justinrainbow/json-schema`, en draft-07 par défaut (ou le `$schema` déclaré, draft-04
 * à draft-07) : `oneOf`, `anyOf`, `allOf`, `not`, `pattern`, `const`, `$ref` internes (`#/definitions/…`),
 * `additionalProperties`… Les messages restent en français (une traduction par mot-clé, un message générique sinon).
 * Les `$ref` externes sont refusées (aucune requête réseau) ; `format` n'est pas vérifié (`textarea`,
 * `navinum-media` : indications pour le formulaire), sauf `navinum-texte` (#578, {@see TextesConfiguration}) : longueurs
 * et `pattern` portent sur le texte sans ses balises. Voir docs/projet/kit-developpeur.md, « Ce que Navinum valide ».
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
     * sans valeur par défaut sur un champ secret, avec des déclarations `x-navinum` valides (bot #332, niveaux de
     * difficulté #570, découvertes #587, scène du portail #597, onglets, éditeur, ressources).
     *
     * @return list<string> messages d'erreur (vide si le schéma est accepté)
     */
    public static function erreursDuSchema(mixed $schema): array
    {
        if (!\is_array($schema) || array_is_list($schema) || !self::isSchema($schema)) {
            return ['La configuration doit être un JSON Schema (objet avec "type": "object").'];
        }
        // Un schéma que la librairie ne peut pas appliquer (#19) : `$ref` introuvable ou externe (vérifiées toutes ici :
        // la librairie ne les suit qu'au passage d'une valeur), version de JSON Schema inconnue
        $inapplicable = !self::referencesValides($schema, $schema);
        foreach ($inapplicable ? [] : self::erreurs($schema, self::defaults($schema), '') as $e) {
            $inapplicable = $inapplicable || 'schema' === $e['regle'];
        }
        if ($inapplicable) {
            return ['Le JSON Schema ne peut pas être appliqué : références « $ref » internes seulement (« #/definitions/… »), et drafts 4 à 7 de JSON Schema.'];
        }

        // Déclaration d'un bot (#332, `x-navinum.bot`) : mode disponible, libellés et niveaux
        // Niveaux de difficulté (#570, `x-navinum.difficultes`) : niveaux, défaut, champs réservés
        // Découvertes (#587, `x-navinum.decouvertes`) : événements, champ et identifiants permis
        // Scène du portail (#597, `x-navinum.scene`) : format ; les fichiers sont vérifiés à l'import du manifeste
        // Onglets du formulaire de l'admin (#410, `x-navinum.ui.onglets`), éditeur dédié (#411, `x-navinum.editeur`)
        // Textes mis en forme (#578, `navinum-texte`) : seulement là où le serveur les nettoie
        return [...self::erreursSecrets($schema), ...Bots::erreurs($schema), ...Difficultes::erreurs($schema), ...Decouvertes::erreurs($schema), ...Scenes::erreursDuSchema($schema), ...OngletsConfiguration::erreurs($schema), ...EditeurInteractif::erreurs($schema), ...RessourcesLourdes::erreurs($schema), ...TextesConfiguration::erreursDuSchema($schema)];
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
            'minimum' => "doit être ≥ {$e['valeur']}",
            'maximum' => "doit être ≤ {$e['valeur']}",
            'exclusiveMinimum' => "doit être > {$e['valeur']}",
            'exclusiveMaximum' => "doit être < {$e['valeur']}",
            'pattern' => "format attendu « {$e['valeur']} »",
            'const' => 'doit valoir '.json_encode($e['valeur'], \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES),
            'schema' => 'schéma invalide (référence introuvable ou externe, ou version de JSON Schema non prise en charge)',
            default => self::regleLisible($e['regle'], $e['valeur']),
        }, self::erreurs($schema, $data, $path));
    }

    /**
     * Champs d'une configuration que le schéma ne déclare pas (#483), même quand le schéma ne les interdit pas
     * (`additionalProperties` absent) : un champ inconnu vient le plus souvent d'une faute de frappe ou d'un schéma
     * plus ancien que la configuration. Seuls les objets qui listent leurs `properties` sont contrôlés ; un objet
     * libre (`additionalProperties`, `patternProperties`, combinaisons `allOf`/`anyOf`/`oneOf`…) est accepté tel quel.
     *
     * @return list<string> chemins des champs inconnus (ex. "niveaux[0].couleur")
     */
    public static function champsInconnus(array $schema, mixed $config): array
    {
        $inconnus = [];
        self::trier($schema, $schema, $config, [], $inconnus);

        return array_map(static fn (array $segments): string => self::cheminTechnique('', $segments), $inconnus);
    }

    /**
     * Les champs de champsInconnus() pour la personne qui remplit le formulaire de l'admin (#567) : nommés comme dans
     * messages(), ex. « couleur » (Étape 2 › Élément 3), avec le champ de premier niveau qui les contient.
     *
     * @return list<array{champ: string, libelle: string, message: string}>
     */
    public static function champsInconnusLisibles(array $schema, mixed $config): array
    {
        $inconnus = [];
        self::trier($schema, $schema, $config, [], $inconnus);

        return array_map(static function (array $segments) use ($schema): array {
            $titres = self::titresDuChemin($schema, $segments);

            return ['champ' => $segments[0], 'libelle' => self::libelle($titres), 'message' => self::message(['titres' => $titres, 'regle' => 'additionalProperties', 'valeur' => null])];
        }, $inconnus);
    }

    /** La configuration sans les champs de champsInconnus() (ex. réglages retirés du schéma depuis, #567). */
    public static function sansChampsInconnus(array $schema, mixed $config): mixed
    {
        $inconnus = [];

        return self::trier($schema, $schema, $config, [], $inconnus);
    }

    /** Le schéma laisse-t-il libres les champs d'un objet (pas de `properties`, ou des règles qui en admettent d'autres) ? */
    public static function champsLibres(array $schema): bool
    {
        foreach (['additionalProperties', 'patternProperties', 'allOf', 'anyOf', 'oneOf', 'if', 'dependencies', 'dependentSchemas', 'unevaluatedProperties'] as $libre) {
            if (\array_key_exists($libre, $schema) && !('additionalProperties' === $libre && false === $schema[$libre])) {
                return true;
            }
        }

        return !\is_array($schema['properties'] ?? null);
    }

    /**
     * Parcours commun de champsInconnus() et sansChampsInconnus() : rend la valeur sans ses champs inconnus, dont les
     * chemins (en segments) s'ajoutent à `$inconnus`.
     *
     * @param list<string>       $segments
     * @param list<list<string>> $inconnus
     */
    private static function trier(array $racine, array $schema, mixed $config, array $segments, array &$inconnus): mixed
    {
        $schema = self::resoudre($racine, $schema);
        if (!\is_array($config) || [] === $config) {
            return $config;
        }
        if (array_is_list($config)) {
            if (\is_array($schema['items'] ?? null) && !array_is_list($schema['items'])) {
                foreach ($config as $i => $valeur) {
                    $config[$i] = self::trier($racine, $schema['items'], $valeur, [...$segments, (string) $i], $inconnus);
                }
            }

            return $config;
        }
        if (self::champsLibres($schema)) {
            return $config;
        }
        foreach ($config as $cle => $valeur) {
            $ici = [...$segments, (string) $cle];
            if (!\array_key_exists($cle, $schema['properties'])) {
                $inconnus[] = $ici;
                unset($config[$cle]);
            } elseif (\is_array($schema['properties'][$cle])) {
                $config[$cle] = self::trier($racine, $schema['properties'][$cle], $valeur, $ici, $inconnus);
            }
        }

        return $config;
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
        return array_column(self::messagesParChamp($schema, $data), 'message');
    }

    /**
     * Les messages de messages(), chacun avec le champ de premier niveau en cause (null : la configuration entière),
     * pour les ranger par onglet dans l'admin (#410).
     *
     * @return list<array{champ: ?string, message: string}>
     */
    public static function messagesParChamp(array $schema, mixed $data): array
    {
        return array_map(static fn (array $e): array => ['champ' => $e['champ'], 'message' => self::message($e)], self::erreurs($schema, $data, ''));
    }

    /** Titre d'un champ de premier niveau (son `title`, sinon sa clé). */
    public static function titreDuChamp(array $schema, string $champ): string
    {
        return self::titresDuChemin($schema, [$champ])[0] ?? $champ;
    }

    /** @param array{titres: list<string>, regle: string, valeur: mixed} $e */
    private static function message(array $e): string
    {
        return self::libelle($e['titres']).' : '.match ($e['regle']) {
            'type' => implode(' ou ', array_map(static fn (string $t): string => self::TYPES_LISIBLES[$t] ?? $t, explode('|', (string) $e['valeur']))).' attendu',
            'minimum' => "doit valoir au moins {$e['valeur']}",
            'maximum' => "doit valoir au plus {$e['valeur']}",
            'exclusiveMinimum' => "doit valoir plus de {$e['valeur']}",
            'exclusiveMaximum' => "doit valoir moins de {$e['valeur']}",
            'pattern' => 'ne respecte pas le format attendu',
            'const' => 'valeur non autorisée',
            'schema' => 'le schéma de configuration ne peut pas être appliqué (référence introuvable ou externe, ou version de JSON Schema non prise en charge)',
            default => self::regleLisible($e['regle'], $e['valeur']),
        }.'.';
    }

    /**
     * Un champ nommé d'après les titres de son chemin : « Durée » (Étape 2 › Élément 3).
     *
     * @param list<string> $titres
     */
    private static function libelle(array $titres): string
    {
        $champ = array_pop($titres);

        return (null === $champ ? 'La configuration' : "« $champ »").([] === $titres ? '' : ' ('.implode(' › ', $titres).')');
    }

    /** Message d'une règle, commun aux deux écritures (validate() et messages()) ; générique pour une règle non traduite. */
    public static function regleLisible(string $regle, mixed $valeur): string
    {
        $v = \is_scalar($valeur) ? (string) $valeur : '';

        return match ($regle) {
            'enum' => 'valeur non autorisée',
            'required' => 'obligatoire',
            'minLength' => "au moins $v caractère(s)",
            'maxLength' => "au plus $v caractère(s)",
            'minItems' => "au moins $v élément(s)",
            'maxItems' => "au plus $v élément(s)",
            'minProperties' => "au moins $v réglage(s)",
            'maxProperties' => "au plus $v réglage(s)",
            'multipleOf' => "doit être un multiple de $v",
            'uniqueItems' => 'les éléments doivent être tous différents',
            'oneOf' => 'doit correspondre à une seule des formes permises',
            'anyOf' => 'ne correspond à aucune des formes permises',
            'allOf' => 'ne respecte pas toutes les règles du champ',
            'not' => 'valeur interdite',
            'additionalProperties' => 'réglage inconnu',
            'additionalItems' => 'trop d’éléments',
            'contains' => 'aucun élément ne convient',
            'propertyNames' => 'nom de réglage non autorisé',
            'dependencies' => 'dépend d’un autre réglage, absent',
            'false' => 'aucune valeur n’est permise',
            'texteTaille' => "texte trop long avec sa mise en forme (au plus $v octets)",
            'texteAlternatif' => 'une image n’a pas de texte alternatif (ce qu’elle montre)',
            'texteVariable' => "mot variable inconnu « {{$v}} »",
            default => "valeur non conforme (règle « $regle »)",
        };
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
     * enfreinte et sa valeur. La validation elle-même est celle de `justinrainbow/json-schema` (#19).
     *
     * @return list<array{chemin: string, champ: ?string, titres: list<string>, regle: string, valeur: mixed}>
     */
    private static function erreurs(array $schema, mixed $data, string $prefixe): array
    {
        // Aucune référence externe n'est chargée : seules les `$ref` internes au schéma (« #/… ») se résolvent
        $recuperateur = new UriRetriever();
        $recuperateur->setUriRetriever(new PredefinedArray([]));
        $usine = new Factory(new SchemaStorage($recuperateur, new UriResolver()), $recuperateur);
        $usine->setDefaultDialect(DraftIdentifiers::DRAFT_7);
        $validateur = new Validator($usine);
        $donnee = self::versJson($schema, $schema, $data);
        try {
            $validateur->validate($donnee, self::schemaVersJson($schema), Constraint::CHECK_MODE_STRICT | Constraint::CHECK_MODE_DISABLE_FORMAT);
        } catch (\Throwable) {
            return [['chemin' => $prefixe, 'titres' => [], 'regle' => 'schema', 'valeur' => null]];
        }

        $brutes = array_map(static fn (array $e): array => [
            'pointeur' => (string) $e['pointer'],
            'regle' => self::REGLES[$e['constraint']['name']] ?? (string) $e['constraint']['name'],
            'params' => (array) ($e['constraint']['params'] ?? []),
        ], $validateur->getErrors());

        // oneOf / anyOf : une seule erreur pour le champ, pas celles de chacune des formes essayées
        $alternatives = array_column(array_filter($brutes, static fn (array $e): bool => \in_array($e['regle'], ['oneOf', 'anyOf'], true)), 'pointeur');
        $brutes = array_filter($brutes, static function (array $e) use ($alternatives): bool {
            foreach ($alternatives as $p) {
                if (!\in_array($e['regle'], ['oneOf', 'anyOf'], true) && ($e['pointeur'] === $p || str_starts_with($e['pointeur'], $p.'/'))) {
                    return false;
                }
            }

            return true;
        });

        $erreurs = [];
        foreach ($brutes as $e) {
            $segments = '' === $e['pointeur'] ? [] : array_map(
                static fn (string $s): string => str_replace(['~1', '~0'], ['/', '~'], rawurldecode($s)),
                explode('/', ltrim($e['pointeur'], '/')),
            );
            $erreurs[] = [
                'chemin' => self::cheminTechnique($prefixe, $segments),
                'champ' => 'required' === $e['regle'] && [] === $segments ? (\is_string($e['params']['property'] ?? null) ? $e['params']['property'] : null) : ($segments[0] ?? null),
                'titres' => self::titresDuChemin($schema, $segments),
                'regle' => $e['regle'],
                'valeur' => match ($e['regle']) {
                    'type' => implode('|', array_map(static fn (string $t): string => preg_replace('/^an? /', '', trim($t)) ?? $t, explode(',', (string) ($e['params']['expected'] ?? '')))),
                    'multipleOf' => $e['params']['divisor'] ?? $e['params']['multipleOf'] ?? null,
                    default => $e['params'][$e['regle']] ?? null,
                },
            ];
        }

        // Textes mis en forme (#578) : image sans texte alternatif, mot variable inconnu, taille
        TextesConfiguration::parcourir($schema, $schema, $data, static function (string $texte, array $noeud, array $segments) use (&$erreurs, $schema, $prefixe): string {
            foreach (TexteMisEnForme::erreurs($texte, TextesConfiguration::variables($noeud)) as $e) {
                $erreurs[] = [
                    'chemin' => self::cheminTechnique($prefixe, $segments),
                    'champ' => $segments[0] ?? null,
                    'titres' => self::titresDuChemin($schema, $segments),
                ] + $e;
            }

            return $texte;
        });

        return array_values(array_unique($erreurs, \SORT_REGULAR));
    }

    /** Noms des contraintes de la librairie qui diffèrent des mots-clés JSON Schema. */
    private const REGLES = ['additionalProp' => 'additionalProperties', 'divisibleBy' => 'multipleOf', 'missingMinimum' => 'schema', 'missingMaximum' => 'schema'];

    /** Chemin technique (`liste[0].champ`) d'après les segments du pointeur, préfixé par `$prefixe`. */
    private static function cheminTechnique(string $prefixe, array $segments): string
    {
        $chemin = $prefixe;
        foreach ($segments as $s) {
            $chemin .= ctype_digit($s) ? "[$s]" : ('' === $chemin ? $s : ".$s");
        }

        return $chemin;
    }

    /**
     * Titres lisibles du champ désigné par les segments : le `title` de chaque nœud, sinon sa clé ; un élément de liste
     * est « Scène 3 » (titre des éléments), sinon « Scènes n° 3 » à la place du titre de la liste (#225).
     *
     * @return list<string>
     */
    private static function titresDuChemin(array $racine, array $segments): array
    {
        $titres = [];
        $noeud = self::resoudre($racine, $racine);
        foreach ($segments as $s) {
            $items = \is_array($noeud['items'] ?? null) ? $noeud['items'] : null;
            if (null !== $items && ctype_digit($s)) {
                $items = self::resoudre($racine, array_is_list($items) ? (\is_array($items[(int) $s] ?? null) ? $items[(int) $s] : []) : $items);
                $titreListe = array_pop($titres) ?? 'Élément';
                $titre = self::titre($items);
                $titres[] = null !== $titre ? $titre.' '.((int) $s + 1) : $titreListe.' n° '.((int) $s + 1);
                $noeud = $items;
                continue;
            }
            $sous = \is_array($noeud['properties'][$s] ?? null) ? self::resoudre($racine, $noeud['properties'][$s]) : [];
            $titres[] = self::titre($sous) ?? $s;
            $noeud = $sous;
        }

        return $titres;
    }

    /** Toutes les `$ref` du schéma sont-elles internes (« #… ») et mènent-elles à un nœud qui existe ? */
    private static function referencesValides(array $racine, mixed $noeud): bool
    {
        if (!\is_array($noeud)) {
            return true;
        }
        if (\array_key_exists('$ref', $noeud)) {
            $ref = $noeud['$ref'];
            if (!\is_string($ref) || !str_starts_with($ref, '#')) {
                return false;
            }
            $cible = $racine;
            foreach (array_filter(explode('/', substr($ref, 1)), static fn (string $s): bool => '' !== $s) as $s) {
                $s = str_replace(['~1', '~0'], ['/', '~'], rawurldecode($s));
                if (!\is_array($cible) || !\array_key_exists($s, $cible)) {
                    return false;
                }
                $cible = $cible[$s];
            }
        }
        foreach ($noeud as $cle => $valeur) {
            if (!\in_array($cle, ['default', 'enum', 'const', 'examples', 'x-navinum'], true) && !self::referencesValides($racine, $valeur)) {
                return false;
            }
        }

        return true;
    }

    /** Suit les `$ref` internes (« #/definitions/… ») d'un nœud ; le nœud tel quel sinon. */
    public static function resoudre(array $racine, array $noeud): array
    {
        for ($i = 0; $i < 10 && \is_string($noeud['$ref'] ?? null) && str_starts_with($noeud['$ref'], '#'); ++$i) {
            $cible = $racine;
            foreach (array_filter(explode('/', substr($noeud['$ref'], 1)), static fn (string $s): bool => '' !== $s) as $s) {
                $s = str_replace(['~1', '~0'], ['/', '~'], rawurldecode($s));
                if (!\is_array($cible[$s] ?? null)) {
                    return [];
                }
                $cible = $cible[$s];
            }
            $noeud = $cible;
        }

        return $noeud;
    }

    /** Mots-clés dont la valeur est un schéma, une liste de schémas, ou un objet de schémas. */
    private const SCHEMA_UN = ['items', 'additionalProperties', 'additionalItems', 'not', 'if', 'then', 'else', 'contains', 'propertyNames'];
    private const SCHEMA_LISTE = ['allOf', 'anyOf', 'oneOf'];
    private const SCHEMA_OBJET = ['properties', 'definitions', '$defs', 'patternProperties', 'dependencies'];

    /**
     * Le schéma (tableau PHP) en objets JSON pour la librairie : un schéma vide `[]` est un objet `{}` (tout est
     * accepté), une liste reste une liste.
     */
    private static function schemaVersJson(mixed $noeud): mixed
    {
        if (!\is_array($noeud)) {
            return $noeud;
        }
        $objet = new \stdClass();
        foreach ($noeud as $cle => $valeur) {
            $objet->{$cle} = match (true) {
                \in_array($cle, self::SCHEMA_UN, true) => \is_array($valeur) && array_is_list($valeur) && [] !== $valeur ? array_map(self::schemaVersJson(...), $valeur) : self::schemaVersJson($valeur),
                \in_array($cle, self::SCHEMA_LISTE, true) => \is_array($valeur) ? array_map(self::schemaVersJson(...), array_values($valeur)) : $valeur,
                \in_array($cle, self::SCHEMA_OBJET, true) && \is_array($valeur) => (object) array_map(
                    static fn (mixed $v): mixed => \is_array($v) && array_is_list($v) && [] !== $v ? $v : self::schemaVersJson($v), $valeur),
                default => self::valeurVersJson($valeur),
            };
        }

        return $objet;
    }

    /** Une valeur quelconque (enum, const, default…) en JSON : tableau associatif → objet, liste → liste. */
    private static function valeurVersJson(mixed $valeur): mixed
    {
        if (!\is_array($valeur)) {
            return $valeur;
        }

        return array_is_list($valeur) ? array_map(self::valeurVersJson(...), $valeur) : (object) array_map(self::valeurVersJson(...), $valeur);
    }

    /**
     * La donnée (tableau PHP) en JSON, guidée par le schéma pour le seul cas ambigu : `[]` est un objet vide là où le
     * schéma attend un objet, une liste vide ailleurs. Un texte mis en forme (#578) est validé sans ses balises.
     */
    private static function versJson(array $racine, mixed $schema, mixed $data): mixed
    {
        if (\is_string($data)) {
            return \is_array($schema) && TextesConfiguration::estTexte(self::resoudre($racine, $schema)) ? TexteMisEnForme::brut($data) : $data;
        }
        if (!\is_array($data)) {
            return $data;
        }
        $schema = \is_array($schema) ? self::resoudre($racine, $schema) : [];
        if ([] === $data) {
            $types = (array) ($schema['type'] ?? []);

            return \in_array('object', $types, true) && !\in_array('array', $types, true) ? new \stdClass() : [];
        }
        if (array_is_list($data)) {
            $items = $schema['items'] ?? null;

            return array_map(static fn (mixed $v, int $i): mixed => self::versJson($racine, \is_array($items) && array_is_list($items) ? ($items[$i] ?? null) : $items, $v), $data, array_keys($data));
        }
        $objet = new \stdClass();
        foreach ($data as $cle => $valeur) {
            $sous = $schema['properties'][$cle] ?? (\is_array($schema['additionalProperties'] ?? null) ? $schema['additionalProperties'] : null);
            $objet->{(string) $cle} = self::versJson($racine, $sous, $valeur);
        }

        return $objet;
    }

    /** `title` d'un nœud du schéma, ou null. */
    private static function titre(array $schema): ?string
    {
        return \is_string($schema['title'] ?? null) && '' !== trim($schema['title']) ? trim($schema['title']) : null;
    }
}
