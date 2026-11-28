<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Trouvailles;
use App\Partie\Verification;
use PHPUnit\Framework\TestCase;

final class VerificationTest extends TestCase
{
    private const EGALITE = ['x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite']]];

    public function testEgalite(): void
    {
        $this->assertSame(0, Verification::comparer(self::EGALITE, 'Paris', ' paris '), 'casse et espaces ignorés');
        $this->assertSame(1, Verification::comparer(self::EGALITE, ['a', 3], 3));
        $this->assertNull(Verification::comparer(self::EGALITE, 3, '4'));
        $this->assertNull(Verification::comparer(self::EGALITE, 3, ['x' => 1]));
        $this->assertNull(Verification::indice(self::EGALITE, [1, 2], []), 'pas d\'indice sans zone');
    }

    public function testZoneLaPlusProcheEtComparateurInconnu(): void
    {
        $zone = ['x-navinum' => ['verification' => ['type' => 'zone']]];
        $zones = [['x' => 0, 'y' => 0, 'r' => 50], ['x' => 30, 'y' => 0, 'r' => 50], 'invalide'];
        $this->assertSame(1, Verification::comparer($zone, $zones, ['x' => 25, 'y' => 0]));
        $this->assertNull(Verification::comparer($zone, $zones, ['x' => 200, 'y' => 0]));
        $this->assertNull(Verification::comparer(['x-navinum' => ['verification' => ['type' => 'eval']]], 1, 1));
        $this->assertSame(['x' => 30.0, 'y' => 0.0, 'r' => 150.0, 'index' => 1], Verification::indice($zone, $zones, [0]));
        $this->assertSame(['x' => 0], Verification::revele(['x-navinum' => ['revele' => ['x']]], ['x' => 0, 'y' => 5]));
    }

    public function testCourseEgaliteSansGagnant(): void
    {
        $session = ['status' => 'playing', 'players' => [['name' => 'A'], ['name' => 'B']]];
        $session = Trouvailles::demarrer($session, '/z', 2, 'inconnu', 0, 1000);
        $this->assertSame('course', $session['jeu']['mode']);
        $this->assertNull($session['jeu']['echeance'], 'durée 0 : pas de chrono');
        [$session] = Trouvailles::trouver($session, 0, 0, [], 2000);
        [$session] = Trouvailles::trouver($session, 1, 1, [], 3000);
        $this->assertSame('finished', $session['status']);
        $this->assertNull($session['jeu']['gagnant'], 'égalité');
        $this->assertFalse(Trouvailles::victoire($session, 'A'));
    }
}
