<?php

namespace App\Tests\Unit\Partie;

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
        $this->assertNull(Verification::indice(self::EGALITE, 1), 'pas d\'indice sans zone');
        $this->assertSame(0.0, Verification::ecart(self::EGALITE, [2, 3], 3), 'une liste vaut « l\'une des valeurs »');
    }

    public function testZoneLaPlusProcheEtComparateurInconnu(): void
    {
        $zone = ['x-navinum' => ['verification' => ['type' => 'zone']]];
        $zones = [['x' => 0, 'y' => 0, 'r' => 50], ['x' => 30, 'y' => 0, 'r' => 50], 'invalide'];
        $this->assertSame(1, Verification::comparer($zone, $zones, ['x' => 25, 'y' => 0]));
        $this->assertNull(Verification::comparer($zone, $zones, ['x' => 200, 'y' => 0]));
        $this->assertNull(Verification::comparer(['x-navinum' => ['verification' => ['type' => 'eval']]], 1, 1));
        $this->assertSame(['x' => 30.0, 'y' => 0.0, 'r' => 150.0], Verification::indice($zone, $zones[1]));
        $this->assertNull(Verification::indice($zone, 'invalide'));
        $this->assertSame(5.0, Verification::ecart($zone, $zones[1], ['x' => 25, 'y' => 0]));
        $this->assertSame(['x' => 0], Verification::revele(['x-navinum' => ['revele' => ['x']]], ['x' => 0, 'y' => 5]));
    }
}
