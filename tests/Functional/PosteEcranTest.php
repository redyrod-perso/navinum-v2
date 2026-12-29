<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\ReglagesPortail;
use App\Entity\User;
use App\Service\PosteCourant;
use App\Service\Postes;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;

/** Un écran devient un poste (#128) : lien à usage unique, cookie, destination, présence, révocation, cloisonnement. */
final class PosteEcranTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $suffixe;

    protected function setUp(): void
    {
        $this->client = static::createClient([], ['HTTPS' => 'on']); // cookie Secure
        $this->client->disableReboot();
        $this->suffixe = bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        try {
            // Une exposition oubliée ici s'afficherait dans les pages que testent les autres classes
            $base = $this->em()->getConnection();
            $base->executeStatement('DELETE FROM exposition_parcours WHERE exposition_id IN (SELECT id FROM exposition WHERE libelle LIKE ?)', ['%'.$this->suffixe]);
            $base->executeStatement('DELETE FROM exposition WHERE libelle LIKE ?', ['%'.$this->suffixe]);
        } finally {
            parent::tearDown();
        }
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function poste(string $destination = Poste::EXPOSITION, ?Organisateur $organisateur = null, string $nom = 'A'): Poste
    {
        $interactif = (new Interactif())->setLibelle("Jeu $nom {$this->suffixe}")->setUrlFichierInteractif('https://jeu.test/');
        $expo = (new Exposition())->setLibelle("Expo $nom {$this->suffixe}")->setOrganisateurEditeur($organisateur)->setMode(ReglagesPortail::SUR_PLACE);
        $parcours = (new Parcours())->setLibelle("Parcours $nom {$this->suffixe}")->addExposition($expo);
        $etape = $parcours->addInteractif($interactif);
        $poste = (new Poste())->setNom("Écran $nom {$this->suffixe}")->setExposition($expo)->setDestination($destination)
            ->setEtape(Poste::ETAPE === $destination ? $etape : null);
        foreach (array_filter([$organisateur, $interactif, $expo, $parcours, $poste]) as $entite) {
            $this->em()->persist($entite);
        }
        $this->em()->flush();

        return $poste;
    }

    private function relu(Poste $poste): Poste
    {
        $this->em()->clear();

        return $this->em()->find(Poste::class, $poste->getId());
    }

    private function lien(Poste $poste): string
    {
        return '/poste/enregistrer/'.static::getContainer()->get(Postes::class)->donnerLien($this->relu($poste));
    }

    /** Enregistre l'écran du client et rend le secret de son cookie. */
    private function enregistrer(Poste $poste): string
    {
        $this->client->request('POST', $this->lien($poste));
        $this->assertResponseRedirects('/poste', 303);

        return (string) $this->client->getCookieJar()->get(PosteCourant::COOKIE)?->getValue();
    }

    private function modifier(Poste $poste, string $sql, array $valeurs = []): void
    {
        $this->em()->getConnection()->executeStatement("UPDATE poste SET $sql WHERE id = :id", $valeurs + ['id' => $poste->getId()->toRfc4122()]);
    }

    private function ouvre(): ?string
    {
        $this->client->request('GET', '/poste');
        $this->assertResponseStatusCodeSame(302);

        return $this->client->getResponse()->headers->get('Location');
    }

    public function testDepuisLAdminJusquALEcran(): void
    {
        $poste = $this->poste();
        $this->login($this->client);
        $url = '/admin/postes/'.$poste->getId().'/enregistrer';
        $this->client->request('POST', $url, ['_token' => 'faux']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertNull($this->relu($poste)->getLienHash());

        $liste = $this->client->request('GET', '/admin/postes?q='.$this->suffixe);
        $page = $this->client->submit($liste->filter('form[action$="/enregistrer"]')->form());
        $this->assertResponseIsSuccessful();
        $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
        $this->assertCount(1, $page->filter('#qr svg'));
        $adresse = (string) $page->filter('#lien')->attr('value');
        $this->assertMatchesRegularExpression('#^https?://[^/]+/poste/enregistrer/[0-9a-f]{48}$#', $adresse);
        $this->assertStringStartsWith(rtrim((string) $_ENV['NAVINUM_URL'], '/'), $adresse);
        $chemin = (string) parse_url($adresse, \PHP_URL_PATH);
        $this->assertSame(hash('sha256', basename($chemin)), $this->relu($poste)->getLienHash(), 'seule l\'empreinte est gardée');

        // Sur l'écran : ouvrir le lien (aperçu compris) ne l'utilise pas, l'envoyer si
        $this->client->getCookieJar()->clear();
        for ($i = 0; $i < 2; ++$i) {
            $page = $this->client->request('GET', $chemin);
            $this->assertResponseIsSuccessful();
        }
        $this->assertNull($this->client->getCookieJar()->get(PosteCourant::COOKIE));
        $this->assertSame('portail--envoi', $page->filter('form')->attr('data-controller'));
        $this->client->submit($page->filter('form')->form());
        $this->assertResponseRedirects('/poste', 303);

        $cookie = current($this->client->getResponse()->headers->getCookies());
        $this->assertTrue($cookie->isHttpOnly() && $cookie->isSecure());
        $this->assertSame('lax', $cookie->getSameSite());
        $this->assertNull($cookie->getDomain(), 'jamais envoyé au sous-domaine des interactifs');
        $this->assertGreaterThan(time() + 390 * 86400, $cookie->getExpiresTime());
        $relu = $this->relu($poste);
        $this->assertSame(hash('sha256', (string) $cookie->getValue()), $relu->getSecretHash());
        $this->assertNotNull($relu->getDernierContact());
        $this->assertSame('/expositions/'.$relu->getExposition()->getSlug(), $this->ouvre());
        $this->assertSame($cookie->getValue(), $this->client->getCookieJar()->get(PosteCourant::COOKIE)?->getValue(), 'cookie prolongé, même secret');
    }

    public function testLienDejaUtiliseExpireRemplaceOuInconnu(): void
    {
        $poste = $this->poste();
        $refuse = function (string $lien, string $cas) use ($poste): void {
            $avant = $this->relu($poste)->getSecretHash();
            $this->client->getCookieJar()->clear();
            foreach (['GET', 'POST'] as $methode) {
                $page = $this->client->request($methode, $lien);
                $this->assertResponseStatusCodeSame(410, "$cas, $methode");
                $this->assertStringContainsString('Ce lien ne vaut plus', $page->filter('main')->text());
                $this->assertCount(0, $page->filter('main form'));
            }
            $this->assertNull($this->client->getCookieJar()->get(PosteCourant::COOKIE), $cas);
            $this->assertSame($avant, $this->relu($poste)->getSecretHash(), $cas);
        };

        $utilise = $this->lien($poste);
        $this->client->request('POST', $utilise);
        $this->assertResponseRedirects('/poste');
        $refuse($utilise, 'déjà utilisé');

        $expire = $this->lien($poste);
        $reste = $this->relu($poste)->getLienExpireAt()->getTimestamp() - time();
        $this->assertEqualsWithDelta(600, $reste, 5, 'dix minutes');
        $this->modifier($poste, 'lien_expire_at = :hier', ['hier' => (new \DateTimeImmutable('-1 second'))->format('Y-m-d H:i:s')]);
        $refuse($expire, 'expiré');

        $ancien = $this->lien($poste);
        $this->lien($poste);
        $refuse($ancien, 'remplacé par un nouveau');
        $refuse('/poste/enregistrer/'.str_repeat('0', 48), 'inconnu');
        $refuse('/poste/enregistrer/nimporte-quoi', 'mal formé');

        $revoque = $this->lien($poste);
        static::getContainer()->get(Postes::class)->revoquer($this->relu($poste));
        $refuse($revoque, 'poste révoqué');
    }

    /** Un nouvel écran prend la place : l'ancien secret ne vaut plus. Un écran peut aussi changer de poste. */
    public function testEnregistrerDeNouveau(): void
    {
        $poste = $this->poste();
        $ancien = $this->enregistrer($poste);
        $nouveau = $this->enregistrer($poste);
        $this->assertNotSame($ancien, $nouveau);
        $this->assertStringContainsString('/expositions/', (string) $this->ouvre());
        $this->client->getCookieJar()->clear();
        $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $ancien, secure: true));
        $this->assertSame('/', $this->ouvre());

        $this->client->getCookieJar()->clear();
        $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $nouveau, secure: true));
        $autre = $this->poste(nom: 'B');
        $this->enregistrer($autre);
        $this->assertSame('/expositions/'.$this->relu($autre)->getExposition()->getSlug(), $this->ouvre());
    }

    public function testDestinationDuMoment(): void
    {
        $poste = $this->poste(Poste::ETAPE);
        $this->enregistrer($poste);
        $relu = $this->relu($poste);
        $expo = '/expositions/'.$relu->getExposition()->getSlug();
        $etape = $relu->getEtape();
        $etape->getParcours()->addInteractif($etape->getInteractif()); // il reste un jeu après le retrait de l'étape (#775)
        $this->em()->flush();
        $this->assertSame($adresse = $expo.'/'.$etape->getParcours()->getSlug().'/'.$etape->getSlug(), $this->ouvre());
        $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();

        $this->modifier($poste, 'destination = :d', ['d' => Poste::PORTAIL]);
        $this->em()->clear();
        $this->assertSame('/', $this->ouvre(), 'changée dans l\'admin');
        $this->modifier($poste, 'destination = :d', ['d' => Poste::ETAPE]);

        $this->em()->remove($this->em()->find(ParcoursInteractif::class, $etape->getId()));
        $this->em()->flush();
        $this->em()->clear();
        $this->assertSame($expo, $this->ouvre(), 'étape supprimée');

        $exposition = $this->relu($poste)->getExposition();
        $exposition->setStartAt(new \DateTime('-2 months'))->setEndAt(new \DateTime('-1 month'));
        $this->em()->flush();
        $this->em()->clear();
        $this->assertSame('/', $this->ouvre(), 'exposition terminée');

        $this->em()->remove($this->relu($poste)->getExposition());
        $this->em()->flush();
        $this->em()->clear();
        $this->assertSame('/', $this->ouvre(), 'exposition supprimée, poste avec elle');
    }

    /** Le poste n'est lu que dans le cookie ; un cookie faux, inconnu ou révoqué fait un visiteur ordinaire, sans erreur. */
    public function testReconnuParLeCookieSeulement(): void
    {
        $poste = $this->poste();
        $secret = $this->enregistrer($poste);
        $this->client->request('GET', '/conditions');
        $corps = $this->client->getCrawler()->filter('body');
        $this->assertStringContainsString('portail--poste', (string) $corps->attr('data-controller'));
        $this->assertSame(ReglagesPortail::SUR_PLACE, json_decode((string) $corps->attr('data-reglages'), true)['mode'], 'mode de l\'exposition du poste');

        $this->assertStringContainsString('no-store', $cache = (string) $this->client->getResponse()->headers->get('Cache-Control'), '« Retour » ne ramène pas le joueur précédent');
        $this->assertStringContainsString('private', $cache);

        $ordinaire = function (string $cas, string $url = '/conditions', array $entetes = []): void {
            $this->em()->clear();
            $page = $this->client->request('GET', $url, server: $entetes);
            $this->assertResponseIsSuccessful($cas);
            $this->assertStringNotContainsString('portail--poste', (string) $page->filter('body')->attr('data-controller'), $cas);
            $this->assertNotSame(ReglagesPortail::SUR_PLACE, json_decode((string) $page->filter('body')->attr('data-reglages'), true)['mode'], $cas);
        };
        $this->client->getCookieJar()->clear();
        $ordinaire('adresse et en-têtes', '/conditions?'.http_build_query(['navinum_poste' => $secret, 'poste' => (string) $poste->getId()]),
            ['HTTP_X_NAVINUM_POSTE' => $secret, 'HTTP_AUTHORIZATION' => 'Bearer '.$secret]);
        foreach (['inconnu' => 'nvp1.'.str_repeat('0', 64), 'mal formé' => 'x', 'vide' => ''] as $cas => $valeur) {
            $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $valeur, secure: true));
            $ordinaire($cas);
            $this->assertSame('/', $this->ouvre(), $cas);
        }
        $this->client->getCookieJar()->clear();
        $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE.'[a]', $secret, secure: true));
        $ordinaire('cookie en tableau');

        $this->client->getCookieJar()->clear();
        $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $secret, secure: true));
        static::getContainer()->get(Postes::class)->revoquer($this->relu($poste));
        $ordinaire('révoqué');
        $this->assertSame('/', $this->ouvre());
    }

    /** Vu à chaque requête du portail ou d'un jeu lancé depuis le poste, au plus une fois par minute, jamais par l'admin. */
    public function testPresence(): void
    {
        $poste = $this->poste();
        $secret = $this->enregistrer($poste);
        $vieillir = function (string $ecart = '-1 hour') use ($poste): int {
            $this->modifier($poste, 'dernier_contact = :d', ['d' => ($date = new \DateTimeImmutable($ecart))->format('Y-m-d H:i:s')]);

            return $date->getTimestamp();
        };
        $vu = fn (): int => $this->relu($poste)->getDernierContact()->getTimestamp();

        foreach ([['GET', '/conditions'], ['GET', '/api/portail/presence'], ['POST', '/api/portail/poste/contact']] as [$methode, $url]) {
            $vieillir();
            $this->client->request($methode, $url);
            $this->assertResponseIsSuccessful();
            $this->assertEqualsWithDelta(time(), $vu(), 5, $url);
        }
        $recent = $vieillir('-30 seconds');
        $this->client->request('GET', '/conditions');
        $this->assertSame($recent, $vu(), 'moins d\'une minute : rien n\'est écrit');
        $ancien = $vieillir();
        $this->client->request('GET', '/admin/login');
        $this->client->request('GET', '/admin');
        $this->assertSame($ancien, $vu(), 'admin');

        // Un jeu, sur son domaine, n'a pas le cookie : son lancement suffit
        $jeton = $this->lancer($poste);
        $this->client->getCookieJar()->clear();
        $vieillir();
        $this->client->request('POST', "/api/launch/$jeton/poste");
        $this->assertResponseStatusCodeSame(204);
        $this->assertEqualsWithDelta(time(), $vu(), 5, 'jeu');

        $ancien = $vieillir();
        $this->client->request('POST', '/api/launch/'.str_repeat('0', 48).'/poste');
        $this->assertResponseStatusCodeSame(404);
        $this->em()->getConnection()->executeStatement('UPDATE launch_token SET expires_at = :d WHERE token = :t', ['d' => '2020-01-01 00:00:00', 't' => $jeton]);
        $this->em()->clear();
        $this->client->request('POST', "/api/launch/$jeton/poste");
        $this->assertResponseStatusCodeSame(410);
        $this->assertSame($ancien, $vu(), 'lancement expiré');

        static::getContainer()->get(Postes::class)->revoquer($this->relu($poste));
        $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $secret, secure: true));
        $this->client->request('GET', '/conditions');
        $this->assertSame($ancien, $vu(), 'révoqué');
    }

    private function lancer(Poste $poste, array $corps = [], array $entetes = []): string
    {
        $etape = $this->relu($poste)->getExposition()->getParcours()->first()->getParcoursInteractifs()->first();
        $this->client->jsonRequest('POST', "/api/portail/etapes/{$etape->getId()}/lancer", $corps, $entetes);
        $this->assertResponseStatusCodeSame(201);
        parse_str((string) parse_url(json_decode((string) $this->client->getResponse()->getContent(), true)['url'], \PHP_URL_QUERY), $requete);

        return $requete['nv'];
    }

    private function contexte(string $jeton): array
    {
        $this->em()->clear();
        $this->client->request('GET', "/api/launch/$jeton");
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    /** Un jeu sait sur quel poste il est ouvert, par son lancement ; personne ne peut le prétendre. */
    public function testLeJeuConnaitSonPoste(): void
    {
        $poste = $this->poste();
        $id = (string) $poste->getId();
        $this->assertNull($this->contexte($this->lancer($poste, ['poste' => $id], ['HTTP_X_NAVINUM_POSTE' => $id]))['poste']);

        $this->enregistrer($poste);
        // Un parcours dans deux expositions, sans dire laquelle : celle du poste
        $ailleurs = (new Exposition())->setLibelle('Avant '.$this->suffixe)->setOrdre(-1)->setMode(ReglagesPortail::EN_LIGNE);
        $this->relu($poste)->getExposition()->getParcours()->first()->addExposition($ailleurs);
        $this->em()->persist($ailleurs);
        $this->em()->flush();
        $jeton = $this->lancer($poste);
        $contexte = $this->contexte($jeton);
        $this->assertSame(['id' => $id, 'nom' => $poste->getNom(), 'delaiPresence' => 45, 'delaiFermeture' => 15, 'lecteurBadge' => true],
            array_diff_key($contexte['poste'], ['mercure' => true]));
        $this->assertSame('/navinum/poste/'.$id, $contexte['poste']['mercure']['topic']);
        $this->assertSame((string) $poste->getExposition()->getId(), $contexte['exposition']['id']);
        $this->assertTrue($contexte['config']['modeBorne']);

        static::getContainer()->get(Postes::class)->revoquer($this->relu($poste));
        $this->assertNull($this->contexte($jeton)['poste'], 'révoqué pendant le jeu');
        $this->em()->remove($this->relu($poste));
        $this->em()->flush();
        $this->assertNull($this->contexte($jeton)['poste'], 'poste supprimé : le jeu continue');
        $this->assertNotNull($this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $jeton]));
    }

    public function testCloisonnementEtPosteRevoque(): void
    {
        $sien = $this->poste(organisateur: $org = (new Organisateur())->setLibelle('Org A '.$this->suffixe));
        $autre = $this->poste(organisateur: (new Organisateur())->setLibelle('Org B '.$this->suffixe), nom: 'B');
        $this->login($this->client, User::ROLE_ORGANISATEUR, $org);
        $jeton = $this->client->request('GET', '/admin/postes')->filter('form[action$="/enregistrer"] input[name="_token"]')->attr('value');
        $this->client->request('POST', '/admin/postes/'.$autre->getId().'/enregistrer', ['_token' => $jeton]);
        $this->assertResponseStatusCodeSame(403);
        $this->assertNull($this->relu($autre)->getLienHash());
        $this->client->request('POST', '/admin/postes/'.$sien->getId().'/enregistrer', ['_token' => $jeton]);
        $this->assertResponseIsSuccessful();

        static::getContainer()->get(Postes::class)->revoquer($this->relu($sien));
        $this->client->request('POST', '/admin/postes/'.$sien->getId().'/enregistrer', ['_token' => $jeton]);
        $this->assertResponseRedirects('/admin/postes');
        $this->assertNull($this->relu($sien)->getLienHash());
        $this->assertCount(0, $this->client->followRedirect()->filter('form[action$="/enregistrer"]'));
    }
}
