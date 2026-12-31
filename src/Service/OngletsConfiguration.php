<?php

namespace App\Service;

use App\Partie\Bots;
use App\Partie\Difficultes;
use App\Partie\Places;

/**
 * Onglets du formulaire de configuration de l'admin (#410), communs à tous les interactifs.
 *
 * - **Général** : réglages lus par le socle, construits par Navinum d'après les déclarations `x-navinum` du schéma
 *   (`joueurs` → `joueursMax`, `bot` → son champ, `difficultes` → ses deux champs, #570, `vocal` → `vocal`), plus
 *   `modeBorne` et `bandeau` pour tous les jeux. Un jeu qui déclare encore l'un de ces champs garde sa déclaration
 *   (ses bornes l'emportent). `modeBorne` ne se règle pas dans une étape ({@see ModeBorne::schemaDEtape()}).
 * - **Onglets du jeu** : `x-navinum.ui.onglets` (`[{ "id", "titre", "champs": [...] }]`), des champs de premier
 *   niveau entiers ; sans déclaration, un seul onglet « Jeu ».
 * - **Configuration complète** : le JSON entier (géré par la page, pas d'entrée ici).
 *
 * Les clés restent au même niveau de la configuration : les onglets ne changent ni le stockage, ni ce que lit le jeu.
 * Le serveur valide toujours la configuration entière (`schemaComplet()`). Classe sans état (mode worker).
 */
final class OngletsConfiguration
{
    public const GENERAL = 'general';
    public const JEU = 'jeu';

    /** Identifiants d'onglets pris par la page (Général, éditeur du jeu #411, configuration complète). */
    public const ONGLETS_RESERVES = [self::GENERAL, 'editeur', 'complet'];

    /** Valeur affichée à la place d'un secret dans le JSON d'un onglet ; laissée telle quelle, le secret est gardé. */
    public const MASQUE = '•••';

    private const AIDE_BORNE = 'Le joueur saisit son pseudo sur place, il est déconnecté à la fin de chaque partie et rien n’est conservé sur l’appareil. Ce réglage ne sert que si l’interactif est ouvert seul, hors d’une exposition : dans une exposition, c’est son mode de visite qui décide (sur place : toujours, en ligne : jamais).';

    /**
     * Règles de la racine du schéma qui lient des champs entre eux (ces champs vont dans le même onglet) : chaque
     * groupe est une règle (`if`, `then` et `else` n'en font qu'une).
     */
    private const LIENS = [['if', 'then', 'else'], ['oneOf'], ['anyOf'], ['allOf'], ['not'], ['dependencies'], ['dependentRequired'], ['dependentSchemas']];

