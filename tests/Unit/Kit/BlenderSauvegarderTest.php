<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;

/**
 * `bin/blender-sauvegarder` (#287) : sources Blender dans un dépôt séparé, reliées au jeu par un lien symbolique.
 * Dossier temporaire : un faux Navinum (le script et un interactif), le dépôt Blender à côté et son dépôt distant.
 */
final class BlenderSauvegarderTest extends TestCase
{
    private string $base;
    private string $navinum;
    private string $blender;
    private string $distant;

    protected function setUp(): void
    {
        $this->base = sys_get_temp_dir().'/blender-'.bin2hex(random_bytes(4));
        $this->navinum = $this->base.'/navinum';
        $this->blender = $this->base.'/navinum-blender';
        $this->distant = $this->base.'/distant.git';
        mkdir($this->navinum.'/bin', 0o777, true);
        mkdir($this->navinum.'/interactifs/jeu', 0o777, true);
        copy(\dirname(__DIR__, 3).'/bin/blender-sauvegarder', $this->navinum.'/bin/blender-sauvegarder');
        chmod($this->navinum.'/bin/blender-sauvegarder', 0o755);

        $this->git('init -q --bare '.escapeshellarg($this->distant));
        $this->git('init -q '.escapeshellarg($this->blender));
        $this->git('-C '.escapeshellarg($this->blender).' remote add origin '.escapeshellarg($this->distant));
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->base));
    }

    private function git(string $arguments): string
    {
        exec('git '.$arguments.' 2>&1', $sortie, $code);
        $this->assertSame(0, $code, implode("\n", $sortie));

        return implode("\n", $sortie);
    }

    /** @return array{int, string} code de sortie, sortie (standard et erreurs) */
    private function lancer(string $arguments, array $env = []): array
    {
        $env += ['GIT_AUTHOR_NAME' => 'Essai', 'GIT_AUTHOR_EMAIL' => 'essai@exemple.test', 'GIT_COMMITTER_NAME' => 'Essai',
            'GIT_COMMITTER_EMAIL' => 'essai@exemple.test', 'PATH' => getenv('PATH'), 'HOME' => $this->base];
        $prefixe = implode(' ', array_map(static fn (string $k, string $v): string => $k.'='.escapeshellarg($v), array_keys($env), $env));
        exec('env -i '.$prefixe.' '.escapeshellarg($this->navinum.'/bin/blender-sauvegarder').' '.$arguments.' 2>&1', $sortie, $code);

        return [$code, implode("\n", $sortie)];
    }

    public function testAide(): void
    {
        [$code, $sortie] = $this->lancer('--help');
        $this->assertSame(0, $code);
        $this->assertStringContainsString('Usage : bin/blender-sauvegarder', $sortie);
        $this->assertStringContainsString('NAVINUM_BLENDER', $sortie);
        $this->assertSame(2, $this->lancer('--inconnue')[0]);
    }

    public function testLierCreeLeLienVersLeDepotVoisinParDefaut(): void
    {
        [$code, $sortie] = $this->lancer('--lier jeu');
        $this->assertSame(0, $code, $sortie);
        $lien = $this->navinum.'/interactifs/jeu/blender';
        $this->assertTrue(is_link($lien));
        $this->assertSame(realpath($this->blender.'/jeu'), realpath($lien), 'dépôt ../navinum-blender par défaut');

        [$code, $sortie] = $this->lancer('--lier jeu');
        $this->assertSame(0, $code);
        $this->assertStringContainsString('déjà en place', $sortie);
    }

    public function testLierRefuseUnVraiDossierOuUnDepotAbsent(): void
    {
        mkdir($this->navinum.'/interactifs/jeu/blender');
        [$code, $sortie] = $this->lancer('--lier jeu');
        $this->assertSame(1, $code);
        $this->assertStringContainsString("n'est pas un lien", $sortie);

        [$code, $sortie] = $this->lancer('--lier jeu', ['NAVINUM_BLENDER' => $this->base.'/ailleurs']);
        $this->assertSame(1, $code);
        $this->assertStringContainsString('dépôt des sources Blender introuvable', $sortie);
        $this->assertSame(1, $this->lancer('--lier ../jeu')[0], 'nom d\'interactif vérifié');
    }

    public function testSauvegardeCommitEtPushPuisRienDeNouveau(): void
    {
        $this->lancer('--lier jeu');
        file_put_contents($this->navinum.'/interactifs/jeu/blender/salle.blend', 'BLENDER');

        [$code, $sortie] = $this->lancer('jeu "Première salle"');
        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Première salle', $sortie);
        $this->assertSame('Première salle', $this->git('-C '.escapeshellarg($this->distant).' log -1 --format=%s'), 'poussé sur le dépôt distant');
        $this->assertSame('jeu/salle.blend', $this->git('-C '.escapeshellarg($this->distant).' ls-tree -r --name-only HEAD'));

        [$code, $sortie] = $this->lancer('jeu');
        $this->assertSame(0, $code);
        $this->assertStringContainsString('Rien de nouveau', $sortie);
        $this->assertSame('1', $this->git('-C '.escapeshellarg($this->blender).' rev-list --count HEAD'), 'aucun commit vide');

        file_put_contents($this->navinum.'/interactifs/jeu/blender/salle.blend', 'BLENDER v2');
        [$code, $sortie] = $this->lancer('');
        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Sauvegarde des sources Blender du', $sortie, 'message par défaut, tout le dépôt');
        $this->assertSame('2', $this->git('-C '.escapeshellarg($this->distant).' rev-list --count HEAD'));

        file_put_contents($this->blender.'/README.md', 'Sources');
        [$code, $sortie] = $this->lancer('"" "README du dépôt"');
        $this->assertSame(0, $code, 'interactif vide : tout le dépôt, avec un message ; '.$sortie);
        $this->assertSame('README du dépôt', $this->git('-C '.escapeshellarg($this->distant).' log -1 --format=%s'));
    }

    public function testFichierDePlusDe100MoRefuse(): void
    {
        $this->lancer('--lier jeu');
        file_put_contents($this->navinum.'/interactifs/jeu/blender/petit.blend', 'BLENDER');
        exec('truncate -s 101M '.escapeshellarg($this->navinum.'/interactifs/jeu/blender/enorme.blend')); // creux : rien d'écrit

        [$code, $sortie] = $this->lancer('jeu');
        $this->assertSame(1, $code);
        $this->assertStringContainsString('plus de 100 Mo', $sortie);
        $this->assertStringContainsString('jeu/enorme.blend (101 Mo)', $sortie);
        $this->assertStringContainsString("rien n'a été sauvegardé", $sortie);
        exec('git -C '.escapeshellarg($this->blender).' rev-parse --verify -q HEAD', $rien, $sansCommit);
        $this->assertNotSame(0, $sansCommit, 'aucun commit');

        file_put_contents($this->blender.'/.gitignore', "*.blend1\nenorme.blend\n");
        [$code, $sortie] = $this->lancer('jeu');
        $this->assertSame(0, $code, 'un fichier ignoré par le dépôt Blender ne bloque pas : '.$sortie);
    }

    public function testFichierDejaIndexeDePlusDe100MoRefuseEtRetireDeLIndex(): void
    {
        $this->lancer('--lier jeu');
        exec('truncate -s 101M '.escapeshellarg($this->blender.'/jeu/enorme.blend'));
        $this->git('-C '.escapeshellarg($this->blender).' add jeu/enorme.blend'); // indexé à la main (ou exécution interrompue)

        [$code, $sortie] = $this->lancer('jeu');
        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('jeu/enorme.blend (101 Mo)', $sortie);
        $this->assertSame('', $this->git('-C '.escapeshellarg($this->blender).' diff --cached --name-only'), 'retiré de l\'index');
        exec('git -C '.escapeshellarg($this->blender).' rev-parse --verify -q HEAD', $rien, $sansCommit);
        $this->assertNotSame(0, $sansCommit, 'aucun commit');
    }

    public function testLienVersUnAutreDepotRefuse(): void
    {
        $autre = $this->base.'/autre';
        $this->git('init -q '.escapeshellarg($autre));
        mkdir($autre.'/jeu');
        file_put_contents($autre.'/jeu/salle.blend', 'BLENDER');
        symlink($autre.'/jeu', $this->navinum.'/interactifs/jeu/blender');

        [$code, $sortie] = $this->lancer('jeu');
        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString("n'est pas dans le dépôt des sources Blender", $sortie);
        exec('git -C '.escapeshellarg($autre).' rev-parse --verify -q HEAD', $rien, $sansCommit);
        $this->assertNotSame(0, $sansCommit, 'aucun commit dans l\'autre dépôt');
        $this->assertSame('', $this->git('-C '.escapeshellarg($autre).' diff --cached --name-only'), 'rien d\'indexé non plus');
    }

    public function testTeteDetacheeRefuseeAvecUnMessageClair(): void
    {
        $this->lancer('--lier jeu');
        file_put_contents($this->blender.'/jeu/salle.blend', 'BLENDER');
        $this->assertSame(0, $this->lancer('jeu')[0]);
        $this->git('-C '.escapeshellarg($this->blender).' checkout -q --detach');
        file_put_contents($this->blender.'/jeu/salle.blend', 'BLENDER v2');

        [$code, $sortie] = $this->lancer('jeu');
        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('tête détachée', $sortie);
    }
}
