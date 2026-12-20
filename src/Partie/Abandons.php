<?php

namespace App\Partie;

use App\Controller\SessionController;
use App\Portail\EnCeMoment;
use App\TempsReel\Presence;
use App\TempsReel\TempsReel;

/**
 * Parties abandonnées (#532) : une partie dont plus aucun joueur humain n'est là depuis plus que son délai de retour
 * ({@see Retour::suivreAbandon()}) est close, c'est-à-dire supprimée comme un groupe vide (messages vocaux effacés,
 * `partie.fermee` annoncée si elle était listée parmi les parties ouvertes, #498). Un joueur qui tente d'y revenir
 * reçoit `SESSION_INTROUVABLE` et sa reprise est effacée (librairie).
 *
 * « Là » : abonné au canal de la partie sur le hub (et pas parti). Hub muet : seuls les départs notés (`parti`)
 * comptent. Tâche planifiée `app:parties:abandons` (`src/Schedule.php`), toutes les INTERVALLE secondes.
 */
final class Abandons
{
    /** Intervalle de la tâche planifiée (secondes). */
    public const INTERVALLE = 60;

    public function __construct(
        private readonly Parties $parties,
        private readonly Presence $presence,
        private readonly Vocaux $vocaux,
        private readonly TempsReel $tempsReel,
    ) {
    }

    /** Passe en revue les parties actives ; rend le nombre de parties closes. */
    public function suivre(?int $maintenant = null): int
    {
        $closes = 0;
        foreach (array_keys($this->parties->toutes()) as $sessionId) {
            $abonnes = $this->presence->abonnes(SessionController::sessionTopic($sessionId));
            $noms = null === $abonnes ? null : array_values(array_filter(array_map(static fn (array $p): mixed => $p['joueur'] ?? null, $abonnes), 'is_string'));
            $close = $this->parties->sousVerrou($sessionId, function () use ($sessionId, $noms, $maintenant): bool {
                $session = $this->parties->get($sessionId); // relue sous le verrou : un joueur a pu revenir
                if (null === $session) {
                    return false;
                }
                [$session, $decision] = Retour::suivreAbandon($session, $noms, $maintenant ?? time());
                if (Retour::NOTER === $decision) {
                    $this->parties->annoter($sessionId, $session);
                }
                if (Retour::CLORE !== $decision) {
                    return false;
                }
                $this->parties->delete($sessionId);
                $this->vocaux->effacer($sessionId);
                if (true === ($session['ouverteAnnoncee'] ?? false)) {
                    $this->tempsReel->publier(EnCeMoment::TOPIC, 'partie.fermee', PartiesOuvertes::evenement($session));
                }

                return true;
            });
            $closes += $close ? 1 : 0;
        }

        return $closes;
    }
}