    /**
     * Réglages de l'onglet Général pour ce schéma, dans l'ordre d'affichage : nom du champ → son schéma (celui du jeu
     * s'il le déclare, sinon celui du socle).
     *
     * @return array<string, array>
     */
    public static function reglagesCommuns(array $schema): array
    {
        $proprietes = \is_array($schema['properties'] ?? null) ? $schema['properties'] : [];
        $socle = [];
        if (\is_array($schema['x-navinum']['joueurs'] ?? null)) {
            $places = Places::declarees($schema);
            $max = $places['max'] ?? Places::LIMITE;
            $socle['joueursMax'] = ['title' => 'Joueurs maximum par partie', 'description' => \sprintf('Réduit les places de la partie (%d au plus, déclaré par le jeu).', $max),
                'type' => 'integer', 'minimum' => min($max, $places['min'] ?? 1), 'maximum' => $max, 'default' => $places['max'] ?? Places::DEFAUT];
        }
        if (null !== ($bot = Bots::declaration($schema))) {
            $socle[$bot['champ']] = ['title' => 'Niveau du bot', 'description' => 'Bot qui joue avec un joueur seul (il ne connaît aucune réponse et n’est jamais crédité).',
                'type' => 'string', 'enum' => $bot['niveaux'], 'default' => $bot['defaut']];
        }
        if (null !== ($difficultes = Difficultes::declaration($schema))) {
            $ids = array_column($difficultes['niveaux'], 'id');
            $noms = array_column($difficultes['niveaux'], 'nom');
            $optionnels = array_column(array_filter($difficultes['niveaux'], static fn (array $n): bool => $n['optionnel']), 'nom');
            // Liste à valeurs uniques prises dans un `enum` : json-editor l'affiche en cases à cocher
            $socle[$difficultes['champs']['proposes']] = ['title' => 'Niveaux de difficulté proposés', 'description' => 'Niveaux que le joueur peut choisir (au moins un). Avec un seul niveau, il n’a pas de choix à faire.'
                .([] === $optionnels ? '' : ' À cocher seulement si le contenu choisi le prévoit : '.implode(', ', $optionnels).'.'),
                'type' => 'array', 'items' => ['type' => 'string', 'enum' => $ids, 'options' => ['enum_titles' => $noms]], 'uniqueItems' => true, 'minItems' => 1, 'default' => Difficultes::proposesSansReglage($difficultes)];
            $socle[$difficultes['champs']['defaut']] = ['title' => 'Niveau par défaut', 'description' => 'Niveau choisi d’avance, parmi les niveaux proposés.',
                'type' => 'string', 'enum' => $ids, 'options' => ['enum_titles' => $noms], 'default' => $difficultes['defaut']];
        }
        $vocal = $schema['x-navinum']['vocal'] ?? null;
        if (true === $vocal || \is_array($vocal)) {
            $socle['vocal'] = ['title' => 'Messages vocaux', 'description' => 'Les joueurs d’une même partie peuvent s’envoyer de courts messages vocaux (jamais en mode borne).',
                'type' => 'boolean', 'default' => true];
        }
        if (true !== ($schema['x-navinum']['borneParExposition'] ?? null)) { // étape : l'exposition décide (#313)
            $socle[ModeBorne::CHAMP] = ['title' => 'Mode borne (appareil partagé)', 'description' => self::AIDE_BORNE, 'type' => 'boolean', 'default' => false];
        }
        $socle['bandeau'] = ['title' => 'Bandeau Navinum', 'description' => 'Affiche en haut du jeu le bandeau Navinum (joueur, score, XP, médailles). Désactiver pour un affichage plein écran.',
            'type' => 'boolean', 'default' => true];

        $communs = [];
        foreach ($socle as $nom => $noeud) {
            $communs[$nom] = \is_array($proprietes[$nom] ?? null) ? $proprietes[$nom] : $noeud;
        }
        if (isset($communs[ModeBorne::CHAMP])) {
            $communs[ModeBorne::CHAMP]['description'] = self::AIDE_BORNE; // dit quand il sert, même déclaré par le jeu
        }

        return $communs;
    }

    /** Le schéma avec les réglages communs que le jeu ne déclare pas : celui du formulaire et de la validation. */
    public static function schemaComplet(array $schema): array
    {
        $proprietes = \is_array($schema['properties'] ?? null) ? $schema['properties'] : [];
        $schema['properties'] = [...$communs = self::reglagesCommuns($schema), ...$proprietes, ...array_intersect_key($communs, [ModeBorne::CHAMP => true])];
        if (isset($schema['x-navinum']['borneParExposition'])) { // marque interne : le jeu et son éditeur ne la voient pas
            unset($schema['x-navinum']['borneParExposition']);
            if ([] === $schema['x-navinum']) {
                unset($schema['x-navinum']);
            }
        }

        return $schema;
    }

    /**
     * Le schéma qui dit quels champs sont connus (`ConfigSchema::champsInconnus()`, #483, #567) : les réglages communs
     * le sont toujours. Un schéma sans `properties` accepte tout : ne pas le fermer en les lui ajoutant.
     */
    public static function schemaDesChamps(array $schema): array
    {
        return \is_array($schema['properties'] ?? null) ? self::schemaComplet($schema) : $schema;
    }

