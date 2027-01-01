<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\Epreuve\Activite;
use App\Partie\Parties;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;

/**
 * Activité dans une épreuve (#850, `x-navinum.epreuve.activite`) : le joueur la réussit dans son navigateur, le serveur
 * contrôle son tour, son début et sa durée ; elle se passe toujours, sans point.
 */
class PartieActiviteTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $interactif;
    private string $chemin;
    private string $groupe;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-31 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (): string => 'id'));
    }

    /** Partie d'Alice et Bob : une question (0), une activité (1), une question (2). */
    private function partie(array $regles = []): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $groupe = $this->groupe = 'Activites '.bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle($groupe)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'genre' => ['type' => 'string'],
                    'bonne' => ['type' => 'string', 'x-navinum' => [
                        'secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['mot'],
                        'epreuve' => $regles + ['activite' => ['champ' => 'genre', 'valeur' => 'adresse', 'dureeMin' => 15]],
                    ]],
                    'mot' => ['type' => 'string', 'x-navinum' => ['secret' => true]],
                ]]],
            ]]))
            ->setConfiguration(['etapes' => [
                ['genre' => 'question', 'bonne' => 'a', 'mot' => 'un'],
                ['genre' => 'adresse', 'bonne' => 'triche', 'mot' => 'deux'],
                ['genre' => 'question', 'bonne' => 'c', 'mot' => 'trois'],
            ]]);
        $em->persist($jeu);
        $em->flush();
        $this->interactif = $jeu->getId()->toRfc4122();
        $this->chemin = '/api/session/'.rawurlencode($groupe);
        $this->appel('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $groupe, 'interactif' => $this->interactif]);
        $this->appel($this->chemin.'/join', 'Bob', ['playerName' => 'Bob']);
        $debut = $this->appel($this->chemin.'/start', 'Alice', ['epreuve' => '/etapes']);
        $this->assertResponseIsSuccessful();

        return $debut['session'];
    }

    private function appel(string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url.'?interactif='.$this->interactif, $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function verifier(string $joueur, mixed $reponse, ?int $element): array
    {
        return $this->appel($this->chemin.'/verifier', $joueur, ['reponse' => $reponse] + (null === $element ? [] : ['element' => $element]));
    }

    private function commencer(string $joueur, int $element = 1): array
    {
        return $this->appel($this->chemin.'/commencer', $joueur, ['element' => $element]);
    }

    private function passer(string $joueur, array $elements): array
    {
        return $this->appel($this->chemin.'/passer', $joueur, ['elements' => $elements]);
    }

    public function testReussieASonTourApresUnePartieAssezLongue(): void
    {
        $this->assertSame(['1' => 15000], $this->partie()['epreuve']['activites']);

        // Pas encore son tour : ni essai, ni réussite, ni passage
        $this->assertSame('VERROUILLE', $this->commencer('Alice')['code']);
        $this->assertSame('VERROUILLE', $this->verifier('Alice', true, 1)['code']);
        $this->assertSame('VERROUILLE', $this->passer('Alice', [1])['code']);

        $this->assertTrue($this->verifier('Alice', 'a', 0)['juste']);
        $this->assertSame('ELEMENT_NON_COMMENCE', $this->verifier('Alice', true, 1)['code'], 'sans avoir joué');
        $this->assertSame(0, $this->commencer('Alice')['ecoule']);
        $this->horloge->sleep(10);
        $tot = $this->verifier('Alice', true, 1);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame(['TROP_TOT', 5000], [$tot['code'], $tot['attendre']]);
        $this->assertSame('ELEMENT_NON_COMMENCE', $this->verifier('Bob', true, 1)['code'], 'le début d\'Alice ne vaut pas pour Bob');

        // Nouvel essai (ou page rechargée) : le temps repart de zéro
        $this->assertSame(0, $this->commencer('Alice')['ecoule']);
        $this->horloge->sleep(14);
        $this->assertSame(1000, $this->verifier('Alice', true, 1)['attendre']);
        $this->horloge->sleep(1);
        $reussie = $this->verifier('Alice', true, 1);
        $this->assertSame([true, false, 'deux'], [$reussie['juste'], $reussie['deja'], $reussie['revele']['mot']]);
        $this->assertSame([2, 0], [$reussie['session']['players'][0]['score'], $reussie['session']['players'][1]['score']]);

        // Une réussite suffit pour l'équipe ; celle de Bob, arrivée après, ne compte pas deux fois
        $deja = $this->verifier('Bob', true, 1);
        $this->assertTrue($deja['deja']);
        $this->assertSame(0, $deja['session']['players'][1]['score']);
        $this->assertNotNull($this->verifier('Bob', 'c', 2)['session']['epreuve']['fin']);
    }

    /** @return iterable<string, array{mixed}> */
    public static function autresReponses(): iterable
    {
        yield 'essai perdu' => [false];
        yield 'texte' => ['true'];
        yield 'nombre' => [1];
        yield 'solution de la configuration' => ['triche'];
        yield 'rien' => [null];
    }

    #[DataProvider('autresReponses')]
    public function testSeuleLaReponseVraieReussit(mixed $reponse): void
    {
        $this->partie();
        $this->verifier('Alice', 'a', 0);
        $this->commencer('Alice');
        $this->horloge->sleep(60);
        $r = $this->verifier('Alice', $reponse, 1);
        $this->assertSame([false, null], [$r['juste'], $r['revele']]);
        $this->assertSame([], (array) ($r['session']['epreuve']['resolus'][1] ?? []));
        $this->assertFalse($this->verifier('Alice', $reponse, null)['juste'], 'une réponse sans élément ne la désigne jamais');
        $this->assertTrue($this->verifier('Alice', true, 1)['juste'], 'on peut encore réussir');
    }

    public function testPasseeSansPointEtSansOuvrirLesAutresElements(): void
    {
        $this->partie();
        $this->assertSame('CONFLIT', $this->passer('Alice', [0])['code'], 'une question ne se passe pas');
        $this->assertSame('CONFLIT', $this->passer('Alice', [0, 1])['code']);
        $this->assertSame('CONFLIT', $this->passer('Alice', [])['code']);
        $this->verifier('Alice', 'a', 0);

        $r = $this->passer('Alice', [1]);
        $this->assertSame([[1], 'deux', 1], [$r['passes'], $r['revele'][1]['mot'], $r['session']['players'][0]['score']]);
        $this->assertSame('Alice', $r['session']['epreuve']['passes'][1]['joueur']);
        $this->assertTrue($this->verifier('Bob', true, 1)['deja'], 'passée pour toute l\'équipe');
        $fin = $this->verifier('Bob', 'c', 2)['session']['epreuve'];
        $this->assertNotNull($fin['fin']);
    }

    public function testChacunPourSoi(): void
    {
        $this->partie(['partage' => false]);
        $this->verifier('Alice', 'a', 0);
        $this->assertSame('VERROUILLE', $this->commencer('Bob')['code'], 'Bob n\'a pas répondu à la question d\'avant');
        $this->commencer('Alice');
        $this->horloge->sleep(15);
        $this->assertTrue($this->verifier('Alice', true, 1)['juste']);
        $this->verifier('Bob', 'a', 0);
        $this->assertSame(1, $this->passer('Bob', [1])['session']['players'][1]['score'], 'passée : aucun point');
    }

    /** @return iterable<string, array{array<string, mixed>, mixed}> */
    public static function reglesQuiReglentUnElementPerdu(): iterable
    {
        yield 'un seul essai' => [['essais' => 1], false];
        yield 'temps limité' => [['limite' => ['duree' => 5, 'tolerance' => 0]], null];
    }

    /** Un essai perdu ne règle jamais une activité : réglée sans point, elle serait comptée réussie par les règles d'XP. */
    #[DataProvider('reglesQuiReglentUnElementPerdu')]
    public function testEssaiPerduJamaisCompteReussi(array $regles, mixed $perdu): void
    {
        $this->partie(['partage' => false] + $regles);
        $this->commencer('Alice', 0);
        $this->verifier('Alice', 'a', 0);
        $perdue = $this->verifier('Alice', $perdu, 1);
        $this->assertSame([false, null], [$perdue['juste'], $perdue['revele']]);
        $this->assertSame(['reussies' => 0, 'passees' => 0], $this->comptes());

        $this->commencer('Alice');
        $this->horloge->sleep(20);
        $reussie = $this->verifier('Alice', true, 1);
        $this->assertSame([true, false, 2], [$reussie['juste'], $reussie['deja'], $reussie['session']['players'][0]['score']]);
        $this->assertSame(['reussies' => 1, 'passees' => 0], $this->comptes());
    }

    /** Activités d'Alice, comme les règles d'XP les comptent. */
    private function comptes(): array
    {
        $session = static::getContainer()->get(Parties::class)->get(Parties::id($this->groupe, $this->interactif));

        return Activite::comptes($session, 0);
    }

    /** Une épreuve sans la règle garde ses réponses et son premier début. */
    public function testSansLaRegleRienNeChange(): void
    {
        $session = $this->partie(['activite' => null]);
        $this->assertArrayNotHasKey('activites', $session['epreuve']);
        $this->commencer('Alice');
        $this->horloge->sleep(5);
        $this->assertSame(5000, $this->commencer('Alice')['ecoule']);
        $this->assertFalse($this->verifier('Alice', true, 1)['juste']);
        $this->assertTrue($this->verifier('Alice', 'triche', 1)['juste']);
        $this->assertSame('CONFLIT', $this->passer('Alice', [2])['code']);
    }
}
