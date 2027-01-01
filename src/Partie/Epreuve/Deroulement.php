<?php

namespace App\Partie\Epreuve;

use App\Partie\Retour;

/**
 * Démarrage, fin et résultat de l'épreuve (`Regles`).
 *
 * ## Modes
 * - **course** : chaque élément trouvé vaut +1 au joueur ; à la fin, le meilleur score gagne (égalité : pas de
 *   gagnant). Sans partage, le premier qui trouve tous les éléments termine la partie ;
 * - **cooperatif** : tout trouvé avant l'échéance → `gagne`, sinon `perdu`.
 *
 * Fin : tout est réglé (partage : tous les éléments trouvés ou passés ; sinon : chaque joueur a réglé tous ses éléments), ou
 * l'échéance (heure absolue du serveur, ms) est passée : plus rien n'est accepté après. Sans partage, l'épreuve finit aussi
 * quand le dernier joueur attendu s'en va (#609, {@see plusPersonneAttendu()}).
 *
 * État ajouté à la partie : `epreuve = { cle, total, mode, partage, essais, echeance, resolus, fin, resultat,
 * gagnant }` (`resolus` : éléments trouvés par le groupe, partage seulement, avec `participants` pour un élément
 * conjoint, #283), plus `requiert` (rang → rangs requis)
 * s'il y a des dépendances, `conjoint` (`{ fenetre, delai, joueurs: rang → joueurs requis }`) et `attentes` (rang →
 * activations `[{ joueur, a }]` encore dans la fenêtre, `joueur` : identifiant du visiteur, son rang dans l'état publié) s'il y a des éléments conjoints ; et, par joueur, `score`, `erreurs`, `indices`, `resolus` (rangs des éléments réglés par
 * le joueur), `essais` (réponses fausses par élément visé), `indicesVus` (rang → indices texte révélés au joueur,
 * s'il en a demandé), `debuts` (rang → heure où l'élément lui a été montré, `commencer()`, #566 : interne au serveur).
 * Activités (#850, `Activite`) : `epreuve.activites` (rang → durée la plus courte, ms).
 * Indices d'équipe : `epreuve.indices` (rang → `[{ texte, joueur, a }]`). Tirage (#345) :
 * `epreuve.lots` (`[{ elements, propositions? }]`) ; `passer` : `epreuve.passer = true` et `epreuve.passes` (rang →
 * `{ joueur, a, revele }`, épreuve partagée) ou `passes` du joueur (rangs). Temps limité par élément (#586, `Limite`) :
 * `epreuve.limite` (s), `epreuve.tolerance` et, par joueur, `horsDelai` (rangs), internes au serveur. L'état publié ajoute à chaque joueur ses `verrouilles`
 * (rangs encore verrouillés pour lui, `Dependances::verrouilles()`) quand l'épreuve a des dépendances.
 */
