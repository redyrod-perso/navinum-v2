<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * Temps limité par élément (#586, `x-navinum.epreuve.limite`) : la réponse compte dans le temps prévu plus une tolérance,
 * à l'heure du serveur. Hors délai, l'élément est réglé sans point et l'épreuve avance.
 */
class PartieLimiteElementTest extends WebTestCase
{
    use JoueursTrait;

    private const LIMITE = ['duree' => '/temps', 'tolerance' => '/marge'];

    private KernelBrowser $client;
    private MockClock $horloge;
    private Interactif $jeu;
    private string $chemin;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-23 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
    }

    /** Partie démarrée : trois éléments (réponses 1, 2, 3), 20 s chacun et 3 s de tolérance. */
    private function partie(array $epreuve = [], array $config = [], bool $seul = false): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $groupe = 'Limite '.bin2hex(random_bytes(4));
        $this->jeu = (new Interactif())->setLibelle($groupe)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'temps' => ['type' => 'integer'],
                'marge' => ['type' => 'integer'],
                'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'code' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['code'],
                        'epreuve' => $epreuve + ['partage' => false, 'essais' => 1, 'limite' => self::LIMITE]]],
                ]]],
            ]]))
            ->setConfiguration($config + ['temps' => 20, 'marge' => 3, 'suite' => [['code' => 1], ['code' => 2], ['code' => 3]]]);
        $em->persist($this->jeu);
        $em->flush();
        $this->chemin = '/api/session/'.rawurlencode($groupe);
        $this->appel('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $groupe, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        if (!$seul) {
            $this->appel($this->chemin.'/join', 'Bob', ['playerName' => 'Bob']);
        }
        $depart = $this->appel($this->chemin.'/start', 'Alice', ['epreuve' => '/suite']);
        $this->assertResponseIsSuccessful();

        return $depart['session'];
    }

    private function appel(string $url, string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url.'?interactif='.$this->jeu->getId()->toRfc4122(), $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function commencer(string $joueur, int $element): array
    {
        return $this->appel($this->chemin.'/commencer', $joueur, ['element' => $element]);
    }

    private function repondre(string $joueur, ?int $element, mixed $reponse): array
    {
        return $this->appel($this->chemin.'/verifier', $joueur, ['reponse' => $reponse] + (null !== $element ? ['element' => $element] : []));
    }

    private function joueur(array $session, string $nom): array
    {
        return array_column($session['players'], null, 'name')[$nom];
    }

    public function testDansLeTempsEtDansLaToleranceLaReponseCompte(): void
    {
        $session = $this->partie(seul: true);
        $this->assertSame(20, $session['epreuve']['limite'], 'publiée : le jeu règle son minuteur dessus');
        $this->assertArrayNotHasKey('tolerance', $session['epreuve'], 'interne au serveur');

        $this->commencer('Alice', 0);
        $this->horloge->sleep(12);
        $this->assertTrue($this->repondre('Alice', 0, 1)['juste']);
        // Partie juste avant la fin, arrivée 3 s après : dernière milliseconde acceptée
        $this->commencer('Alice', 1);
        $this->horloge->sleep(23);
        $r = $this->repondre('Alice', 1, 2);
        $this->assertResponseIsSuccessful();
        $this->assertSame([true, 2], [$r['juste'], $this->joueur($r['session'], 'Alice')['score']]);
    }

    public function testApresLaToleranceLElementEstRegleSansPoint(): void
    {
        $this->partie(seul: true);
        $this->commencer('Alice', 0);
        $this->horloge->sleep(23.001);
        $r = $this->repondre('Alice', 0, 1);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame(['TEMPS_ECOULE', 0, ['code' => 1]], [$r['code'], $r['index'], $r['revele']], 'révélé comme pour un temps écoulé');
        $alice = $this->joueur($r['session'], 'Alice');
        $this->assertSame([0, 1, [0]], [$alice['score'], $alice['erreurs'], $alice['resolus']]);
        $this->assertArrayNotHasKey('horsDelai', $alice, 'interne au serveur');

        // Même réponse envoyée de nouveau (réseau) : même erreur, rien n'est recompté
        $encore = $this->repondre('Alice', 0, 1);
        $this->assertSame(['TEMPS_ECOULE', 1], [$encore['code'], $this->joueur($encore['session'], 'Alice')['erreurs']]);

        // La suite se joue normalement et la partie se termine
        $this->commencer('Alice', 1);
        $this->assertTrue($this->repondre('Alice', 1, 2)['juste']);
        $this->commencer('Alice', 2);
        $this->horloge->sleep(60);
        $fin = $this->repondre('Alice', 2, 3);
        $this->assertSame(['TEMPS_ECOULE', 'finished', 'termine'], [$fin['code'], $fin['session']['status'], $fin['session']['epreuve']['resultat']]);
        $this->assertSame(1, $this->joueur($fin['session'], 'Alice')['score']);
    }

    public function testTempsEcouleDitParLeJeuNEstJamaisRefuse(): void
    {
        $this->partie(['essais' => 3], seul: true);
        foreach ([19.9, 21, 300] as $element => $secondes) {
            $this->commencer('Alice', $element);
            $this->horloge->sleep($secondes);
            $r = $this->repondre('Alice', $element, null);
            $this->assertResponseIsSuccessful();
            $this->assertSame([false, false, ['code' => $element + 1]], [$r['juste'], $r['deja'], $r['revele']], 'réglé, même s\'il restait des essais');
        }
        $this->assertSame(['finished', 0, 3], [$r['session']['status'], $this->joueur($r['session'], 'Alice')['score'], $this->joueur($r['session'], 'Alice')['erreurs']]);
    }

    public function testAPlusieursChacunASonTempsEtPersonneNEstBloque(): void
    {
        $this->partie();
        $this->commencer('Alice', 0);
        $this->horloge->sleep(15);
        $this->commencer('Bob', 0);
        $this->horloge->sleep(10);
        $this->assertSame('TEMPS_ECOULE', $this->repondre('Alice', 0, 1)['code']);
        $r = $this->repondre('Bob', 0, 1);
        $this->assertSame([true, 1, 0], [$r['juste'], $this->joueur($r['session'], 'Bob')['score'], $this->joueur($r['session'], 'Alice')['score']], 'Bob a commencé 15 s plus tard');

        foreach ([1, 2] as $element) {
            foreach (['Alice', 'Bob'] as $nom) {
                $this->commencer($nom, $element);
            }
            $this->horloge->sleep(30);
            foreach (['Alice', 'Bob'] as $nom) {
                $r = $this->repondre($nom, $element, $element + 1);
                $this->assertSame('TEMPS_ECOULE', $r['code']);
            }
        }
        $this->assertSame(['finished', 'Bob'], [$r['session']['status'], $r['session']['epreuve']['gagnant']]);
    }

    public function testUnJoueurQuiRevientGardeSonTempsRestant(): void
    {
        $this->partie();
        $this->commencer('Alice', 0);
        $this->horloge->sleep(10);
        $this->appel($this->chemin.'/leave', 'Alice', ['revenir' => true]);
        $this->horloge->sleep(5);
        $this->appel($this->chemin.'/join', 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame(15_000, $this->commencer('Alice', 0)['ecoule']);
        $this->horloge->sleep(4);
        $this->assertTrue($this->repondre('Alice', 0, 1)['juste'], '19 s en tout');

        // Absence entre deux éléments : le suivant n'était pas montré, il a tout son temps au retour
        $this->appel($this->chemin.'/leave', 'Alice', ['revenir' => true]);
        $this->horloge->sleep(90);
        $this->appel($this->chemin.'/join', 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame(0, $this->commencer('Alice', 1)['ecoule']);
        $this->horloge->sleep(19);
        $this->assertTrue($this->repondre('Alice', 1, 2)['juste']);
    }

    public function testLElementDoitAvoirCommenceEtEtreVise(): void
    {
        $this->partie(seul: true);
        $r = $this->repondre('Alice', 0, 1);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('ELEMENT_NON_COMMENCE', $r['code']);
        $this->assertSame('VALIDATION', $this->repondre('Alice', null, 1)['code']);
        // Rien n'a changé : la même réponse compte une fois l'élément commencé
        $this->commencer('Alice', 0);
        $juste = $this->repondre('Alice', 0, 1);
        $this->assertSame([true, 1, 0], [$juste['juste'], $this->joueur($juste['session'], 'Alice')['score'], $this->joueur($juste['session'], 'Alice')['erreurs']]);
    }

    public function testLaRegleEstFigeeAuDemarrage(): void
    {
        $this->partie(seul: true);
        $this->commencer('Alice', 0);
        $this->jeu->setConfiguration(['temps' => 5, 'marge' => 0] + $this->jeu->getConfiguration());
        static::getContainer()->get(EntityManagerInterface::class)->flush();
        $this->horloge->sleep(15);
        $this->assertTrue($this->repondre('Alice', 0, 1)['juste']);
    }

    public function testSansLimiteRienNeChange(): void
    {
        foreach ([[['limite' => null], []], [[], ['temps' => 0]]] as [$epreuve, $config]) {
            $session = $this->partie($epreuve, $config, seul: true);
            $this->assertArrayNotHasKey('limite', $session['epreuve']);
            $this->assertTrue($this->repondre('Alice', 0, 1)['juste'], 'sans avoir commencé l\'élément');
            $this->commencer('Alice', 1);
            $this->horloge->sleep(600);
            $this->assertTrue($this->repondre('Alice', 1, 2)['juste']);
        }
    }
}
