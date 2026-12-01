<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;

/**
 * Garde-fou de la CI `bin/check-interactifs.sh` : il ignore la sortie locale d'asset-map:compile (`public/assets`,
 * à la racine seulement) mais vérifie toujours les dossiers « assets » des interactifs.
 */
final class CheckInteractifsTest extends TestCase
{
    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/check-interactifs-'.bin2hex(random_bytes(4));
        mkdir($this->racine.'/bin', 0o777, true);
        mkdir($this->racine.'/interactifs', 0o777, true);
        copy(\dirname(__DIR__, 3).'/bin/check-interactifs.sh', $this->racine.'/bin/check-interactifs.sh');
        chmod($this->racine.'/bin/check-interactifs.sh', 0o755);
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    public function testIgnoreLaSortieDAssetMapALaRacineDePublic(): void
    {
        $this->ecrire('public/assets/vendor/turbo.index.js', 'fetch(url); localStorage.getItem("x");');

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
    }

    public function testVerifieToujoursLesDossiersAssetsDesInteractifs(): void
    {
        $this->ecrire('public/assets/vendor/turbo.index.js', 'fetch(url);');
        $this->ecrire('public/interactifs/0000-uuid/assets/index-abc.js', 'fetch("/api/x");');
        $this->ecrire('interactifs/mon-jeu/src/assets/outil.js', 'localStorage.setItem("x", 1);');

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code);
        $this->assertStringContainsString('public/interactifs/0000-uuid/assets/index-abc.js', $sortie);
        $this->assertStringContainsString('interactifs/mon-jeu/src/assets/outil.js', $sortie);
        $this->assertStringNotContainsString('public/assets/', $sortie);
    }

    private function ecrire(string $chemin, string $contenu): void
    {
        @mkdir(\dirname($this->racine.'/'.$chemin), 0o777, true);
        file_put_contents($this->racine.'/'.$chemin, $contenu."\n");
    }

    /** @return array{int, string} */
    private function lancer(): array
    {
        exec($this->racine.'/bin/check-interactifs.sh 2>&1', $lignes, $code);

        return [$code, implode("\n", $lignes)];
    }
}