    /**
     * La base des valeurs reprises (configuration de l'interactif, ou défauts du manifeste) complétée par les défauts
     * des réglages communs que le jeu ne déclare pas : une valeur restée au défaut n'est jamais enregistrée. Sans les
     * anciens réglages que le schéma ne connaît plus (#567) : une étape n'a pas à corriger ceux de l'interactif.
     */
    public static function base(array $schema, array $base): array
    {
        $ajoutes = array_diff_key(self::reglagesCommuns($schema), \is_array($schema['properties'] ?? null) ? $schema['properties'] : []);
        $defauts = ConfigSchema::defaults(['type' => 'object', 'properties' => $ajoutes]);

        return ConfigSchema::sansChampsInconnus(self::schemaDesChamps($schema), ConfigSchema::merge(\is_array($defauts) ? $defauts : [], $base));
    }

    /**
     * Onglets du formulaire : Général, puis ceux du jeu (`x-navinum.ui.onglets`, sinon un seul « Jeu »). Une
     * déclaration fautive (voir `erreurs()`) donne aussi un seul onglet « Jeu ». Un onglet sans champ n'est pas listé.
     *
     * @return list<array{id: string, titre: string, champs: list<string>}>
     */
    public static function onglets(array $schema): array
    {
        $communs = array_keys(self::reglagesCommuns($schema));
        $onglets = [['id' => self::GENERAL, 'titre' => 'Général', 'champs' => $communs]];
        $jeu = array_values(array_diff(array_map('strval', array_keys(\is_array($schema['properties'] ?? null) ? $schema['properties'] : [])), $communs));
        $declares = $schema['x-navinum']['ui']['onglets'] ?? null;
        if (\is_array($declares) && [] === self::erreurs($schema)) {
            foreach ($declares as $o) {
                $onglets[] = ['id' => $o['id'], 'titre' => $o['titre'], 'champs' => array_values($o['champs'])];
            }
        } elseif ([] !== $jeu) {
            $onglets[] = ['id' => self::JEU, 'titre' => 'Jeu', 'champs' => $jeu];
        }

        return $onglets;
    }

    /**
     * Le schéma d'un onglet, pour son formulaire : les propriétés de l'onglet, ses champs obligatoires, et les règles
     * de la racine qui ne citent que ses champs (les autres sont vérifiées par le serveur sur le tout).
     *
     * @param array                  $complet schéma complet ({@see schemaComplet()}), éventuellement préparé pour l'éditeur
     * @param array{champs: list<string>} $onglet
     */
    public static function schemaOnglet(array $complet, array $onglet): array
    {
        $champs = $onglet['champs'];
        $sous = $complet;
        unset($sous['x-navinum'], $sous['title'], $sous['description']);
        $sous['properties'] = array_intersect_key(\is_array($complet['properties'] ?? null) ? $complet['properties'] : [], array_flip($champs));
        if (\is_array($complet['required'] ?? null)) {
            $sous['required'] = array_values(array_intersect($complet['required'], $champs));
        }
        foreach (self::LIENS as $regle) {
            $cites = self::champsDeLaRegle($sous, $regle);
            if ([] === $cites || [] !== array_diff($cites, $champs)) {
                foreach ($regle as $mot) {
                    unset($sous[$mot]);
                }
            }
        }

        return $sous;
    }

    /**
     * Onglet ouvert par l'adresse (`?onglet=<id>`) : un onglet de la liste, `complet`, sinon Général.
     *
     * @param list<array{id: string}> $onglets
     */
    public static function ongletOuvert(array $onglets, mixed $demande): string
    {
        return \is_string($demande) && \in_array($demande, [...array_column($onglets, 'id'), 'complet'], true) ? $demande : self::GENERAL;
    }

    /** Identifiant de l'onglet qui contient ce champ de premier niveau, ou null (clé hors schéma). */
    public static function ongletDuChamp(array $onglets, ?string $champ): ?string
    {
        foreach ($onglets as $o) {
            if (null !== $champ && \in_array($champ, $o['champs'], true)) {
                return $o['id'];
            }
        }

        return null;
    }

