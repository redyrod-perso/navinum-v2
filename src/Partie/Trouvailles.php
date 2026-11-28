<?php

namespace App\Partie;

/**
 * Règles d'une partie « à trouvailles » (7 différences, et tout jeu où le groupe cherche des éléments secrets) :
 * logique pure sur l'état de la partie (tableau JSON de `QuizSessions`), sans base ni horloge propres.
 *
 * État ajouté à la partie : `jeu = { cle, total, mode, echeance, trouvailles, fin, resultat, gagnant }` et, par joueur,
 * `score` (éléments trouvés), `erreurs` (réponses fausses), `indices` (indices demandés).
 *
 * - **course** : le premier qui trouve un élément le marque (+1), il se révèle chez tous ; quand tout est trouvé (ou
 *   à l'échéance), le meilleur score gagne (égalité : pas de gagnant).
 * - **cooperatif** : le groupe cherche ensemble ; tout trouvé avant l'échéance → `gagne`, sinon `perdu`.
 * - Échéance absolue (millisecondes, horloge du serveur) : après elle, plus rien n'est accepté.
 */
final class Trouvailles
{
    public const MODES = ['course', 'cooperatif'];

    /** Démarre la recherche (la partie passe à `playing` par ailleurs). */
    public static function demarrer(array $session, string $cle, int $total, string $mode, int $dureeSecondes, int $maintenant): array
    {
        $session['jeu'] = [
            'cle' => $cle,
            'total' => $total,
            'mode' => \in_array($mode, self::MODES, true) ? $mode : 'course',
            'echeance' => $dureeSecondes > 0 ? $maintenant + 1000 * $dureeSecondes : null,
            'trouvailles' => [],
            'fin' => null,
            'resultat' => null,
            'gagnant' => null,
        ];
        foreach ($session['players'] as $i => $joueur) {
            $session['players'][$i] = ['score' => 0, 'erreurs' => 0, 'indices' => 0] + $joueur;
            $session['players'][$i]['score'] = 0;
        }

        return $session;
    }

    public static function enCours(array $session): bool
    {
        return isset($session['jeu']) && 'playing' === ($session['status'] ?? null) && null === $session['jeu']['fin'];
    }

    public static function echue(array $session, int $maintenant): bool
    {
        $echeance = $session['jeu']['echeance'] ?? null;

        return self::enCours($session) && null !== $echeance && $maintenant >= $echeance;
    }

    /** Indices (dans le secret) des éléments déjà trouvés. @return list<int> */
    public static function trouves(array $session): array
    {
        return array_map('intval', array_keys($session['jeu']['trouvailles'] ?? []));
    }

    /**
     * Élément trouvé par un joueur. Déjà trouvé : rien ne change (`deja`).
     *
     * @return array{0: array, 1: bool} [session, deja]
     */
    public static function trouver(array $session, int $joueur, int $index, array $revele, int $maintenant): array
    {
        if (isset($session['jeu']['trouvailles'][(string) $index])) {
            return [$session, true];
        }
        $session['jeu']['trouvailles'][(string) $index] = ['joueur' => $session['players'][$joueur]['name'], 'a' => $maintenant, 'revele' => (object) $revele];
        ++$session['players'][$joueur]['score'];
        if (\count($session['jeu']['trouvailles']) >= $session['jeu']['total']) {
            $session = self::terminer($session, $maintenant);
        }

        return [$session, false];
    }

    public static function rater(array $session, int $joueur): array
    {
        ++$session['players'][$joueur]['erreurs'];

        return $session;
    }

    public static function compterIndice(array $session, int $joueur): array
    {
        ++$session['players'][$joueur]['indices'];

        return $session;
    }

    /** Fin de la recherche (tout trouvé, ou échéance) : résultat et gagnant. */
    public static function terminer(array $session, int $maintenant): array
    {
        $jeu = $session['jeu'];
        $toutTrouve = \count($jeu['trouvailles']) >= $jeu['total'];
        $jeu['fin'] = $maintenant;
        if ('cooperatif' === $jeu['mode']) {
            $jeu['resultat'] = $toutTrouve ? 'gagne' : 'perdu';
            $jeu['gagnant'] = null;
        } else {
            $jeu['resultat'] = 'termine';
            $scores = array_column($session['players'], 'score', 'name');
            $max = [] === $scores ? 0 : max($scores);
            $meilleurs = array_keys($scores, $max, true);
            $jeu['gagnant'] = $max > 0 && 1 === \count($meilleurs) ? (string) $meilleurs[0] : null;
        }
        $session['jeu'] = $jeu;
        $session['status'] = 'finished';

        return $session;
    }

    /**
     * Le joueur a-t-il gagné ? Course : seul meilleur score ; coopératif : le groupe a tout trouvé à temps.
     */
    public static function victoire(array $session, string $nom): bool
    {
        $jeu = $session['jeu'] ?? null;
        if (null === $jeu || null === $jeu['fin']) {
            return false;
        }

        return 'cooperatif' === $jeu['mode'] ? 'gagne' === $jeu['resultat'] : $jeu['gagnant'] === $nom;
    }
}
