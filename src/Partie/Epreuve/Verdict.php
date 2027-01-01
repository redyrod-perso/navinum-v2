<?php

namespace App\Partie\Epreuve;

use App\Partie\Verification;

/**
 * Réponses des joueurs à l'épreuve (`Regles`) :
 * - `partage` (défaut `true`) : un élément trouvé l'est pour tout le groupe (le premier le marque, il se révèle chez
 *   tous) ; `false` : chaque joueur joue chaque élément pour lui (rien n'est révélé aux autres) ;
 * - `essais` : réponses permises par joueur et par élément visé ; épuisées, l'élément est réglé pour le joueur (sans
 *   point). Absent : essais illimités (les réponses fausses sont comptées dans `erreurs`) ;
 * - `partage: false` avec `essais` (ou `limite`) : chaque réponse indique son élément (`elementRequis()`, #590) ;
 * - `passer` (#345) : `true` permet de **passer** des éléments (`passer()`) : ils sont réglés sans point, comptés à
 *   part (`epreuve.passes` dans une épreuve partagée, sinon `passes` du joueur), et ne font jamais gagner le groupe.
 *
 * Une réponse ou un passage qui règle tout termine l'épreuve (`Deroulement::fini()`, `Deroulement::terminer()`).
 */
final class Verdict
{
    /**
     * Élément que désigne une réponse : l'élément visé (`$cible`) s'il est juste ; sans cible, l'élément le plus proche
     * parmi tous (zones qui se chevauchent : la plus proche l'emporte). Null : réponse fausse.
     *
     * @param list<array{schema: array, valeur: mixed}> $elements
     * @param list<int>                                  $exclus   rangs à ignorer sans cible (éléments verrouillés)
     */
    public static function chercher(array $elements, mixed $reponse, ?int $cible, array $exclus = []): ?int
    {
        if (null !== $cible) {
            return isset($elements[$cible]) && null !== Verification::ecart($elements[$cible]['schema'], $elements[$cible]['valeur'], $reponse) ? $cible : null;
        }
        $meilleur = null;
        $plusPetit = \INF;
        foreach ($elements as $i => $element) {
            if (\in_array($i, $exclus, true)) {
                continue;
            }
            $ecart = Verification::ecart($element['schema'], $element['valeur'], $reponse);
            if (null !== $ecart && $ecart < $plusPetit) {
                $meilleur = $i;
                $plusPetit = $ecart;
            }
        }

        return $meilleur;
    }

    /**
     * Chaque réponse doit-elle indiquer son élément (#590) ? Oui quand chaque joueur a ses propres essais, ou son propre
     * temps (`Limite`), sur chaque élément : ils se comptent par élément visé.
     */
    public static function elementRequis(array $session): bool
    {
        return !$session['epreuve']['partage'] && (null !== $session['epreuve']['essais'] || Limite::active($session));
    }

    /** L'élément `$index` est-il réglé pour ce joueur (trouvé par le groupe, ou réglé par le joueur) ? */
    public static function resolu(array $session, int $joueur, int $index): bool
    {
        return isset(((array) ($session['epreuve']['resolus'] ?? []))[(string) $index])
            || isset(((array) ($session['epreuve']['passes'] ?? []))[(string) $index])
            || \in_array($index, $session['players'][$joueur]['resolus'] ?? [], true);
    }

    /** Rangs des éléments réglés pour ce joueur. @return list<int> */
    public static function resolus(array $session, int $joueur): array
    {
        $groupe = array_map('intval', [...array_keys((array) ($session['epreuve']['resolus'] ?? [])), ...array_keys((array) ($session['epreuve']['passes'] ?? []))]);

        return array_values(array_unique([...$groupe, ...($session['players'][$joueur]['resolus'] ?? [])]));
    }

