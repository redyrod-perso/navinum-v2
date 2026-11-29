<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Partie\Trouvailles;
use App\Service\QuizSessions;

/**
 * Contrôle anti-triche des événements de fin de partie multijoueur.
 *
 * Pour les événements listés dans `scoreSession` des règles de l'interactif (ex. `quiz.completed`), le score
 * déclaré par le navigateur est remplacé par celui de la session de jeu, que le serveur contrôle déjà point par
 * point (+1 au plus par bonne réponse, pendant la partie) :
 * - `score` : score du joueur dans la session (`payload.groupe`, partie de l'interactif lancé, #146) ; le joueur est le visiteur crédité par l'événement
 *   (#58 : reconnu par son jeton visiteur, pas par son nom) ;
 * - `total` : nombre de questions du thème joué, d'après la configuration du lancement ;
 * - `victoire` : score >= total ; `joueurs` : nombre de joueurs de la session ;
 * - `verifie` : true. Session ou joueur introuvable : score 0, pas de victoire, `verifie` false.
 *
 * Jeu à trouvailles (#100, partie avec `jeu`) : `score` (éléments trouvés par le joueur), `total`, `trouveesEquipe`,
 * `erreurs`, `indices`, `mode`, `victoire` (course : seul meilleur score ; coopératif : tout trouvé à temps), `duree`
 * (secondes, début → fin côté serveur), `joueurs`, et les seuils `medailles.*` de la configuration du lancement (les
 * règles de médailles peuvent ainsi être réglées par `configSchema`).
 *
 * Les autres événements sont transmis tels quels.
 */
final class SessionScoreVerifier
{
    public function __construct(private readonly QuizSessions $sessions)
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
        $session = null !== $groupe && '' !== $groupe ? $this->sessions->get(QuizSessions::id($groupe, $token->getInteractif()->getId()->toRfc4122())) : null;
        $joueur = null;
        foreach ($session['players'] ?? [] as $player) {
            if (null !== $visiteur && ($player['visiteur'] ?? null) === $visiteur) {
                $joueur = $player;
            }
        }
        if (null === $joueur) {
            return ['score' => 0, 'victoire' => false, 'verifie' => false] + $payload;
        }

        $score = max(0, (int) ($joueur['score'] ?? 0));
        if (isset($session['jeu']) && \is_array($session['jeu'])) {
            return $this->trouvailles($token, $session, $joueur, $score) + $payload;
        }
        $total = $this->total($token, $session);

        return [
            'score' => $score,
            'total' => $total ?? ($payload['total'] ?? null),
            'victoire' => null !== $total && $total > 0 && $score >= $total,
            'joueurs' => \count($session['players'] ?? []),
            'verifie' => null !== $total,
        ] + $payload;
    }

    /** Résultat contrôlé d'un jeu à trouvailles (tout vient de la partie et de la configuration du lancement). */
    private function trouvailles(LaunchToken $token, array $session, array $joueur, int $score): array
    {
        $jeu = $session['jeu'];
        $fin = \is_int($jeu['fin'] ?? null) ? $jeu['fin'] : null;
        $seuils = [];
        foreach (\is_array($token->getConfig()['medailles'] ?? null) ? $token->getConfig()['medailles'] : [] as $nom => $valeur) {
            if (\is_string($nom) && preg_match('/^[a-zA-Z][a-zA-Z0-9]*$/', $nom) && (is_numeric($valeur) || \is_bool($valeur))) {
                $seuils[$nom] = $valeur;
            }
        }

        return [
            'score' => $score,
            'total' => (int) ($jeu['total'] ?? 0),
            'trouveesEquipe' => \count($jeu['trouvailles'] ?? []),
            'erreurs' => max(0, (int) ($joueur['erreurs'] ?? 0)),
            'indices' => max(0, (int) ($joueur['indices'] ?? 0)),
            'mode' => (string) ($jeu['mode'] ?? 'course'),
            'victoire' => Trouvailles::victoire($session, (string) $joueur['name']),
            'termine' => null !== $fin,
            'duree' => null !== $fin && \is_int($session['debut'] ?? null) ? (int) round(($fin - $session['debut']) / 1000) : null,
            'joueurs' => \count($session['players'] ?? []),
            'verifie' => true,
        ] + $seuils; // les valeurs contrôlées l'emportent toujours sur un seuil du même nom
    }

    /** Nombre de questions de la partie : questions du thème joué, limitées à `nbQuestions` de la configuration. */
    private function total(LaunchToken $token, array $session): ?int
    {
        $config = $token->getConfig();
        foreach (\is_array($config['themes'] ?? null) ? $config['themes'] : [] as $theme) {
            if (\is_array($theme) && (string) ($theme['id'] ?? '') === (string) ($session['theme'] ?? '') && \is_array($theme['questions'] ?? null)) {
                $n = \count($theme['questions']);
                $max = is_numeric($config['nbQuestions'] ?? null) ? (int) $config['nbQuestions'] : $n;

                return min($n, max(1, $max));
            }
        }

        return null;
    }
}
