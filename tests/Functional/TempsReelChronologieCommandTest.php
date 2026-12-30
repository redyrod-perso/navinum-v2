<?php

namespace App\Tests\Functional;

use App\Tests\Support\JournalSynthetique;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Process\Process;

/**
 * `app:temps-reel:chronologie` (#425) : lit les journaux temps réel donnés et les logs du hub, affiche la chronologie
 * de la partie à l'heure de Paris.
 */
class TempsReelChronologieCommandTest extends KernelTestCase
{
    private const CLE = 'cccccccc33333333cccccccc33333333cccccccc33333333cccccccc33333333';

    /** @var list<string> */
    private array $fichiers = [];

    protected function tearDown(): void
    {
        array_map('unlink', $this->fichiers);
        parent::tearDown();
    }

    private function fichier(array $lignes): string
    {
        $chemin = tempnam(sys_get_temp_dir(), 'tr425');
        file_put_contents($chemin, implode("\n", $lignes)."\n");

        return $this->fichiers[] = $chemin;
    }

    private function commande(): CommandTester
    {
        return new CommandTester((new Application(self::bootKernel()))->find('app:temps-reel:chronologie'));
    }

    public function testChronologieDUnePartie(): void
    {
        $journal = $this->fichier([json_encode(['message' => 'publication', 'datetime' => '2026-12-11T19:45:01.120000+00:00', 'channel' => 'temps_reel',
            'context' => ['evenement' => 'publication', 'type' => 'partie.etat', 'cle' => self::CLE, 'partie' => 'DEF456', 'emetteur' => 'Léa', 'connexion' => 'lea-tel', 'ok' => true]])]);
        $hub = $this->fichier([json_encode(['level' => 'info', 'ts' => 1797018305.25, 'logger' => 'http.handlers.mercure', 'msg' => 'New subscriber',
            'subscriber' => ['id' => 'urn:uuid:0168f03a-daea-4877-9f52-da8a7103aa88', 'last_event_id' => '', 'subscribed_matchers' => ['/navinum/parties/'.self::CLE, '/navinum/connexions/tom-tel']], 'client_ip' => '192.0.2.7'])]);

        $commande = $this->commande();
        $this->assertSame(Command::SUCCESS, $commande->execute(['partie' => 'DEF456', '--journal' => [$journal], '--hub' => [$hub]]));
        $sortie = $commande->getDisplay();
        $this->assertStringContainsString('Partie DEF456 : 2 événements (heure de Paris)', $sortie);
        $this->assertMatchesRegularExpression('/11\/12 20:45:01\.120 +serveur +lea-tel +Léa +publication partie\.etat/u', $sortie);
        $this->assertMatchesRegularExpression('/11\/12 20:45:05\.250 +hub +tom-tel +abonné …da8a7103aa88 connecté, Last-Event-ID : aucun/u', $sortie);
        $this->assertStringNotContainsString('192.0.2.7', $sortie);
    }

    /** #768 : un gros journal ne tient pas en mémoire ; seules les lignes de la partie demandée y restent. */
    public function testGrosJournalAvecUneMemoireLimitee(): void
    {
        $journal = $this->fichier([]);
        JournalSynthetique::ecrire($journal, 'GROS01', self::CLE);
        $racine = self::bootKernel()->getProjectDir();
        $commande = new Process([\PHP_BINARY, '-d', 'memory_limit=64M', $racine.'/bin/console', 'app:temps-reel:chronologie', 'GROS01', '--journal='.$journal, '--env=test', '--no-debug'], $racine);
        $commande->run();
        $this->assertSame(Command::SUCCESS, $commande->getExitCode(), substr($commande->getOutput().$commande->getErrorOutput(), -2000));
        $this->assertStringContainsString('Partie GROS01 : 3 événements', $commande->getOutput());
    }

    public function testPartieInconnueEtFichierIllisible(): void
    {
        $commande = $this->commande();
        $this->assertSame(Command::SUCCESS, $commande->execute(['partie' => 'XYZ', '--journal' => [$this->fichier([])]]));
        $this->assertStringContainsString('Rien pour la partie « XYZ »', $commande->getDisplay());

        $this->assertSame(Command::FAILURE, $commande->execute(['partie' => 'XYZ', '--journal' => ['/nulle/part/temps_reel.log']]));
        $this->assertStringContainsString('Fichier illisible', $commande->getDisplay());
    }
}
