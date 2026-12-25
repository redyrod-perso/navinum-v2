<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\JournalSignaux;
use App\Partie\Parties;
use App\Partie\Signaux;
use App\TempsReel\JournalTempsReel;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Signaux des joueurs dans le journal temps réel (#609) : plus une ligne par position, mais un bilan par joueur et par
 * minute (combien, de quel type, combien de refus et d'échecs) ; le premier refus et le premier échec de chaque minute
 * sont écrits tout de suite.
 */
class JournalSignauxTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private TestHandler $journal;
    private string $nom;
    private string $suffixe = '';
    private bool $panne = false;
    private int $publies = 0;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $conteneur = static::getContainer();
        $this->horloge = new MockClock('2026-12-25 10:00:00 UTC');
        $conteneur->set('clock', $this->horloge);
        $conteneur->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $u): string {
            if ($this->panne) {
                throw new \RuntimeException('hub injoignable');
            }
            $this->publies += str_contains($u->getData(), 'partie.signal') ? 1 : 0;

            return 'id';
        }));
        $this->journal = new TestHandler();
        $conteneur->set(JournalTempsReel::class, new JournalTempsReel(new Logger('temps_reel', [$this->journal]), $conteneur->get(RequestStack::class)));
        $this->nom = 'Journal '.bin2hex(random_bytes(4));
    }

    private function poster(string $action, string $joueur, array $data = []): int
    {
        $url = 'create' === $action ? '/api/session/create' : '/api/session/'.rawurlencode($this->nom).'/'.$action.$this->suffixe;
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur) + ['HTTP_X_NAVINUM_CONNEXION' => strtolower($joueur).'-tel1']);

        return $this->client->getResponse()->getStatusCode();
    }

    private function partie(?Interactif $jeu = null): void
    {
        $source = null === $jeu ? [] : ['interactif' => $jeu->getId()->toRfc4122()];
        $this->suffixe = null === $jeu ? '' : '?interactif='.$source['interactif'];
        $this->assertSame(200, $this->poster('create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->nom] + $source));
        $this->assertSame(200, $this->poster('join', 'Bruno', ['playerName' => 'Bruno']));
        $this->assertSame(200, $this->poster('start', 'Alice', ['variante' => 'v']));
        $this->journal->clear();
    }

    private function signaler(string $joueur, string $type = 'position'): int
    {
        return $this->poster('signal', $joueur, ['type' => $type, 'donnees' => ['x' => 1]]);
    }

    /** @return list<array<string, mixed>> lignes notées de cet événement */
    private function lignes(string $evenement): array
    {
        return array_values(array_map(static fn ($r) => $r['context'], array_filter($this->journal->getRecords(), static fn ($r) => $r['message'] === $evenement)));
    }

    public function testUnBilanParJoueurEtParMinuteAuLieuDUneLigneParPosition(): void
    {
        $this->partie();
        for ($i = 0; $i < 30; ++$i) { // 2 min 30, une position toutes les 5 s chacun
            $this->assertSame(202, $this->signaler('Alice'));
            $this->assertSame(202, $this->signaler('Bruno'));
            $this->horloge->sleep(5);
        }
        $this->assertSame(202, $this->signaler('Alice', 'viens-ici'));

        $this->assertSame(61, $this->publies, 'tous publiés aux joueurs');
        $this->assertSame([], $this->lignes('publication'), 'aucune ligne par position');
        $bilans = $this->lignes('signaux');
        $this->assertSame(['Alice', 'Bruno', 'Alice', 'Bruno'], array_column($bilans, 'emetteur'), 'deux minutes pleines, un bilan par joueur');
        $this->assertSame([12, 12, 12, 12], array_column($bilans, 'acceptes'));
        $this->assertSame(['position' => 12], $bilans[0]['types']);
        $this->assertSame('2026-12-25T10:00:00.000+00:00', $bilans[0]['de']);
        $this->assertSame('2026-12-25T10:00:55.000+00:00', $bilans[0]['a']);
        $this->assertSame(Parties::cle($this->nom), $bilans[0]['cle'], 'partie retrouvée par la chronologie');
        $this->assertArrayHasKey('partie', $bilans[0]);
        $this->assertSame('alice-tel1', $bilans[0]['connexion']);
        $this->assertArrayNotHasKey('refus', $bilans[0], 'rien à dire : rien d\'écrit');

        // Départ d'un joueur : son bilan en cours n'est pas perdu
        $this->journal->clear();
        $this->assertSame(200, $this->poster('leave', 'Alice', []));
        [$dernier] = $this->lignes('signaux');
        $this->assertSame(['Alice', 7, ['position' => 6, 'viens-ici' => 1]], [$dernier['emetteur'], $dernier['acceptes'], $dernier['types']]);

        $tout = (string) json_encode(array_map(static fn ($r) => $r['context'], $this->journal->getRecords()));
        $this->assertStringNotContainsString('visiteur', $tout);
    }

    public function testRefusComptesEtLePremierEcritToutDeSuite(): void
    {
        $this->partie();
        $statuts = [];
        for ($i = 0; $i < Signaux::RAFALE + 4; ++$i) {
            $statuts[] = $this->signaler('Bruno');
        }
        $this->assertSame([202, 202, 202, 429, 429, 429, 429], $statuts);
        $refus = $this->lignes('signal.refuse');
        $this->assertCount(1, $refus, 'le premier refus de la minute, pas les suivants');
        $this->assertSame(['Bruno', 'position', Signaux::INTERVALLE_DEFAUT], [$refus[0]['emetteur'], $refus[0]['type'], $refus[0]['intervalle']]);

        $this->horloge->sleep(61);
        $this->assertSame(202, $this->signaler('Bruno'));
        [$bilan] = $this->lignes('signaux');
        $this->assertSame([3, 4], [$bilan['acceptes'], $bilan['refus']]);
    }

    public function testEchecsDePublicationComptesEtLePremierEcritEnEntier(): void
    {
        $this->partie();
        $this->panne = true;
        for ($i = 0; $i < 4; ++$i) {
            $this->assertSame(202, $this->signaler('Alice'), 'jamais une erreur pour le joueur');
            $this->horloge->sleep(1);
        }
        $echecs = $this->lignes('publication');
        $this->assertCount(1, $echecs);
        $this->assertSame(['partie.signal', false, \RuntimeException::class, 'Alice'], [$echecs[0]['type'], $echecs[0]['ok'], $echecs[0]['erreur'], $echecs[0]['emetteur']]);

        $this->panne = false;
        $this->horloge->sleep(60);
        $this->signaler('Alice');
        [$bilan] = $this->lignes('signaux');
        $this->assertSame([4, 4], [$bilan['acceptes'], $bilan['echecs']], 'acceptés, dont combien le hub n\'a pas pris');
    }

    public function testUnePublicationLenteEstEcrite(): void
    {
        $journal = static::getContainer()->get(JournalSignaux::class);
        $partie = 'partie-'.bin2hex(random_bytes(4)); // le cache garde ses clés d'une exécution à l'autre
        $ligne = ['type' => 'partie.signal', 'ok' => true, 'duree_ms' => 12.5];
        $this->assertFalse($journal->aNoter($partie, 'v1', $ligne), 'cas courant : rien');
        $lente = ['duree_ms' => JournalSignaux::LENTE_MS + 1.0] + $ligne;
        $this->assertTrue($journal->aNoter($partie, 'v1', $lente), 'la première de la minute');
        $this->assertFalse($journal->aNoter($partie, 'v1', $lente), 'puis comptée seulement');
        $this->assertTrue($journal->aNoter($partie, 'v2', $lente), 'chaque joueur à part');
    }

    public function testLesBilansSontEcritsALaFinDeLaPartie(): void
    {
        $jeu = (new Interactif())->setLibelle($this->nom)->setVariable((string) json_encode(['type' => 'object', 'x-navinum' => ['partie' => ['enchainement' => true]], 'properties' => new \stdClass()]));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($jeu);
        $em->flush();
        $this->partie($jeu);
        $this->signaler('Alice');
        $this->signaler('Bruno');
        $this->horloge->sleep(1);
        $this->signaler('Bruno');
        $this->assertSame([], $this->lignes('signaux'));

        $this->assertSame(200, $this->poster('terminer', 'Alice'), (string) $this->client->getResponse()->getContent());
        $bilans = $this->lignes('signaux');
        $this->assertSame([['Alice', 1], ['Bruno', 2]], array_map(static fn ($b) => [$b['emetteur'], $b['acceptes']], $bilans));
        $this->assertArrayNotHasKey('connexion', $bilans[1], 'jamais la connexion d\'un autre joueur');
    }
}
