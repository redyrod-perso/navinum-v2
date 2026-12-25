<?php

namespace App\Tests\Unit\Service;

use App\Service\Badges;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Numéros de badges (#5) : une seule forme quel que soit le lecteur, empreinte à clé. */
final class BadgesTest extends TestCase
{
    /** @return iterable<string, array{string, ?string}> */
    public static function numeros(): iterable
    {
        yield '6 caractères' => ['a1b2c3', 'A1B2C3'];
        yield 'deux-points' => ['a1:b2:c3', 'A1B2C3'];
        yield 'espaces et retour du lecteur' => [" A1 B2 C3\r\n", 'A1B2C3'];
        yield 'NFC 7 octets' => ['04-a2-b3-c4-d5-e6-80', '04A2B3C4D5E680'];
        yield 'décimal, zéros gardés' => ['0004567890', '0004567890'];
        yield 'trop court' => ['A1B2C', null];
        yield 'trop long' => [str_repeat('A', 33), null];
        yield 'pas un numéro' => ['bonjour', null];
        yield 'vide' => ['', null];
    }

    #[DataProvider('numeros')]
    public function testNormaliser(string $lu, ?string $attendu): void
    {
        $this->assertSame($attendu, Badges::normaliser($lu));
    }

    public function testEmpreinteDependDeLaCle(): void
    {
        $empreinte = Badges::calculer('A1B2C3', 'cle-1');
        $this->assertSame($empreinte, Badges::calculer('A1B2C3', 'cle-1'));
        $this->assertNotSame($empreinte, Badges::calculer('A1B2C3', 'cle-2'));
        $this->assertStringNotContainsStringIgnoringCase('A1B2C3', $empreinte);
    }
}
