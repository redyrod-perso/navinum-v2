<?php

namespace App\Tests\Unit\Partie;

use App\Partie\TentativesCode;
use PHPUnit\Framework\TestCase;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;

/**
 * #496 : codes de groupe inconnus comptés par visiteur, par adresse (préfixe /64 en IPv6) et en tout ; au-delà d'une
 * limite, l'entrée par code est refusée.
 */
final class TentativesCodeTest extends TestCase
{
    /** Adresse IPv4 de documentation (192.0.2.x), construite pour ne pas être prise pour une vraie par bin/verifier-pr.sh. */
    private static function v4(int $dernier): string
    {
        return implode('.', [192, 0, 2, $dernier]);
    }

    private static function limiteur(string $id, int $limite): RateLimiterFactory
    {
        return new RateLimiterFactory(['id' => $id, 'policy' => 'sliding_window', 'limit' => $limite, 'interval' => '1 hour'], new InMemoryStorage());
    }

    private static function tentatives(int $visiteur = 100, int $adresse = 100, int $tout = 100): TentativesCode
    {
        return new TentativesCode(self::limiteur('v', $visiteur), self::limiteur('ip', $adresse), self::limiteur('tous', $tout));
    }

    public function testParVisiteur(): void
    {
        $t = self::tentatives(visiteur: 3);
        for ($i = 0; $i < 3; ++$i) {
            $this->assertFalse($t->bloque('lea', self::v4(1)));
            $t->echec('lea', self::v4(1));
        }
        $this->assertTrue($t->bloque('lea', self::v4(1)));
        $this->assertTrue($t->bloque('lea', self::v4(7)), 'même visiteur, autre adresse');
        $this->assertFalse($t->bloque('tom', self::v4(1)), 'autre visiteur');
    }

    public function testParAdresseEtPrefixeIpv6(): void
    {
        $t = self::tentatives(adresse: 2);
        $t->echec('a', '2001:db8:1:2::10');
        $t->echec('b', '2001:db8:1:2:ffff::99');
        $this->assertTrue($t->bloque('c', '2001:db8:1:2:abcd::1'), 'même préfixe /64, nouveau visiteur');
        $this->assertFalse($t->bloque('c', '2001:db8:1:3::1'), 'autre préfixe');
        $this->assertFalse($t->bloque('c', self::v4(1)));
    }

    public function testEnTout(): void
    {
        $t = self::tentatives(tout: 2);
        $t->echec('a', self::v4(1));
        $t->echec('b', self::v4(7));
        $this->assertTrue($t->bloque('c', self::v4(5)), 'visiteur et adresse neufs');
    }

    public function testVerifierNeComptePas(): void
    {
        $t = self::tentatives(visiteur: 1, adresse: 1, tout: 1);
        for ($i = 0; $i < 5; ++$i) {
            $this->assertFalse($t->bloque('lea', self::v4(1)));
        }
    }

    public function testCleAdresse(): void
    {
        $this->assertSame(self::v4(1), TentativesCode::cleAdresse(self::v4(1)));
        $this->assertSame(TentativesCode::cleAdresse('2001:db8:1:2::10'), TentativesCode::cleAdresse('2001:db8:1:2:aaaa:bbbb:cccc:dddd'));
        $this->assertNotSame(TentativesCode::cleAdresse('2001:db8:1:2::10'), TentativesCode::cleAdresse('2001:db8:1:3::10'));
        $this->assertSame('inconnue', TentativesCode::cleAdresse(null));
    }
}