    /**
     * Erreurs de la déclaration `x-navinum.ui.onglets` (import du manifeste, garde-fou des interactifs livrés) : des
     * champs de premier niveau existants, chacun dans un seul onglet, les champs liés par une règle de la racine du
     * schéma dans le même onglet, aucun nom réservé du socle. Les autres indications de `x-navinum.ui` sont ignorées.
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        $declares = $schema['x-navinum']['ui']['onglets'] ?? null;
        if (null === $declares) {
            return [];
        }
        if (!\is_array($declares) || !array_is_list($declares) || [] === $declares) {
            return ['x-navinum.ui.onglets : une liste d\'onglets { "id", "titre", "champs" } est attendue.'];
        }
        $proprietes = \is_array($schema['properties'] ?? null) ? $schema['properties'] : [];
        $communs = array_keys(self::reglagesCommuns($schema));
        $erreurs = [];
        $ids = [];
        $ongletDe = [];
        foreach ($declares as $i => $o) {
            $ou = 'x-navinum.ui.onglets['.$i.']';
            if (!\is_array($o)) {
                $erreurs[] = "$ou : un objet { \"id\", \"titre\", \"champs\" } est attendu.";
                continue;
            }
            $id = $o['id'] ?? null;
            if (!\is_string($id) || 1 !== preg_match('/^[a-z][a-z0-9-]*$/', $id)) {
                $erreurs[] = "$ou.id : identifiant attendu (minuscules, chiffres et tirets).";
            } elseif (\in_array($id, self::ONGLETS_RESERVES, true)) {
                $erreurs[] = "$ou.id : « $id » est un onglet réservé par Navinum.";
            } elseif (\in_array($id, $ids, true)) {
                $erreurs[] = "$ou.id : l'onglet « $id » est déclaré deux fois.";
            } else {
                $ids[] = $id;
            }
            if (!\is_string($o['titre'] ?? null) || '' === trim($o['titre'])) {
                $erreurs[] = "$ou.titre : un titre est attendu.";
            }
            $champs = $o['champs'] ?? null;
            if (!\is_array($champs) || !array_is_list($champs) || [] === $champs) {
                $erreurs[] = "$ou.champs : une liste de champs de premier niveau est attendue.";
                continue;
            }
            foreach ($champs as $champ) {
                if (!\is_string($champ) || !\array_key_exists($champ, $proprietes)) {
                    $erreurs[] = \sprintf('%s.champs : « %s » n\'est pas un champ de premier niveau du schéma.', $ou, \is_scalar($champ) ? $champ : json_encode($champ));
                } elseif (\in_array($champ, $communs, true)) {
                    $erreurs[] = "$ou.champs : « $champ » est un réglage commun, fourni par Navinum dans l'onglet Général.";
                } elseif (isset($ongletDe[$champ])) {
                    $erreurs[] = "$ou.champs : « $champ » est déjà dans un autre onglet.";
                } else {
                    $ongletDe[$champ] = $i;
                }
            }
        }
        foreach (array_keys($proprietes) as $champ) {
            if (!\in_array($champ, $communs, true) && !isset($ongletDe[$champ])) {
                $erreurs[] = "x-navinum.ui.onglets : le champ « $champ » n'est dans aucun onglet.";
            }
        }
        foreach (self::LIENS as $regle) {
            if ([] === array_intersect_key($schema, array_flip($regle))) {
                continue;
            }
            $mot = implode('/', array_keys(array_intersect_key(array_flip($regle), $schema)));
            $lies = array_values(array_unique(array_filter(self::champsDeLaRegle($schema, $regle), static fn (string $c): bool => \array_key_exists($c, $proprietes))));
            $groupes = array_unique(array_map(static fn (string $c): string => \in_array($c, $communs, true) ? self::GENERAL : (string) ($ongletDe[$c] ?? ''), $lies));
            if (\count($groupes) > 1) {
                $erreurs[] = \sprintf('x-navinum.ui.onglets : les champs %s sont liés par « %s » et doivent être dans le même onglet.', implode(', ', array_map(static fn (string $c): string => "« $c »", $lies)), $mot);
            }
        }

        return $erreurs;
    }

    /**
     * Messages d'erreur de la configuration, rangés par onglet (#410) : celui du champ de premier niveau en cause,
     * sinon `complet`. Un champ que le schéma ne connaît pas est une erreur (#567). Un champ lu par une épreuve d'un
     * autre onglet (`nombre`, `mode`, `duree`, `tirage.lots`) le dit, avec l'onglet de ce champ.
     *
     * @param array $base valeurs reprises pour les réglages absents de `$config` ({@see base()})
     *
     * @return array<string, list<string>>
     */
    public static function erreursParOnglet(array $schema, array $config, array $base = []): array
    {
        $parOnglet = [];
        foreach (self::erreursParChamp($schema, $config, $base) as ['onglet' => $onglet, 'message' => $message]) {
            $parOnglet[$onglet][] = $message;
        }

        return $parOnglet;
    }

