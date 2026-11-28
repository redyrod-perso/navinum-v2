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

    public function testExpositionInconnue(): void
    {
        $this->client->request('GET', '/expositions/00000000-0000-0000-0000-000000000000');
        $this->assertResponseStatusCodeSame(404);
    }
}
