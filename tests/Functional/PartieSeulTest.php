<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\Abandons;
use App\Partie\Parties;
use App\Partie\PartiesOuvertes;
use App\Partie\Retour;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * #809 : partie lancée par un seul joueur, gardée bien plus longtemps que le délai de retour (`x-navinum.retour.seul`). Un
 * téléphone en veille la retrouve à l'élément où elle en était, jugé par le serveur. À plusieurs, rien ne change.
 */
class PartieSeulTest extends WebTestCase
{
    use JoueursTrait;

    private const SEUL = 100000;

    private KernelBrowser $client;
    private string $interactif;
    private string $groupe;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        // Hub : plus personne n'est abonné (page tuée ou endormie)
        static::getContainer()->set('http_client', new MockHttpClient(static fn (): MockResponse => new MockResponse('{"subscriptions":[]}')));
    }

    private function appel(string $action, string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', '/api/session/'.$action.'?interactif='.$this->interactif, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    /** Partie de trois éléments (réponses 1, 2, 3) lancée par Alice, avec `$autres` ; rend son état public. */
    private function partie(array $autres = [], array $retour = ['delai' => 900, 'seul' => self::SEUL]): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->groupe = 'Seul '.bin2hex(random_bytes(4));
        $em->persist($jeu = (new Interactif())->setLibelle($this->groupe)
            ->setVariable((string) json_encode(['type' => 'object', 'x-navinum' => ['retour' => $retour], 'properties' => [
                'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'code' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['code']]],
                ]]],
            ]]))
            ->setConfiguration(['suite' => [['code' => 1], ['code' => 2], ['code' => 3]]]));
        $em->flush();
        $this->interactif = $jeu->getId()->toRfc4122();
        $this->appel('create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe, 'interactif' => $this->interactif]);
        foreach ($autres as $autre) {
            $this->appel($this->url('join'), $autre, ['playerName' => $autre]);
        }
        $r = $this->appel($this->url('start'), 'Alice', ['epreuve' => '/suite']);
        $this->assertSame(200, $r['status']);

        return $r['body']['session'];
    }

    private function url(string $action): string
    {
        return rawurlencode($this->groupe).'/'.$action;
    }

    private function id(): string
    {
        return Parties::id($this->groupe, $this->interactif);
    }

    private function parties(): Parties
    {
        return static::getContainer()->get(Parties::class);
    }

    /** `$secondes` passent sans aucun appel des joueurs : dates reculées, puis passage de la tâche des abandons. */
    private function absence(int $secondes): void
    {
        static::getContainer()->get(Abandons::class)->suivre(); // la tâche voit d'abord que plus personne n'est là
        $session = $this->parties()->get($this->id());
        $session['lastUpdate'] -= $secondes;
        if (isset($session['personneDepuis'])) {
            $session['personneDepuis'] -= $secondes;
        }
        foreach ($session['players'] as $i => $joueur) {
            if (isset($joueur['parti'])) {
                $session['players'][$i]['parti'] -= $secondes;
            }
        }
        $this->parties()->annoter($this->id(), $session);
        static::getContainer()->get(Abandons::class)->suivre();
    }

    /** @return iterable<string, array{int, bool}> */
    public static function absences(): iterable
    {
        foreach (['3 min' => 180, '20 min' => 1200, '8 h' => 28800] as $nom => $secondes) {
            yield $nom.', téléphone en veille' => [$secondes, false];
            yield $nom.', page fermée ou rechargée' => [$secondes, true];
        }
    }

    #[DataProvider('absences')]
    public function testLaPartieReprendALElementOuElleEnEtait(int $secondes, bool $pageFermee): void
    {
        $session = $this->partie();
        $this->assertSame(['delai' => self::SEUL, 'seul' => true], $session['retour'], 'délai connu du joueur');
        $this->assertTrue($this->appel($this->url('verifier'), 'Alice', ['reponse' => 1, 'element' => 0])['body']['juste']);
        if ($pageFermee) {
            $this->appel($this->url('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);
        }
        $this->absence($secondes);

        if ($pageFermee) {
            $retour = $this->appel($this->url('join'), 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
            $this->assertSame(200, $retour['status']);
            $this->assertSame([0], array_keys($retour['body']['session']['epreuve']['resolus']), 'l\'étape réussie le reste');
        }
        $suite = $this->appel($this->url('verifier'), 'Alice', ['reponse' => 2, 'element' => 1]);
        $this->assertSame([200, true], [$suite['status'], $suite['body']['juste'] ?? null]);
        // Toujours jugée par le serveur : la dernière étape ne se déclare pas
        $this->assertFalse($this->appel($this->url('verifier'), 'Alice', ['reponse' => 9, 'element' => 2])['body']['juste']);
    }

    public function testPasseSonDelaiLaPartieSeuleEstClose(): void
    {
        $this->partie();
        $this->absence(self::SEUL + 60);
        $this->assertNull($this->parties()->get($this->id()));
    }

    public function testAPlusieursLeDelaiHabituel(): void
    {
        $session = $this->partie(['Bob']);
        $this->assertSame(['delai' => 900], $session['retour']);
        $this->absence(960);
        $this->assertNull($this->parties()->get($this->id()));
    }

    public function testUnJoueurResteSeulDansUnePartieAPlusieursNeChangeRien(): void
    {
        $this->partie(['Bob']);
        $this->appel($this->url('leave'), 'Bob', ['playerName' => 'Bob']);
        $this->absence(960);
        $this->assertNull($this->parties()->get($this->id()));
    }

    public function testSansDeclarationLeDelaiHabituel(): void
    {
        $this->assertSame(['delai' => 900], $this->partie([], ['delai' => 900])['retour']);
        $this->absence(960);
        $this->assertNull($this->parties()->get($this->id()));
    }

    /** Elle ne bloque rien : personne d'autre n'y entre, elle n'est pas proposée, son joueur n'est plus « en partie ». */
    public function testLaPartieGardeeNeGeneNiLesAutresNiSonJoueur(): void
    {
        $this->partie();
        $visiteur = $this->parties()->get($this->id())['players'][0]['visiteur'];
        $this->assertArrayHasKey($visiteur, $this->parties()->visiteursEnPartie());
        $this->absence(1200);
        $this->assertArrayNotHasKey($visiteur, $this->parties()->visiteursEnPartie());
        $this->assertFalse(PartiesOuvertes::listable($this->parties()->get($this->id()), time()));
        $this->assertSame([409, 'PARTIE_EN_COURS'], [($r = $this->appel($this->url('join'), 'Bob', ['playerName' => 'Bob']))['status'], $r['body']['code']]);
        $autre = $this->appel('create', 'Alice', ['playerName' => 'Alice', 'prive' => true, 'interactif' => $this->interactif]);
        $this->assertSame([200, 'lobby'], [$autre['status'], $autre['body']['session']['status']]);
    }

    public function testLeDelaiDeclareEstBorne(): void
    {
        $this->assertSame(Retour::DELAI_SEUL_MAX, $this->partie([], ['seul' => 10 ** 7])['retour']['delai']);
        foreach ([0, -5, '900', null] as $mauvais) {
            $this->assertNull(Retour::delaiSeulDeclare(['x-navinum' => ['retour' => ['seul' => $mauvais]]]));
        }
    }

    /** Écran du musée : le joueur suivant n'est pas le même, la partie n'est pas gardée. */
    public function testPasSurUnEcranDuMusee(): void
    {
        $session = ['retour' => ['delai' => 900, 'delaiSeul' => self::SEUL], 'players' => [['name' => 'Alice', 'ecran' => 'x']]];
        $this->assertSame(['delai' => 900], Retour::lancer($session)['retour']);
    }
}
