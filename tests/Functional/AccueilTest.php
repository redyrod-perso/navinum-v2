<?php

namespace App\Tests\Functional;

use App\Tests\Traits\DatabaseTestTrait;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Pages du portail visiteur (#88), rendues par Twig : carte du musée et chemin des étapes d'une exposition. */
class AccueilTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
    }

    protected function tearDown(): void
    {
        $this->retirerJeu();
        parent::tearDown();
    }

    public function testCarteDuMusee(): void
    {
        $crawler = $this->client->request('GET', '/');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorExists('body[data-controller="portail--joueur"]');
        $this->assertSelectorExists('link[href="/theme/navinum.css"]');

        $ile = $crawler->filter('.portail-ile')->reduce(fn ($n) => str_contains($n->text(), 'Exposition de test'));
        $this->assertCount(1, $ile);
        $this->assertMatchesRegularExpression('#^/expositions/[0-9a-f-]{36}$#', (string) $ile->attr('href'));
        $this->assertCount(1, json_decode((string) $ile->attr('data-etapes'), true), 'une étape dans l\'exposition de test');

        // Étapes connues de la page, pour « Reprendre »
        $index = json_decode($crawler->filter('#portail-etapes')->text(), true);
        $etape = current(array_filter($index, static fn ($e) => 'Exposition de test' === $e['exposition']));
        $this->assertSame('Quiz : Thème de test', $etape['titre']);
        $this->assertTrue($etape['lancable']);
    }

    public function testCheminDesEtapes(): void
    {
        $crawler = $this->client->request('GET', '/');
        $lien = $crawler->filter('.portail-ile')->reduce(fn ($n) => str_contains($n->text(), 'Exposition de test'))->attr('href');

        $crawler = $this->client->request('GET', (string) $lien);
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('h1', 'Exposition de test');
        $this->assertSelectorTextContains('.portail-parcours-libelle', 'Parcours découverte (test)');
        $etape = $crawler->filter('.portail-etape');
        $this->assertCount(1, $etape);
        $this->assertSame('Quiz : Thème de test', $etape->attr('aria-label'));
        $this->assertStringContainsString('portail-etape--dispo', (string) $etape->attr('class'));
        $this->assertSelectorExists('[data-portail--etapes-target="fiche"][hidden]');
    }

    public function testEcranDeConnexion(): void
    {
        $crawler = $this->client->request('GET', '/connexion?retour=/interactifs/demo/index.html');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorExists('[data-controller="portail--connexion"]');
        $this->assertSelectorExists('input[name="pseudo"]');
        $this->assertSelectorExists('input[name="email"][type="email"]');
        $this->assertSelectorExists('form[data-action="portail--connexion#creer"]');

        // Le lien « Se connecter » de l'en-tête ramène à la page où l'on était
        $crawler = $this->client->request('GET', '/');
        $this->assertSame('/connexion?retour=/', $crawler->filter('[data-portail--joueur-target="connexion"]')->attr('href'));
        $this->assertSelectorExists('[data-action="portail--joueur#deconnecter"]');
    }

    public function testMotDePasseOublie(): void
    {
        $crawler = $this->client->request('GET', '/connexion/mot-de-passe-oublie?email=lea@exemple.test&retour=/interactifs/demo/index.html');
        $this->assertResponseIsSuccessful();
        $this->assertSame('lea@exemple.test', $crawler->filter('input[name="email"]')->attr('value'));
        $this->assertSame('/interactifs/demo/index.html', $crawler->filter('[data-controller="portail--oublie"]')->attr('data-portail--oublie-retour-value'));
        $this->assertSame('/connexion?retour=/interactifs/demo/index.html', $crawler->selectLink('← Retour à la connexion')->attr('href'));

        $crawler = $this->client->request('GET', '/connexion/mot-de-passe-oublie/envoye?email=lea@exemple.test&retour=https://exemple.test/piege');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('main', 'Si un compte existe pour lea@exemple.test');
        $this->assertSame('/connexion', $crawler->selectLink('Retour à la connexion')->attr('href'), 'adresse extérieure ignorée');
        $this->assertSelectorExists('button[data-portail--oublie-target="renvoyer"][disabled]');
    }

    public function testProfilEtConditions(): void
    {
        $crawler = $this->client->request('GET', '/profil');
        $this->assertResponseIsSuccessful();
        $this->assertCount(8, $crawler->filter('input[name="avatar"]'), 'galerie d\'avatars');
        foreach (['pseudo', 'prenom', 'nom', 'dateNaissance', 'codePostal', 'ville', 'newsletter'] as $champ) {
            $this->assertCount(1, $crawler->filter("[name=\"$champ\"]"), $champ);
        }
        $this->assertCount(0, $crawler->filter('[name="genre"], [name="mobile"], [name="adresse"]'), 'champs écartés');

        $crawler = $this->client->request('GET', '/connexion');
        $this->assertSelectorExists('.portail-creation input[name="conditions"][required]');
        $this->assertSame('/conditions', $crawler->filter('.portail-creation a')->attr('href'));
        $this->client->request('GET', '/conditions');
        $this->assertResponseIsSuccessful();
    }

    public function testExpositionInconnue(): void
    {
        $this->client->request('GET', '/expositions/00000000-0000-0000-0000-000000000000');
        $this->assertResponseStatusCodeSame(404);
    }
}