    /**
     * Les mêmes, chacune avec le chemin du réglage en cause (#824) ; null : la configuration entière.
     *
     * @return list<array{onglet: string, message: string, chemin: ?list<string>}>
     */
    public static function erreursParChamp(array $schema, array $config, array $base = []): array
    {
        $complet = self::schemaComplet($schema);
        $onglets = self::onglets($schema);
        $titres = array_column($onglets, 'titre', 'id');
        $liens = self::liens($complet);
        $erreurs = [];
        foreach (ConfigSchema::messagesParChamp($complet, $config) as ['champ' => $champ, 'message' => $message, 'segments' => $segments]) {
            $onglet = self::ongletDuChamp($onglets, $champ) ?? 'complet';
            foreach ($liens[$champ] ?? [] as $autre) {
                $autreOnglet = self::ongletDuChamp($onglets, $autre);
                if (null !== $autreOnglet && $autreOnglet !== $onglet) {
                    $message .= \sprintf(' Ce réglage est lu par « %s », onglet %s.', ConfigSchema::titreDuChamp($complet, $autre), $titres[$autreOnglet]);
                }
            }
            $erreurs[] = ['onglet' => $onglet, 'message' => $message, 'chemin' => $segments ?: null];
        }
        foreach (ConfigSchema::champsInconnusLisibles(self::schemaDesChamps($schema), $config) as ['champ' => $champ, 'message' => $message, 'segments' => $segments]) {
            $onglet = self::ongletDuChamp($onglets, $champ) ?? 'complet';
            if (!array_any($erreurs, static fn (array $e): bool => $e['onglet'] === $onglet && $e['message'] === $message)) { // déjà dit par `additionalProperties: false`
                $erreurs[] = ['onglet' => $onglet, 'message' => $message, 'chemin' => $segments];
            }
        }
        foreach (self::erreursDesReglagesCommuns($schema, ConfigSchema::merge($base, $config)) as $message) { // la seule : le niveau par défaut
            $defaut = Difficultes::declaration($schema)['champs']['defaut'] ?? null;
            $erreurs[] = ['onglet' => self::GENERAL, 'message' => $message, 'chemin' => null === $defaut ? null : [$defaut]];
        }

        return $erreurs;
    }

    /**
     * Règles entre réglages communs qu'un JSON Schema ne sait pas dire : le niveau par défaut est un des niveaux de
     * difficulté proposés (#570). Même contrôle dans l'admin et au chargement d'un jeu de données.
     *
     * @param array $config configuration effective (valeurs reprises comprises)
     *
     * @return list<string> messages lisibles, le champ nommé par son titre
     */
    public static function erreursDesReglagesCommuns(array $schema, array $config): array
    {
        $difficultes = Difficultes::declaration($schema);
        if (null === $difficultes || !Difficultes::defautNonPropose($config, $difficultes)) {
            return [];
        }

        return [\sprintf('« %s » : choisissez un des niveaux proposés.', ConfigSchema::titreDuChamp(self::schemaComplet($schema), $difficultes['champs']['defaut']))];
    }

    /**
     * Liens entre champs de premier niveau créés par les épreuves (`x-navinum.epreuve` : `nombre`, `mode`, `duree`,
     * `tirage.lots`) : champ lu → champs dont l'épreuve le lit (ex. le nombre d’éléments joués → la liste des éléments).
     *
     * @return array<string, list<string>>
     */
    public static function liens(array $schema): array
    {
        $liens = [];
        foreach (\is_array($schema['properties'] ?? null) ? $schema['properties'] : [] as $champ => $noeud) {
            if (!\is_array($noeud)) {
                continue;
            }
            foreach (self::epreuves($schema, $noeud) as $epreuve) {
                foreach ([$epreuve['nombre'] ?? null, $epreuve['mode'] ?? null, $epreuve['duree'] ?? null, $epreuve['tirage']['lots'] ?? null] as $pointeur) {
                    if (\is_string($pointeur) && 1 === preg_match('#^/([^/]+)#', $pointeur, $m)) {
                        $lu = str_replace(['~1', '~0'], ['/', '~'], $m[1]);
                        if ($lu !== (string) $champ && !\in_array((string) $champ, $liens[$lu] ?? [], true)) {
                            $liens[$lu][] = (string) $champ;
                        }
                    }
                }
            }
        }

        return $liens;
    }

