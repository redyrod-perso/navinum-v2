<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\TempsReel\JournalTempsReel;
use App\TempsReel\Presence;
use App\Tests\Traits\JoueursTrait;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Journal du temps réel (#425) : chaque publication d'une partie (type, code, émetteur, taille, durée, identifiant
 * rendu par le hub), chaque abonnement délivré et chaque lecture de présence est noté dans le canal `temps_reel`,
 * avec l'identifiant de connexion envoyé par la librairie, sans donnée personnelle ni jeton.
 */
class JournalTempsReelTest extends WebTestCase
{
    use JoueursTrait;

    private TestHandler $journal;

    private function client(?\Throwable $panne = null): KernelBrowser
    {
        $client = static::createClient();
        $client->disableReboot();
        $conteneur = static::getContainer();
        $conteneur->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'),
            static function (Update $update) use ($panne): string {
                if (null !== $panne) {
                    throw $panne;
                }

                return 'id-du-hub';
            }));
        $this->journal = new TestHandler();
        $conteneur->set(JournalTempsReel::class, new JournalTempsReel(new Logger('temps_reel', [$this->journal]), $conteneur->get(RequestStack::class)));

        return $client;
    }

    private function poster(KernelBrowser $client, string $url, array $data, ?string $connexion = null): array
    {
        $entetes = $this->enTetesJoueur($client, $data['playerName'] ?? null) + (null === $connexion ? [] : ['HTTP_X_NAVINUM_CONNEXION' => $connexion]);
        $client->jsonRequest('POST', $url, $data, $entetes);

        return json_decode($client->getResponse()->getContent(), true);
    }

    /** @return list<array<string, mixed>> lignes notées (contexte), de l'événement donné */
    private function lignes(string $evenement): array
    {
        return array_values(array_map(static fn ($r) => $r['context'], array_filter($this->journal->getRecords(), static fn ($r) => $r['message'] === $evenement)));
    }

    public function testPublicationsEtAbonnementsDUnePartie(): void
    {
        $client = $this->client();
        $id = 'groupe-'.bin2hex(random_bytes(4));
        $code = $this->poster($client, '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $id], 'alice-tel1')['session']['code'];
        $this->poster($client, "/api/session/$id/join", ['playerName' => 'Bob'], 'bob-tab1');
        $this->poster($client, "/api/session/$id/start", ['playerName' => 'Alice'], 'pas valable !');
        $this->assertResponseIsSuccessful();

        $cle = substr(SessionController::sessionTopic($id), \strlen('/navinum/parties/'));
        $publications = $this->lignes('publication');
        $this->assertCount(3, $publications);
        $this->assertSame(['Alice', 'Bob', 'Alice'], array_column($publications, 'emetteur'), 'pseudo de l\'auteur de chaque changement');
        $this->assertSame(['alice-tel1', 'bob-tab1'], array_column($publications, 'connexion'), 'connexion invalide ignorée');
        $this->assertSame(['api_session_create', 'api_session_join', 'api_session_start'], array_column($publications, 'route'));
        foreach ($publications as $p) {
            $this->assertSame('partie.etat', $p['type']);
            $this->assertSame($code, $p['partie'], 'code de la partie (celui des joueurs)');
            $this->assertSame($cle, $p['cle'], 'clé du topic, celle des logs du hub');
            $this->assertArrayNotHasKey('topic', $p, 'la clé suffit (ligne plus courte)');
            $this->assertSame('id-du-hub', $p['id'], 'identifiant rendu par le hub');
            $this->assertTrue($p['ok']);
            $this->assertGreaterThan(100, $p['taille']);
            $this->assertIsFloat($p['duree_ms']);
        }

        $abonnements = $this->lignes('abonnement');
        $this->assertSame(['Alice', 'Bob'], array_column($abonnements, 'emetteur'));
        $this->assertSame([$cle, $cle], array_column($abonnements, 'cle'));
        $this->assertTrue($abonnements[0]['presence']);
        $this->assertSame('alice-tel1', $abonnements[0]['connexion']);

        // Rien de personnel ni de secret : pas de jeton, pas d'identifiant de visiteur, pas d'adresse IP
        $tout = json_encode(array_map(static fn ($r) => $r['context'], $this->journal->getRecords()));
        $this->assertStringNotContainsString('jwt', $tout);
        $this->assertStringNotContainsString('nvv', $tout, 'aucun jeton visiteur');
        $this->assertStringNotContainsString('127.0.0.1', $tout);
        $this->assertStringNotContainsString('"visiteur"', $tout);
    }

    public function testPublicationEnEchecNotee(): void
    {
        $client = $this->client(new \RuntimeException('hub injoignable'));
        $id = 'groupe-'.bin2hex(random_bytes(4));
        $this->poster($client, '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $id]);
        $this->assertResponseIsSuccessful('la partie continue');

        [$p] = $this->lignes('publication');
        $this->assertFalse($p['ok']);
        $this->assertSame(\RuntimeException::class, $p['erreur'], 'nature de l\'échec, sans le message');
        $this->assertArrayNotHasKey('id', $p);
        $this->assertArrayNotHasKey('connexion', $p, 'sans en-tête : pas de connexion');
    }

    public function testLecturesDePresenceNoteesSansAbonnementInterne(): void
    {
        $this->client();
        $topic = '/navinum/parties/'.str_repeat('ab', 32);
        $reponses = [
            new MockResponse(json_encode(['subscriptions' => [['active' => true, 'payload' => ['joueur' => 'Léa']], ['active' => false, 'payload' => ['joueur' => 'Tom']]]])),
            new MockResponse('', ['http_code' => 401]),
        ];
        $presence = new Presence(static::getContainer()->get('mercure.hub.default'), static::getContainer()->get(\App\TempsReel\TempsReel::class),
            new MockHttpClient($reponses), new \Psr\Log\NullLogger(), static::getContainer()->get(JournalTempsReel::class));

        $this->assertSame([['joueur' => 'Léa']], $presence->abonnes($topic));
        $this->assertNull($presence->abonnes($topic));
        $lignes = $this->lignes('presence');
        $this->assertSame([true, false], array_column($lignes, 'ok'));
        $this->assertSame(['Léa'], $lignes[0]['abonnes']);
        $this->assertSame(str_repeat('ab', 32), $lignes[0]['cle']);
        $this->assertSame(401, $lignes[1]['statut']);
        $this->assertSame([], $this->lignes('abonnement'), 'le jeton que le serveur se fait pour lire la présence n\'est pas un abonnement');
    }
}
