<?php

namespace App\Service;

/**
 * Confort du formulaire de configuration de l'admin (#465, suite des onglets #410), commun à tous les interactifs :
 *
 * - indications d'affichage `x-navinum.ui` posées sur un champ du schéma, traduites pour json-editor :
 *   `replie` (liste repliée, un résumé par élément), `ordre` (place du champ) et `aide` (texte d'aide) ;
 * - export de la configuration, secrets masqués sauf pour un admin ;
 * - index de recherche : chaque champ et chaque élément de liste, avec son onglet.
 *
 * Classe sans état (mode worker). Ces indications ne changent ni la validation, ni ce que lit le jeu.
 */
final class FormulaireConfiguration
{
    /** Nombre maximal d'entrées de l'index de recherche (une configuration démesurée n'alourdit pas la page). */
    public const INDEX_MAX = 2000;

    /**
     * Le schéma pour json-editor, avec les indications `x-navinum.ui` de chaque champ :
     *
     * - `replie` sur une liste : ses éléments sont repliés, chacun résumé par son numéro et la valeur du champ nommé
     *   (`"replie": "titre"`), ou son numéro seul (`"replie": true`) ;
     * - `ordre` (entier) : place du champ parmi ses voisins (`propertyOrder`) ;
     * - `aide` (texte) : affichée sous le champ à la place de sa description.
     *
     * Texte mis en forme (#578, éditeur #580) : zone de texte marquée `options.texteMisEnForme`. Ses longueurs portent sur
     * le texte sans balises : données à l'éditeur (`options.longueurMin`, `longueurMax`), qui les mesure ainsi. Son
     * `pattern` n'est vérifié que par le serveur.
     */
    public static function schemaFormulaire(array $noeud, ?array $racine = null): array
    {
        $racine ??= $noeud;
        $ui = \is_array($noeud['x-navinum']['ui'] ?? null) ? $noeud['x-navinum']['ui'] : [];
        if (\is_int($ui['ordre'] ?? null)) {
            $noeud['propertyOrder'] = $ui['ordre'];
        }
        if (\is_string($ui['aide'] ?? null) && '' !== trim($ui['aide'])) {
            $noeud['description'] = $ui['aide'];
        }
        if (TextesConfiguration::estTexte($noeud)) {
            $noeud['format'] = 'textarea';
            $noeud['options'] = ['texteMisEnForme' => true]
                + array_filter(['longueurMin' => $noeud['minLength'] ?? null, 'longueurMax' => $noeud['maxLength'] ?? null], \is_int(...))
                + (\is_array($noeud['options'] ?? null) ? $noeud['options'] : []);
            unset($noeud['minLength'], $noeud['maxLength'], $noeud['pattern']);
        }
        $replie = $ui['replie'] ?? null;
        if ((true === $replie || (\is_string($replie) && 1 === preg_match('/^[A-Za-z0-9_]+$/', $replie))) && \is_array($noeud['items'] ?? null) && !array_is_list($noeud['items'])) {
            $titre = ParcoursSchema::resoudre($racine, $noeud['items'])['title'] ?? null;
            $titre = \is_string($titre) ? $titre : 'Élément';
            $noeud['items']['headerTemplate'] = \is_string($replie) ? $titre.' {{ i1 }} · {{ self.'.$replie.' }}' : $titre.' {{ i1 }}';
            $noeud['items']['options'] = ['collapsed' => true] + (\is_array($noeud['items']['options'] ?? null) ? $noeud['items']['options'] : []);
        }

        return ParcoursSchema::surSousSchemas($noeud, static fn (array $sous): array => self::schemaFormulaire($sous, $racine));
    }

    /**
     * Indications `x-navinum.ui` mal écrites (#822) : ignorées par la page des réglages, signalées à l'import, jamais bloquantes.
     *
     * - `avance` (booléen) : réglage replié sous « Autres réglages » ;
     * - `resume` (booléen) : valeur montrée sous le nom de son élément ;
     * - `designe` (nom d'une liste voisine) : ce réglage est le rang d'un de ses éléments, `depart` (0 ou 1) celui du premier ;
     * - `images` (chemin dans le dossier du jeu, avec `{valeur}`) : l'image de chaque choix d'un `enum`.
     *
     * @return list<string>
     */
    public static function indicationsFautives(array $schema): array
    {
        $messages = [];
        ParcoursSchema::declarations($schema, static function (array $noeud, string $chemin) use (&$messages, $schema): null {
            $proprietes = \is_array($noeud['properties'] ?? null) ? $noeud['properties'] : [];
            foreach ($proprietes as $nom => $sous) {
                $sous = \is_array($sous) ? ParcoursSchema::resoudre($schema, $sous) : [];
                $ui = \is_array($sous['x-navinum']['ui'] ?? null) ? $sous['x-navinum']['ui'] : [];
                $dire = static function (string $cle, string $attendu) use (&$messages, $chemin, $nom): void {
                    $messages[] = \sprintf('Indication « x-navinum.ui.%s » ignorée (%s) : %s.', $cle, ltrim($chemin.'.'.$nom, '.'), $attendu);
                };
                foreach (['avance', 'resume'] as $cle) {
                    if (isset($ui[$cle]) && !\is_bool($ui[$cle])) {
                        $dire($cle, 'true ou false attendu');
                    }
                }
                if (isset($ui['designe'])) {
                    $voisine = \is_string($ui['designe']) && \is_array($proprietes[$ui['designe']] ?? null) ? ParcoursSchema::resoudre($schema, $proprietes[$ui['designe']]) : [];
                    if (!\is_array($voisine['items'] ?? null)) {
                        $dire('designe', 'le nom d\'une liste voisine est attendu');
                    }
                }
                if (isset($ui['depart']) && !\in_array($ui['depart'], [0, 1], true)) {
                    $dire('depart', '0 ou 1 attendu');
                }
                if (isset($ui['images']) && !self::estModeleDImage($ui['images'])) {
                    $dire('images', 'un chemin du dossier du jeu avec {valeur} est attendu');
                }
            }

            return null;
        });

        return array_values(array_unique($messages));
    }

