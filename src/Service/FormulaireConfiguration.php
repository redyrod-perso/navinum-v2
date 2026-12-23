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
    public static function schemaFormulaire(array $noeud): array
    {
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
        if ((true === $replie || (\is_string($replie) && 1 === preg_match('/^[A-Za-z0-9_]+$/', $replie))) && \is_array($noeud['items'] ?? null)) {
            $titre = \is_string($noeud['items']['title'] ?? null) ? $noeud['items']['title'] : 'Élément';
            $noeud['items']['headerTemplate'] = \is_string($replie) ? $titre.' {{ i1 }} · {{ self.'.$replie.' }}' : $titre.' {{ i1 }}';
            $noeud['items']['options'] = ['collapsed' => true] + (\is_array($noeud['items']['options'] ?? null) ? $noeud['items']['options'] : []);
        }
        foreach (['items', 'additionalProperties'] as $cle) {
            if (\is_array($noeud[$cle] ?? null)) {
                $noeud[$cle] = self::schemaFormulaire($noeud[$cle]);
            }
        }
        // Définitions comprises : json-editor suit les `$ref`
        foreach (['properties', 'definitions', '$defs'] as $cle) {
            foreach (\is_array($noeud[$cle] ?? null) ? $noeud[$cle] : [] as $nom => $sous) {
                if (\is_array($sous)) {
                    $noeud[$cle][$nom] = self::schemaFormulaire($sous);
                }
            }
        }

        return $noeud;
    }

    /**
     * La configuration avec chaque secret (`x-navinum.secret`) remplacé par le masque « ••• » : ce que peut exporter
     * un organisateur. Réimportée telle quelle, chaque masque garde la valeur actuelle (`restaurerSecrets()`).
     */
    public static function masquerSecrets(array $schema, mixed $valeur): mixed
    {
        if (ConfigSchema::estSecret($schema)) {
            return OngletsConfiguration::MASQUE;
        }
        if (\is_array($valeur) && array_is_list($valeur) && [] !== $valeur) {
            $items = \is_array($schema['items'] ?? null) ? $schema['items'] : [];

            return array_map(static fn ($v) => self::masquerSecrets($items, $v), $valeur);
        }
        if (\is_array($valeur) && \is_array($schema['properties'] ?? null)) {
            foreach ($schema['properties'] as $nom => $sous) {
                if (\array_key_exists($nom, $valeur) && \is_array($sous)) {
                    $valeur[$nom] = self::masquerSecrets($sous, $valeur[$nom]);
                }
            }
        }

        return $valeur;
    }

    /** Le schéma contient-il au moins un secret ? (avertissement de l'export) */
    public static function aDesSecrets(array $schema): bool
    {
        if (ConfigSchema::estSecret($schema)) {
            return true;
        }
        $sous = \is_array($schema['properties'] ?? null) ? array_values($schema['properties']) : [];
        if (\is_array($schema['items'] ?? null)) {
            $sous[] = $schema['items'];
        }
        foreach ($sous as $noeud) {
            if (\is_array($noeud) && self::aDesSecrets($noeud)) {
                return true;
            }
        }

        return false;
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
                    self::indexer($index, $onglet['id'], 'root.'.$champ, $champ, $noeud, $config[$champ] ?? null, []);
                }
            }
        }

        return \array_slice($index, 0, self::INDEX_MAX);
    }

    /**
     * @param list<array{onglet: string, chemin: string, libelle: string, texte: string}> $index
     * @param list<string>                                                               $titres titres des parents
     */
    private static function indexer(array &$index, string $onglet, string $chemin, string $nom, array $noeud, mixed $valeur, array $titres): void
    {
        if (\count($index) >= self::INDEX_MAX) {
            return;
        }
        $titre = \is_string($noeud['title'] ?? null) && '' !== $noeud['title'] ? $noeud['title'] : $nom;
        $aide = $noeud['x-navinum']['ui']['aide'] ?? $noeud['description'] ?? '';
        $libelles = [...$titres, $titre];
        $index[] = ['onglet' => $onglet, 'chemin' => $chemin, 'libelle' => implode(' › ', $libelles), 'texte' => implode(' ', [$titre, $nom, \is_string($aide) ? $aide : ''])];
        if (ConfigSchema::estSecret($noeud)) {
            return;
        }
        if (\is_array($noeud['properties'] ?? null)) {
            foreach ($noeud['properties'] as $sousNom => $sous) {
                if (\is_array($sous)) {
                    self::indexer($index, $onglet, $chemin.'.'.$sousNom, (string) $sousNom, $sous, \is_array($valeur) ? ($valeur[$sousNom] ?? null) : null, $libelles);
                }
            }
        }
        self::elements($index, $onglet, $chemin, $noeud, $valeur, $libelles);
    }

    /**
     * Une entrée par élément d'une liste : son numéro, son résumé (`replie`, sinon son premier texte) et ses textes non
     * secrets ; puis les éléments des listes qu'il contient (les éléments d’une liste dans une liste).
     *
     * @param list<array{onglet: string, chemin: string, libelle: string, texte: string}> $index
     * @param list<string>                                                               $libelles titres jusqu'à la liste
     */
    private static function elements(array &$index, string $onglet, string $chemin, array $liste, mixed $valeur, array $libelles): void
    {
        $items = $liste['items'] ?? null;
        if (!\is_array($items) || !\is_array($valeur) || !array_is_list($valeur)) {
            return;
        }
        $titreItem = \is_string($items['title'] ?? null) ? $items['title'] : (string) end($libelles);
        $replie = $liste['x-navinum']['ui']['replie'] ?? null;
        foreach ($valeur as $i => $element) {
            if (\count($index) >= self::INDEX_MAX) {
                return;
            }
            // Ses propres textes : ceux des listes qu'il contient vont à leurs éléments
            $propres = \is_array($element) && !array_is_list($element)
                ? array_filter($element, static fn ($cle) => !\is_array($items['properties'][$cle]['items'] ?? null), \ARRAY_FILTER_USE_KEY)
                : $element;
            $textes = self::textes($items, $propres);
            $resume = \is_string($replie) && \is_array($element) && \is_scalar($element[$replie] ?? null) ? implode(' ', self::textes($items['properties'][$replie] ?? [], $element[$replie])) : ($textes[0] ?? '');
            $libelle = trim($titreItem.' '.($i + 1).('' !== $resume ? ' · '.mb_substr($resume, 0, 60) : ''));
            $index[] = ['onglet' => $onglet, 'chemin' => $chemin.'.'.$i, 'libelle' => implode(' › ', [...$libelles, $libelle]), 'texte' => implode(' ', $textes)];
            if (!\is_array($element) || ConfigSchema::estSecret($items)) {
                continue;
            }
            foreach (\is_array($items['properties'] ?? null) ? $items['properties'] : [] as $nom => $sous) {
                if (\is_array($sous) && \is_array($sous['items'] ?? null) && !ConfigSchema::estSecret($sous)) {
                    $titre = \is_string($sous['title'] ?? null) && '' !== $sous['title'] ? $sous['title'] : (string) $nom;
                    self::elements($index, $onglet, $chemin.'.'.$i.'.'.$nom, $sous, $element[$nom] ?? null, [...$libelles, $libelle, $titre]);
                }
            }
        }
    }

    /**
     * Les textes d'une valeur (chaînes et nombres), secrets exclus.
     *
     * @return list<string>
     */
    private static function textes(array $schema, mixed $valeur): array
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
        if (!\is_array($valeur)) {
            return [];
        }
        $textes = [];
        foreach ($valeur as $cle => $sous) {
            $sousSchema = array_is_list($valeur) ? ($schema['items'] ?? []) : ($schema['properties'][$cle] ?? []);
            array_push($textes, ...self::textes(\is_array($sousSchema) ? $sousSchema : [], $sous));
        }

        return $textes;
    }
}
