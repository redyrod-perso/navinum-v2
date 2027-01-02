<?php

namespace App\Tests\Functional;

use App\Entity\LogVisite;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\ORM\EntityManagerInterface;
use DoctrineMigrations\Version20270101220000;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/** #855 : la migration ne clôt que les parties vraiment finies, et aucun journal ne peut l'arrêter. */
final class MigrationFinDePartieTest extends KernelTestCase
{
    public function testSeulesLesPartiesFiniesSontCloses(): void
    {
        self::bootKernel();
        require_once \dirname(__DIR__, 2).'/migrations/Version20270101220000.php';
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $journal = static fn (string $type, array $payload = []): string => (string) json_encode([
            ['type' => $type, 'payload' => $payload, 'at' => '2026-12-30T10:00:00+00:00'],
            ['type' => 'navinum.medaille', 'payload' => $payload, 'at' => '2026-12-30T10:05:00+00:00'],
        ], \JSON_UNESCAPED_UNICODE);
        $debut = '2026-12-30 09:00:00';
        $fin = '2026-12-30 10:05:00';
        $attendus = [
            'finie' => [$journal('partie.terminee'), null, $fin],
            'caractère nul, refusé par jsonb' => [$journal('partie.terminee', ['texte' => "a\0b"]), null, $fin],
            'journal coupé' => ['[{"type":"partie.terminee","payl', null, $debut],
            'mission parmi d\'autres' => [$journal('mission.terminee'), null, null],
            'interrompue' => [$journal('partie.started'), null, null],
            'sans journal' => [null, null, null],
            'déjà close' => [$journal('partie.terminee'), '2026-12-30 11:00:00', '2026-12-30 11:00:00'],
        ];
        $cas = [];
        foreach ($attendus as $nom => [$resultats, $avant, $apres]) {
            $em->persist($log = (new LogVisite())->setConnection('launch:migration855')->setStartAt(new \DateTime($debut))
                ->setResultats($resultats)->setEndAt(null === $avant ? null : new \DateTime($avant)));
            $cas[$nom] = [$log, $apres];
        }
        $em->flush();

        try {
            $migration = new Version20270101220000($em->getConnection(), new NullLogger());
            $migration->up(new Schema());
            foreach ($migration->getSql() as $requete) {
                $em->getConnection()->executeStatement($requete->getStatement(), $requete->getParameters());
            }
            foreach ($cas as $nom => [$log, $apres]) {
                $em->refresh($log);
                $this->assertSame($apres, $log->getEndAt()?->format('Y-m-d H:i:s'), $nom);
            }
        } finally {
            foreach ($cas as [$log]) {
                $em->remove($log);
            }
            $em->flush();
        }
    }
}
