<?php

namespace App\Controller\Api;

use App\Entity\LaunchToken;
use App\Gamification\Decouvertes;
use App\Gamification\GamificationService;
use App\Gamification\MedailleRefusee;
use App\Gamification\SessionScoreVerifier;
use App\Repository\LaunchTokenRepository;
use App\Security\PorteeDeSession;
use App\Service\BadgeRefuse;
use App\Service\Fermetures;
use App\Service\LaunchService;
use App\Service\PassagesDeBadge;
use App\Service\SessionsDePoste;
use App\Service\VisiteurToken;
use App\Webhook\Webhooks;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * API de lancement des interactifs.
 *
 * - GET  /api/launch/{token}         contexte : interactif, parcours, exposition, config fusionnée, visiteur
 * - POST /api/launch/{token}/visiteur rattache le visiteur (Authorization: Bearer <jeton visiteur>)
 * - POST /api/launch/{token}/events  événement {type, payload} → consigné dans LogVisite,
 *                                    puis gamification (XP, médailles) renvoyée dans `gamification`
 * - GET  /api/launch/{token}/medailles catalogue des médailles de l'interactif (obtenues ou non par le joueur)
 * - POST /api/launch/{token}/medailles médaille demandée par l'interactif {medaille} (visiteur rattaché requis,
 *                                    médaille listée dans `attribuables` des règles de l'interactif)
 * - POST /api/launch/{token}/badge  badge passé pendant un jeu, sur un écran du musée (#5) {numero, remplacer?} → {etat}
 * - POST /api/launch/{token}/fin    204 : le joueur de ce lancement quitte l'écran du musée (#5)
 * - POST /api/launch/{token}/poste   204 : un jeu ouvert sur un poste est toujours là (#128), appelé par la librairie
 *
 * Codes : 404 jeton inconnu, 410 jeton expiré, 400 requête invalide.
 */
#[Route('/api/launch/{token}', name: 'api_launch_', requirements: ['token' => '[a-f0-9]{48}'], defaults: PorteeDeSession::JEU)]
final class LaunchController extends AbstractController
{
    public function __construct(
        private readonly LaunchTokenRepository $tokens,
        private readonly LaunchService $launch,
        private readonly VisiteurToken $visiteurTokens,
        private readonly GamificationService $gamification,
        private readonly SessionScoreVerifier $scores,
        private readonly Decouvertes $decouvertes,
        private readonly Webhooks $webhooks,
        private readonly PassagesDeBadge $passages,
        private readonly SessionsDePoste $sessionsDePoste,
    ) {
    }

    #[Route('', name: 'context', methods: ['GET'])]
    public function context(string $token): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }

        return $this->json($this->launch->context($launchToken));
    }

    /**
     * Rattache le visiteur identifié (Authorization: Bearer <jeton visiteur>) à ce lancement :
     * ses événements alimenteront ensuite son LogVisite (et sa gamification).
     * 401 jeton visiteur invalide, 409 lancement déjà rattaché à un autre visiteur.
     */
    #[Route('/visiteur', name: 'identify', methods: ['POST'])]
    public function identify(string $token, Request $request): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }
        $session = $this->visiteurTokens->session(VisiteurToken::bearer($request));
        if (null === $session) {
            return $this->json(['error' => 'Jeton visiteur absent ou invalide', 'code' => 'NON_IDENTIFIE'], 401);
        }
        if (!$this->launch->identify($launchToken, $session['appareil'])) {
            return $this->json(['error' => 'Ce lancement est déjà rattaché à un autre visiteur', 'code' => 'DEJA_RATTACHE'], 409);
        }

        return $this->json($this->launch->context($launchToken));
    }

    /**
     * Remise du joueur à l'interactif (#118). Servi sur le sous-domaine des interactifs, l'interactif ne voit pas le
     * joueur conservé par le navigateur sur le site principal : le joueur rattaché au lancement (lancé depuis le
     * portail, ou rattaché après la connexion) lui est remis **une seule fois, dans les 15 minutes**, jamais en mode
     * borne. Réponse comme une connexion : `{visiteur, token, expiresAt, appareil}`.
     * Sur un écran du musée (#5) : le joueur en place, dans les 2 minutes, avec un jeton limité au jeu et sans `appareil`.
     * 401 `NON_IDENTIFIE` : aucun joueur à remettre (déjà remis, délai dépassé, lancement anonyme ou de borne).
     */
    #[Route('/joueur', name: 'joueur', methods: ['POST'])]
    public function joueur(string $token): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }
        $remise = $this->launch->remettreJoueur($launchToken);
        if (null === $remise) {
            return $this->json(['error' => 'Aucun joueur à remettre pour ce lancement', 'code' => 'NON_IDENTIFIE'], 401);
        }

        return $this->json($remise);
    }

    /** Le contact est noté pour toute requête d'un lancement de poste ({@see \App\Service\PosteCourant::noterContact()}). */
    #[Route('/poste', name: 'poste', methods: ['POST'])]
    public function contactDuPoste(string $token): Response
    {
        return $this->tokenError($this->tokens->findOneByToken($token)) ?? new Response(status: 204);
    }

    /**
     * Badge passé pendant un jeu ouvert sur un écran du musée (#5) : mêmes effets et refus que `POST /api/poste/badge`, mais la
     * réponse est `{etat}` seul. Après un changement de joueur, le jeu quitte la page pour `/poste`, qui lit la session.
     * 403 `POSTE_REQUIS` : lancement d'ailleurs, ou plus le dernier ouvert sur son poste.
     */
    #[Route('/badge', name: 'badge', methods: ['POST'])]
    public function badge(string $token, Request $request): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }
        $corps = json_decode($request->getContent(), true);
        try {
            $poste = $this->launch->posteProuve($launchToken) ?? throw new BadgeRefuse('POSTE_REQUIS', 'Ce jeu n\'est pas ouvert sur un poste du musée.');
            if (!\is_array($corps) || !\is_string($corps['numero'] ?? null)) {
                throw new BadgeRefuse('VALIDATION', 'Champ "numero" obligatoire (texte).');
            }
            $reponse = $this->json(['etat' => $this->passages->passer($poste, $corps['numero'], true === ($corps['remplacer'] ?? false))['etat']]);
        } catch (BadgeRefuse $e) {
            $reponse = $this->json(['error' => $e->getMessage(), 'code' => $e->codeMetier], $e->statut());
        }
        $reponse->headers->set('Cache-Control', 'no-store, private');

        return $reponse;
    }

    /** « Terminer » ou inactivité dans un jeu : ferme la session de l'écran si c'est encore celle du joueur de ce lancement. */
    #[Route('/fin', name: 'fin', methods: ['POST'])]
    public function fin(string $token): Response
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }
        $poste = $this->launch->posteProuve($launchToken);
        $joueur = $launchToken->getVisiteur()?->getId();
        if (null !== $poste && null !== $joueur) {
            $this->sessionsDePoste->sousVerrou(function (Fermetures $f) use ($poste, $joueur): void {
                if (true === $this->sessionsDePoste->enCours($poste)?->getVisiteur()->getId()->equals($joueur)) {
                    $this->sessionsDePoste->fermer($poste);
                }
            });
        }

        return new Response(status: 204);
    }

    #[Route('/events', name: 'events', methods: ['POST'])]
    public function events(string $token, Request $request): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }

        $body = json_decode($request->getContent(), true);
        $type = \is_array($body) ? ($body['type'] ?? null) : null;
        if (!\is_string($type) || !preg_match('/^[a-z0-9_.-]{1,64}$/i', $type)) {
            return $this->json(['error' => 'Champ "type" obligatoire (lettres, chiffres, . _ -, 64 max)', 'code' => 'VALIDATION'], 400);
        }
        $payload = $body['payload'] ?? [];
        if (!\is_array($payload)) {
            return $this->json(['error' => 'Le champ "payload" doit être un objet', 'code' => 'VALIDATION'], 400);
        }
        if (\strlen(json_encode($payload)) > 65536) {
            return $this->json(['error' => 'Payload trop volumineux (64 Ko max)', 'code' => 'VALIDATION'], 400);
        }

        // Gains et journal de visite : jamais au profit (ni au nom) d'un autre joueur que celui qui joue
        $rattache = $this->joueurRattache($launchToken, $request);

        // Fin de partie multijoueur : score repris de la session contrôlée par le serveur (règle scoreSession),
        // celui du joueur crédité dans la partie (reconnu par son visiteur)
        $visiteur = $rattache ? $launchToken->getVisiteur()?->getId()->toRfc4122() : null;
        ['payload' => $payload, 'controle' => $controle] = $this->scores->controler($launchToken, $type, $payload, $visiteur);

        $traiter = fn (bool $compte): array => $this->enregistrer($launchToken, $type, $payload, $controle, $compte, $rattache, $request);

        // Découverte déclarée par l'interactif (#587) : comptée une fois par partie et par élément
        $decouverte = Decouvertes::declaration($launchToken->getInteractif()->getConfigSchema(), $type);
        if (null !== $decouverte) {
            return $this->json($this->decouvertes->compter($launchToken, $type, $decouverte, $payload, $visiteur, $traiter), 202);
        }

        // Même résultat envoyé plusieurs fois (nouvel essai du réseau, double appui…) : compté une fois (#563, #577)
        return $this->json($this->scores->uneFois($launchToken, $type, $payload, $controle, $visiteur, $traiter), 202);
    }

    /**
     * Journal, gamification et webhook d'un événement accepté ; rend la réponse à l'interactif.
     *
     * @param bool $compte l'événement peut rapporter (faux : gardé au journal seulement)
     *
     * @return array{accepted: true, logVisite: string, gamification: ?array, rattache: bool}
     */
    private function enregistrer(LaunchToken $launchToken, string $type, array $payload, array $controle, bool $compte, bool $rattache, Request $request): array
    {
        $log = $this->launch->recordEvent(
            $launchToken,
            $type,
            $payload,
            $rattache ? null : ['visiteur' => $this->visiteurTokens->fromRequest($request)],
            \is_int($controle['score'] ?? null),
        );

        // Gamification : XP et médailles selon les règles de l'interactif (null sans visiteur identifié), sur les seules
        // valeurs contrôlées par le serveur (#477) : les données déclarées par le jeu restent au journal
        $gamification = $this->gamification->apply(
            $launchToken->getInteractif(),
            $rattache ? $launchToken->getVisiteur() : null,
            $type,
            $controle,
            'launch:'.substr($launchToken->getToken(), 0, 16),
            $compte,
        );

        // Webhook « partie.terminee » (#10) : fin de partie, avec le score contrôlé et les gains
        if (str_ends_with($type, '.completed')) {
            $this->webhooks->publier('partie.terminee', [
                'evenement' => $type,
                'interactif' => $launchToken->getInteractif()->getLibelle(),
                'parcours' => $launchToken->getParcoursInteractif()?->getParcours()?->getLibelle(),
                'exposition' => $launchToken->getExposition()?->getLibelle(),
                'donnees' => $payload,
                'visiteur' => Webhooks::visiteur($rattache ? $launchToken->getVisiteur() : null),
                'gains' => $gamification,
            ]);
        }

        return [
            'accepted' => true,
            'logVisite' => (string) $log->getId(),
            'gamification' => $gamification,
            'rattache' => $rattache,
        ];
    }

    /**
     * Médaille demandée par l'interactif pour le visiteur de ce lancement.
     * 200 : `{ medaille, nouvelle, totalXp }` (nouvelle = false si déjà obtenue : appel idempotent) ;
     * 401 NON_IDENTIFIE (aucun visiteur rattaché) ; 403 MEDAILLE_NON_ATTRIBUABLE ; 404 MEDAILLE_INCONNUE.
     */
    /**
     * Médailles de l'interactif lancé (catalogue à afficher au joueur) ; `obtenue` pour le joueur du jeton
     * Bearer, à défaut le visiteur rattaché au lancement (null sans joueur identifié).
     */
    #[Route('/medailles', name: 'medailles', methods: ['GET'])]
    public function medailles(string $token, Request $request): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }
        $visiteur = null !== VisiteurToken::bearer($request) ? $this->visiteurTokens->fromRequest($request) : $launchToken->getVisiteur();

        return $this->json(['medailles' => $this->gamification->medaillesDe($launchToken->getInteractif(), $visiteur)]);
    }

    #[Route('/medailles', name: 'medaille', methods: ['POST'])]
    public function medaille(string $token, Request $request): JsonResponse
    {
        $launchToken = $this->tokens->findOneByToken($token);
        if ($error = $this->tokenError($launchToken)) {
            return $error;
        }
        $visiteur = $launchToken->getVisiteur();
        if (null === $visiteur) {
            return $this->json(['error' => 'Joueur à identifier avant de lui attribuer une médaille', 'code' => 'NON_IDENTIFIE'], 401);
        }
        if (!$this->joueurRattache($launchToken, $request)) {
            return $this->json(['error' => 'Ce lancement est rattaché à un autre joueur : la médaille ne peut pas t\'être attribuée', 'code' => 'DEJA_RATTACHE'], 409);
        }
        $body = json_decode($request->getContent(), true);
        $libelle = \is_array($body) && \is_string($body['medaille'] ?? null) ? trim($body['medaille']) : '';
        if ('' === $libelle || mb_strlen($libelle) > 255) {
            return $this->json(['error' => 'Champ "medaille" obligatoire (libellé de la médaille)', 'code' => 'VALIDATION'], 400);
        }

        try {
            $result = $this->gamification->demanderMedaille(
                $launchToken->getInteractif(),
                $visiteur,
                $libelle,
                'launch:'.substr($launchToken->getToken(), 0, 16),
            );
        } catch (MedailleRefusee $e) {
            return $this->json(['error' => $e->getMessage(), 'code' => $e->codeMetier], 'MEDAILLE_INCONNUE' === $e->codeMetier ? 404 : 403);
        }

        // Trace dans le parcours du visiteur (et le fil en direct de l'admin)
        $this->launch->recordEvent($launchToken, 'navinum.medaille', ['medaille' => $libelle, 'nouvelle' => $result['nouvelle']]);

        return $this->json($result);
    }

    /**
     * Les gains vont-ils bien au joueur qui joue ? Si la requête porte un jeton visiteur (Bearer), il doit
     * désigner le visiteur rattaché au lancement : sinon (lien réutilisé par un autre joueur alors que le
     * précédent est encore actif), personne n'est crédité. Sans jeton : le visiteur rattaché (lancement
     * préparé par Navinum pour ce visiteur).
     */
    private function joueurRattache(LaunchToken $launchToken, Request $request): bool
    {
        if (null === VisiteurToken::bearer($request)) {
            return true;
        }
        $joueur = $this->visiteurTokens->fromRequest($request);
        $visiteur = $launchToken->getVisiteur();

        return null !== $joueur && null !== $visiteur && $joueur->getId()->equals($visiteur->getId());
    }

    private function tokenError(?LaunchToken $token): ?JsonResponse
    {
        if (null === $token) {
            return $this->json(['error' => 'Jeton de lancement inconnu', 'code' => 'LIEN_INVALIDE'], 404);
        }
        if ($token->isExpired()) {
            return $this->json(['error' => 'Jeton de lancement expiré', 'code' => 'LIEN_EXPIRE'], 410);
        }

        return null;
    }
}
