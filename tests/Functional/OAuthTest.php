<?php

namespace App\Tests\Functional;

use App\Entity\Visiteur;
use App\Entity\VisiteurIdentite;
use App\OAuth\EtatOAuth;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;

/** Connexion par fournisseur OAuth (#4), fournisseur simulé : aucun appel réseau réel. */
class OAuthTest extends WebTestCase
{
    private KernelBrowser $client;
    /** @var array<string, mixed> profil renvoyé par le faux fournisseur */
    private array $profil;
    private array $appels = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->profil = ['sub' => 'g-'.bin2hex(random_bytes(4)), 'email' => 'ana.'.bin2hex(random_bytes(3)).'@exemple.test', 'email_verified' => true, 'name' => 'Ana Lyse'];
        static::getContainer()->set('http_client', new MockHttpClient(function (string $method, string $url, array $options) {
            $this->appels[] = "$method $url";
            if (str_contains($url, 'token')) {
                return new MockResponse(json_encode(['access_token' => 'jeton-fournisseur']), ['response_headers' => ['content-type' => 'application/json']]);
            }

            return new MockResponse(json_encode($this->profil), ['response_headers' => ['content-type' => 'application/json']]);
        }));
    }

    private function json(string $method, string $url, array $data = [], ?string $token = null): array
    {
        $this->client->jsonRequest($method, $url, $data, $token ? ['HTTP_AUTHORIZATION' => 'Bearer '.$token] : []);

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    /**
     * Démarrer, puis suivre l'adresse rendue dans ce navigateur jusqu'au fournisseur (#478) : rend le `state` que
     * le fournisseur renverra.
     */
    private function etat(string $nom, string $retour, ?string $invite = null): string
    {
        $depart = $this->json('POST', "/api/visiteur/oauth/$nom/demarrer", ['retour' => $retour], $invite);
        $this->assertSame(200, $depart['status']);
        $this->client->request('GET', $depart['body']['url']);
        $this->assertResponseRedirects();
        parse_str((string) parse_url((string) $this->client->getResponse()->headers->get('Location'), \PHP_URL_QUERY), $query);
        $this->assertIsString($query['state'] ?? null);

        return $query['state'];
    }

    /** Parcours complet : démarrer → (fournisseur) → retour → échange. Rend la session obtenue. */
    private function connexion(string $nom = 'google', ?string $invite = null): array
    {
        $state = $this->etat($nom, '/interactifs/demo/index.html?nv=abc', $invite);

        $this->client->request('GET', "/api/visiteur/oauth/$nom/retour", ['code' => 'code-du-fournisseur', 'state' => $state]);
        $location = (string) $this->client->getResponse()->headers->get('Location');
        $this->assertStringStartsWith('http://localhost/interactifs/demo/index.html?nv=abc#navinum-oauth=', $location, 'retour sur la page d\'origine, lancement conservé');

        $code = substr($location, strpos($location, '=', strpos($location, '#')) + 1);
        $echange = $this->json('POST', '/api/visiteur/oauth/echange', ['code' => $code]);
        $this->assertSame(200, $echange['status']);
        $this->assertSame(401, $this->json('POST', '/api/visiteur/oauth/echange', ['code' => $code])['status'], 'code à usage unique');

        return $echange['body'];
    }

    public function testFournisseursActifs(): void
    {
        $this->assertSame(['google', 'microsoft'], array_column($this->json('GET', '/api/visiteur/oauth/fournisseurs')['body']['fournisseurs'], 'nom'), 'Facebook non configuré : absent');
        $this->assertSame('MODE_INDISPONIBLE', $this->json('POST', '/api/visiteur/oauth/facebook/demarrer', ['retour' => '/'])['body']['code']);
    }

    public function testConnexionCompleteEtCodeAUsageUnique(): void
    {
        $session = $this->connexion();
        $this->assertSame('Ana Lyse', $session['visiteur']['pseudo']);
        $this->assertSame(['id', 'pseudo', 'anonyme', 'avatarReglages'], array_keys($session['visiteur']), 'jamais d\'e-mail dans le profil');
        $this->assertStringStartsWith('nva1.', $session['appareil']);
        $this->client->request('GET', '/api/visiteur/moi', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$session['token']]);
        $this->assertResponseIsSuccessful();
        $this->assertContains('POST https://oauth2.googleapis.com/token', $this->appels);

        // Même compte Google plus tard : même visiteur
        $this->assertSame($session['visiteur']['id'], $this->connexion()['visiteur']['id']);

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $visiteur = $em->getRepository(Visiteur::class)->find(Uuid::fromString($session['visiteur']['id']));
        $this->assertSame([$this->profil['email'], 'compte'], [$visiteur->getEmail(), $visiteur->getType()]);
        $this->assertNotNull($visiteur->getEmailVerifieAt(), 'adresse garantie par Google');
        $this->assertFalse($visiteur->getHasNewsletter(), 'pas de newsletter sans consentement');
    }

    public function testUnInviteDevientLeCompte(): void
    {
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom'])['body'];
        $session = $this->connexion('google', $invite['token']);
        $this->assertSame($invite['visiteur']['id'], $session['visiteur']['id'], 'mêmes XP et médailles');
        $this->assertSame('Tom', $session['visiteur']['pseudo']);
    }

    /** Un invité dont l'adresse a déjà un compte le retrouve, au lieu d'en avoir un second (#688). */
    public function testInviteDontLAdresseADejaUnCompte(): void
    {
        $compte = $this->json('POST', '/api/visiteur/inscription', ['email' => $this->profil['email'], 'motDePasse' => 'secret-123', 'pseudo' => 'Ana', 'conditionsAcceptees' => true])['body'];
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom'])['body'];
        $session = $this->connexion('google', $invite['token']);
        $this->assertSame([$compte['visiteur']['id'], 'Ana'], [$session['visiteur']['id'], $session['visiteur']['pseudo']]);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $reste = $em->getRepository(Visiteur::class)->find(Uuid::fromString($invite['visiteur']['id']));
        $this->assertNotSame('compte', $reste->getType(), 'l\'invité reste un invité, avec ses points');
        $this->assertSame(200, $this->json('GET', '/api/visiteur/moi/progression', [], $invite['token'])['status']);

        // Déjà connecté à un compte : le fournisseur s'y ajoute, même si son adresse est celle d'un autre
        $this->profil['sub'] = 'g-'.bin2hex(random_bytes(4));
        $autre = $this->json('POST', '/api/visiteur/inscription', ['email' => 'zoe.'.bin2hex(random_bytes(4)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => 'Zoé', 'conditionsAcceptees' => true])['body'];
        $this->assertSame($autre['visiteur']['id'], $this->connexion('google', $autre['token'])['visiteur']['id']);

        // Adresse non garantie (Microsoft) : jamais le compte d'un autre, l'invité devient le compte
        $this->profil['sub'] = 'm-'.bin2hex(random_bytes(4));
        $this->assertSame($invite['visiteur']['id'], $this->connexion('microsoft', $invite['token'])['visiteur']['id']);
    }

    /** Invité transmis par un jeu (#688) : devenu un compte, ses sessions d'avant sont fermées ; connexion annulée : rien ne change. */
    public function testInviteDUnJeuParUnFournisseur(): void
    {
        $page = rtrim((string) $_SERVER['INTERACTIFS_URL'], '/').'/interactifs/demo/index.html?nv=abc';
        $page = 'http://localhost/connexion?retour='.rawurlencode($page).'&invite=1';
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom'])['body'];
        $demarrer = function () use ($page, $invite): string {
            $depart = $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => $page, 'fermerAutresSessions' => true], $invite['token']);
            $this->client->request('GET', $depart['body']['url']);
            parse_str((string) parse_url((string) $this->client->getResponse()->headers->get('Location'), \PHP_URL_QUERY), $query);

            return $query['state'];
        };
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['error' => 'access_denied', 'state' => $demarrer()]);
        $this->assertResponseRedirects($page.'#navinum-oauth-erreur=CONNEXION_ANNULEE');
        $this->assertSame(200, $this->json('GET', '/api/visiteur/moi/progression', [], $invite['token'])['status']);

        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'x', 'state' => $demarrer()]);
        $adresse = (string) $this->client->getResponse()->headers->get('Location');
        $this->assertStringStartsWith($page.'#navinum-oauth=', $adresse, 'l\'écran de connexion, qui ramène au jeu');
        $session = $this->json('POST', '/api/visiteur/oauth/echange', ['code' => substr($adresse, strrpos($adresse, '=') + 1)])['body'];
        $this->assertSame([$invite['visiteur']['id'], false], [$session['visiteur']['id'], $session['visiteur']['anonyme']]);
        $this->assertSame(200, $this->json('GET', '/api/visiteur/moi/progression', [], $session['token'])['status']);
        $this->assertSame(401, $this->json('GET', '/api/visiteur/moi/progression', [], $invite['token'])['status'], 'aucune session ouverte avant le compte n\'y donne accès');
    }

    public function testPlusieursFournisseursPourUnMemeVisiteur(): void
    {
        $compte = $this->json('POST', '/api/visiteur/inscription', ['conditionsAcceptees' => true, 'email' => $this->profil['email'], 'motDePasse' => 'secret-123'])['body'];

        // Google garantit l'adresse : liaison au compte existant
        $this->assertSame($compte['visiteur']['id'], $this->connexion('google')['visiteur']['id']);

        // Microsoft ne garantit pas l'adresse : jamais de liaison par e-mail…
        $microsoft = ['sub' => 'ms-'.bin2hex(random_bytes(4)), 'email' => $this->profil['email'], 'name' => 'Ana'];
        $this->profil = $microsoft;
        $this->assertNotSame($compte['visiteur']['id'], $this->connexion('microsoft')['visiteur']['id'], 'adresse non garantie : autre visiteur');

        // … mais un compte connecté qui ajoute Microsoft le lie à lui-même (multi-fournisseurs)
        $this->profil = ['sub' => 'ms-'.bin2hex(random_bytes(4))] + $microsoft;
        $this->assertSame($compte['visiteur']['id'], $this->connexion('microsoft', $compte['token'])['visiteur']['id']);

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $liens = $em->getRepository(VisiteurIdentite::class)->findBy(['visiteur' => Uuid::fromString($compte['visiteur']['id'])]);
        $this->assertEqualsCanonicalizing(['google', 'microsoft'], array_map(fn ($l) => $l->getFournisseur(), $liens), 'deux fournisseurs pour un même compte');
    }

    public function testRefus(): void
    {
        $this->assertSame(400, $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => 'https://site-pirate.example/vol'])['status'], 'retour vers un autre site refusé');
        $this->assertSame(400, $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => '//site-pirate.example/vol'])['status']);
        // Adresses ambiguës (barre oblique inverse, identifiants, caractères de contrôle) : toujours refusées
        foreach (['http://site-pirate.example\\@localhost/vol', 'http://pirate@localhost/vol', "http://localhost/vol\tx", 'https:\\\\site-pirate.example/vol'] as $retour) {
            $this->assertSame(400, $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => $retour])['status'], $retour);
        }
        $this->assertSame(200, $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => 'http://localhost/jeu/'])['status'], 'même site : accepté');

        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'x', 'state' => 'faux.etat']);
        $this->assertInterrompue('http://localhost/connexion');

        $state = $this->etat('google', '/jeu/');
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['error' => 'access_denied', 'state' => $state]);
        $this->assertStringEndsWith('/jeu/#navinum-oauth-erreur=CONNEXION_ANNULEE', (string) $this->client->getResponse()->headers->get('Location'));

        $echange = $this->json('POST', '/api/visiteur/oauth/echange', ['code' => str_repeat('a', 48)]);
        $this->assertSame([401, 'NON_IDENTIFIE'], [$echange['status'], $echange['body']['code']]);
    }

    /** #478 : la connexion n'aboutit que dans le navigateur qui l'a commencée. */
    public function testConnexionLieeAuNavigateur(): void
    {
        // Même navigateur : connexion réussie
        $this->assertSame('Ana Lyse', $this->connexion()['visiteur']['pseudo']);

        // Commencée dans un navigateur, terminée dans un autre : refusée, sans appel au fournisseur
        $state = $this->etat('google', '/jeu/');
        $this->client->getCookieJar()->clear();
        $this->appels = [];
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $state]);
        $this->assertInterrompue('http://localhost/jeu/');
        $this->assertSame([], $this->appels, 'code du fournisseur jamais échangé');

        // Le navigateur d'origine, lui, ne peut s'en servir qu'une fois (un état non reconnu ne l'en empêche pas)
        $state = $this->etat('google', '/jeu/');
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'x', 'state' => 'faux.etat']);
        $this->assertInterrompue('http://localhost/connexion');
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $state]);
        $this->assertStringContainsString('#navinum-oauth=', (string) $this->client->getResponse()->headers->get('Location'));
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $state]);
        $this->assertInterrompue('http://localhost/jeu/');

        // L'étape intermédiaire n'accepte qu'une demande signée, pour ce fournisseur
        $this->client->request('GET', '/api/visiteur/oauth/google/aller', ['d' => 'faux.etat']);
        $this->assertInterrompue('http://localhost/connexion');
        $depart = $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => '/jeu/'])['body'];
        $this->client->request('GET', str_replace('/google/', '/microsoft/', $depart['url']));
        $this->assertInterrompue('http://localhost/jeu/');
    }

    /**
     * #478 : une connexion refusée au retour ramène le visiteur sur la page où il l'a commencée, avec un message
     * (fragment lu par la librairie) ; page de départ inconnue ou hors des sites de Navinum : page de connexion.
     */
    public function testConnexionRefuseeRenvoieVersLaPageDeDepart(): void
    {
        // Une seule connexion en cours par navigateur : la plus ancienne est refusée, sans effacer la plus récente
        $ancien = $this->etat('google', '/interactifs/demo/index.html?nv=abc');
        $recent = $this->etat('google', '/jeu/');
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $ancien]);
        $this->assertInterrompue('http://localhost/interactifs/demo/index.html?nv=abc');
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $recent]);
        $this->assertStringStartsWith('http://localhost/jeu/#navinum-oauth=', (string) $this->client->getResponse()->headers->get('Location'));
        $this->appels = [];

        // Page de départ sur le sous-domaine des interactifs : on y revient
        $interactif = rtrim((string) ($_SERVER['INTERACTIFS_URL'] ?? $_ENV['INTERACTIFS_URL']), '/').'/interactifs/demo/';
        $state = $this->etat('google', $interactif);
        $this->client->getCookieJar()->clear();
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $state]);
        $this->assertInterrompue($interactif);

        $secret = (string) static::getContainer()->getParameter('kernel.secret');
        $passe = new EtatOAuth($secret, new MockClock('-1 hour'));
        $lien = 'lien-du-navigateur';
        $this->client->getCookieJar()->set(new Cookie('navinum_oauth', $lien, null, '/api/visiteur/oauth'));

        // État expiré, bien signé : retour sur sa page de départ (étape « aller » et retour du fournisseur)
        $expire = $passe->signer(['e' => 'etat', 'f' => 'google', 'r' => 'http://localhost/jeu/', 'v' => null, 'm' => true, 'b' => hash('sha256', $lien)]);
        $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $expire]);
        $this->assertInterrompue('http://localhost/jeu/');
        $this->client->request('GET', '/api/visiteur/oauth/google/aller', ['d' => $passe->signer(['e' => 'demande', 'f' => 'google', 'r' => 'http://localhost/jeu/', 'v' => null, 'm' => true])]);
        $this->assertInterrompue('http://localhost/jeu/');

        // Page de départ hors des sites de Navinum (même bien signée) : jamais suivie, page de connexion du portail
        foreach (['https://site-pirate.example/vol', '//site-pirate.example/vol', 'http://pirate@localhost/vol', null] as $r) {
            $etat = $passe->signer(['e' => 'etat', 'f' => 'google', 'r' => $r, 'v' => null, 'm' => true, 'b' => hash('sha256', 'autre')]);
            $this->client->request('GET', '/api/visiteur/oauth/google/retour', ['code' => 'code-du-fournisseur', 'state' => $etat]);
            $this->assertInterrompue('http://localhost/connexion');
        }
        $this->assertSame([], $this->appels, 'code du fournisseur jamais échangé');
    }

    /** Redirection vers `$page` avec le message « connexion interrompue », jamais une page d'erreur JSON. */
    private function assertInterrompue(string $page): void
    {
        $this->assertResponseRedirects($page.'#navinum-oauth-erreur=CONNEXION_INTERROMPUE');
        $this->assertNotSame('application/json', $this->client->getResponse()->headers->get('Content-Type'));
    }
}