    /**
     * Remet la valeur actuelle à la place de chaque secret laissé masqué (`MASQUE`) dans la configuration soumise :
     * un secret n'est jamais remplacé par le masque. Une valeur de secret saisie autrement est gardée telle quelle.
     */
    public static function restaurerSecrets(array $schema, mixed $soumis, mixed $actuel, ?array $racine = null): mixed
    {
        $racine ??= $schema;
        $schema = ParcoursSchema::resoudre($racine, $schema);
        if (ConfigSchema::estSecret($schema)) {
            return self::MASQUE === $soumis ? $actuel : $soumis;
        }
        foreach (\is_array($soumis) ? ParcoursSchema::enfants($racine, $schema, $soumis) : [] as $cle => $sous) {
            $soumis[$cle] = self::restaurerSecrets($sous, $soumis[$cle], \is_array($actuel) ? ($actuel[$cle] ?? null) : null, $racine);
        }

        return $soumis;
    }

    /**
     * Champs cités par une règle de la racine (ses mots-clés présents dans le schéma).
     *
     * @param list<string> $regle
     *
     * @return list<string>
     */
    private static function champsDeLaRegle(array $schema, array $regle): array
    {
        $cites = [];
        foreach ($regle as $mot) {
            if (\array_key_exists($mot, $schema)) {
                array_push($cites, ...self::champsCites($schema[$mot], 'dependencies' === $mot || str_starts_with($mot, 'dependent')));
            }
        }

        return $cites;
    }

    /** Déclarations `x-navinum.epreuve` trouvées dans un nœud du schéma (et ses sous-nœuds). */
    private static function epreuves(array $racine, array $noeud): array
    {
        $trouvees = [];
        ParcoursSchema::declarations($racine, static function (array $n) use (&$trouvees): null {
            if (\is_array($n['x-navinum']['epreuve'] ?? null)) {
                $trouvees[] = $n['x-navinum']['epreuve'];
            }

            return null;
        }, $noeud);

        return $trouvees;
    }

    /**
     * Noms de champs cités par une règle de la racine : clés de `properties`, éléments de `required`, et pour les
     * dépendances leurs clés et les noms qu'elles exigent.
     *
     * @return list<string>
     */
    private static function champsCites(mixed $noeud, bool $dependances = false): array
    {
        if (!\is_array($noeud)) {
            return [];
        }
        $cites = [];
        if ($dependances && !array_is_list($noeud)) {
            foreach ($noeud as $cle => $valeur) {
                $cites[] = (string) $cle;
                if (\is_array($valeur) && array_is_list($valeur)) {
                    array_push($cites, ...array_filter($valeur, 'is_string'));
                } else {
                    array_push($cites, ...self::champsCites($valeur));
                }
            }

            return $cites;
        }
        if (array_is_list($noeud)) {
            foreach ($noeud as $sous) {
                array_push($cites, ...self::champsCites($sous));
            }

            return $cites;
        }
        foreach (\is_array($noeud['properties'] ?? null) ? array_keys($noeud['properties']) : [] as $cle) {
            $cites[] = (string) $cle;
        }
        foreach (\is_array($noeud['required'] ?? null) ? $noeud['required'] : [] as $cle) {
            if (\is_string($cle)) {
                $cites[] = $cle;
            }
        }
        foreach (['if', 'then', 'else', 'oneOf', 'anyOf', 'allOf', 'not'] as $mot) {
            array_push($cites, ...self::champsCites($noeud[$mot] ?? null));
        }

        return $cites;
    }
}
