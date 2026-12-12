<?php

namespace App\Tests\Unit\TempsReel;

use App\TempsReel\JournalTempsReel;
use App\TempsReel\TempsReel;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Psr\Log\NullLogger;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mercure\Jwt\LcobucciFactory;
use Symfony\Component\Mercure\ProtocolVersion;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

final class TempsReelTest extends TestCase
{
    /** @var list<Update> */
    private array $publiees = [];
    /** @var list<string> */
    private array $journal = [];

    private function tempsReel(bool $panne = false, string $hub = '/.well-known/mercure', ?RequestStack $requetes = null): TempsReel
    {
        $mock = new MockHub($hub, new StaticTokenProvider('jwt'), function (Update $u) use ($panne): string {
            if ($panne) {
                throw new \RuntimeException('injoignable');
            }
            $this->publiees[] = $u;

            return 'ok';
        });
        $journal = new class($this->journal) extends AbstractLogger {
            public function __construct(private array &$lignes)
            {
            }

            public function log($level, \Stringable|string $message, array $context = []): void
            {
                $this->lignes[] = $level.' '.$message;
            }
        };

        $requetes ??= new RequestStack();

        return new TempsReel($mock, new LcobucciFactory(str_repeat('s', 32), protocolVersion: ProtocolVersion::Legacy), $journal, $requetes, new MockClock('2026-11-28 10:00:00.250 UTC'), new JournalTempsReel(new NullLogger(), $requetes));
    }

    private static function claims(string $jwt): array
    {
        return json_decode(base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')), true);
    }

    public function testPublicationPriveeParDefautDansLEnveloppe(): void
    {
        $id = $this->tempsReel()->publier('/navinum/x', 'essai', ['a' => 1]);
        $this->assertCount(1, $this->publiees);
        $this->assertTrue($this->publiees[0]->isPrivate());
        $this->assertSame($id, $this->publiees[0]->getId());
        $this->assertSame(
            ['id' => $id, 'type' => 'essai', 'version' => 1, 'date' => '2026-11-28T10:00:00.250+00:00', 'donnees' => ['a' => 1]],
            json_decode($this->publiees[0]->getData(), true),
        );
    }

    public function testPublicationPubliqueSurDemande(): void
    {
        $this->tempsReel()->publier('rfid-groupes', 'groupe.cree', [], prive: false);
        $this->assertFalse($this->publiees[0]->isPrivate());
        $this->assertSame('{}', json_encode(json_decode($this->publiees[0]->getData())->donnees), 'données vides : objet JSON');
    }

    public function testHubIndisponibleJournaliseSansLever(): void
    {
        $this->assertNull($this->tempsReel(panne: true)->publier('/navinum/x', 'essai', []));
        $this->assertSame(['warning Publication Mercure impossible'], $this->journal);
    }

    public function testAbonnementSansPresenceNiPayload(): void
    {
        $requetes = new RequestStack();
        $requetes->push(Request::create('https://navinum.test/api/launch/x'));
        $abonnement = $this->tempsReel(requetes: $requetes)->abonnement(['/navinum/a', '/navinum/b']);

        $this->assertSame('https://navinum.test/.well-known/mercure', $abonnement['hub'], 'hub relatif rendu absolu');
        $claims = self::claims($abonnement['jeton']);
        $this->assertSame(['/navinum/a', '/navinum/b'], $claims['mercure']['subscribe']);
        $this->assertArrayNotHasKey('payload', $claims['mercure']);
        $this->assertSame((new \DateTimeImmutable('2026-11-28 14:00:00 UTC'))->getTimestamp(), $claims['exp']);
    }

    public function testSelecteurDePresence(): void
    {
        $this->assertSame('/.well-known/mercure/subscriptions/%2Fnavinum%2Fparties%2Fab12{/subscriber}', TempsReel::topicPresence('/navinum/parties/ab12'));
    }
}
