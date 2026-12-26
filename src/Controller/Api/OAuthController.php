<?php

namespace App\Controller\Api;

use App\Entity\Visiteur;
use App\OAuth\ConnexionOAuth;
use App\OAuth\EtatOAuth;
use App\OAuth\FournisseursOAuth;
use App\Service\CompteVisiteur;
use App\Service\PosteCourant;
use App\Service\SessionsDePoste;
use App\Service\VisiteurToken;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Cache\CacheItemPoolInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use App\Portail\Retour;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Connexion des visiteurs par un fournisseur OAuth (Google, Microsoft, Facebook… — #4). Délivre le même jeton
 * visiteur que les autres modes ; un invité connecté devient le compte (mêmes XP et médailles).
 *
 * 1. GET  /api/visiteur/oauth/fournisseurs           → fournisseurs actifs `[{nom, libelle}]`
 * 2. POST /api/visiteur/oauth/{nom}/demarrer {retour, fermerAutresSessions?} (Bearer d'un invité facultatif) → `{url}` où envoyer le joueur
 *    (étape 2 bis sur ce site, puis le fournisseur)
 * 2 bis. GET /api/visiteur/oauth/{nom}/aller?d       → lie la connexion à ce navigateur (cookie), puis redirection
 *    vers le fournisseur (#478)
 * 3. GET  /api/visiteur/oauth/{nom}/retour?code&state  (appelée par le fournisseur, même navigateur) → redirection vers
 *    `retour#navinum-oauth=<code à usage unique>` (ou `#navinum-oauth-erreur=<CODE>`) ; connexion refusée (2 bis ou 3 :
 *    autre navigateur, état déjà utilisé ou expiré) → `retour#navinum-oauth-erreur=CONNEXION_INTERROMPUE`, ou la page
 *    de connexion du portail si la page de départ est inconnue (#478)
 * 4. POST /api/visiteur/oauth/echange {code}           → `{visiteur, token, expiresAt, appareil}` (une seule fois, 2 min)
 *
 * Sécurité : `state` signé, limité à 10 min et lié au navigateur qui a commencé la connexion, adresse de retour sur
 * le même site uniquement, jeton jamais dans une URL (seulement un code d'échange à usage unique).
 */
#[Route('/api/visiteur/oauth', name: 'api_visiteur_oauth_')]
final class OAuthController extends AbstractController
{
    private const ECHANGE_DUREE = 120;
    /** Cookie qui lie une connexion en cours au navigateur qui l'a commencée (#478). */
    private const COOKIE = 'navinum_oauth';
    private const CHEMIN = '/api/visiteur/oauth';

    public function __construct(
        private readonly FournisseursOAuth $fournisseurs,
        private readonly EtatOAuth $etats,
        private readonly ConnexionOAuth $connexions,
        private readonly VisiteurToken $tokens,
        private readonly EntityManagerInterface $em,
        #[Autowire(service: 'cache.app')] private readonly CacheItemPoolInterface $cache,
        #[Autowire(service: 'limiter.inscription_visiteur')] private readonly RateLimiterFactory $limiter,
        private readonly LoggerInterface $logger,
        private readonly PosteCourant $postes,
        private readonly SessionsDePoste $sessionsDePoste,
    ) {
    }

    #[Route('/fournisseurs', name: 'fournisseurs', methods: ['GET'])]
    public function liste(): JsonResponse
    {
        return $this->json(['fournisseurs' => array_map(
            static fn ($f) => ['nom' => $f->nom, 'libelle' => $f->libelle()],
            $this->fournisseurs->actifs(),
        )]);
    }

    #[Route('/{nom}/demarrer', name: 'demarrer', requirements: ['nom' => '[a-z]+'], methods: ['POST'])]
    public function demarrer(string $nom, Request $request, Retour $retours): JsonResponse
    {
        $fournisseur = $this->fournisseurs->get($nom);
        if (null === $fournisseur) {
            return new JsonResponse(['error' => \sprintf('La connexion « %s » n’est pas disponible.', $nom), 'code' => 'MODE_INDISPONIBLE'], 404);
        }
        if (!$this->limiter->create((string) $request->getClientIp())->consume()->isAccepted()) {
            return new JsonResponse(['error' => 'Trop de tentatives : réessaie dans quelques minutes.', 'code' => 'TROP_DE_TENTATIVES'], 429);
        }
        $data = json_decode($request->getContent(), true);
        $retour = self::retour($request, \is_array($data) ? ($data['retour'] ?? null) : null, $retours);
        if (null === $retour) {
            return new JsonResponse(['error' => 'Adresse de retour invalide (même site uniquement).', 'code' => 'VALIDATION'], 400);
        }
        $session = $this->tokens->session(VisiteurToken::bearer($request));
        $demande = $this->etats->signer([
            'e' => 'demande',
            'f' => $nom,
            'r' => $retour,
            'v' => null !== $session ? $session['appareil']->getVisiteur()->getId()->toRfc4122() : null,
            // Invité venu d'un jeu par son lancement (#688) : devenu un compte, ses sessions d'avant sont fermées
            's' => \is_array($data) && true === ($data['fermerAutresSessions'] ?? false),
            'm' => false !== (\is_array($data) ? ($data['memoriser'] ?? true) : true), // borne : rien conservé sur l'appareil
        ]);

        return $this->json(['url' => $this->generateUrl('api_visiteur_oauth_aller', ['nom' => $nom, 'd' => $demande], UrlGeneratorInterface::ABSOLUTE_URL)]);
    }

    /**
     * Étape ouverte par le navigateur du joueur : un cookie aléatoire (HttpOnly) lie la connexion à ce navigateur,
     * le `state` envoyé au fournisseur n'en porte que l'empreinte (#478).
     */
    #[Route('/{nom}/aller', name: 'aller', requirements: ['nom' => '[a-z]+'], methods: ['GET'])]
    public function aller(string $nom, Request $request, Retour $retours): Response
    {
        $d = (string) $request->query->get('d', '');
        $demande = $this->etats->lire($d);
        if (null === $demande || 'demande' !== ($demande['e'] ?? null) || ($demande['f'] ?? null) !== $nom || null === ($fournisseur = $this->fournisseurs->get($nom))) {
            return $this->interrompue($request, $retours, $d);
        }
        $lien = bin2hex(random_bytes(32));
        $etat = $this->etats->signer([
            'e' => 'etat',
            'f' => $nom,
            'r' => $demande['r'] ?? null,
            'v' => $demande['v'] ?? null,
            's' => $demande['s'] ?? false,
            'm' => $demande['m'] ?? true,
            'b' => hash('sha256', $lien),
        ]);
        $reponse = new RedirectResponse($fournisseur->urlAutorisation($etat, $this->redirection($nom)));
        // Lax : envoyé au retour du fournisseur (navigation de premier niveau), jamais lisible par une page
        $reponse->headers->setCookie(Cookie::create(self::COOKIE, $lien, time() + EtatOAuth::DUREE, self::CHEMIN, null, $request->isSecure(), true, false, Cookie::SAMESITE_LAX));
        $reponse->headers->set('Cache-Control', 'no-store');

        return $reponse;
    }

    #[Route('/{nom}/retour', name: 'retour', requirements: ['nom' => '[a-z]+'], methods: ['GET'])]
    public function retourFournisseur(string $nom, Request $request, Retour $retours): Response
    {
        $state = (string) $request->query->get('state', '');
        $etat = $this->etats->lire($state);
        $lien = $request->cookies->get(self::COOKIE);
        if (null === $etat || 'etat' !== ($etat['e'] ?? null) || ($etat['f'] ?? null) !== $nom || null === ($fournisseur = $this->fournisseurs->get($nom))
            || !\is_string($lien) || !\is_string($etat['b'] ?? null) || !hash_equals($etat['b'], hash('sha256', $lien))) {
            // Cookie absent ou d'une autre connexion (la dernière commencée l'emporte : il n'est pas effacé), état
            // déjà utilisé, expiré ou falsifié, autre navigateur : rien n'est échangé avec le fournisseur
            return $this->interrompue($request, $retours, $state);
        }
        $retour = (string) $etat['r'];
        if ($request->query->has('error') || !$request->query->has('code')) {
            return self::sansLien($request, new RedirectResponse($retour.'#navinum-oauth-erreur=CONNEXION_ANNULEE'));
        }

        try {
            $identite = $fournisseur->identite((string) $request->query->get('code'), $this->redirection($nom));
        } catch (\Throwable $e) {
            $this->logger->warning('Connexion OAuth impossible', ['fournisseur' => $nom, 'erreur' => $e->getMessage()]);

            return self::sansLien($request, new RedirectResponse($retour.'#navinum-oauth-erreur=SERVEUR'));
        }
        $invite = null;
        if (\is_string($etat['v'] ?? null)) {
            $invite = $this->em->getRepository(Visiteur::class)->find(Uuid::fromString($etat['v']));
        }
        $etaitInvite = null !== $invite && CompteVisiteur::TYPE !== $invite->getType();
        $visiteur = $this->connexions->visiteur($nom, $identite, $invite);
        if (!$visiteur->isActive()) {
            return self::sansLien($request, new RedirectResponse($retour.'#navinum-oauth-erreur=NON_AUTORISE'));
        }

        [$appareil, $secret] = $this->tokens->creerAppareil($visiteur);
        $this->em->flush();
        if ($etaitInvite && $visiteur === $invite && true === ($etat['s'] ?? false)) {
            $this->tokens->revoquerTout($visiteur, sauf: $appareil);
        }
        $surPoste = $this->sessionsDePoste->accueillir($appareil, $this->postes->pour($request)); // écran du musée (#5)
        $session = $this->tokens->issue($appareil);
        $this->em->flush();

        $code = bin2hex(random_bytes(24));
        $item = $this->cache->getItem('oauth_echange_'.$code);
        $this->cache->save($item->set([
            'visiteur' => VisiteurController::profile($visiteur),
            'mode' => 'oauth',
            'fournisseur' => $nom,
            'memoriser' => (bool) ($etat['m'] ?? true),
        ] + ($surPoste ? [] : ['appareil' => $secret]) + $session)->expiresAfter(self::ECHANGE_DUREE));

        return self::sansLien($request, new RedirectResponse($retour.'#navinum-oauth='.$code));
    }

    /**
     * Connexion refusée (#478) : retour sur la page où elle a commencé, avec `#navinum-oauth-erreur=CONNEXION_INTERROMPUE`
     * (lu par `api.auth.retourConnexion()`). Page de départ lue dans l'état signé, même expiré, et vérifiée de nouveau
     * comme au démarrage ; inconnue ou hors des sites de Navinum : page de connexion du portail.
     */
    private function interrompue(Request $request, Retour $retours, string $etat): Response
    {
        $donnees = $this->etats->lire($etat, memeExpire: true);
        $retour = self::retour($request, $donnees['r'] ?? null, $retours)
            ?? $this->generateUrl('portail_connexion', [], UrlGeneratorInterface::ABSOLUTE_URL);
        $reponse = new RedirectResponse($retour.'#navinum-oauth-erreur=CONNEXION_INTERROMPUE');
        $reponse->headers->set('Cache-Control', 'no-store');

        return $reponse;
    }

    /** Le lien au navigateur ne sert qu'une fois : effacé dès que le fournisseur a renvoyé un état reconnu. */
    private static function sansLien(Request $request, Response $reponse): Response
    {
        $reponse->headers->clearCookie(self::COOKIE, self::CHEMIN, null, $request->isSecure(), true, Cookie::SAMESITE_LAX);

        return $reponse;
    }

    #[Route('/echange', name: 'echange', methods: ['POST'])]
    public function echange(Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $code = \is_array($data) && \is_string($data['code'] ?? null) && preg_match('/^[0-9a-f]{48}$/', $data['code']) ? $data['code'] : null;
        $item = null !== $code ? $this->cache->getItem('oauth_echange_'.$code) : null;
        if (null === $item || !$item->isHit()) {
            return new JsonResponse(['error' => 'Connexion expirée : recommence.', 'code' => 'NON_IDENTIFIE'], 401);
        }
        $this->cache->deleteItem('oauth_echange_'.$code); // usage unique

        return $this->json($item->get());
    }

    /** Adresse de retour : ce site, ou une page du sous-domaine des interactifs (#118). */
    private static function retour(Request $request, mixed $retour, Retour $retours): ?string
    {
        // Mêmes règles que Retour::nettoyer() : ni barre oblique inverse ni caractère de contrôle ou espace (lus
        // autrement par parse_url() et par les navigateurs)
        if (!\is_string($retour) || '' === $retour || \strlen($retour) > 2048 || str_contains($retour, '\\') || preg_match('/[\x00-\x1f\s]/', $retour)) {
            return null;
        }
        $retour = strtok($retour, '#');
        if (str_starts_with($retour, '/') && !str_starts_with($retour, '//')) {
            return $request->getSchemeAndHttpHost().$retour;
        }
        $parts = parse_url($retour);

        $memeSite = \is_array($parts) && \in_array($parts['scheme'] ?? '', ['http', 'https'], true) && !isset($parts['user']) && !isset($parts['pass'])
            && ($parts['host'] ?? '') === $request->getHost();

        return $memeSite || $retours->estInteractif($retour) ? $retour : null;
    }

    private function redirection(string $nom): string
    {
        return $this->generateUrl('api_visiteur_oauth_retour', ['nom' => $nom], UrlGeneratorInterface::ABSOLUTE_URL);
    }
}
