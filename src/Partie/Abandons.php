<?php

namespace App\Partie;

use App\Controller\SessionController;
use App\Gamification\ResultatsEnAttente;
use App\Partie\Epreuve\Deroulement;
use App\Portail\EnCeMoment;
use App\TempsReel\Presence;
use App\TempsReel\TempsReel;
use Psr\Clock\ClockInterface;

/**
 * Parties abandonnées (#532) : une partie dont plus aucun joueur humain n'est là depuis plus que son délai de retour
 * ({@see Retour::suivreAbandon()}) est close, c'est-à-dire supprimée comme un groupe vide (messages vocaux effacés,
 * `partie.fermee` annoncée si elle était listée parmi les parties ouvertes, #498). Un joueur qui tente d'y revenir
 * reçoit `SESSION_INTROUVABLE` et sa reprise est effacée (librairie).
 *
 * Partie d'un rendez-vous programmé (#501) : pas close tant qu'elle attend des joueurs ({@see AttenteRendezVous}) ; sans
 * joueur à la fin de l'attente, elle l'est au passage suivant.
 *
 * Dernier joueur attendu parti (#609) : dans une épreuve où chacun répond de son côté, un joueur qui a fermé sa page reste
 * attendu pendant le délai de retour ; passé ce délai, l'épreuve finit pour ceux qui ont fini leur part
 * ({@see Deroulement::plusPersonneAttendu()}).
 *
 * Résultat gardé dont l'enregistrement a échoué (#629) : retenté ici, à l'heure prévue, même dans une partie finie et sans le
 * joueur ({@see ResultatsEnAttente::solder()}).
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
        private readonly TempsReel $tempsReel,
        private readonly JournalSignaux $journalSignaux,
        private readonly ClockInterface $clock,
        private readonly ResultatsEnAttente $resultats,
    ) {
    }

    /** Passe en revue les parties actives, sauf celles qui sont finies et dont tout est compté ; rend le nombre de parties closes. */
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
                $session = $this->resultats->solder($sessionId, $session); // résultats dont l'enregistrement a échoué (#629)
                if (AttenteRendezVous::sansHote($session, $maintenant ?? time())) {
                    return false; // rendez-vous qui attend son premier joueur (#501)
                }
                if (Deroulement::plusPersonneAttendu($session, $maintenant ?? time())) {
                    $this->finir($sessionId, $session);

                    return false; // partie finie : gardée (écran de fin)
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
                $this->resultats->solderAvantCloture($sessionId, $session, $this->heure());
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

    /** Heure du serveur (ms). */
    private function heure(): int
    {
        return (int) $this->clock->now()->format('Uv');
    }

    /** Fin de l'épreuve, décidée sans action d'un joueur : enregistrée et annoncée au groupe. */
    private function finir(string $sessionId, array $session): void
    {
        $session = $this->resultats->solder($sessionId, $this->parties->save($sessionId, Deroulement::terminer($session, $this->heure(), departs: true)));
        if ('playing' !== $session['status']) {
            $this->vocaux->effacer($sessionId);
            $this->journalSignaux->solder(Parties::cle($sessionId), $session);
        }
        $this->tempsReel->publier(SessionController::sessionTopic($sessionId), 'partie.etat', ['session' => SessionController::publique($session)], journal: [
            'partie' => \is_string($session['code'] ?? null) ? $session['code'] : null,
            'emetteur' => null,
        ]);
    }
}
