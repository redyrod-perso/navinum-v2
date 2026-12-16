<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Partie\Epreuve\Cooperation;
use App\Partie\Epreuve\Deroulement;
use App\Partie\Epreuve\Tirage;
use App\Partie\Parties;

/**
 * Contrôle anti-triche des événements de fin de partie multijoueur.
 *
 * Pour les événements listés dans `scoreSession` des règles de l'interactif, le payload déclaré par le navigateur est
 * complété par les valeurs que le serveur contrôle, qui l'emportent toujours. La partie est celle du groupe
 * `payload.groupe` pour l'interactif lancé (#146) ; le joueur est le visiteur crédité par l'événement (#58).
 *
 * - Partie avec une **épreuve** (éléments secrets vérifiés par le serveur, `Partie/Epreuve`) : `score` (éléments
 *   trouvés par le joueur), `total`, `trouvesEquipe`, `erreurs`, `indices`, `mode`, `victoire` (course : seul meilleur
 *   score ; coopératif : tout trouvé à temps), `termine`, `duree` (secondes, début → fin côté serveur), `restant` (secondes
 *   qui restaient avant l'échéance à la fin, null sans échéance ou partie en cours), `indicesEquipe` (indices demandés
 *   par tout le groupe), `cooperation` (indice de coopération du joueur, #283), `joueurs`, `lotsTrouves` et
 *   `lotsSansErreur` (tirage par lots d'une épreuve partagée, #348 : lots tout trouvés par le groupe, et ceux-là sans
 *   aucune réponse fausse ; null sans lots), et les seuils
 *   `medailles.*` de la configuration du lancement (les règles de médailles peuvent ainsi être réglées par
 *   `configSchema`) ;
 * - partie sans épreuve : seuls `score` (contrôlé point par point, +1 au plus par appel) et `joueurs` sont fiables ;
 *   `total` (null) et `victoire` (false) déclarés par le navigateur sont ignorés, `verifie` false. Un jeu qui veut des
 *   récompenses au total ou à la victoire déclare une épreuve ;
 * - épreuves enchaînées (#467, `x-navinum.partie.enchainement`) : chaque épreuve compte à part ; ces valeurs sont
 *   celles de l'épreuve **en cours ou juste terminée** (`epreuveRang` : son rang, 1 pour la première ; `duree` depuis son
 *   propre début) : le jeu envoie son événement de fin d'épreuve avant de lancer la suivante ;
 * - session ou joueur introuvable : score 0, pas de victoire, `verifie` false.
 *
 * Les autres événements sont transmis tels quels.
 */
final class SessionScoreVerifier
{
    public function __construct(private readonly Parties $sessions)
    {
    }

    /**
     * @param string|null $visiteur Identifiant du visiteur crédité (celui qui joue), null si personne ne l'est
     */
    public function verifier(LaunchToken $token, string $type, array $payload, ?string $visiteur): array
    {
        $types = $token->getInteractif()->getGamification()['scoreSession'] ?? [];
        $concerne = false;
        foreach (\is_array($types) ? $types : [] as $pattern) {
            $concerne = $concerne || (\is_string($pattern) && GamificationEngine::matches($pattern, $type));
        }
        if (!$concerne) {
            return $payload;
        }

        $groupe = \is_string($payload['groupe'] ?? null) ? $payload['groupe'] : null;
        $session = null !== $groupe && '' !== $groupe ? $this->sessions->get(Parties::id($groupe, $token->getInteractif()->getId()->toRfc4122())) : null;
        $joueur = null;
        $rang = null;
        foreach ($session['players'] ?? [] as $i => $player) {
            if (null !== $visiteur && ($player['visiteur'] ?? null) === $visiteur) {
                $joueur = $player;
                $rang = $i;
            }
        }
        if (null === $joueur) {
            return ['score' => 0, 'victoire' => false, 'verifie' => false] + $payload;
        }

        $score = max(0, (int) ($joueur['score'] ?? 0));
        if (isset($session['epreuve']) && \is_array($session['epreuve'])) {
            return $this->epreuve($token, $session, $joueur, (int) $rang, $score) + $payload;
        }

        // Sans épreuve, seul le score est contrôlé : ni total ni victoire déclarés par le navigateur ne sont crus
        return [
            'score' => $score,
            'total' => null,
            'victoire' => false,
            'joueurs' => \count($session['players'] ?? []),
            'verifie' => false,
        ] + $payload;
    }

    /** Résultat contrôlé d'une épreuve (tout vient de la partie et de la configuration du lancement). */
    private function epreuve(LaunchToken $token, array $session, array $joueur, int $rang, int $score): array
    {
        $epreuve = $session['epreuve'];
        $fin = \is_int($epreuve['fin'] ?? null) ? $epreuve['fin'] : null;
        $echeance = \is_int($epreuve['echeance'] ?? null) ? $epreuve['echeance'] : null;
        // Épreuves enchaînées (#467) : chaque épreuve a son début ; sinon, celui de la partie
        $debut = \is_int($epreuve['debut'] ?? null) ? $epreuve['debut'] : (\is_int($session['debut'] ?? null) ? $session['debut'] : null);
        // Épreuves enchaînées (#467) : chaque épreuve a son début ; sinon, celui de la partie
        $debut = \is_int($epreuve['debut'] ?? null) ? $epreuve['debut'] : (\is_int($session['debut'] ?? null) ? $session['debut'] : null);
        $lots = Tirage::lotsTrouves($session);
        $seuils = [];
        foreach (\is_array($token->getConfig()['medailles'] ?? null) ? $token->getConfig()['medailles'] : [] as $nom => $valeur) {
            if (\is_string($nom) && preg_match('/^[a-zA-Z][a-zA-Z0-9]*$/', $nom) && (is_numeric($valeur) || \is_bool($valeur))) {
                $seuils[$nom] = $valeur;
            }
        }

        return [
            'score' => $score,
            'total' => (int) ($epreuve['total'] ?? 0),
            'epreuveRang' => (int) ($epreuve['rang'] ?? 1),
            'trouvesEquipe' => $this->trouvesEquipe($session),
            'erreurs' => max(0, (int) ($joueur['erreurs'] ?? 0)),
            'indices' => max(0, (int) ($joueur['indices'] ?? 0)),
            'mode' => (string) ($epreuve['mode'] ?? 'course'),
            'victoire' => Deroulement::victoire($session, (string) $joueur['name']),
            'termine' => null !== $fin,
            'duree' => null !== $fin && null !== $debut ? (int) round(($fin - $debut) / 1000) : null,
            'restant' => null !== $fin && null !== $echeance ? max(0, intdiv($echeance - $fin, 1000)) : null,
            'indicesEquipe' => array_sum(array_map(static fn (array $j): int => max(0, (int) ($j['indices'] ?? 0)), $session['players'] ?? [])),
            'cooperation' => Cooperation::cooperation($session, $rang),
            'joueurs' => \count($session['players'] ?? []),
            'lotsTrouves' => $lots['trouves'] ?? null,
            'lotsSansErreur' => $lots['sansErreur'] ?? null,
            'verifie' => true,
        ] + $seuils; // les valeurs contrôlées l'emportent toujours sur un seuil du même nom
    }

    /** Éléments trouvés par le groupe : épreuve partagée, ceux du groupe ; sinon, la somme des scores. */
    private function trouvesEquipe(array $session): int
    {
        if ($session['epreuve']['partage'] ?? true) {
            return \count((array) ($session['epreuve']['resolus'] ?? []));
        }

        return array_sum(array_map(static fn (array $j): int => max(0, (int) ($j['score'] ?? 0)), $session['players'] ?? []));
    }
}
