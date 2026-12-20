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
 * Indices progressifs en texte (#259) : scénario « Les Archives oubliées » (indices d'une énigme, révélés un par un,
 * communs à l'équipe), quiz avec indices (chacun les siens) et zones à trouver (indice de zone inchangé).
 */
class PartieIndicesTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;

    /** @var list<Update> */
    private array $publiees = [];

    private const ETAPES = [
        ['id' => 'pupitre', 'solution' => 'GUTENBERG', 'indices' => ['IND-SECRET-1 : un orfèvre', 'IND-SECRET-2 : Mayence', 'IND-SECRET-3 : 1450']],
        ['id' => 'frise', 'solution' => '1492'],
    ];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-02 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        $this->s = bin2hex(random_bytes(4));
    }

    /** Jeu dont les étapes portent une liste d'indices (secrète ou non) et une solution secrète. */
    private function jeu(array $epreuve, bool $indicesSecrets = true, array $etapes = self::ETAPES): void
    {
        $indices = ['type' => 'array', 'items' => ['type' => 'string']] + ($indicesSecrets ? ['x-navinum' => ['secret' => true]] : []);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Archives '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'mode' => ['type' => 'string', 'default' => 'cooperatif'],
                'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'id' => ['type' => 'string'],
                    'indices' => $indices,
                    'solution' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => $epreuve]],
                ]]],
            ]]))
            ->setConfiguration(['etapes' => $etapes]);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122();
        $this->client->jsonRequest($methode, $url, $data ?? [], $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function partie(string ...$joueurs): string
    {
        $nom = 'Equipe '.$this->s;
        $this->appel('POST', '/api/session/create', $joueurs[0], ['playerName' => $joueurs[0], 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        foreach (\array_slice($joueurs, 1) as $j) {
            $this->appel('POST', "$chemin/join", $j, ['playerName' => $j]);
        }
        $this->appel('POST', "$chemin/start", $joueurs[0], ['playerName' => $joueurs[0], 'epreuve' => '/etapes']);
        $this->assertResponseIsSuccessful();

        return $chemin;
    }

    private function toutCeQuiEstSorti(): string
    {
        return implode("\n", array_map(fn (Update $u) => $u->getData(), $this->publiees));
    }

    public function testScenarioArchivesOublieesIndicesDEquipeDansLOrdrePuisFinDeListe(): void
    {
        $this->jeu(['indices' => ['equipe' => true]]);
        $chemin = $this->partie('Alice', 'Bob');

        // Rien n'est exposé avant la demande : configuration publique, état de la partie, publications
        $config = $this->appel('GET', '/api/interactifs/'.$this->jeu->getId()->toRfc4122().'/configuration', 'Alice');
        $etat = $this->appel('GET', $chemin, 'Bob');
        $this->assertStringNotContainsString('IND-SECRET', json_encode($config).json_encode($etat).$this->toutCeQuiEstSorti());

        $un = $this->appel('POST', "$chemin/indice", 'Alice', ['element' => 0]);
        $this->assertResponseIsSuccessful();
        $this->assertSame(['texte' => 'IND-SECRET-1 : un orfèvre', 'rang' => 1, 'reste' => 2, 'index' => 0], $un['indice']);
        $this->assertStringNotContainsString('IND-SECRET-2', json_encode($un).$this->toutCeQuiEstSorti(), 'un seul indice révélé');

        // Commun à l'équipe : Bob reçoit le suivant, et les textes révélés sont publiés à tous
        $deux = $this->appel('POST', "$chemin/indice", 'Bob', ['element' => 0]);
        $this->assertSame(['texte' => 'IND-SECRET-2 : Mayence', 'rang' => 2, 'reste' => 1, 'index' => 0], $deux['indice']);
        $this->assertSame(['IND-SECRET-1 : un orfèvre', 'IND-SECRET-2 : Mayence'], array_column($deux['session']['epreuve']['indices']['0'], 'texte'));
        $this->assertSame(['Alice', 'Bob'], array_column($deux['session']['epreuve']['indices']['0'], 'joueur'));
        $this->assertStringContainsString('IND-SECRET-2', $this->toutCeQuiEstSorti(), 'publié au groupe');
        $this->assertSame([1, 1], array_column($deux['session']['players'], 'indices'), 'compté au joueur qui demande');

        $this->assertSame([2, 1], array_column($deux['session']['epreuve']['indices']['0'], 'reste'), 'publié à l\'équipe : indices encore disponibles');

        $trois = $this->appel('POST', "$chemin/indice", 'Alice', ['element' => 0]);
        $this->assertSame(0, $trois['indice']['reste']);
        $this->assertSame(0, $trois['session']['epreuve']['indices']['0'][2]['reste'], 'Bob sait, par l\'état publié, qu\'il n\'y a plus d\'indice');
        $fin = $this->appel('POST', "$chemin/indice", 'Bob', ['element' => 0]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('CONFLIT', $fin['code']);

        // Un élément sans indice
        $this->assertSame('CONFLIT', $this->appel('POST', "$chemin/indice", 'Bob', ['element' => 1])['code']);
        $this->assertSame('VALIDATION', $this->appel('POST', "$chemin/indice", 'Bob', ['element' => 9])['code']);
    }

    public function testQuizAvecIndicesChacunLesSiensEtElementRegle(): void
    {
        $this->jeu(['partage' => false]);
        $chemin = $this->partie('Alice', 'Bob');
        $a = $this->appel('POST', "$chemin/indice", 'Alice', ['element' => 0]);
        $this->assertSame(1, $a['indice']['rang']);
        $this->assertSame(1, $this->appel('POST', "$chemin/indice", 'Bob', ['element' => 0])['indice']['rang'], 'progression propre au joueur');
        $this->assertSame(2, $this->appel('POST', "$chemin/indice", 'Alice')['indice']['rang'], 'sans élément : premier non réglé qui en a');
        $this->assertArrayNotHasKey('indices', $a['session']['epreuve'], 'rien de publié à l\'équipe');
        $this->assertStringNotContainsString('IND-SECRET', $this->toutCeQuiEstSorti());

        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'gutenberg', 'element' => 0]);
        $this->assertSame('CONFLIT', $this->appel('POST', "$chemin/indice", 'Alice', ['element' => 0])['code'], 'élément déjà réglé');
    }

    public function testListeDIndicesNonSecreteIgnoree(): void
    {
        $this->jeu([], false);
        $chemin = $this->partie('Alice');
        $this->assertSame('CONFLIT', $this->appel('POST', "$chemin/indice", 'Alice', ['element' => 0])['code']);
    }

    public function testElementVerrouilleSansIndice(): void
    {
        $etapes = self::ETAPES;
        $etapes[1]['requiert'] = ['pupitre'];
        $etapes[1]['indices'] = ['IND-SECRET-F'];
        $this->jeu(['requiert' => true], true, $etapes);
        $chemin = $this->partie('Alice');
        $this->assertSame('VERROUILLE', $this->appel('POST', "$chemin/indice", 'Alice', ['element' => 1])['code']);
    }
}
