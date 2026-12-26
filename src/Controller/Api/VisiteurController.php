<?php

namespace App\Controller\Api;

use App\Entity\Visiteur;
use App\Portail\Retour;
use App\Security\PorteeDeSession;
use App\Service\CompteRefuse;
use App\Service\CompteVisiteur;
use App\Service\DonneesPersonnelles;
use App\Service\EmailsCompte;
use App\Service\LienCompte;
use App\Service\PosteCourant;
use App\Service\ProfilVisiteur;
use App\Service\SessionsDePoste;
use App\Service\VisiteurToken;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Identification des visiteurs par les interactifs (librairie : `api.auth`).
 *
 * - POST /api/visiteur/invite      {pseudo}            → visiteur invité + jeton (30 min) + secret d'appareil
 * - POST /api/visiteur/reprendre   {pseudo, appareil}  → nouveau jeton pour le même visiteur (même appareil)
 *                                  {pseudo, ancienJeton} → échange d'un ancien jeton `nvv1` (+ secret d'appareil)
 * - POST /api/visiteur/renouveler  (Bearer)            → jeton prolongé de 30 min (12 h au plus)
 * - GET  /api/visiteur/moi         (Bearer)            → profil
 * - POST /api/visiteur/deconnexion (Bearer)            → révoque cet appareil
 * - POST /api/visiteur/inscription {email, motDePasse, conditionsAcceptees: true, pseudo?, newsletter?} (Bearer d'un invité facultatif : il
 *                                  devient un compte, mêmes XP et médailles) → profil + jeton (+ appareil)
 * - POST /api/visiteur/connexion   {email, motDePasse}  → profil + jeton + appareil
 * - GET|PATCH /api/visiteur/moi/profil (Bearer)       → profil privé du visiteur (#91), modification partielle
 * - GET /api/visiteur/moi/export, DELETE /api/visiteur/moi {confirmation: "SUPPRIMER"} (Bearer) → RGPD (#92)
 *
 * Sur un écran du musée (#5), la session ouverte est celle de l'écran et la réponse n'a pas `appareil` : rien ne s'y garde.
 *
 * E-mails de compte (#71, envoyés en arrière-plan ; liens vers les pages /compte/… de Navinum) :
 * - inscription, puis connexion d'un compte non vérifié : lien de vérification de l'adresse
 * - POST /api/visiteur/email/renvoyer (Bearer d'un compte) → 202, renvoie le lien de vérification
 * - POST /api/visiteur/email/verifier {jeton}           → 200 {emailVerifie: true}
 * - POST /api/visiteur/mot-de-passe/oublie {email, retour?} → 202, **même réponse que le compte existe ou non** ;
 *                                  `retour` (chemin de ce site) suit le lien de l'e-mail
 * - POST /api/visiteur/mot-de-passe/reinitialiser {jeton, motDePasse} → 200 ; toutes les sessions révoquées
 *
 * Refus : 401 `NON_IDENTIFIE` (jeton expiré, révoqué ou invalide ; secret d'appareil ou pseudo incorrect),
 * 401 `IDENTIFIANTS_INVALIDES`, 409 `EMAIL_DEJA_UTILISE`, 429 `TROP_DE_TENTATIVES`, 400 `VALIDATION`,
 * 400 `LIEN_COMPTE_INVALIDE` (lien expiré, déjà utilisé ou altéré).
 * Le jeton s'utilise avec POST /api/launch/{jeton}/visiteur pour relier une partie au visiteur.
 */
#[Route('/api/visiteur', name: 'api_visiteur_')]
final class VisiteurController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly VisiteurToken $tokens,
        private readonly CompteVisiteur $comptes,
        #[Autowire(service: 'limiter.connexion_visiteur')] private readonly RateLimiterFactory $connexionLimiter,
        #[Autowire(service: 'limiter.inscription_visiteur')] private readonly RateLimiterFactory $inscriptionLimiter,
        #[Autowire(service: 'limiter.invite_visiteur')] private readonly RateLimiterFactory $inviteLimiter,
        private readonly EmailsCompte $emails,
        private readonly LienCompte $liens,
        private readonly ProfilVisiteur $profils,
        private readonly DonneesPersonnelles $donnees,
        #[Autowire(service: 'limiter.mot_de_passe_oublie_ip')] private readonly RateLimiterFactory $oublieIpLimiter,
        #[Autowire(service: 'limiter.mot_de_passe_oublie_email')] private readonly RateLimiterFactory $oublieEmailLimiter,
        private readonly PosteCourant $postes,
        private readonly SessionsDePoste $sessionsDePoste,
    ) {
    }

    #[Route('/inscription', name: 'inscription', methods: ['POST'])]
    public function inscription(Request $request): JsonResponse
    {
        if (!$this->inscriptionLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return self::tropDeTentatives();
        }
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];

        // Invité de cet appareil (Bearer) : il devient un compte et garde son identité
        $session = $this->tokens->session(VisiteurToken::bearer($request));
        $invite = null !== $session ? $session['appareil']->getVisiteur() : null;
        try {
            $visiteur = $this->comptes->inscrire(
                (string) ($data['email'] ?? ''),
                (string) ($data['motDePasse'] ?? ''),
                isset($data['pseudo']) ? (string) $data['pseudo'] : null,
                true === ($data['newsletter'] ?? false),
                $invite,
                true === ($data['conditionsAcceptees'] ?? false),
            );
        } catch (CompteRefuse $e) {
            return new JsonResponse(['error' => $e->getMessage(), 'code' => $e->codeMetier], 'EMAIL_DEJA_UTILISE' === $e->codeMetier ? 409 : 400);
        }

        if (null !== $session && $session['appareil']->getVisiteur() === $visiteur) {
            // Même appareil, même visiteur : nouvelle session, le client garde son secret d'appareil
            if (true === ($data['fermerAutresSessions'] ?? false)) {
                // Invité venu d'un jeu par son lancement (#677) : aucune session ouverte avant le compte n'y donne accès
                $this->tokens->revoquerTout($visiteur, sauf: $session['appareil']);
            }
            $surPoste = $this->sessionsDePoste->accueillir($session['appareil'], $this->postes->pour($request));
            $reponse = $this->tokens->issue($session['appareil']);
        } else {
            [$appareil, $secret] = $this->tokens->creerAppareil($visiteur);
            $this->em->flush();
            $surPoste = $this->sessionsDePoste->accueillir($appareil, $this->postes->pour($request));
            $reponse = $this->tokens->issue($appareil) + ($surPoste ? [] : ['appareil' => $secret]);
        }
        $this->em->flush();
        $this->emails->verification($visiteur, forcer: true);

        return $this->json(['visiteur' => self::profile($visiteur), ...$reponse], 201);
    }

    #[Route('/connexion', name: 'connexion', methods: ['POST'])]
    public function connexion(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $email = \is_array($data) ? mb_strtolower(trim((string) ($data['email'] ?? ''))) : '';
        $limite = $this->connexionLimiter->create($request->getClientIp().'|'.$email);
        if (0 === $limite->consume(0)->getRemainingTokens()) {
            return self::tropDeTentatives();
        }

        $visiteur = $this->comptes->authentifier($email, \is_array($data) ? (string) ($data['motDePasse'] ?? '') : '');
        if (null === $visiteur) {
            $limite->consume(); // seuls les échecs comptent
            // Message générique : ne révèle pas si l'adresse a un compte
            return new JsonResponse(['error' => 'Adresse e-mail ou mot de passe incorrect.', 'code' => 'IDENTIFIANTS_INVALIDES'], 401);
        }
        $limite->reset();
        $this->emails->verification($visiteur); // compte pas encore vérifié : nouveau lien (fréquence limitée)

        [$appareil, $secret] = $this->tokens->creerAppareil($visiteur);
        $this->em->flush();
        $surPoste = $this->sessionsDePoste->accueillir($appareil, $this->postes->pour($request));
        $reponse = $this->tokens->issue($appareil);
        $this->em->flush();

        return $this->json(['visiteur' => self::profile($visiteur), ...$reponse] + ($surPoste ? [] : ['appareil' => $secret]));
    }

    /** Profil du visiteur connecté (#91) : lu par lui seul (« Mon profil »). */
    #[Route('/moi/profil', name: 'profil', methods: ['GET'])]
    public function profil(Request $request): JsonResponse
    {
        $visiteur = $this->tokens->fromRequest($request);

        return null === $visiteur ? self::nonIdentifie('Connecte-toi pour voir ton profil.') : $this->json($this->profils->lire($visiteur));
    }

    /** Modification du profil (#91) : seuls les champs envoyés changent. */
    #[Route('/moi/profil', name: 'profil_modifier', methods: ['PATCH'])]
    public function modifierProfil(Request $request): JsonResponse
    {
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur) {
            return self::nonIdentifie('Connecte-toi pour modifier ton profil.');
        }
        $data = json_decode($request->getContent(), true);
        if (!\is_array($data)) {
            return new JsonResponse(['error' => 'Corps JSON attendu.', 'code' => 'VALIDATION'], 400);
        }
        try {
            return $this->json($this->profils->modifier($visiteur, $data));
        } catch (CompteRefuse $e) {
            return new JsonResponse(['error' => $e->getMessage(), 'code' => $e->codeMetier], 400);
        }
    }

    /** Export de toutes ses données (RGPD, #92), en fichier JSON. */
    #[Route('/moi/export', name: 'export', methods: ['GET'])]
    public function exporter(Request $request): Response
    {
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur) {
            return self::nonIdentifie('Connecte-toi pour télécharger tes données.');
        }
        $reponse = new JsonResponse($this->donnees->exporter($visiteur), 200, [], false);
        $reponse->setEncodingOptions(\JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        $reponse->headers->set('Content-Disposition', 'attachment; filename="mes-donnees-navinum.json"');

        return $reponse;
    }

    /** Suppression de son compte (RGPD, #92) : `{confirmation: "SUPPRIMER"}`, définitive (anonymisation). */
    #[Route('/moi', name: 'supprimer', methods: ['DELETE'])]
    public function supprimer(Request $request): Response
    {
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur) {
            return self::nonIdentifie('Connecte-toi pour supprimer ton compte.');
        }
        $data = json_decode($request->getContent(), true);
        if (!\is_array($data) || 'SUPPRIMER' !== ($data['confirmation'] ?? null)) {
            return new JsonResponse(['error' => 'Confirmation manquante : tape SUPPRIMER.', 'code' => 'VALIDATION'], 400);
        }
        $this->donnees->supprimer($visiteur);

        return new Response(null, 204);
    }

    #[Route('/email/renvoyer', name: 'email_renvoyer', methods: ['POST'])]
    public function renvoyerVerification(Request $request): JsonResponse
    {
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur || CompteVisiteur::TYPE !== $visiteur->getType()) {
            return self::nonIdentifie('Connecte-toi à ton compte.');
        }

        return new JsonResponse([
            'emailVerifie' => null !== $visiteur->getEmailVerifieAt(),
            'envoye' => $this->emails->verification($visiteur),
        ], 202);
    }

    #[Route('/email/verifier', name: 'email_verifier', methods: ['POST'])]
    public function verifierEmail(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $visiteur = $this->liens->verifier(LienCompte::VERIFICATION, \is_array($data) ? (string) ($data['jeton'] ?? '') : '');
        if (null === $visiteur) {
            return self::lienInvalide();
        }
        $this->comptes->confirmerEmail($visiteur);

        return $this->json(['emailVerifie' => true]);
    }

    #[Route('/mot-de-passe/oublie', name: 'mot_de_passe_oublie', methods: ['POST'])]
    public function motDePasseOublie(Request $request, Retour $retours): JsonResponse
    {
        if (!$this->oublieIpLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return self::tropDeTentatives();
        }
        $data = json_decode($request->getContent(), true);
        $email = \is_array($data) ? mb_strtolower(trim((string) ($data['email'] ?? ''))) : '';
        if (!filter_var($email, \FILTER_VALIDATE_EMAIL)) {
            return new JsonResponse(['error' => 'Adresse e-mail invalide.', 'code' => 'VALIDATION'], 400);
        }
        // Ne rien révéler : même réponse que le compte existe ou non, et au-delà de la limite par adresse
        $visiteur = $this->comptes->compteParEmail($email);
        if (null !== $visiteur && $this->oublieEmailLimiter->create($email)->consume()->isAccepted()) {
            $this->emails->reinitialisation($visiteur, $retours->nettoyer($data['retour'] ?? null));
        }

        return new JsonResponse(['message' => 'Si un compte existe avec cette adresse, un e-mail vient de lui être envoyé.'], 202);
    }

    #[Route('/mot-de-passe/reinitialiser', name: 'mot_de_passe_reinitialiser', methods: ['POST'])]
    public function reinitialiserMotDePasse(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $visiteur = $this->liens->verifier(LienCompte::MOT_DE_PASSE, (string) ($data['jeton'] ?? ''));
        if (null === $visiteur) {
            return self::lienInvalide();
        }
        try {
            $this->comptes->reinitialiserMotDePasse($visiteur, (string) ($data['motDePasse'] ?? ''), $this->tokens);
        } catch (CompteRefuse $e) {
            return new JsonResponse(['error' => $e->getMessage(), 'code' => $e->codeMetier], 400);
        }

        return $this->json(['message' => 'Mot de passe changé : connecte-toi avec le nouveau.']);
    }

    private static function lienInvalide(): JsonResponse
    {
        return new JsonResponse(['error' => 'Ce lien n\'est plus valable (expiré ou déjà utilisé) : demandes-en un nouveau.', 'code' => 'LIEN_COMPTE_INVALIDE'], 400);
    }

    private static function tropDeTentatives(): JsonResponse
    {
        return new JsonResponse(['error' => 'Trop de tentatives : réessaie dans quelques minutes.', 'code' => 'TROP_DE_TENTATIVES'], 429);
    }

    #[Route('/invite', name: 'invite', methods: ['POST'])]
    public function invite(Request $request): JsonResponse
    {
        if (!$this->inviteLimiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return $this->json(['error' => 'Trop de tentatives : réessaie dans quelques minutes.', 'code' => 'TROP_DE_TENTATIVES'], 429);
        }
        $pseudo = self::pseudo($request);
        if (null === $pseudo) {
            return self::invalidPseudo();
        }

        $visiteur = (new Visiteur())
            ->setPseudoSon($pseudo)
            ->setIsAnonyme(true)
            ->setType('invite');
        $this->em->persist($visiteur);
        $this->em->flush(); // identifiant du visiteur nécessaire à l'appareil
        [$appareil, $secret] = $this->tokens->creerAppareil($visiteur);
        $this->em->flush();
        $surPoste = $this->sessionsDePoste->accueillir($appareil, $this->postes->pour($request));
        $session = $this->tokens->issue($appareil);
        $this->em->flush();

        return $this->json(['visiteur' => self::profile($visiteur), ...$session] + ($surPoste ? [] : ['appareil' => $secret]), 201);
    }

    #[Route('/reprendre', name: 'reprendre', methods: ['POST'])]
    public function reprendre(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $pseudo = self::pseudo($request);
        if (null === $pseudo || !\is_array($data)) {
            return self::invalidPseudo();
        }

        $secret = null;
        if (\is_string($data['appareil'] ?? null)) {
            $appareil = $this->tokens->appareil($data['appareil'], $pseudo);
        } elseif (\is_string($data['ancienJeton'] ?? null) && null !== ($visiteur = $this->tokens->visiteurAncienJeton($data['ancienJeton'], $pseudo))) {
            [$appareil, $secret] = $this->tokens->creerAppareil($visiteur);
            $this->em->flush();
        } else {
            $appareil = null;
        }
        if (null === $appareil) {
            return self::nonIdentifie('Visiteur non reconnu sur cet appareil : identifie-toi à nouveau.');
        }

        $surPoste = $this->sessionsDePoste->accueillir($appareil, $this->postes->pour($request));
        $session = $this->tokens->issue($appareil);
        $this->em->flush();

        return $this->json(['visiteur' => self::profile($appareil->getVisiteur()), ...$session] + (null !== $secret && !$surPoste ? ['appareil' => $secret] : []));
    }

    #[Route('/renouveler', name: 'renouveler', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function renouveler(Request $request): JsonResponse
    {
        $session = $this->tokens->renouveler(VisiteurToken::bearer($request));
        if (null === $session) {
            return self::nonIdentifie('Session expirée : identifie-toi à nouveau.');
        }
        $this->em->flush();

        return $this->json($session);
    }

    #[Route('/moi', name: 'moi', methods: ['GET'], defaults: PorteeDeSession::JEU)]
    public function moi(Request $request): JsonResponse
    {
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur) {
            return self::nonIdentifie('Jeton visiteur absent ou invalide');
        }

        return $this->json(['visiteur' => self::profile($visiteur)]);
    }

    #[Route('/deconnexion', name: 'deconnexion', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function deconnexion(Request $request): Response
    {
        $session = $this->tokens->session(VisiteurToken::bearer($request));
        if (null !== $session) {
            $this->tokens->revoquer($session['appareil']);
            $this->em->flush();
        }

        return new Response(null, 204); // idempotent : déjà déconnecté = succès
    }

    /**
     * Données publiques d'un visiteur : jamais d'email ni d'informations personnelles. Les réglages de son avatar (#404)
     * n'en sont pas : les jeux le dessinent (salles d'attente, classements).
     */
    public static function profile(Visiteur $visiteur): array
    {
        return [
            'id' => (string) $visiteur->getId(),
            'pseudo' => VisiteurToken::pseudo($visiteur),
            'anonyme' => (bool) $visiteur->isAnonyme(),
            'avatarReglages' => ProfilVisiteur::avatarReglages($visiteur),
        ];
    }

    private static function pseudo(Request $request): ?string
    {
        $data = json_decode($request->getContent(), true);
        $pseudo = \is_array($data) && \is_string($data['pseudo'] ?? null) ? trim($data['pseudo']) : '';

        return mb_strlen($pseudo) >= 2 && mb_strlen($pseudo) <= 40 ? $pseudo : null;
    }

    private static function invalidPseudo(): JsonResponse
    {
        return new JsonResponse(['error' => 'Le pseudo doit faire entre 2 et 40 caractères', 'code' => 'VALIDATION'], 400);
    }

    private static function nonIdentifie(string $message): JsonResponse
    {
        return new JsonResponse(['error' => $message, 'code' => 'NON_IDENTIFIE'], 401);
    }
}
