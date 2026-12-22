<?php

namespace App\Partie\Epreuve;

/**
 * Épreuves successives dans une même partie (#467, `x-navinum.partie.enchainement`).
 *
 * Déclaration, à la racine du `configSchema` de l'interactif : `"x-navinum": { "partie": { "enchainement": true } }`.
 * Sans elle, rien ne change : la fin de l'épreuve termine la partie (`finished`).
 *
 * Avec elle, la partie le retient au lobby (`session.enchainement = true`) et :
 * - la fin d'une épreuve ne termine pas la partie : l'épreuve est figée (`epreuve.fin`, `resultat`, `gagnant`, scores)
 *   et la partie reste `playing` (joueurs, présence, signaux, état partagé, messages vocaux gardés) ;
 * - le leader lance l'épreuve suivante ({@see suivante()}) : elle est résolue comme au démarrage, ce qui lui est propre
 *   (trouvés, essais, erreurs, indices, passes, tirage, répartition) repart de zéro, son rang (`epreuve.rang`) monte
 *   de 1 et l'épreuve terminée rejoint l'historique court `session.epreuves` ;
 * - la partie se termine quand le leader le demande ({@see terminerPartie()}), ou après le délai d'abandon habituel ;
 * - résultat envoyé en retard (#481) : les dernières épreuves terminées sont gardées telles qu'à leur fin
 *   (`session.epreuvesRecentes`, interne au serveur, jamais publié) ; un événement de gamification qui nomme son
 *   épreuve (`epreuveRang`) est jugé sur elle si elle a fini depuis moins de {@see RETARD_MAX} ms
 *   ({@see epreuveRecente()}).
 */
final class Enchainement
{
    /** Épreuves gardées dans l'historique de la partie (les plus récentes). */
    public const HISTORIQUE_MAX = 50;

    /** Épreuves terminées gardées telles qu'à leur fin pour juger un résultat envoyé en retard (#481). */
    public const RECENTES_MAX = 3;

    /** Délai (ms) après la fin d'une épreuve pendant lequel un résultat envoyé en retard est encore jugé sur elle (#481). */
    public const RETARD_MAX = 600_000;

    /** L'interactif déclare-t-il l'enchaînement des épreuves (racine de son `configSchema`) ? */
    public static function declare(?array $schema): bool
    {
        return true === ($schema['x-navinum']['partie']['enchainement'] ?? null);
    }

    /** La partie enchaîne-t-elle ses épreuves ? */
    public static function actif(array $session): bool
    {
        return true === ($session['enchainement'] ?? false);
    }

    /**
     * Épreuve suivante (ou première, au démarrage de la partie) : l'épreuve terminée (s'il y en a une) va dans
     * l'historique, la nouvelle démarre (`Deroulement`) avec le rang suivant et son propre `debut` (ms). Ce qui était propre à l'épreuve précédente chez les joueurs est effacé.
     *
     * @param list<array{elements: list<int>, propositions?: list<mixed>}>|null $lots
     */
    public static function suivante(array $session, string $cle, array $regles, int $maintenant, ?array $lots, mixed $variante): array
    {
        $rang = 1;
        if (isset($session['epreuve'])) {
            $rang = (int) ($session['epreuve']['rang'] ?? 1) + 1;
            $session['epreuves'] = \array_slice([...($session['epreuves'] ?? []), self::resume($session)], -self::HISTORIQUE_MAX);
            $session['epreuvesRecentes'] = \array_slice([...($session['epreuvesRecentes'] ?? []), self::figer($session)], -self::RECENTES_MAX);
        }
        foreach ($session['players'] as $i => $joueur) {
            unset($session['players'][$i]['indicesVus'], $session['players'][$i]['passes']);
        }
        $session = Deroulement::demarrer($session, $cle, $regles, $maintenant, $lots);
        $session['epreuve']['rang'] = $rang;
        $session['epreuve']['debut'] = $maintenant; // durée de l'épreuve seule (gamification)
        $session['variante'] = $variante;

        return $session;
    }

    /**
     * La partie telle qu'à la fin de l'épreuve `$rang` (#481), pour juger un résultat envoyé en retard : épreuve, joueurs
     * (score, erreurs, indices de cette épreuve), éléments partagés et début de la partie remis comme ils étaient. Null
     * si l'épreuve n'est pas gardée (trop ancienne, jamais jouée, ou en cours) ou si elle a fini depuis plus de
     * {@see RETARD_MAX} ms.
     */
    public static function epreuveRecente(array $session, int $rang, int $maintenant): ?array
    {
        foreach (\is_array($session['epreuvesRecentes'] ?? null) ? $session['epreuvesRecentes'] : [] as $figee) {
            $fin = $figee['epreuve']['fin'] ?? null;
            if (($figee['epreuve']['rang'] ?? null) !== $rang || !\is_int($fin) || $maintenant - $fin > self::RETARD_MAX) {
                continue;
            }
            $session['epreuve'] = $figee['epreuve'];
            $session['players'] = $figee['players'];
            $session['repartition'] = ['partages' => $figee['partages']];

            return $session;
        }

        return null;
    }

    /**
     * Fin de la partie demandée par le leader : l'épreuve encore en cours est terminée d'abord (résultat décidé par le
     * serveur, comme à l'échéance), puis la partie passe à `finished`.
     */
    public static function terminerPartie(array $session, int $maintenant): array
    {
        if (Deroulement::enCours($session)) {
            $session = Deroulement::terminer($session, $maintenant);
        }
        $session['status'] = 'finished';

        return $session;
    }

    /**
     * Épreuve terminée telle qu'à sa fin (#481) : ce que la gamification contrôle (voir `SessionScoreVerifier`), rien
     * d'autre. Les joueurs gardent leur rang (indice de coopération).
     *
     * @return array{epreuve: array, players: list<array>, partages: array}
     */
    private static function figer(array $session): array
    {
        $epreuve = $session['epreuve'];
        $epreuve['rang'] = (int) ($epreuve['rang'] ?? 1);

        return [
            'epreuve' => $epreuve,
            'players' => array_map(static fn (array $j): array => array_intersect_key($j, array_flip(['name', 'visiteur', 'score', 'erreurs', 'indices'])), array_values($session['players'])),
            'partages' => (array) ($session['repartition']['partages'] ?? []),
        ];
    }

    /**
     * Résumé d'une épreuve pour l'historique : clé, rang, résultat, gagnant, éléments trouvés par le groupe et score
     * de chaque joueur (libellé → score).
     *
     * @return array{rang: int, cle: string, resultat: ?string, gagnant: ?string, fin: ?int, scores: object}
     */
    private static function resume(array $session): array
    {
        $epreuve = $session['epreuve'];
        $scores = [];
        foreach ($session['players'] as $joueur) {
            $scores[(string) $joueur['name']] = (int) ($joueur['score'] ?? 0);
        }

        return [
            'rang' => (int) ($epreuve['rang'] ?? 1),
            'cle' => (string) $epreuve['cle'],
            'resultat' => $epreuve['resultat'] ?? null,
            'gagnant' => $epreuve['gagnant'] ?? null,
            'fin' => $epreuve['fin'] ?? null,
            'scores' => (object) $scores,
        ];
    }
}
