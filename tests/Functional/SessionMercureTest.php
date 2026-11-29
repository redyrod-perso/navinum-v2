<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\TempsReel\TempsReel;
use App\Tests\Traits\JoueursTrait;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Temps réel des parties (#95) : publications dans l'enveloppe commune, sur un canal privé, autorisation d'abonnement
 * remise aux seuls joueurs du groupe, hub indisponible sans effet sur le jeu.
 */
class SessionMercureTest extends WebTestCase
{
    use JoueursTrait;

    /** @var list<Update> */
    private array $publiees = [];

    private function client(?\Throwable $panne = null): KernelBrowser
    {
        $client = static::createClient();
        $client->disableReboot();
        $this->publiees = [];
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update) use ($panne): string {
                if (null !== $panne) {
                    throw $panne;
                }
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));

        return $client;
    }

    /** Charge utile (claims) d'un JWT. */
    private static function claims(string $jwt): array
    {
        $partie = explode('.', $jwt)[1];

        return json_decode(base64_decode(strtr($partie, '-_', '+/')), true, flags: \JSON_THROW_ON_ERROR);
    }

    /** POST au nom du joueur `playerName` (son jeton visiteur). */
    private function poster(KernelBrowser $client, string $url, array $data): void
    {
        $client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($client, $data['playerName'] ?? null));
    }

    private static function donnees(KernelBrowser $client): array
    {
        return json_decode($client->getResponse()->getContent(), true);
    }

    public function testChaqueChangementEstPublieDansLEnveloppeSurUnCanalPrive(): void
    {
        $client = $this->client();
        $id = 'Classe 4B '.bin2hex(random_bytes(4));
        $this->poster($client, '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $id]);
        $this->assertResponseIsSuccessful();
        $this->poster($client, '/api/session/'.rawurlencode($id).'/join', ['playerName' => 'Bob']);
        $this->assertResponseIsSuccessful();
        $this->poster($client, '/api/session/'.rawurlencode($id).'/start', ['playerName' => 'Alice', 'variante' => 'histoire']);
        $this->assertResponseIsSuccessful();

        $this->assertCount(3, $this->publiees);
        $topic = SessionController::sessionTopic($id);
        $this->assertMatchesRegularExpression('#^/navinum/parties/[0-9a-f]{64}$#', $topic, 'le nom du groupe n\'apparaît pas dans le topic');
        foreach ($this->publiees as $update) {
            $this->assertSame([$topic], $update->getTopics());
            $this->assertTrue($update->isPrivate(), 'canal privé');
        }
        $enveloppe = json_decode($this->publiees[2]->getData(), true);
        $this->assertSame(['id', 'type', 'version', 'date', 'donnees'], array_keys($enveloppe));
        $this->assertSame($enveloppe['id'], $this->publiees[2]->getId(), 'id de l\'enveloppe = id de l\'événement Mercure (Last-Event-ID)');
        $this->assertStringStartsWith('urn:uuid:', $enveloppe['id']);
        $this->assertSame('partie.etat', $enveloppe['type']);
        $this->assertSame(TempsReel::VERSION, $enveloppe['version']);
        $this->assertNotFalse(\DateTimeImmutable::createFromFormat('Y-m-d\TH:i:s.vP', $enveloppe['date']));
        $session = $enveloppe['donnees']['session'];
        $this->assertSame('playing', $session['status']);
        $this->assertSame(['Alice', 'Bob'], array_column($session['players'], 'name'));
        $this->assertSame([], array_filter(array_column($session['players'], 'visiteur')), 'identifiant des visiteurs jamais publié');
        $this->assertIsInt($session['debut'], 'début absolu en millisecondes (horloge commune)');
        $this->assertEqualsWithDelta(microtime(true) * 1000, $session['debut'], 60_000);
    }

    public function testLeJoueurRecoitUneAutorisationLimiteeASaPartieEtASaPresence(): void
    {
        $client = $this->client();
        $id = 'groupe-'.bin2hex(random_bytes(4));
        $this->poster($client, '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $id]);
        $alice = self::donnees($client)['mercure'];
        $this->poster($client, "/api/session/$id/join", ['playerName' => 'Bob']);
        $bob = self::donnees($client)['mercure'];

        $topic = SessionController::sessionTopic($id);
        $this->assertSame(['partie' => $topic], $alice['topics']);
        $this->assertSame('http://hub.test/.well-known/mercure', $alice['hub']);
        $claims = self::claims($alice['jeton']);
        $this->assertSame([$topic, '/.well-known/mercure/subscriptions/'.rawurlencode($topic).'{/subscriber}'], $claims['mercure']['subscribe']);
        $this->assertArrayNotHasKey('publish', array_filter($claims['mercure']), 'aucun droit de publication');
        $this->assertSame(['joueur' => 'Alice'], $claims['mercure']['payload'], 'nom visible dans la présence');
        $this->assertSame(['joueur' => 'Bob'], self::claims($bob['jeton'])['mercure']['payload']);
        $this->assertGreaterThan(time(), $claims['exp']);
        $this->assertLessThanOrEqual(time() + TempsReel::DUREE_JETON + 5, $claims['exp']);
        $this->assertSame($claims['exp'], (new \DateTimeImmutable($alice['expire']))->getTimestamp());
    }

    public function testLAutorisationSeRenouvellePourLesJoueursDuGroupeSeulement(): void
    {
        $client = $this->client();
        $id = 'groupe-'.bin2hex(random_bytes(4));
        $this->poster($client, '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $id]);

        $this->poster($client, "/api/session/$id/abonnement", ['playerName' => 'Alice']);
        $this->assertResponseIsSuccessful();
        $this->assertSame(SessionController::sessionTopic($id), self::claims(self::donnees($client)['mercure']['jeton'])['mercure']['subscribe'][0]);

        $this->poster($client, "/api/session/$id/abonnement", ['playerName' => 'Intrus']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_AUTORISE', self::donnees($client)['code']);

        $this->poster($client, "/api/session/$id/abonnement", []);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame('NON_IDENTIFIE', self::donnees($client)['code'], 'sans jeton visiteur');

        $this->poster($client, '/api/session/inconnu-'.bin2hex(random_bytes(4)).'/abonnement', ['playerName' => 'Alice']);
        $this->assertResponseStatusCodeSame(404);
        $this->assertSame('SESSION_INTROUVABLE', self::donnees($client)['code']);
    }

    public function testUnHubIndisponibleNeFaitJamaisEchouerLaPartie(): void
    {
        $client = $this->client(new \RuntimeException('hub injoignable'));
        $id = 'groupe-'.bin2hex(random_bytes(4));
        $this->poster($client, '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $id]);
        $this->assertResponseIsSuccessful();
        $this->assertArrayHasKey('jeton', self::donnees($client)['mercure']);
        $this->poster($client, "/api/session/$id/join", ['playerName' => 'Bob']);
        $this->assertResponseIsSuccessful();
        $this->poster($client, "/api/session/$id/start", ['playerName' => 'Alice', 'variante' => 'histoire']);
        $this->assertResponseIsSuccessful();
        $this->poster($client, "/api/session/$id/score", ['playerName' => 'Bob', 'score' => 1]);
        $this->assertResponseIsSuccessful();
        $this->assertSame([], $this->publiees);
    }

    public function testLeFluxPhpNExistePlus(): void
    {
        $client = static::createClient();
        $client->request('GET', '/api/session/abc/stream');
        $this->assertResponseStatusCodeSame(404);
    }

    public function testHorlogeCommune(): void
    {
        $client = static::createClient();
        $avant = (int) floor(microtime(true) * 1000);
        $client->request('GET', '/api/horloge');
        $apres = (int) ceil(microtime(true) * 1000);
        $this->assertResponseIsSuccessful();
        $this->assertStringContainsString('no-store', (string) $client->getResponse()->headers->get('Cache-Control'));
        $donnees = self::donnees($client);
        $this->assertIsInt($donnees['maintenant']);
        $this->assertGreaterThanOrEqual($avant, $donnees['maintenant']);
        $this->assertLessThanOrEqual($apres, $donnees['maintenant']);
        $this->assertSame($donnees['maintenant'], (int) (new \DateTimeImmutable($donnees['date']))->format('Uv'));
    }
}
