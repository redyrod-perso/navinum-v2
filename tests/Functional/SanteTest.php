<?php

namespace App\Tests\Functional;

use App\Entity\User;
use App\Message\EnvoyerWebhook;
use App\Sante\Sante;
use App\Sante\SignalWorker;
use App\TempsReel\JournalTempsReel;
use App\TempsReel\Presence;
use App\TempsReel\TempsReel;
use App\Tests\Traits\DatabaseTestTrait;
use Psr\Cache\CacheItemPoolInterface;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Messenger\SendEmailMessage;
use Symfony\Component\Mailer\Envelope as EnveloppeMail;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Messenger\Envelope;
use Symfony\Component\Messenger\Event\WorkerRunningEvent;
use Symfony\Component\Messenger\Stamp\ErrorDetailsStamp;
use Symfony\Component\Messenger\Stamp\RedeliveryStamp;
use Symfony\Component\Messenger\Transport\InMemory\InMemoryTransport;
use Symfony\Component\Messenger\Worker;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

/** Page Santé (#86) : contrôles, signal du worker, envois en échec (réessayer, supprimer), alerte du tableau de bord. */
class SanteTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->viderEchecs();
    }

    protected function tearDown(): void
    {
        $this->viderEchecs();
        parent::tearDown();
    }

    private function sante(): Sante
    {
        return static::getContainer()->get(Sante::class);
    }

    private function viderEchecs(): void
    {
        foreach ($this->sante()->echecs(500) as $e) {
            $this->sante()->supprimer($e['id']);
        }
    }

    /** Dépose un message dans la file des échecs, comme le ferait Messenger après les réessais. */
    private function echec(object $message, string $erreur): void
    {
        static::getContainer()->get('messenger.transport.failed')->send(
            (new Envelope($message))->with(ErrorDetailsStamp::create(new \RuntimeException($erreur)), new RedeliveryStamp(3))
        );
    }

    private function email(): SendEmailMessage
    {
        $email = (new Email())->from('ne-pas-repondre@exemple.test')->to(new Address('lea@exemple.test'))->subject('Confirme ton adresse e-mail')->text('Bonjour');

        return new SendEmailMessage($email, EnveloppeMail::create($email));
    }

    public function testPageReserveeAuxAdministrateurs(): void
    {
        $this->client->request('GET', '/admin/sante');
        $this->assertResponseRedirects();

        $this->login($this->client, User::ROLE_ORGANISATEUR);
        $this->client->request('GET', '/admin/sante');
        $this->assertResponseStatusCodeSame(403);
    }

    public function testControlesEtSignalDuWorker(): void
    {
        static::getContainer()->get(CacheItemPoolInterface::class)->deleteItem(SignalWorker::CLE);
        $this->login($this->client);
        $this->client->request('GET', '/admin/sante');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('main', 'Base de données');
        $this->assertSelectorTextContains('main', 'Réglages de production'); // #474, contrôlés en prod seulement
        $this->assertSelectorTextContains('main', 'Aucun signal');

        // Le worker signale sa présence à chaque tour de boucle
        $worker = new Worker([], static::getContainer()->get('messenger.default_bus'));
        static::getContainer()->get(SignalWorker::class)(new WorkerRunningEvent($worker, true));
        $this->client->request('GET', '/admin/sante');
        $this->assertSelectorTextContains('main', 'Actif (dernier signal il y a');

        // Signal trop ancien : worker arrêté, alerte sur le tableau de bord
        $cache = static::getContainer()->get(CacheItemPoolInterface::class);
        $cache->save($cache->getItem(SignalWorker::CLE)->set(time() - 600));
        $this->client->request('GET', '/admin');
        $this->assertSelectorTextContains('.alert-danger', 'Le worker ne répond plus');
    }

    /** #609 : l'application joint le hub mais pas le worker (autre conteneur) : la page Santé et le tableau de bord le disent. */
    public function testHubInjoignableDepuisLeWorker(): void
    {
        $statut = 200;
        $demandes = [];
        $http = new MockHttpClient(function (string $methode, string $url) use (&$statut, &$demandes): MockResponse {
            $demandes[] = $url;

            return 0 === $statut ? new MockResponse('', ['error' => 'Connection refused']) : new MockResponse('{"subscriptions":[]}', ['http_code' => $statut]);
        });
        $c = static::getContainer();
        $cache = $c->get(CacheItemPoolInterface::class);
        $presence = new Presence($c->get(HubInterface::class), $c->get(TempsReel::class), $http, new NullLogger(), $c->get(JournalTempsReel::class));
        $cache->deleteItem(SignalWorker::CLE_HUB);
        $this->login($this->client);
        $this->client->request('GET', '/admin/sante');
        $this->assertSelectorTextContains('main', 'Inconnu : aucun contrôle récent du worker');

        $worker = new Worker([], static::getContainer()->get('messenger.default_bus'));
        $signaler = static function () use ($worker, $cache, $presence): void {
            (new SignalWorker($cache, $presence))(new WorkerRunningEvent($worker, true));
        };
        $signaler();
        $this->assertStringContainsString('/.well-known/mercure/subscriptions/', end($demandes), 'lecture de la présence, pas seulement une réponse');
        $this->client->request('GET', '/admin/sante');
        $this->assertSelectorTextContains('main', 'Le worker joint le hub.');

        foreach ([0, 401] as $statut) { // injoignable, puis clé refusée
            $signaler();
            $this->client->request('GET', '/admin/sante');
            $this->assertSelectorTextContains('main', 'Le worker ne joint pas le hub');
            $this->client->request('GET', '/admin');
            $this->assertSelectorTextContains('.alert-danger', 'Le worker ne joint pas le temps réel');
        }
        $cache->deleteItem(SignalWorker::CLE_HUB);
    }

    public function testEnvoisEnEchecReessayerEtSupprimer(): void
    {
        $this->echec($this->email(), 'We have detected you are using an unrecognised IP address');
        $this->echec(new EnvoyerWebhook(Uuid::v7()->toRfc4122()), 'Timeout');
        $this->assertSame(2, $this->sante()->nombreEchecs());

        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/sante');
        $this->assertSelectorTextContains('main', 'E-mail « Confirme ton adresse e-mail » à lea@exemple.test');
        $this->assertSelectorTextContains('main', 'unrecognised IP address');
        $this->assertSelectorTextContains('main', 'Webhook (envoi supprimé)');

        $this->client->request('GET', '/admin');
        $this->assertSelectorTextContains('.alert-danger', '2 envoi(s) en échec');

        // Réessayer : le message repart dans la file d'envoi et quitte les échecs
        $form = $crawler->filter('form[action$="/reessayer"]')->first();
        $this->client->request('POST', (string) $form->attr('action'), ['_token' => $form->filter('input[name=_token]')->attr('value')]);
        $this->assertResponseRedirects('/admin/sante');
        $this->assertSame(1, $this->sante()->nombreEchecs());
        $async = static::getContainer()->get('messenger.transport.async');
        $this->assertInstanceOf(InMemoryTransport::class, $async);
        $this->assertCount(1, $async->getSent());

        // Supprimer
        $crawler = $this->client->request('GET', '/admin/sante');
        $form = $crawler->filter('form[action$="/supprimer"]')->first();
        $this->client->request('POST', (string) $form->attr('action'), ['_token' => $form->filter('input[name=_token]')->attr('value')]);
        $this->assertSame(0, $this->sante()->nombreEchecs());

        // Jeton invalide : rien ne change
        $this->echec($this->email(), 'Erreur');
        $id = $this->sante()->echecs()[0]['id'];
        $this->client->request('POST', '/admin/sante/echecs/'.$id.'/supprimer', ['_token' => 'faux']);
        $this->assertSame(1, $this->sante()->nombreEchecs());
    }
}