    /** Un chemin relatif, dans le dossier du jeu, qui cite `{valeur}`. */
    private static function estModeleDImage(mixed $modele): bool
    {
        return \is_string($modele) && str_contains($modele, '{valeur}') && 1 === preg_match('#^[\w{][\w{}./-]*$#', $modele) && !str_contains($modele, '..');
    }

    /**
     * La configuration avec chaque secret (`x-navinum.secret`) remplacé par le masque « ••• » : ce que peut exporter
     * un organisateur. Réimportée telle quelle, chaque masque garde la valeur actuelle (`restaurerSecrets()`).
     */
    public static function masquerSecrets(array $schema, mixed $valeur, ?array $racine = null): mixed
    {
        $racine ??= $schema;
        $schema = ParcoursSchema::resoudre($racine, $schema);
        if (ConfigSchema::estSecret($schema)) {
            return OngletsConfiguration::MASQUE;
        }
        foreach (\is_array($valeur) ? ParcoursSchema::enfants($racine, $schema, $valeur) : [] as $cle => $sous) {
            $valeur[$cle] = self::masquerSecrets($sous, $valeur[$cle], $racine);
        }

        return $valeur;
    }

    /** Le schéma contient-il au moins un secret ? (avertissement de l'export) */
    public static function aDesSecrets(array $schema): bool
    {
        $trouve = false;
        ParcoursSchema::declarations($schema, static function (array $noeud) use (&$trouve): bool {
            $trouve = $trouve || ConfigSchema::estSecret($noeud);

            return !$trouve;
        });

        return $trouve;
    }

    /**
     * Index de la recherche du formulaire : chaque champ (titre, nom, aide) et chaque élément de liste (résumé et
     * valeurs texte non secrètes), avec l'onglet qui le contient et son chemin json-editor (`root.liste.0`).
     *
     * @param array                                           $complet schéma complet (réglages communs compris)
     * @param list<array{id: string, champs: list<string>}> $onglets
     *
     * @return list<array{onglet: string, chemin: string, libelle: string, texte: string}>
     */
    public static function index(array $complet, array $onglets, array $config): array
    {
        $index = [];
        foreach ($onglets as $onglet) {
            foreach ($onglet['champs'] as $champ) {
                $noeud = $complet['properties'][$champ] ?? null;
                if (\is_array($noeud)) {
                    self::indexer($complet, $index, $onglet['id'], 'root.'.$champ, $champ, $noeud, $config[$champ] ?? null, [], []);
                }
            }
        }

        return \array_slice($index, 0, self::INDEX_MAX);
    }

    /**
     * @param array                                                                      $racine schéma complet (`$ref`)
     * @param list<array{onglet: string, chemin: string, libelle: string, texte: string}> $index
     * @param array                                                                      $ecrit  schéma du champ, `$ref` comprise
     * @param list<string>                                                               $titres titres des parents
     * @param array<string, true>                                                        $refs   `$ref` suivies par les parents
     */
    private static function indexer(array $racine, array &$index, string $onglet, string $chemin, string $nom, array $ecrit, mixed $valeur, array $titres, array $refs): void
    {
        $ref = \is_string($ecrit['$ref'] ?? null) ? $ecrit['$ref'] : null;
        // Définition récursive : dépliée tant que la configuration a une valeur
        if (\count($index) >= self::INDEX_MAX || (null === $valeur && null !== $ref && isset($refs[$ref]))) {
            return;
        }
        $refs += null === $ref ? [] : [$ref => true];
        $noeud = ParcoursSchema::resoudre($racine, $ecrit);
        $titre = \is_string($noeud['title'] ?? null) && '' !== $noeud['title'] ? $noeud['title'] : $nom;
        $aide = $noeud['x-navinum']['ui']['aide'] ?? $noeud['description'] ?? '';
        $libelles = [...$titres, $titre];
        $index[] = ['onglet' => $onglet, 'chemin' => $chemin, 'libelle' => implode(' › ', $libelles), 'texte' => implode(' ', [$titre, $nom, \is_string($aide) ? $aide : ''])];
        if (ConfigSchema::estSecret($noeud)) {
            return;
        }
        $champs = \is_array($noeud['properties'] ?? null) ? $noeud['properties'] : [];
        if (\is_array($valeur) && \is_array($noeud['additionalProperties'] ?? null) && !ParcoursSchema::enListe($noeud, $valeur)) {
            $champs += array_fill_keys(array_keys($valeur), $noeud['additionalProperties']);
        }
        foreach ($champs as $sousNom => $sous) {
            if (\is_array($sous)) {
                self::indexer($racine, $index, $onglet, $chemin.'.'.$sousNom, (string) $sousNom, $sous, \is_array($valeur) ? ($valeur[$sousNom] ?? null) : null, $libelles, $refs);
            }
        }
        self::elements($racine, $index, $onglet, $chemin, $noeud, $valeur, $libelles);
    }