    /**
     * Réponse d'un joueur. `$trouve` : élément que la réponse désigne (`chercher()`), null si elle est fausse ;
     * `$cible` : élément visé, null si la réponse vaut pour n'importe lequel ; `$revele` : champs publics de l'élément,
     * gardés dans l'état (révélés au groupe) seulement si l'épreuve est partagée.
     *
     * @return array{session: array, deja: bool, resolu: bool} `resolu` : l'élément est réglé pour le joueur par cette
     *         réponse (trouvé, ou essais épuisés) ; `deja` : il l'était déjà, rien ne change
     */
    public static function jouer(array $session, int $joueur, ?int $cible, ?int $trouve, array $revele, int $maintenant): array
    {
        $index = $trouve ?? $cible;
        if (null !== $index && self::resolu($session, $joueur, $index)) {
            return ['session' => $session, 'deja' => true, 'resolu' => false];
        }
        $partage = (bool) $session['epreuve']['partage'];
        $resolu = false;
        if (null !== $trouve) {
            ++$session['players'][$joueur]['score'];
            $resolu = true;
            if ($partage) {
                $resolus = (array) $session['epreuve']['resolus'];
                $resolus[(string) $trouve] = ['joueur' => $session['players'][$joueur]['name'], 'a' => $maintenant, 'revele' => (object) $revele];
                $session['epreuve']['resolus'] = $resolus;
            }
        } else {
            ++$session['players'][$joueur]['erreurs'];
            if (null !== $cible && isset($session['epreuve']['lots'])) {
                // Tirage par lots (#345) : erreurs aussi comptées par élément, pour les lots sans erreur (#348)
                $erreurs = (array) ($session['epreuve']['erreurs'] ?? []);
                $erreurs[(string) $cible] = ($erreurs[(string) $cible] ?? 0) + 1;
                $session['epreuve']['erreurs'] = (object) $erreurs;
            }
            // Un essai perdu ne règle jamais une activité (#850) : réglée sans point, elle serait comptée réussie
            $essais = null !== $cible && Activite::est($session, $cible) ? null : $session['epreuve']['essais'];
            if (null !== $cible && null !== $essais) {
                $compte = (array) ($session['players'][$joueur]['essais'] ?? []);
                $compte[(string) $cible] = ($compte[(string) $cible] ?? 0) + 1;
                $session['players'][$joueur]['essais'] = $compte;
                $resolu = $compte[(string) $cible] >= $essais;
            }
        }
        if ($resolu && (!$partage || null === $trouve)) {
            $session['players'][$joueur]['resolus'][] = $index;
        }
        if (Deroulement::fini($session)) {
            $session = Deroulement::terminer($session, $maintenant);
        }

        return ['session' => $session, 'deja' => false, 'resolu' => $resolu];
    }

    /**
     * Le joueur passe des éléments (#345, règle `passer`) : réglés sans point. Épreuve partagée : pour tout le groupe
     * (`epreuve.passes`, rang → `{ joueur, a, revele }`) ; sinon pour le joueur seul (ses `resolus` et ses `passes`).
     * Les éléments déjà réglés pour le joueur sont ignorés ; les activations conjointes en attente sont effacées.
     *
     * @param list<int>                 $rangs
     * @param array<int, array<string, mixed>> $reveles rang → champs publics de l'élément (`x-navinum.revele`)
     *
     * @return array{session: array, passes: list<int>} `passes` : éléments réglés par cet appel
     */
    public static function passer(array $session, int $joueur, array $rangs, array $reveles, int $maintenant): array
    {
        $passes = [];
        foreach (array_values(array_unique($rangs)) as $rang) {
            if (self::resolu($session, $joueur, $rang)) {
                continue;
            }
            $passes[] = $rang;
            if ($session['epreuve']['partage']) {
                $groupe = (array) ($session['epreuve']['passes'] ?? []);
                $groupe[(string) $rang] = ['joueur' => $session['players'][$joueur]['name'], 'a' => $maintenant, 'revele' => (object) ($reveles[$rang] ?? [])];
                $session['epreuve']['passes'] = $groupe;
            } else {
                $session['players'][$joueur]['resolus'][] = $rang;
                $session['players'][$joueur]['passes'] = [...($session['players'][$joueur]['passes'] ?? []), $rang];
            }
            if (isset($session['epreuve']['attentes'])) {
                $attentes = (array) $session['epreuve']['attentes'];
                unset($attentes[(string) $rang]);
                $session['epreuve']['attentes'] = (object) $attentes;
            }
        }
        if ([] !== $passes && Deroulement::fini($session)) {
            $session = Deroulement::terminer($session, $maintenant);
        }

        return ['session' => $session, 'passes' => $passes];
    }
}
