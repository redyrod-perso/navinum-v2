<?php

namespace App\Controller\Api;

use App\Partie\AccesPartie;
use App\Partie\CanalPartie;
use App\Partie\EnregistrementPartie;
use App\Partie\EntreePartie;
use App\Partie\EtapePartie;
use App\Partie\InvitationsNominatives;
use App\Partie\LecturePartie;
use App\Partie\Parties;
use App\Partie\Places;
use App\Partie\Refus;
use App\Portail\EnCeMoment;
use App\Portail\QrCodes;
use App\Security\PorteeDeSession;
use App\TempsReel\TempsReel;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Invitations à une partie : nominatives (#426 : envoi, liste, réponse ; règles : {@see InvitationsNominatives}) et QR code du
 * lien d'invitation (#649).
 */
class PartieInvitationsController extends AbstractController
{
    public function __construct(
        private readonly AccesPartie $acces,
        private readonly Parties $sessions,
        private readonly EntreePartie $entree,
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
        private readonly EtapePartie $etapes,
        private readonly EnCeMoment $enCeMoment,
        private readonly TempsReel $tempsReel,
        #[Autowire(service: 'limiter.invitation_envoi')] private readonly RateLimiterFactory $invitationLimiter,
        #[Autowire(service: 'limiter.invitation_reponse')] private readonly RateLimiterFactory $reponseLimiter,
        #[Autowire(service: 'limiter.invitation_qr')] private readonly RateLimiterFactory $qrLimiter,
    ) {
    }

    /**
     * QR code du lien d'invitation (#649), pour le créateur dans le lobby. Le serveur construit lui-même le lien
     * ({@see EtapePartie::lienInvitation()}) : l'appelant désigne sa partie, jamais une adresse. → `{ lien, image }`
     * (`image` : SVG en `data:`). Refus : 401 `NON_IDENTIFIE`, 429 `TROP_DE_REQUETES`, 404 `SESSION_INTROUVABLE`, 403
     * `NON_AUTORISE` ou `NON_LEADER`, 409 `PARTIE_DEMARREE`, `ETAPE_INACCESSIBLE` (injouable depuis un autre appareil : borne…).
     */
    #[Route('/api/session/{sessionId}/invitation-qr', name: 'api_session_invitation_qr', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function invitationQr(string $sessionId, Request $request): JsonResponse
    {
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        if (!$this->qrLimiter->create($visiteur)->consume()->isAccepted()) {
            return Refus::erreur('Trop de demandes : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
        }
        $acces = $this->acces->joueur($this->acces->cle($sessionId, $request));
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, $index] = $acces;
        if (($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return Refus::erreur('Seul le créateur de la partie peut inviter des joueurs.', 'NON_LEADER', 403);
        }
        if ('lobby' !== ($session['status'] ?? null)) {
            return Refus::erreur('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
        }
        $lien = $this->etapes->lienInvitation($session);
        if (null === $lien) {
            return Refus::erreur('Cette partie ne peut pas être rejointe depuis un autre appareil.', 'ETAPE_INACCESSIBLE', 409);
        }

        return new JsonResponse(['lien' => $lien, 'image' => 'data:image/svg+xml;base64,'.base64_encode(QrCodes::svg($lien))]);
    }

    /**
     * Invitations nominatives (#426, {@see InvitationsNominatives}) : le créateur, dans le lobby, invite des joueurs
     * présents qui se montrent aux autres. Corps `{ cles: [..] }` : clés rendues par la présence
     * (`/api/portail/presence/visibles`, propres à celui qui invite). Chaque invitation réserve une place pendant
     * InvitationsNominatives::DUREE secondes ; l'invité la reçoit sur son canal (`invitation.recue`).
     * → `{ session, invites, indisponibles }`. Refus : 400 `VALIDATION`, 401 `NON_IDENTIFIE`, 403 `NON_LEADER`,
     * 404 `SESSION_INTROUVABLE`, 409 `PARTIE_DEMARREE`, `GROUPE_COMPLET` (pas assez de places), `JOUEUR_INDISPONIBLE`
     * (aucun des joueurs n'est encore là ni libre), 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/session/{sessionId}/inviter', name: 'api_session_inviter', methods: ['POST'])]
    public function inviter(string $sessionId, Request $request): JsonResponse
    {
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        $data = json_decode($request->getContent(), true);
        $cles = \is_array($data) ? ($data['cles'] ?? null) : null;
        if (!\is_array($cles) || [] === $cles || \count($cles) > InvitationsNominatives::MAX || !array_is_list($cles)
            || [] !== array_filter($cles, static fn ($c) => !\is_string($c))) {
            return Refus::erreur(\sprintf('Liste des joueurs à inviter invalide (1 à %d).', InvitationsNominatives::MAX), 'VALIDATION', 400);
        }
        if (!$this->invitationLimiter->create($visiteur)->consume(\count($cles))->isAccepted()) {
            return Refus::erreur('Trop d\'invitations envoyées : réessaie dans une minute.', 'TROP_DE_REQUETES', 429);
        }
        $sessionId = $this->acces->cle($sessionId, $request);

        return $this->sessions->sousVerrou($sessionId, fn () => $this->envoyerInvitations($sessionId, array_values(array_unique($cles)), $visiteur));
    }

    /** @param list<string> $cles */
    private function envoyerInvitations(string $sessionId, array $cles, string $visiteur): JsonResponse
    {
        $session = $this->sessions->get($sessionId);
        if (null === $session || LecturePartie::estFinie($session)) {
            return Refus::introuvable();
        }
        if ('lobby' !== $session['status']) {
            return Refus::erreur('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
        }
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null === $index || ($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return Refus::erreur('Seul le créateur de la partie peut inviter des joueurs.', 'NON_LEADER', 403);
        }
        $maintenant = time();
        $session = InvitationsNominatives::purger($session, $maintenant);
        $invites = [];
        foreach ($cles as $cle) {
            $joueur = $this->enCeMoment->invitable($visiteur, $cle);
            if (null === $joueur || isset($invites[$joueur['visiteur']]) || null !== LecturePartie::indexJoueur($session, $joueur['visiteur'])
                || EntreePartie::exclu($session, $joueur['visiteur']) || null !== InvitationsNominatives::de($session, $joueur['visiteur'], $maintenant)) {
                continue; // parti, caché, déjà dans la partie, exclu ou déjà invité
            }
            $invites[$joueur['visiteur']] = $joueur['pseudo'];
        }
        if ([] === $invites) {
            return Refus::erreur('Ces joueurs ne sont plus disponibles.', 'JOUEUR_INDISPONIBLE', 409);
        }
        $max = $session['maxPlayers'] ?? Places::DEFAUT;
        if (InvitationsNominatives::placesPrises($session, $maintenant) + \count($invites) > $max) {
            return Refus::erreur(\sprintf('Pas assez de places libres : %d joueurs au plus, invitations en attente comprises.', $max), 'GROUPE_COMPLET', 409);
        }
        $envoyees = [];
        foreach ($invites as $invite => $pseudo) {
            [$session, $envoyees[]] = InvitationsNominatives::ajouter($session, (string) $invite, $pseudo, $maintenant);
        }
        $session = $this->enregistrement->enregistrer($sessionId, $session);
        $this->canal->publierEtat($sessionId, $session, LecturePartie::nomDuJoueur($session, $index));
        foreach ($envoyees as $invitation) {
            $this->tempsReel->publier(InvitationsNominatives::topic($invitation['visiteur']), 'invitation.recue', ['invitation' => $this->invitationRecue($session, $invitation, $maintenant)], journal: ['partie' => $session['code'] ?? null, 'emetteur' => LecturePartie::nomDuJoueur($session, $index)]);
        }

        return new JsonResponse(['session' => LecturePartie::publique($session), 'invites' => \count($envoyees), 'indisponibles' => \count($cles) - \count($envoyees)]);
    }

    /**
     * Invitation telle que la voit l'invité : qui invite, à quel interactif, joueurs déjà là, temps restant. Jamais le
     * code de la partie : l'invité y entre en acceptant.
     */
    private function invitationRecue(array $session, array $invitation, int $maintenant): array
    {
        return [
            'id' => $invitation['id'],
            'de' => $session['leader'] ?? null,
            'interactif' => $session['interactif'] ?? null,
            'etape' => $this->etapes->titre($session), // #591 : « Bordeaux vers 1880 »
            'joueurs' => array_values(array_map(static fn (array $p) => (string) ($p['name'] ?? ''), $session['players'] ?? [])),
            'joueursMax' => $session['maxPlayers'] ?? Places::DEFAUT,
            'expireDans' => $invitation['expire'] - $maintenant,
        ];
    }

    /**
     * Invitations nominatives reçues par le visiteur qui appelle (#426), encore valables, avec l'autorisation de suivre
     * son canal (`invitation.recue` → `{ invitation }`, `invitation.annulee` → `{ id }`). Filtre facultatif
     * `?interactif=` (celui qui affiche les invitations). → `{ invitations: [{ id, de, interactif, etape, joueurs,
     * joueursMax, expireDans }], mercure: { hub, jeton, expire, topic } }`. Refus : 401 `NON_IDENTIFIE`, 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/invitations', name: 'api_invitations', methods: ['GET'])]
    public function invitationsRecues(Request $request): JsonResponse
    {
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        if (!$this->reponseLimiter->create($visiteur)->consume()->isAccepted()) {
            return Refus::erreur('Trop de demandes : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
        }
        $filtre = $request->query->get('interactif');
        $maintenant = time();
        $invitations = [];
        foreach ($this->sessions->avecInvitation($visiteur, $maintenant) as $session) {
            if (LecturePartie::estFinie($session) || (\is_string($filtre) && '' !== $filtre && ($session['interactif'] ?? null) !== $filtre)) {
                continue;
            }
            $invitations[] = $this->invitationRecue($session, InvitationsNominatives::de($session, $visiteur, $maintenant), $maintenant);
        }
        usort($invitations, static fn (array $a, array $b) => $b['expireDans'] <=> $a['expireDans']); // la plus récente d'abord
        $topic = InvitationsNominatives::topic($visiteur);

        return new JsonResponse([
            'invitations' => $invitations,
            'mercure' => $this->tempsReel->abonnement([$topic], [], journal: false) + ['topic' => $topic],
        ]);
    }

    /**
     * Accepter une invitation nominative (#426) : l'invité entre dans la partie, à la place réservée. Corps
     * `{ playerName, launchToken?, interactif? }`. → comme `join` : `{ sessionId, session, mercure }`. Refus : 400 `VALIDATION`, 401
     * `NON_IDENTIFIE`, 404 `INVITATION_INTROUVABLE` (expirée, annulée au lancement, partie fermée), 409 `NOM_DEJA_PRIS`,
     * 403 `EXCLU`, 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/invitations/{id}/accepter', name: 'api_invitation_accepter', methods: ['POST'])]
    public function accepterInvitation(string $id, Request $request): JsonResponse
    {
        return $this->repondreInvitation($id, $request, true);
    }

    /**
     * Refuser une invitation nominative (#426) : la place est libérée, le créateur le voit (`partie.etat`).
     * → `{ status: 'ok' }`. Refus : 401 `NON_IDENTIFIE`, 404 `INVITATION_INTROUVABLE`, 429 `TROP_DE_REQUETES`.
     */
    #[Route('/api/invitations/{id}/refuser', name: 'api_invitation_refuser', methods: ['POST'])]
    public function refuserInvitation(string $id, Request $request): JsonResponse
    {
        return $this->repondreInvitation($id, $request, false);
    }

    private function repondreInvitation(string $id, Request $request, bool $accepter): JsonResponse
    {
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        $playerName = null;
        $data = [];
        if ($accepter) {
            $data = json_decode($request->getContent(), true);
            $data = \is_array($data) ? $data : [];
            $playerName = \is_string($data['playerName'] ?? null) ? trim($data['playerName']) : '';
            if ('' === $playerName) {
                return Refus::erreur('Nom du joueur manquant', 'VALIDATION', 400);
            }
        }
        if (!$this->reponseLimiter->create($visiteur)->consume()->isAccepted()) {
            return Refus::erreur('Trop de demandes : réessaie dans un instant.', 'TROP_DE_REQUETES', 429);
        }
        $introuvable = Refus::erreur('Cette invitation n\'est plus valable : elle a expiré, ou la partie a commencé.', 'INVITATION_INTROUVABLE', 404);
        foreach ($this->sessions->avecInvitation($visiteur, time()) as $sessionId => $trouvee) {
            if (null === InvitationsNominatives::parId($trouvee, $id, time())) {
                continue;
            }

            return $this->sessions->sousVerrou((string) $sessionId, function () use ($sessionId, $id, $visiteur, $playerName, $data, $introuvable): JsonResponse {
                $sessionId = (string) $sessionId;
                $session = $this->sessions->get($sessionId);
                $invitation = null !== $session ? InvitationsNominatives::parId($session, $id, time()) : null;
                if (null === $session || null === $invitation || $invitation['visiteur'] !== $visiteur || 'lobby' !== $session['status'] || LecturePartie::estFinie($session)) {
                    return $introuvable;
                }
                $session = InvitationsNominatives::retirer($session, $id);
                if (null === $playerName) {
                    $this->canal->publierEtat($sessionId, $this->enregistrement->enregistrer($sessionId, $session));

                    return new JsonResponse(['status' => 'ok']);
                }
                $session = EntreePartie::entrer($session, $playerName, $visiteur); // la place réservée est libérée juste avant
                if ($session instanceof JsonResponse) {
                    return $session; // rien d'enregistré : l'invitation reste valable
                }

                return $this->entree->accueillir($sessionId, $session, $playerName, $visiteur, $data); // autre étape (#591) : l'invitation reste valable
            });
        }

        return $introuvable;
    }
}
