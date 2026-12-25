<?php

namespace App\Partie;

use App\Controller\SessionController;
use App\Portail\EnCeMoment;
use App\TempsReel\Presence;

/**
 * Parties abandonnées (#532) : une partie dont plus aucun joueur humain n'est là depuis plus que son délai de retour
 * ({@see Retour::suivreAbandon()}) est close, c'est-à-dire supprimée comme un groupe vide (messages vocaux effacés,
 * `partie.fermee` annoncée si elle était listée parmi les parties ouvertes, #498). Un joueur qui tente d'y revenir
 * reçoit `SESSION_INTROUVABLE` et sa reprise est effacée (librairie).
 *
 * Partie d'un rendez-vous programmé (#501) : pas close tant qu'elle attend des joueurs ({@see AttenteRendezVous}) ; sans
 * joueur à la fin de l'attente, elle l'est au passage suivant.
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
        private readonly EnCeMoment $enCeMoment,
        private readonly Lobbies $lobbies,
    ) {
    }

    /** Passe en revue les parties actives, sauf celles qui sont finies ; rend le nombre de parties closes. */
    public function suivre(?int $maintenant = null): int
    {
        $closes = 0;
        foreach ($this->parties->aSuivre() as $sessionId) {
            $abonnes = $this->presence->abonnes(SessionController::sessionTopic($sessionId));
            $noms = null === $abonnes ? null : array_values(array_filter(array_map(static fn (array $p): mixed => $p['joueur'] ?? null, $abonnes), 'is_string'));
            $close = $this->parties->sousVerrou($sessionId, function () use ($sessionId, $noms, $maintenant): bool {
                $session = $this->parties->get($sessionId); // relue sous le verrou : un joueur a pu revenir
                if (null === $session) {
                    return false;
                }
                if (AttenteRendezVous::sansHote($session, $maintenant ?? time())) {
                    return false; // rendez-vous qui attend son premier joueur (#501)
                }
                [$session, $decision] = Retour::suivreAbandon($session, $noms, $maintenant ?? time());
                if (Retour::NOTER === $decision) {
                    $this->parties->annoter($sessionId, $session);
                }
                if (Retour::CLORE !== $decision) {
                    return false;
                }
                if (AttenteRendezVous::enAttente($session, $maintenant ?? time())) {
                    // Rendez-vous (#501) dont les joueurs sont partis avant la fin de l'attente : il attend de nouveau
                    [$session, $evenement] = PartiesOuvertes::suivre($this->lobbies->sansHote($session), $maintenant ?? time());
                    $this->parties->save($sessionId, $session);
                    if (null !== $evenement) {
                        $this->enCeMoment->annoncerPartie($evenement, $session);
                    }

                    return false;
                }
                $this->parties->delete($sessionId);
                $this->vocaux->effacer($sessionId);
                if (true === ($session['ouverteAnnoncee'] ?? false)) {
                    $this->enCeMoment->annoncerPartie('partie.fermee', $session);
                }

                return true;
            });
            $closes += $close ? 1 : 0;
        }

        return $closes;
    }
}
