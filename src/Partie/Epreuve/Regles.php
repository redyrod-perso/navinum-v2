<?php

namespace App\Partie\Epreuve;

use App\Partie\Verification;
use App\Service\ConfigSchema;
use App\Service\ParcoursSchema;

/**
 * Épreuve d'une partie multijoueur : le groupe doit trouver des **éléments secrets** de la configuration, que seul le
 * serveur connaît et vérifie. Mécanique commune à tous les jeux, réglée par la déclaration du secret, jamais par le
 * nom du jeu. Les classes de ce dossier sont des fonctions pures sur le tableau de la partie : ni base, ni horloge
 * propre, rien de gardé entre deux requêtes (mode worker).
 *
 * Cette classe lit les éléments et les règles dans la configuration (`resoudre()`). Une classe par règle (#368) :
 * - `Deroulement` : démarrage, état ajouté à la partie, modes, fin et victoire ;
 * - `Verdict` : réponses (`chercher()`, `jouer()`), essais, éléments passés (`passer()`), éléments réglés ;
 * - `Tirage` : tirage par lots (#345), éléments joués, lots trouvés (#348) ;
 * - `Dependances` : prérequis entre éléments (#256), éléments verrouillés ;
 * - `Conjoint` : éléments trouvés à plusieurs joueurs (#258) ;
 * - `Indices` : indices texte (#259) et compte des indices ;
 * - `Cooperation` : indice de coopération (#283) ;
 * - `Limite` : temps limité par élément (#586) ;
 * - `Activite` : éléments joués dans le navigateur, sans réponse à juger (#850).
 *
 * ## Éléments
 * `cle` (pointeur JSON) désigne soit un **secret** (une liste d'éléments, ex. des zones à trouver dans une image), soit
 * une **liste non secrète dont chaque élément porte un champ secret** (ex. une suite
 * d'éléments à deviner, chacun avec sa solution).
 *
 * ## Règles (`x-navinum.epreuve` du secret, toutes facultatives)
 * - `partage` (défaut `true`) et `essais` : voir `Verdict` ;
 * - `nombre` : pointeur vers le nombre d'éléments joués (les premiers de la liste), ou un entier ; défaut : tous ;
 * - `mode` (défaut `/mode`) et `duree` (défaut `/duree`, secondes) : pointeurs vers le mode et la durée
 *   (`Deroulement`) ;
 * - `requiert` (`Dependances`), `conjoint` (`Conjoint`), `indices` (`Indices`), `tirage` (`Tirage`), `passer`
 *   (`Verdict`), `limite` (`Limite`), `activite` (`Activite`).
 */
final class Regles
{
    public const MODES = ['course', 'cooperatif'];

    /** Le schéma déclare-t-il des éléments secrets que le serveur sait vérifier (de quoi lancer une épreuve) ? */
    public static function declarees(array $schema): bool
    {
        $trouve = false;
        ParcoursSchema::declarations($schema, static function (array $noeud, string $chemin, bool $horsPortee) use (&$trouve): bool {
            $secret = ConfigSchema::estSecret($noeud);
            $trouve = $trouve || (!$horsPortee && $secret && null !== Verification::comparateur($noeud));

            return !$trouve && !$horsPortee && !$secret;
        });

        return $trouve;
    }

    /**
     * Éléments et règles de l'épreuve désignée par `$cle`, ou null si `$cle` ne désigne pas un secret vérifiable.
     *
     * @return array{elements: list<array{schema: array, valeur: mixed, element: mixed}>, regles: array{partage: bool, essais: ?int, nombre: int, mode: string, duree: int, requiert: array<int, list<int>>}}|null
     */
    public static function resoudre(array $schema, array $config, string $cle): ?array
    {
        $noeud = ConfigSchema::noeud($schema, $config, $cle);
        if (null === $noeud) {
            return null;
        }
        $elements = [];
        $declaration = null;
        $schemaElement = null; // schéma des éléments d'une liste non secrète (pour savoir quels champs sont secrets)
        if (ConfigSchema::estSecret($noeud['schema'])) {
            // Le secret est la liste des éléments (un secret simple compte pour un élément)
            if (null === Verification::comparateur($noeud['schema'])) {
                return null;
            }
            $declaration = $noeud['schema'];
            foreach (Verification::elements($noeud['valeur']) as $element) {
                $elements[] = ['schema' => $noeud['schema'], 'valeur' => $element, 'element' => $element];
            }
        } elseif (\is_array($noeud['valeur']) && array_is_list($noeud['valeur'])) {
            // Liste dont chaque élément porte un champ secret vérifiable
            $item = \is_array($noeud['schema']['items'] ?? null) ? ParcoursSchema::resoudre($schema, $noeud['schema']['items']) : [];
            $item['properties'] = array_map(static fn (mixed $sous): array => \is_array($sous) ? ParcoursSchema::resoudre($schema, $sous) : [], \is_array($item['properties'] ?? null) ? $item['properties'] : []);
            foreach ($item['properties'] as $champ => $sous) {
                if (\is_string($champ) && ConfigSchema::estSecret($sous) && null !== Verification::comparateur($sous)) {
                    $declaration = $sous;
                    $schemaElement = $item;
                    foreach ($noeud['valeur'] as $element) {
                        $elements[] = ['schema' => $sous, 'valeur' => \is_array($element) ? ($element[$champ] ?? null) : null, 'element' => $element];
                    }
                    break;
                }
            }
        }
        if (null === $declaration || [] === $elements) {
            return null;
        }

        $regles = \is_array($declaration['x-navinum']['epreuve'] ?? null) ? $declaration['x-navinum']['epreuve'] : [];
        $lire = static fn (mixed $pointeur, string $defaut): mixed => (ConfigSchema::noeud($schema, $config, \is_string($pointeur) ? $pointeur : $defaut) ?? ['valeur' => null])['valeur'];
        $nombre = \is_int($regles['nombre'] ?? null) ? $regles['nombre'] : (\is_string($regles['nombre'] ?? null) ? $lire($regles['nombre'], '') : null);
        $mode = $lire($regles['mode'] ?? null, '/mode');
        $duree = $lire($regles['duree'] ?? null, '/duree');
        $elements = \array_slice($elements, 0, is_numeric($nombre) ? max(1, (int) $nombre) : \count($elements));

        return [
            'elements' => $elements,
            'regles' => [
                'partage' => false !== ($regles['partage'] ?? true),
                'essais' => \is_int($regles['essais'] ?? null) && $regles['essais'] > 0 ? $regles['essais'] : null,
                'nombre' => \count($elements),
                'mode' => \in_array($mode, self::MODES, true) ? $mode : 'course',
                'duree' => is_numeric($duree) ? max(0, (int) $duree) : 0,
                'requiert' => Dependances::dependances($elements, $regles['requiert'] ?? null, $regles['identifiant'] ?? null),
                'conjoint' => Conjoint::reglesConjoint($elements, $regles['conjoint'] ?? null),
                'indices' => Indices::indicesTexte($elements, $schemaElement, $regles['indices'] ?? null),
                'tirage' => Tirage::reglesTirage($regles['tirage'] ?? null, $lire),
                'passer' => true === ($regles['passer'] ?? false),
                'activites' => Activite::regle($regles['activite'] ?? null, $elements),
                'limite' => Limite::regle($regles['limite'] ?? null, false !== ($regles['partage'] ?? true), static fn (string $pointeur): mixed => $lire($pointeur, '')),
            ],
        ];
    }
}
