<?php

namespace App\Partie;

use App\Gamification\ResultatsEnAttente;
use App\Portail\EnCeMoment;
use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * Enregistrement et suppression d'une partie, avec leurs suites : messages vocaux effacés, liste des parties ouvertes,
 * derniers bilans des signaux, résultats en attente. À appeler sous le verrou de la partie ({@see Parties::sousVerrou()}),
 * sur l'état relu sous ce verrou.
 */
final class EnregistrementPartie
{
    public function __construct(
        private readonly Parties $parties,
        private readonly CanalPartie $canal,
        private readonly Horloge $horloge,
        private readonly Vocaux $vocaux,
        private readonly EnCeMoment $enCeMoment,
        private readonly JournalSignaux $journalSignaux,
        private readonly ResultatsEnAttente $resultats,
    ) {
    }

    /**
     * Enregistre la partie ; rend la partie telle qu'enregistrée (avec `lastUpdate` et le numéro de l'état, `revision`), à
     * publier et à rendre au joueur sans la relire (#452, #624).
     * Parties ouvertes (#498) : annonce l'entrée de la partie dans la liste ou sa sortie ({@see PartiesOuvertes::suivre()}).
     */
    public function enregistrer(string $sessionId, array $session): array
    {
        $session['lastUpdate'] = time(); // enregistrée maintenant : active pour la liste
        [$session, $evenement] = PartiesOuvertes::suivre($session, time());
        $enregistree = $this->parties->save($sessionId, $session);
        if ('playing' !== ($session['status'] ?? null)) {
            $this->vocaux->effacer($sessionId); // messages vocaux effacés dès que la partie n'est plus en cours (#265)
        }
        if ('finished' === ($session['status'] ?? null)) {
            $this->journalSignaux->solder(Parties::cle($sessionId), $session); // derniers bilans des signaux (#609)
        }
        if (null !== $evenement) {
            $this->enCeMoment->annoncerPartie($evenement, $enregistree);
        }

        return $this->resultats->solder($sessionId, $enregistree); // joueurs qui avaient fini avant les autres (#609)
    }

    /** Enregistre la partie, la publie au groupe et répond (avec l'état à jour). */
    public function repondre(string $sessionId, array $session, array $reponse): JsonResponse
    {
        $enregistree = $this->enregistrer($sessionId, $session);
        $this->canal->publierEtat($sessionId, $enregistree);

        return new JsonResponse($reponse + ['session' => LecturePartie::publique($enregistree)]);
    }

    /** Supprime la partie : le groupe est dispersé, son nom et son code sont libres. */
    public function supprimer(string $sessionId): void
    {
        $session = $this->parties->get($sessionId);
        $this->resultats->solderAvantCloture($sessionId, $session, $this->horloge->maintenant());
        $this->parties->delete($sessionId);
        $this->vocaux->effacer($sessionId); // messages vocaux : conservation courte (#265)
        if (true === ($session['ouverteAnnoncee'] ?? false)) {
            $this->enCeMoment->annoncerPartie('partie.fermee', $session); // groupe dispersé : plus dans la liste (#498)
        }
    }
}
