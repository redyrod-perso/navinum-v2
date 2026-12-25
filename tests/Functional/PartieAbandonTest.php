<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\Partie\Abandons;
use App\Partie\Parties;
use App\Partie\Retour;
use App\Schedule;
use App\Tests\Traits\JoueursTrait;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Scheduler\Generator\MessageContext;

/**
 * #532 : une partie dont tous les joueurs humains sont partis (page fermée sans prévenir, téléphone) depuis plus que le
 * délai de retour est close par une tâche planifiée ; elle n'est plus reprise ni comptée.
 */
class PartieAbandonTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $groupe;
    /** @var array<string, list<string>>|null noms abonnés par canal de partie (null : hub muet) */
    private ?array $abonnes = [];
    /** @var list<string> canaux dont la présence a été lue au hub */
    private array $lus = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->groupe = 'Abandon '.bin2hex(random_bytes(4));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (Update $u): string => 'id'));
        static::getContainer()->set('http_client', new MockHttpClient(function (string $methode, string $url): MockResponse {
            if (null === $this->abonnes) {
                return new MockResponse('', ['http_code' => 503]);
            }
            $topic = rawurldecode(substr($url, \strlen('http://hub.test/.well-known/mercure/subscriptions/')));
            $this->lus[] = $topic;
            $noms = $this->abonnes[$topic] ?? [];

            return new MockResponse((string) json_encode(['subscriptions' => array_map(static fn (string $n) => ['active' => true, 'payload' => ['joueur' => $n]], $noms)]));
        }));
    }

    private function post(string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    /** Partie solo lancée par Alice (le constat du ticket). */
    private function partieSolo(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->assertSame(200, $this->post('/api/session/'.rawurlencode($this->groupe).'/start', 'Alice')['status']);
    }

    private function partie(): ?array
    {
        return static::getContainer()->get(Parties::class)->get($this->groupe);
    }

    private function suivre(int $maintenant): void
    {
        static::getContainer()->get(Abandons::class)->suivre($maintenant);
    }

    private function aliceLa(): void
    {
        $this->abonnes[SessionController::sessionTopic($this->groupe)] = ['Alice'];
    }

    public function testPartieQuitteeSansPrevenirCloseApresLeDelaiDeRetour(): void
    {
        $this->partieSolo();
        $avant = $this->partie()['lastUpdate'];
        $t = time();

        // Page fermée sans pagehide : plus abonnée au canal, aucun départ reçu
        $this->suivre($t);
        $this->assertSame($t, $this->partie()['personneDepuis']);
        $this->assertSame($avant, $this->partie()['lastUpdate'], 'la note n\'est pas une activité');
        $this->suivre($t + Retour::DELAI_DEFAUT);
        $this->assertNotNull($this->partie(), 'encore dans le délai de retour');

        $this->suivre($t + Retour::DELAI_DEFAUT + 1);
        $this->assertNull($this->partie(), 'partie abandonnée : close');
        $reprise = $this->post('/api/session/'.rawurlencode($this->groupe).'/join', 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame(404, $reprise['status']);
        $this->assertSame('SESSION_INTROUVABLE', $reprise['body']['code']);
    }

    public function testUnJoueurLaOuRevenuGardeLaPartie(): void
    {
        $this->partieSolo();
        $t = time();
        $this->suivre($t);
        $this->assertArrayHasKey('personneDepuis', $this->partie());

        $this->aliceLa(); // revenue (autre application, réseau) : la note s'efface
        $this->suivre($t + 30);
        $this->assertArrayNotHasKey('personneDepuis', $this->partie());
        $this->suivre($t + 10 * Retour::DELAI_MAX);
        $this->assertNotNull($this->partie());

        $etat = $this->post('/api/session/'.rawurlencode($this->groupe).'/join', 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame(200, $etat['status']);
        $this->assertArrayNotHasKey('personneDepuis', $etat['body']['session'], 'note interne, jamais publiée');
    }

    /** Retour après plus que le délai sans départ noté : le join réussit et la tâche ne clôt pas la partie reprise. */
    public function testRepriseJusteAvantLaTacheGardeLaPartie(): void
    {
        $this->partieSolo();
        $t = time();
        $this->suivre($t - 10 * Retour::DELAI_DEFAUT); // note ancienne : page tuée sans pagehide
        $etat = $this->post('/api/session/'.rawurlencode($this->groupe).'/join', 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame(200, $etat['status']);
        $this->assertArrayNotHasKey('personneDepuis', $this->partie());

        $this->suivre($t); // EventSource pas encore rouverte : hub vide
        $this->assertNotNull($this->partie(), 'partie reprise : pas close');
    }

    public function testHubMuetSeulsLesDepartsNotesComptent(): void
    {
        $this->partieSolo();
        $this->abonnes = null;
        $t = time();
        $this->suivre($t + 10 * Retour::DELAI_MAX);
        $this->assertNotNull($this->partie(), 'sans hub, un joueur sans départ noté reste là');

        $this->post('/api/session/'.rawurlencode($this->groupe).'/leave', 'Alice', ['playerName' => 'Alice', 'revenir' => true]);
        $this->suivre($t + Retour::DELAI_DEFAUT + 2);
        $this->assertNull($this->partie(), 'parti depuis plus que le délai : close');
    }

    /** #609 : une partie finie n'est jamais close par la tâche ; sa présence n'est donc plus lue au hub à chaque passage. */
    public function testPartieFinieNestPlusRelue(): void
    {
        $this->partieSolo();
        $canal = SessionController::sessionTopic($this->groupe);
        $this->suivre(time());
        $this->assertContains($canal, $this->lus, 'partie en cours : suivie');

        $parties = static::getContainer()->get(Parties::class);
        $parties->save($this->groupe, ['status' => 'finished'] + $parties->get($this->groupe));
        $this->lus = [];
        $this->suivre(time() + 10 * Retour::DELAI_MAX);
        $this->assertNotContains($canal, $this->lus);
        $this->assertNotNull($this->partie(), 'gardée pour l\'écran de fin');
    }

    /** #609 : `status` ne se lit qu'à la racine de la partie, pas dans les options libres de l'hôte. */
    public function testOptionsDeLHoteSansEffetSurLeSuivi(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->assertSame(200, $this->post('/api/session/'.rawurlencode($this->groupe).'/reglages', 'Alice', ['options' => ['status' => 'finished']])['status']);
        $this->assertSame(200, $this->post('/api/session/'.rawurlencode($this->groupe).'/start', 'Alice')['status']);
        $this->suivre(time());
        $this->assertContains(SessionController::sessionTopic($this->groupe), $this->lus);
    }

    /** #609 : salle d'attente dont le téléphone de l'hôte dort (il envoie le code par une autre application) : gardée. */
    public function testSalleDAttenteSansDepartNoteGardeePlusLongtemps(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $t = time();
        $this->suivre($t);
        $this->suivre($t + Retour::DELAI_DEFAUT + 60);
        $this->assertNotNull($this->partie());
        $this->suivre($t + Retour::DELAI_LOBBY + 1);
        $this->assertNull($this->partie());
    }

    public function testTachePlanifiee(): void
    {
        $taches = array_filter(static::getContainer()->get(Schedule::class)->getSchedule()->getRecurringMessages(), static function ($r): bool {
            $m = iterator_to_array($r->getProvider()->getMessages(new MessageContext('default', $r->getId(), $r->getTrigger(), new \DateTimeImmutable())), false)[0] ?? null;

            return $m instanceof RunCommandMessage && str_starts_with($m->input, 'app:parties:abandons');
        });
        $this->assertCount(1, $taches);
        $suivante = array_values($taches)[0]->getTrigger()->getNextRunDate($debut = new \DateTimeImmutable());
        $this->assertLessThanOrEqual(Abandons::INTERVALLE, $suivante->getTimestamp() - $debut->getTimestamp());
    }
}
