<?php

namespace App\Controller\Api;

use App\Partie\AccesPartie;
use App\Partie\ConfigurationPartie;
use App\Partie\EnregistrementPartie;
use App\Partie\Horloge;
use App\Partie\LecturePartie;
use App\Partie\Parties;
use App\Partie\PartsReparties;
use App\Partie\Refus;
use App\Partie\Repartition;
use App\Security\PorteeDeSession;
use App\Service\ConfigSchema;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Informations réparties d'une partie (#257, `Repartition`) : les listes secrètes déclarées `x-navinum.repartition` sont
 * réparties entre les joueurs au démarrage ; `GET /api/session/{id}/part` rend sa part au seul joueur qui la demande (jamais
 * publiée), `POST /api/session/{id}/partager` rend un élément public (`session.repartition.partages`). Quand une part
 * change (départ, absence constatée par le serveur), {@see PartsReparties} prévient les joueurs concernés.
 */
class PartieRepartitionController extends AbstractController
{
    public function __construct(
        private readonly AccesPartie $acces,
        private readonly Parties $sessions,
        private readonly ConfigurationPartie $configurations,
        private readonly EnregistrementPartie $enregistrement,
        private readonly PartsReparties $parts,
        private readonly Horloge $horloge,
    ) {
    }

    /**
     * Part du joueur (#257) : `{ part: [{ element, valeur }], partages: [{ element, joueur, valeur, a }] }`, seulement
     * pour lui (jamais publiée). Avant de répondre, le serveur constate la présence du groupe (hub Mercure) : la part
     * d'un joueur absent depuis `x-navinum.repartition.absence` secondes est redistribuée aux présents. Partie sans
     * informations réparties : part vide.
     */
    #[Route('/api/session/{sessionId}/part', name: 'api_session_part', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function part(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecRepartition($sessionId, function (array $session, string $visiteur, ?array $partie) use ($sessionId): JsonResponse {
            if (isset($session['repartition']) && 'playing' === ($session['status'] ?? null)) {
                $session = $this->parts->constaterPresence($sessionId, $session);
            }
            $part = [];
            foreach (Repartition::pointeurs($session['repartition'] ?? [], $visiteur) as $pointeur) {
                $part[] = ['element' => $pointeur, 'valeur' => null !== $partie ? (ConfigSchema::noeud($partie['schema'], $partie['config'], $pointeur) ?? ['valeur' => null])['valeur'] : null];
            }

            return new JsonResponse(['part' => $part, 'partages' => Repartition::publique($session['repartition'] ?? [])['partages']]);
        }));
    }

    /**
     * Partage un élément de sa part (#257) : corps `{ element }` (pointeur reçu dans la part). Il devient public dans la
     * partie (`session.repartition.partages`, publié `partie.etat`). Élément hors de sa part : 403 `NON_AUTORISE`.
     * Partie en cours seulement. → `{ partage, session }`.
     */
    #[Route('/api/session/{sessionId}/partager', name: 'api_session_partager', methods: ['POST'])]
    public function partager(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $data = json_decode($request->getContent(), true);
        $element = \is_array($data) ? ($data['element'] ?? null) : null;
        if (!\is_string($element) || '' === $element || \strlen($element) > 500) {
            return Refus::erreur('Élément à partager attendu (celui reçu dans ta part).', 'VALIDATION', 400);
        }

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecRepartition($sessionId, function (array $session, string $visiteur, ?array $partie) use ($sessionId, $element): JsonResponse {
            if ('playing' !== ($session['status'] ?? null)) {
                return Refus::erreur('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409);
            }
            if (!\in_array($element, Repartition::pointeurs($session['repartition'] ?? [], $visiteur), true) || null === $partie) {
                return Refus::erreur('Cet élément ne fait pas partie de ta part.', 'NON_AUTORISE', 403);
            }
            $index = (int) LecturePartie::indexJoueur($session, $visiteur);
            $valeur = (ConfigSchema::noeud($partie['schema'], $partie['config'], $element) ?? ['valeur' => null])['valeur'];
            $session['repartition'] = Repartition::partager($session['repartition'], $element, (string) $session['players'][$index]['name'], $valeur, $this->horloge->maintenant());
            $partage = ['element' => $element] + (array) ((array) $session['repartition']['partages'])[$element];

            return $this->enregistrement->repondre($sessionId, $session, ['partage' => $partage]);
        }));
    }

    /**
     * Contrôles communs de la part et du partage : joueur identifié, partie existante, joueur du groupe.
     *
     * @param callable(array, string, ?array): JsonResponse $action reçoit la partie, le visiteur et la configuration
     */
    private function avecRepartition(string $sessionId, callable $action): JsonResponse
    {
        $acces = $this->acces->joueur($sessionId);
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, , $visiteur] = $acces;

        return $action($session, $visiteur, isset($session['repartition']) ? $this->configurations->resoudre($session) : null);
    }
}
