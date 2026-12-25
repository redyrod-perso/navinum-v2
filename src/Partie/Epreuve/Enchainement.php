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
 *   ({@see epreuveRecente()}) ;
 * - résultat envoyé deux fois (#563 ; #577 : partie sans enchaînement comprise) : la réponse rendue au premier envoi est
 *   gardée dans son épreuve (`epreuve.recus`, visiteur → type d'événement → réponse, interne au serveur, jamais publié)
 *   et suit cette épreuve quand elle est figée ({@see resultatRecu()}, {@see retenirResultat()}). Partie sans épreuve
 *   (#587) : gardée dans la partie elle-même (`session.recus`).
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
     * l'historique, la nouvelle démarre (`Deroulement`) avec le rang suivant et son propre `debut` (ms). Ce qui était propre
     * à l'épreuve précédente chez les joueurs est effacé, et un joueur sorti pour de bon après avoir fini sa part (#609, il
     * ne restait que pour le classement) n'est plus dans la partie : les rangs des joueurs peuvent changer.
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
        $restants = array_filter($session['players'], static fn (array $j): bool => true !== ($j['sorti'] ?? null));
        $session['players'] = array_values($restants ?: $session['players']);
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
     * {@see RETARD_MAX} ms, sauf pour un visiteur dont le serveur garde encore un résultat, arrivé à temps (#629).
     */
    public static function epreuveRecente(array $session, int $rang, int $maintenant, ?string $visiteur = null): ?array
    {
        foreach (\is_array($session['epreuvesRecentes'] ?? null) ? $session['epreuvesRecentes'] : [] as $figee) {
            $fin = $figee['epreuve']['fin'] ?? null;
            $garde = null !== $visiteur && isset($figee['epreuve']['aCrediter'][$visiteur]);
            if (($figee['epreuve']['rang'] ?? null) !== $rang || !\is_int($fin) || (!$garde && $maintenant - $fin > self::RETARD_MAX)) {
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
     * Réponse déjà rendue au résultat `$type` de ce visiteur pour l'épreuve `$rang` (#563 ; null : partie sans épreuve,
     * #587), ou null au premier envoi.
     *
     * @return array<string, mixed>|null
     */
    public static function resultatRecu(array $session, ?int $rang, string $visiteur, string $type): ?array
    {
        if (null === $rang) {
            $recu = $session['recus'][$visiteur][$type] ?? null;

            return \is_array($recu) ? $recu : null;
        }
        $chemin = self::cheminEpreuve($session, $rang);
        $recu = null === $chemin ? null : (self::epreuveA($session, $chemin)['recus'][$visiteur][$type] ?? null);

        return \is_array($recu) ? $recu : null;
    }

    /**
     * Garde la réponse rendue au résultat `$type` de ce visiteur pour l'épreuve `$rang` (#563 ; null : partie sans épreuve, #587). Null si cette
     * épreuve n'est plus dans la partie (groupe reparti entre-temps) : rien à garder.
     *
     * @param array<string, mixed> $reponse
     */
    public static function retenirResultat(array $session, ?int $rang, string $visiteur, string $type, array $reponse): ?array
    {
        if ([] === $session) {
            return null; // partie supprimée entre-temps
        }
        if (null === $rang) {
            $session['recus'][$visiteur][$type] = $reponse;

            return $session;
        }
        $chemin = self::cheminEpreuve($session, $rang);
        if (null === $chemin) {
            return null;
        }
        if (-1 === $chemin) {
            $session['epreuve']['recus'][$visiteur][$type] = $reponse;
        } else {
            $session['epreuvesRecentes'][$chemin]['epreuve']['recus'][$visiteur][$type] = $reponse;
        }

        return $session;
    }

    /**
     * Résultats gardés par le serveur (`aCrediter`, #609) des épreuves finies : la courante, et les dernières terminées, où
     * restent ceux dont l'enregistrement a échoué (#629).
     *
     * @return list<array{int, string, string, array<string, mixed>}> rang de l'épreuve, visiteur, type d'événement, envoi
     */
    public static function resultatsGardes(array $session): array
    {
        $gardes = [];
        foreach ([$session['epreuve'] ?? null, ...array_column($session['epreuvesRecentes'] ?? [], 'epreuve')] as $epreuve) {
            if (null === ($epreuve['fin'] ?? null)) {
                continue;
            }
            foreach ($epreuve['aCrediter'] ?? [] as $visiteur => $envois) {
                foreach ($envois as $type => $envoi) {
                    $gardes[] = [(int) ($epreuve['rang'] ?? 1), (string) $visiteur, (string) $type, $envoi];
                }
            }
        }

        return $gardes;
    }

    /** La partie où ce résultat gardé est remplacé par `$envoi` (à retenter, #629), ou retiré (null : il est compté). */
    public static function garderResultat(array $session, int $rang, string $visiteur, string $type, ?array $envoi): array
    {
        $chemin = self::cheminEpreuve($session, $rang);
        if (null === $chemin) {
            return $session;
        }
        $epreuve = self::epreuveA($session, $chemin);
        unset($epreuve['aCrediter'][$visiteur][$type]);
        if (null !== $envoi) {
            $epreuve['aCrediter'][$visiteur][$type] = $envoi;
        }
        $epreuve['aCrediter'] = array_filter($epreuve['aCrediter'] ?? []);
        if ([] === $epreuve['aCrediter']) {
            unset($epreuve['aCrediter']);
        }
        if (-1 === $chemin) {
            $session['epreuve'] = $epreuve;
        } else {
            $session['epreuvesRecentes'][$chemin]['epreuve'] = $epreuve;
        }

        return $session;
    }

    /** Où est l'épreuve `$rang` : -1 l'épreuve courante, sinon son indice dans `epreuvesRecentes` ; null absente. */
    private static function cheminEpreuve(array $session, int $rang): ?int
    {
        if (\is_array($session['epreuve'] ?? null) && $rang === (int) ($session['epreuve']['rang'] ?? 1)) {
            return -1;
        }
        foreach (\is_array($session['epreuvesRecentes'] ?? null) ? $session['epreuvesRecentes'] : [] as $i => $figee) {
            if ($rang === ($figee['epreuve']['rang'] ?? null)) {
                return $i;
            }
        }

        return null;
    }

    private static function epreuveA(array $session, int $chemin): array
    {
        return -1 === $chemin ? $session['epreuve'] : $session['epreuvesRecentes'][$chemin]['epreuve'];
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