final class Deroulement
{
    /**
     * Démarre l'épreuve (la partie passe à `playing` par ailleurs). `$lots` : éléments tirés (#345, `Tirage::tirer()`), ou
     * null sans tirage.
     *
     * @param list<array{elements: list<int>, propositions?: list<mixed>}>|null $lots
     */
    public static function demarrer(array $session, string $cle, array $regles, int $maintenant, ?array $lots = null): array
    {
        $session['epreuve'] = [
            'cle' => $cle,
            'total' => null === $lots ? $regles['nombre'] : array_sum(array_map(static fn (array $lot): int => \count($lot['elements']), $lots)),
            'mode' => $regles['mode'],
            'partage' => $regles['partage'],
            'essais' => $regles['essais'],
            'echeance' => $regles['duree'] > 0 ? $maintenant + 1000 * $regles['duree'] : null,
            'resolus' => new \stdClass(),
            'fin' => null,
            'resultat' => null,
            'gagnant' => null,
        ];
        if (null !== $lots) {
            $session['epreuve']['lots'] = $lots;
        }
        if (null !== ($regles['limite'] ?? null)) {
            $session['epreuve']['limite'] = $regles['limite']['duree'];
            $session['epreuve']['tolerance'] = $regles['limite']['tolerance'];
        }
        if ([] !== ($regles['activites'] ?? [])) {
            $session['epreuve']['activites'] = (object) $regles['activites']; // objet JSON : garde les rangs
        }
        if (true === ($regles['passer'] ?? false)) {
            $session['epreuve']['passer'] = true;
            $session['epreuve']['passes'] = new \stdClass();
        }
        if ([] !== ($regles['requiert'] ?? [])) {
            // Clés en texte : l'objet JSON garde les rangs (une liste se renumérote)
            $session['epreuve']['requiert'] = (object) array_combine(array_map('strval', array_keys($regles['requiert'])), array_values($regles['requiert']));
        }
        if (null !== ($regles['conjoint'] ?? null)) {
            $conjoint = $regles['conjoint'];
            $conjoint['joueurs'] = (object) array_combine(array_map('strval', array_keys($conjoint['joueurs'])), array_values($conjoint['joueurs']));
            $session['epreuve']['conjoint'] = $conjoint;
            $session['epreuve']['attentes'] = new \stdClass();
        }
        foreach ($session['players'] as $i => $joueur) {
            unset($joueur['debuts'], $joueur['horsDelai']); // #566, #586 : temps des éléments de l'épreuve précédente
            $session['players'][$i] = array_merge($joueur, ['score' => 0, 'erreurs' => 0, 'indices' => 0, 'resolus' => [], 'essais' => new \stdClass()]);
        }

        return $session;
    }

    /**
     * Début d'un élément pour un joueur (#566) : l'heure où il lui a été montré la première fois. Un nouvel appel (page
     * rechargée) rend le même début : un temps limité par élément ne repart pas de zéro. Une réponse n'est refusée passé
     * ce temps que si l'épreuve déclare une limite (`Limite`, #586) ; sinon, la durée est l'affaire du jeu. Activité (#850) : chaque
     * appel est un nouvel essai, son début remplace le précédent.
     *
     * @return array{session: array, debut: int, nouveau: bool} `nouveau` : début noté par cet appel (à enregistrer)
     */
    public static function commencer(array $session, int $joueur, int $element, int $maintenant): array
    {
        $debuts = (array) ($session['players'][$joueur]['debuts'] ?? []);
        $debut = $debuts[(string) $element] ?? null;
        if (\is_int($debut) && !Activite::est($session, $element)) {
            return ['session' => $session, 'debut' => $debut, 'nouveau' => false];
        }
        $debuts[(string) $element] = $maintenant;
        $session['players'][$joueur]['debuts'] = (object) $debuts; // objet JSON : une liste se renumérote

        return ['session' => $session, 'debut' => $maintenant, 'nouveau' => true];
    }

    public static function enCours(array $session): bool
    {
        return isset($session['epreuve']) && 'playing' === ($session['status'] ?? null) && null === $session['epreuve']['fin'];
    }

    public static function echue(array $session, int $maintenant): bool
    {
        $echeance = $session['epreuve']['echeance'] ?? null;

        return self::enCours($session) && null !== $echeance && $maintenant >= $echeance;
    }

    /** Tout est-il réglé ? Partage : tout trouvé ou passé ; sinon chaque joueur a tout réglé, ou (course) un joueur a tout trouvé. */
    public static function fini(array $session): bool
    {
        $epreuve = $session['epreuve'];
        if ($epreuve['partage']) {
            return \count((array) $epreuve['resolus']) + \count((array) ($epreuve['passes'] ?? [])) >= $epreuve['total'];
        }
        $tous = true;
        foreach (self::enJeu($session) as $joueur) {
            if ('course' === $epreuve['mode'] && ($joueur['score'] ?? 0) >= $epreuve['total']) {
                return true;
            }
            $tous = $tous && \count($joueur['resolus'] ?? []) >= $epreuve['total'];
        }

        return $tous;
    }

