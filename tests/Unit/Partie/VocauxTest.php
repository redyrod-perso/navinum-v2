<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Vocaux;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Clock\MockClock;

/** Règles des messages vocaux (#265) hors HTTP : réglages, type, contrôles, plafond par partie, purge. */
class VocauxTest extends TestCase
{
    private string $dossier;
    private Vocaux $vocaux;

    protected function setUp(): void
    {
        $this->dossier = sys_get_temp_dir().'/vocaux-'.bin2hex(random_bytes(4));
        $this->vocaux = new Vocaux($this->dossier, new MockClock('2026-12-03 10:00:00 UTC'));
    }

    protected function tearDown(): void
    {
        $this->vocaux->toutEffacer();
        @rmdir($this->dossier);
    }

    public function testReglages(): void
    {
        $this->assertSame(['actif' => true, 'duree' => 20], Vocaux::reglages(null, []), 'actifs par défaut, 20 s');
        $this->assertSame(['actif' => true, 'duree' => 15], Vocaux::reglages(['x-navinum' => ['vocal' => ['duree' => 15]]], []));
        $this->assertSame(30, Vocaux::reglages(['x-navinum' => ['vocal' => ['duree' => 600]]], [])['duree'], 'borné à 30 s');
        $this->assertSame(1, Vocaux::reglages(['x-navinum' => ['vocal' => ['duree' => -4]]], [])['duree']);
        $this->assertSame(20, Vocaux::reglages(['x-navinum' => ['vocal' => ['duree' => '15']]], [])['duree'], 'valeur mal typée : défaut');
        $this->assertFalse(Vocaux::reglages(['x-navinum' => ['vocal' => false]], [])['actif']);
        $this->assertFalse(Vocaux::reglages(null, ['vocal' => false])['actif']);
        $this->assertFalse(Vocaux::reglages(null, ['modeBorne' => true])['actif']);
        $this->assertTrue(Vocaux::reglages(null, ['vocal' => true, 'modeBorne' => false])['actif']);
    }

    public function testTypeReconnuAuContenu(): void
    {
        $this->assertSame('webm', Vocaux::typeDe("\x1A\x45\xDF\xA3\x01"));
        $this->assertSame('ogg', Vocaux::typeDe('OggS'."\0"));
        $this->assertSame('m4a', Vocaux::typeDe("\0\0\0\x1CftypM4A "));
        $this->assertNull(Vocaux::typeDe('RIFF....WAVE'));
        $this->assertNull(Vocaux::typeDe(''));
        $this->assertNull(Vocaux::typeDe('<svg'));
    }

    public function testControles(): void
    {
        $this->assertNull(Vocaux::controler(30_000, 2000, 20));
        $this->assertNotNull(Vocaux::controler(30_000, 0, 20));
        $this->assertNotNull(Vocaux::controler(30_000, null, 20));
        $this->assertNotNull(Vocaux::controler(30_000, '2000', 20), 'entier attendu');
        $this->assertNull(Vocaux::controler(1000, 21_000, 20), 'tolérance d\'une seconde');
        $this->assertNotNull(Vocaux::controler(1000, 21_001, 20));
        $this->assertNotNull(Vocaux::controler(0, 1000, 20), 'fichier vide');
        $this->assertNull(Vocaux::controler(Vocaux::ENTETE + Vocaux::DEBIT_MAX, 1000, 20));
        $this->assertNotNull(Vocaux::controler(Vocaux::ENTETE + Vocaux::DEBIT_MAX + 1, 1000, 20));
        $this->assertNotNull(Vocaux::controler(Vocaux::TAILLE_MAX + 1, 30_000, 30));
    }

    public function testLesPlusAnciensMessagesSontEffacesAuDelaDuPlafond(): void
    {
        $noms = [];
        for ($i = 0; $i < Vocaux::MAX_PAR_PARTIE + 2; ++$i) {
            $noms[] = $this->vocaux->enregistrer('partie', "\x1A\x45\xDF\xA3$i", 'webm', ['joueur' => 'A', 'visiteur' => 'v', 'duree' => 1000]);
        }
        $restants = $this->vocaux->liste('partie');
        $this->assertCount(Vocaux::MAX_PAR_PARTIE, $restants);
        $this->assertNotContains($noms[0], $restants);
        $this->assertNotContains($noms[1], $restants);
        $this->assertContains($noms[2], $restants);
        $this->assertContains(end($noms), $restants, 'le dernier envoyé est toujours gardé');
        $this->assertNull($this->vocaux->meta('partie', $noms[0]), 'métadonnées effacées avec le message');
        $this->assertCount(Vocaux::MAX_PAR_PARTIE * 2, glob($this->dossier.'/*/*'), 'aucun fichier orphelin');
        $this->assertCount(0, $this->vocaux->liste('autre partie'), 'chaque partie a son dossier');
    }

    public function testCheminControle(): void
    {
        $nom = $this->vocaux->enregistrer('partie', "\x1A\x45\xDF\xA3", 'webm', ['joueur' => 'A', 'visiteur' => 'v', 'duree' => 1000]);
        $this->assertNotNull($this->vocaux->chemin('partie', $nom));
        $this->assertNull($this->vocaux->chemin('autre', $nom), 'jamais lu depuis une autre partie');
        $this->assertNull($this->vocaux->chemin('partie', substr($nom, 0, -4).'json'), 'métadonnées jamais servies');
        $this->assertNull($this->vocaux->chemin('partie', '../'.$nom));
        $this->assertSame(1, $this->vocaux->effacer('partie'));
        $this->assertSame([], glob($this->dossier.'/*'), 'dossier de la partie retiré');
    }
}
