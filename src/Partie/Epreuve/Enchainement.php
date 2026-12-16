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
 * - la partie se termine quand le leader le demande ({@see terminerPartie()}), ou après le délai d'abandon habituel.
 */
final class Enchainement
{
    /** Épreuves gardées dans l'historique de la partie (les plus récentes). */
    public const HISTORIQUE_MAX = 50;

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
