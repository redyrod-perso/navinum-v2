<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Début d'un élément d'une épreuve (#566) : le serveur garde l'heure où chaque joueur l'a vu la première fois. Un joueur
 * qui recharge sa page retrouve le temps déjà passé (scénario d'un quiz : 20 s par question).
 */
class PartieDebutElementTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private Interactif $jeu;
    private string $chemin;

    /** @var list<Update> */
    private array $publiees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-23 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
    }

    /** Partie d'Alice et Bob sur trois questions, démarrée. */
    private function partie(array $epreuve = ['partage' => false, 'essais' => 1]): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $groupe = 'Debuts '.bin2hex(random_bytes(4));
        $this->jeu = (new Interactif())->setLibelle($groupe)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'questions' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'id' => ['type' => 'string'],
                    'apres' => ['type' => 'array', 'items' => ['type' => 'string']],
                    'bonne' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => $epreuve]],
                ]]],
            ]]))
            ->setConfiguration(['questions' => [['id' => 'q1', 'bonne' => 1], ['id' => 'q2', 'bonne' => 2, 'apres' => ['q1']], ['id' => 'q3', 'bonne' => 3]]]);
        $em->persist($this->jeu);
        $em->flush();
        $this->chemin = '/api/session/'.rawurlencode($groupe);
        $this->appel('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $groupe, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->appel($this->chemin.'/join', 'Bob', ['playerName' => 'Bob']);
        $this->appel($this->chemin.'/start', 'Alice', ['epreuve' => '/questions']);
        $this->assertResponseIsSuccessful();
    }

    private function appel(string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url.'?interactif='.$this->jeu->getId()->toRfc4122(), $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function commencer(?string $joueur, mixed $element): array
    {
        return $this->appel($this->chemin.'/commencer', $joueur, ['element' => $element]);
    }

    public function testApresUnRechargementLeTempsDejaPasseEstGarde(): void
    {
        $this->partie();
        $debut = 1000 * $this->horloge->now()->getTimestamp();
        $this->assertSame(['element' => 0, 'debut' => $debut, 'ecoule' => 0], $this->commencer('Alice', 0));

        // Alice recharge sa page au bout de 10 s : départ « pour revenir », retour, puis la même question
        $this->horloge->sleep(10);
        $this->appel($this->chemin.'/leave', 'Alice', ['revenir' => true]);
        $retour = $this->appel($this->chemin.'/join', 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertResponseIsSuccessful();
        $this->assertSame(['element' => 0, 'debut' => $debut, 'ecoule' => 10_000], $this->commencer('Alice', 0));
        $this->assertStringNotContainsString('debuts', (string) json_encode($retour), 'interne au serveur');

        // Chaque joueur a son propre début ; la question suivante aussi, et les débuts survivent à une réponse
        $this->assertSame(0, $this->commencer('Bob', 0)['ecoule']);
        $this->appel($this->chemin.'/verifier', 'Alice', ['reponse' => null, 'element' => 0]);
        $this->horloge->sleep(2);
        $this->assertSame(0, $this->commencer('Alice', 2)['ecoule']);
        $this->horloge->sleep(3);
        $this->assertSame([3000, 5000, 15_000], [$this->commencer('Alice', 2)['ecoule'], $this->commencer('Bob', 0)['ecoule'], $this->commencer('Alice', 0)['ecoule']]);
    }

    public function testRienNestPublieAuGroupe(): void
    {
        $this->partie();
        $avant = \count($this->publiees);
        $this->commencer('Alice', 0);
        $this->assertCount($avant, $this->publiees);
        // Une réponse publie l'état : sans les débuts
        $this->appel($this->chemin.'/verifier', 'Alice', ['reponse' => 1, 'element' => 0]);
        $this->assertGreaterThan($avant, \count($this->publiees));
        $this->assertStringNotContainsString('debuts', implode("\n", array_map(static fn (Update $u): string => $u->getData(), $this->publiees)));
    }

    public function testRefus(): void
    {
        $this->partie(['partage' => false, 'essais' => 1, 'requiert' => 'apres']);
        foreach ([null, '0', -1, 3, [0]] as $element) {
            $this->assertSame('VALIDATION', $this->commencer('Alice', $element)['code']);
            $this->assertResponseStatusCodeSame(400);
        }
        $this->assertSame('VERROUILLE', $this->commencer('Alice', 1)['code']);
        $this->assertSame('NON_AUTORISE', $this->commencer('Intrus', 0)['code']);
        $this->assertSame('NON_IDENTIFIE', $this->commencer(null, 0)['code']);

        // Tout le monde a répondu à tout : partie finie
        foreach (['Alice', 'Bob'] as $joueur) {
            foreach ([0, 1, 2] as $q) {
                $this->appel($this->chemin.'/verifier', $joueur, ['reponse' => 0, 'element' => $q]);
            }
        }
        $this->assertSame('PARTIE_TERMINEE', $this->commencer('Alice', 0)['code']);
    }
}
