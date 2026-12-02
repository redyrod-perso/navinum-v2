<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Informations réparties entre joueurs (#257) : scénario « Les Archives oubliées » (indices répartis entre les
 * membres de l'équipe, « Partager cet indice », redistribution quand un joueur part ou disparaît) et quiz « chacun sa
 * question ». Garde-fou principal : jamais la part d'un joueur dans la réponse d'un autre ni dans une publication.
 */
class PartieRepartitionTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;
    private Interactif $jeu;

    /** @var list<Update> */
    private array $publiees = [];
    /** @var list<string>|null joueurs abonnés au canal de la partie selon le hub (null : hub muet) */
    private ?array $presents = null;
    private int $lecturesPresence = 0;

    /** Six indices répartis dans deux étapes ; chacun a un texte reconnaissable. */
    private const INDICES = [['IND-A1', 'IND-A2', 'IND-A3', 'IND-A4'], ['IND-B1', 'IND-B2']];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-02 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        static::getContainer()->set('http_client', new MockHttpClient(function (string $methode, string $url, array $options): MockResponse {
            ++$this->lecturesPresence;
            $this->assertStringStartsWith('http://hub.test/.well-known/mercure/subscriptions/%2Fnavinum%2Fparties%2F', $url);
            if (null === $this->presents) {
                return new MockResponse('', ['http_code' => 503]);
            }

            return new MockResponse((string) json_encode(['subscriptions' => array_map(static fn (string $j): array => ['active' => true, 'payload' => ['joueur' => $j]], $this->presents)]));
        }));
        $this->s = bin2hex(random_bytes(4));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Archives '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'titre' => ['type' => 'string'],
                    'indicesRepartis' => ['type' => 'array', 'items' => ['type' => 'string'], 'x-navinum' => ['secret' => true, 'repartition' => ['absence' => 20]]],
                ]]],
            ]]))
            ->setConfiguration(['etapes' => [
                ['titre' => 'Vestibule', 'indicesRepartis' => self::INDICES[0]],
                ['titre' => 'Chroniques', 'indicesRepartis' => self::INDICES[1]],
            ]]);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= '?interactif='.$this->jeu->getId()->toRfc4122();
        $entetes = $this->enTetesJoueur($this->client, $joueur);
        null === $data ? $this->client->request($methode, $url, server: $entetes) : $this->client->jsonRequest($methode, $url, $data, $entetes);

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Groupe démarré : Alice (hôte) puis les autres. */
    private function partie(string ...$autres): string
    {
        $nom = 'Equipe '.$this->s;
        $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        foreach ($autres as $joueur) {
            $this->appel('POST', "$chemin/join", $joueur, ['playerName' => $joueur]);
        }
        $this->appel('POST', "$chemin/start", 'Alice', ['playerName' => 'Alice']);

        return $chemin;
    }

    /** @return list<string> textes de la part du joueur */
    private function part(string $chemin, string $joueur): array
    {
        return array_column($this->appel('GET', "$chemin/part", $joueur)['part'], 'valeur');
    }

    /** Toutes les publications, en texte. */
    private function publie(): string
    {
        return implode("\n", array_map(static fn (Update $u): string => $u->getData(), $this->publiees));
    }

    public function testScenarioArchivesOublieesChacunSaPartRienNeFuit(): void
    {
        $chemin = $this->partie('Bob', 'Chloé');
        $parts = ['Alice' => $this->part($chemin, 'Alice'), 'Bob' => $this->part($chemin, 'Bob'), 'Chloé' => $this->part($chemin, 'Chloé')];
        $this->assertSame(['Alice' => ['IND-A1', 'IND-A4'], 'Bob' => ['IND-A2', 'IND-B1'], 'Chloé' => ['IND-A3', 'IND-B2']], $parts, 'tourniquet dans l\'ordre de la configuration');

        // Aucune fuite : ni la configuration publique, ni l'état de la partie, ni les publications
        $this->client->request('GET', '/api/interactifs/'.$this->jeu->getId().'/configuration');
        $this->assertStringNotContainsString('IND-', (string) $this->client->getResponse()->getContent());
        $session = $this->appel('GET', $chemin, 'Bob')['session'];
        $this->assertSame(['total' => 6, 'absence' => 20, 'partages' => []], $session['repartition']);
        $this->assertStringNotContainsString('IND-', $this->publie());
        $this->assertStringNotContainsString('attribution', $this->publie());

        // Partager : l'élément devient public, publié à l'équipe ; les autres éléments de Bob restent à lui
        $element = $this->appel('GET', "$chemin/part", 'Bob')['part'][1]['element'];
        $partage = $this->appel('POST', "$chemin/partager", 'Bob', ['element' => $element]);
        $this->assertSame(['element' => '/etapes/1/indicesRepartis/0', 'joueur' => 'Bob', 'valeur' => 'IND-B1', 'a' => 1796205600000], $partage['partage']);
        $this->assertSame([['element' => $element, 'joueur' => 'Bob', 'valeur' => 'IND-B1', 'a' => 1796205600000]], $this->appel('GET', "$chemin/part", 'Alice')['partages']);
        $this->assertStringContainsString('IND-B1', $this->publie());
        $this->assertStringNotContainsString('IND-A2', $this->publie(), 'seul l\'élément partagé est publié');

        // Partager l'élément d'un autre : refusé, sans rien révéler
        $refus = $this->appel('POST', "$chemin/partager", 'Alice', ['element' => '/etapes/0/indicesRepartis/1']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame(['error', 'code'], array_keys($refus));
        $this->assertSame('NON_AUTORISE', $refus['code']);
        $this->assertSame('VALIDATION', $this->appel('POST', "$chemin/partager", 'Alice', [])['code']);
        $this->assertStringNotContainsString('IND-A2', $this->publie());

        // Autorisations
        $this->assertSame('NON_IDENTIFIE', $this->appel('GET', "$chemin/part", null)['code']);
        $this->assertSame('NON_AUTORISE', $this->appel('GET', "$chemin/part", 'Intrus')['code']);
        $this->assertResponseStatusCodeSame(403);
    }

    public function testUnJoueurQuiPartLaisseSaPartAuxAutresPrevenusSansContenu(): void
    {
        $chemin = $this->partie('Bob', 'Chloé');
        $this->publiees = [];
        $this->appel('POST', "$chemin/leave", 'Chloé', []);
        $parts = $this->publications('partie.part');
        $this->assertSame([['joueurs' => ['Alice', 'Bob']]], array_column($parts, 'donnees'), 'les joueurs dont la part change, sans contenu');
        $this->assertStringNotContainsString('IND-', $this->publie());
        $this->assertSame(['IND-A1', 'IND-A3', 'IND-A4'], $this->part($chemin, 'Alice'));
        $this->assertSame(['IND-A2', 'IND-B1', 'IND-B2'], $this->part($chemin, 'Bob'));
    }

    public function testUnJoueurAbsentDepuisLeDelaiVoitSaPartRedistribuee(): void
    {
        $chemin = $this->partie('Bob');
        // Hub muet : rien ne change
        $this->assertSame(['IND-A1', 'IND-A3', 'IND-B1'], $this->part($chemin, 'Alice'));
        $this->assertGreaterThan(0, $this->lecturesPresence, 'présence demandée au hub');

        // Bob disparaît du canal : absence notée, puis redistribution passé 20 s
        $this->presents = ['Alice'];
        $this->assertSame(['IND-A1', 'IND-A3', 'IND-B1'], $this->part($chemin, 'Alice'));
        $this->horloge->sleep(19);
        $this->assertCount(3, $this->part($chemin, 'Alice'));
        $this->publiees = [];
        $this->horloge->sleep(2);
        $this->assertSame(['IND-A1', 'IND-A2', 'IND-A3', 'IND-A4', 'IND-B1', 'IND-B2'], $this->part($chemin, 'Alice'));
        $this->assertSame([['joueurs' => ['Alice']]], array_column($this->publications('partie.part'), 'donnees'));
        $this->assertStringNotContainsString('IND-', $this->publie());

        // Bob revient : il garde sa part
        $this->presents = ['Alice', 'Bob'];
        $this->assertSame(['IND-A2', 'IND-A4', 'IND-B2'], $this->part($chemin, 'Bob'));
    }

    public function testQuizChacunSaQuestionUnSeulJoueurRecoitTout(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu->setVariable((string) json_encode(['type' => 'object', 'properties' => [
            'questions' => ['type' => 'array', 'x-navinum' => ['secret' => true, 'repartition' => true]],
        ]]))->setConfiguration(['questions' => [['texte' => 'Q1'], ['texte' => 'Q2']]]);
        $em->flush();
        $chemin = $this->partie();
        $this->assertSame([['texte' => 'Q1'], ['texte' => 'Q2']], $this->part($chemin, 'Alice'));
    }

    public function testSansRepartitionLaPartEstVide(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu->setVariable((string) json_encode(['type' => 'object', 'properties' => ['titre' => ['type' => 'string']]]))->setConfiguration([]);
        $em->flush();
        $chemin = $this->partie('Bob');
        $this->assertSame(['part' => [], 'partages' => []], $this->appel('GET', "$chemin/part", 'Bob'));
        $this->assertArrayNotHasKey('repartition', $this->appel('GET', $chemin, 'Bob')['session']);
        $this->assertSame(0, $this->lecturesPresence, 'aucune lecture du hub sans répartition');
    }

    /** @return list<array> enveloppes publiées du type donné */
    private function publications(string $type): array
    {
        $enveloppes = array_map(fn (Update $u) => json_decode($u->getData(), true), $this->publiees);

        return array_values(array_filter($enveloppes, fn (array $e) => $type === $e['type']));
    }
}