    /**
     * Une entrée par élément d'une liste : son numéro, son résumé (`replie`, sinon son premier texte) et ses textes non
     * secrets ; puis les éléments des listes qu'il contient (les éléments d’une liste dans une liste).
     *
     * @param array                                                                      $racine   schéma complet (`$ref`)
     * @param list<array{onglet: string, chemin: string, libelle: string, texte: string}> $index
     * @param array                                                                      $liste    schéma résolu de la liste
     * @param list<string>                                                               $libelles titres jusqu'à la liste
     */
    private static function elements(array $racine, array &$index, string $onglet, string $chemin, array $liste, mixed $valeur, array $libelles): void
    {
        if (!\is_array($liste['items'] ?? null) || !\is_array($valeur) || !ParcoursSchema::enListe($liste, $valeur)) {
            return;
        }
        $replie = $liste['x-navinum']['ui']['replie'] ?? null;
        foreach ($valeur as $i => $element) {
            if (\count($index) >= self::INDEX_MAX) {
                return;
            }
            $item = ParcoursSchema::enfant($racine, $liste, $valeur, $i);
            $secret = ConfigSchema::estSecret($item);
            $titreItem = \is_string($item['title'] ?? null) ? $item['title'] : (string) end($libelles);
            $champs = \is_array($element) && !$secret ? ParcoursSchema::enfants($racine, $item, $element) : [];
            // Ses propres textes : ceux des listes qu'il contient vont à leurs éléments
            $propres = \is_array($element) && !array_is_list($element)
                ? array_filter($element, static fn ($cle) => !\is_array($champs[$cle]['items'] ?? null), \ARRAY_FILTER_USE_KEY)
                : $element;
            $textes = self::textes($racine, $item, $propres);
            $resume = !$secret && \is_string($replie) && \is_array($element) && \is_scalar($element[$replie] ?? null) ? implode(' ', self::textes($racine, $champs[$replie] ?? [], $element[$replie])) : ($textes[0] ?? '');
            $libelle = trim($titreItem.' '.($i + 1).('' !== $resume ? ' · '.mb_substr($resume, 0, 60) : ''));
            $index[] = ['onglet' => $onglet, 'chemin' => $chemin.'.'.$i, 'libelle' => implode(' › ', [...$libelles, $libelle]), 'texte' => implode(' ', $textes)];
            foreach ($champs as $nom => $sous) {
                if (\is_array($sous['items'] ?? null) && !ConfigSchema::estSecret($sous)) {
                    $titre = \is_string($sous['title'] ?? null) && '' !== $sous['title'] ? $sous['title'] : (string) $nom;
                    self::elements($racine, $index, $onglet, $chemin.'.'.$i.'.'.$nom, $sous, $element[$nom] ?? null, [...$libelles, $libelle, $titre]);
                }
            }
        }
    }

    /**
     * Les textes d'une valeur (chaînes et nombres), secrets exclus.
     *
     * @param array $schema schéma résolu de la valeur
     *
     * @return list<string>
     */
    private static function textes(array $racine, array $schema, mixed $valeur): array
    {
        if (ConfigSchema::estSecret($schema)) {
            return [];
        }
        if (\is_string($valeur)) {
            $valeur = true === ($schema['options']['texteMisEnForme'] ?? null) ? TexteMisEnForme::brut($valeur) : $valeur;

            return '' === trim($valeur) ? [] : [$valeur];
        }
        if (\is_int($valeur) || \is_float($valeur)) {
            return [(string) $valeur];
        }
        $textes = [];
        foreach (\is_array($valeur) ? $valeur : [] as $cle => $sous) {
            array_push($textes, ...self::textes($racine, ParcoursSchema::enfant($racine, $schema, $valeur, $cle), $sous));
        }

        return $textes;
    }
}
