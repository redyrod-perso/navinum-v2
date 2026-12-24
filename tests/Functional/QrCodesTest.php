<?php

namespace App\Tests\Functional;

use App\Entity\Parcours;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * QR codes des étapes (#94) : adresse permanente et lisible de l'étape (#399,
 * `/expositions/<exposition>/<parcours>/<étape>`), QR code SVG/PNG et planche imprimable dans l'admin.
 */
class QrCodesTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private Parcours $parcours;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
        $this->parcours = static::getContainer()->get(EntityManagerInterface::class)->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours découverte (test)']);
    }

    protected function tearDown(): void
    {
        $this->retirerJeu();
        parent::tearDown();
    }

    private function etapeId(): string
    {
        return $this->parcours->getParcoursInteractifs()->first()->getId()->toRfc4122();
    }

    public function testAdressePermanenteDeLEtape(): void
    {
        $this->client->request('GET', '/expositions/exposition-de-test/parcours-decouverte-test/quiz-theme-de-test');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextSame('dialog[open] #portail-presentation-titre', 'Quiz : Thème de test');
        $this->assertSelectorExists('.portail-accueil--expo[data-ouverte="'.$this->etapeId().'"]', 'la présentation connaît son étape : « Jouer » la lance');

        $this->client->request('GET', '/expositions/exposition-de-test/parcours-decouverte-test/inconnue');
        $this->assertResponseStatusCodeSame(404);
    }

    public function testQrCodeEtPlancheDansLAdmin(): void
    {
        $this->login($this->client);
        $id = $this->parcours->getId()->toRfc4122();

        $this->client->request('GET', "/admin/parcours/$id/interactifs/{$this->etapeId()}/qr");
        $this->assertResponseIsSuccessful();
        $this->assertResponseHeaderSame('Content-Type', 'image/svg+xml');
        $this->assertStringStartsWith('<?xml', (string) $this->client->getResponse()->getContent());

        $this->client->request('GET', "/admin/parcours/$id/interactifs/{$this->etapeId()}/qr?format=png&telecharger=1");
        $this->assertResponseHeaderSame('Content-Type', 'image/png');
        $this->assertStringContainsString('attachment; filename=qr-quiz-theme-de-test.png', (string) $this->client->getResponse()->headers->get('Content-Disposition'));
        $this->assertSame("\x89PNG", substr((string) $this->client->getResponse()->getContent(), 0, 4));

        $crawler = $this->client->request('GET', "/admin/parcours/$id/qr");
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('.cartel svg'));
        $this->assertSelectorTextContains('.cartel h2', 'Quiz : Thème de test');
        $this->assertMatchesRegularExpression('#^https?://[^/]+/expositions/exposition-de-test/parcours-decouverte-test/quiz-theme-de-test$#', $crawler->filter('.cartel p')->last()->text());

        $crawler = $this->client->request('GET', "/admin/parcours/$id");
        $this->assertCount(1, $crawler->selectLink('QR code'));
        $this->assertCount(1, $crawler->selectLink('Planche de QR codes'));
    }

    public function testReserveAuxComptesDeLAdmin(): void
    {
        $this->client->request('GET', '/admin/parcours/'.$this->parcours->getId()->toRfc4122().'/qr');
        $this->assertResponseRedirects();
    }
}