    /** Le joueur a-t-il réglé tous ses éléments d'une épreuve où chacun répond de son côté (`partage: false`) ? */
    public static function aFiniSaPart(array $session, array $joueur): bool
    {
        return isset($session['epreuve']) && !$session['epreuve']['partage'] && \count($joueur['resolus'] ?? []) >= $session['epreuve']['total'];
    }

    /**
     * Épreuve en cours, sans partage, dont plus personne n'est attendu (#609) : au moins un joueur a fini sa part, et les
     * autres sont partis sans pouvoir revenir (`$maintenant` en secondes, délai de {@see Retour}). Un joueur qui recharge sa
     * page reste attendu ; une place gardée plus longtemps par l'équipe (#842) ne fait attendre personne. Si personne n'a fini, l'épreuve continue pour ceux qui restent.
     */
    public static function plusPersonneAttendu(array $session, int $maintenant): bool
    {
        if (!self::enCours($session)) {
            return false;
        }
        $finie = false;
        foreach ($session['players'] as $joueur) {
            if (self::aFiniSaPart($session, $joueur)) {
                $finie = true;
            } elseif (Retour::attendu($session, $joueur, $maintenant)) {
                return false;
            }
        }

        return $finie;
    }

    /**
     * Joueurs dont on attend la part : les présents, sans ceux partis en gardant leur place (#276, `Retour`), qui ne
     * bloquent pas le groupe ; tous si personne n'est présent.
     *
     * @return list<array>
     */
    private static function enJeu(array $session): array
    {
        $presents = array_values(array_filter($session['players'], static fn (array $j): bool => !Retour::parti($j)));

        return [] === $presents ? array_values($session['players']) : $presents;
    }

    /**
     * Fin de l'épreuve (tout réglé, ou échéance) : résultat et gagnant. La partie passe à `finished`, sauf si elle
     * enchaîne ses épreuves (#467, `Enchainement`) : elle reste alors `playing`, l'épreuve figée (`epreuve.fin`).
     *
     * @param bool $departs fin due au départ des joueurs attendus (#609) : ceux qui sont partis sans finir ne font pas perdre
     *                      ceux qui ont fini leur part
     */
    public static function terminer(array $session, int $maintenant, bool $departs = false): array
    {
        $epreuve = $session['epreuve'];
        $epreuve['fin'] = $maintenant;
        if ('cooperatif' === $epreuve['mode']) {
            $comptes = self::enJeu($session);
            if ($departs) {
                $finis = static fn (array $joueurs): array => array_filter($joueurs, static fn (array $j): bool => self::aFiniSaPart($session, $j));
                $comptes = $finis($comptes) ?: $finis($session['players']);
            }
            $toutTrouve = $epreuve['partage']
                ? \count((array) $epreuve['resolus']) >= $epreuve['total']
                : [] === array_filter($comptes, static fn (array $j): bool => ($j['score'] ?? 0) < $epreuve['total']);
            $epreuve['resultat'] = $toutTrouve ? 'gagne' : 'perdu';
            $epreuve['gagnant'] = null;
        } else {
            $epreuve['resultat'] = 'termine';
            $scores = array_column($session['players'], 'score', 'name');
            $max = [] === $scores ? 0 : max($scores);
            $meilleurs = array_keys($scores, $max, true);
            $epreuve['gagnant'] = $max > 0 && 1 === \count($meilleurs) ? (string) $meilleurs[0] : null;
        }
        $session['epreuve'] = $epreuve;
        // Épreuves enchaînées (#467) : la partie continue (joueurs, présence, état partagé) jusqu'à la suivante
        if (!Enchainement::actif($session)) {
            $session['status'] = 'finished';
        }

        return $session;
    }

    /** Le joueur a-t-il gagné ? Course : seul meilleur score ; coopératif : le groupe a tout trouvé à temps. */
    public static function victoire(array $session, string $nom): bool
    {
        $epreuve = $session['epreuve'] ?? null;
        if (null === $epreuve || null === $epreuve['fin']) {
            return false;
        }

        return 'cooperatif' === $epreuve['mode'] ? 'gagne' === $epreuve['resultat'] : $epreuve['gagnant'] === $nom;
    }
}
