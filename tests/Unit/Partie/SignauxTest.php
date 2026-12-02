<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Signaux;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\MockClock;

/**
 * Débit des signaux éphémères (#255) : l'état du limiteur ne doit pas dépendre de la vitesse de la machine. À heure
 * figée (même horloge que le serveur), une pause RÉELLE de plus d'une seconde ne doit pas remettre la rafale à zéro :
 * c'est ce qui rendait `PartieSignauxTest` instable sur une CI lente.
 */
final class SignauxTest extends TestCase
{
    public function testLaRafaleResteBorneeMemeSiLaMachineEstLente(): void
    {
        $signaux = new Signaux(new ArrayAdapter(), new MockClock('2026-12-02 10:00:00 UTC'), 100);
        for ($i = 0; $i < Signaux::RAFALE; ++$i) {
            $this->assertTrue($signaux->accepter('alice', 250), "signal $i de la rafale");
        }
        usleep(1_200_000); // temps réel qui passe (requêtes lentes) ; l'heure de Navinum, elle, n'a pas bougé
        $this->assertFalse($signaux->accepter('alice', 250), 'toujours trop tôt pour l\'horloge du serveur');
        $this->assertTrue($signaux->accepter('bob', 250), 'les autres joueurs ne sont pas touchés');
    }
}
