<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Garde-fou de la CI `bin/check-poids-interactifs.sh` (#232) : poids d'un interactif construit. Le moteur de jeu
 * (fichier `vendor-<moteur>-<hash>.js` d'un moteur connu) a sa propre limite ; tout autre JavaScript compte dans
 * celle du jeu, et le dossier entier dans celle du build.
 */
final class CheckPoidsInteractifsTest extends TestCase
{
    private const MOTEUR_MAX = 2000000;
    private const MOTEUR_MAX_BABYLON = 3500000;
    private const JS_MAX = 1000000;
    private const BUILD_MAX = 10000000;

    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/check-poids-'.bin2hex(random_bytes(4));
        mkdir($this->racine.'/bin', 0o777, true);
        foreach (['check-poids-interactifs.sh', 'check-interactifs.sh'] as $script) {
            copy(\dirname(__DIR__, 3).'/bin/'.$script, $this->racine.'/bin/'.$script);
            chmod($this->racine.'/bin/'.$script, 0o755);
        }
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    public function testLesLimitesDuTestSontCellesDuScript(): void
    {
        $script = (string) file_get_contents($this->racine.'/bin/check-poids-interactifs.sh');

        $this->assertStringContainsString("\nMOTEUR_MAX=".self::MOTEUR_MAX."\n", $script);
        $this->assertStringContainsString("\nMOTEUR_MAX_BABYLON=".self::MOTEUR_MAX_BABYLON."\n", $script);
        $this->assertStringContainsString("\nJS_MAX=".self::JS_MAX."\n", $script);
        $this->assertStringContainsString("\nBUILD_MAX=".self::BUILD_MAX."\n", $script);
    }

    /** @return iterable<string, array{string}> */
    public static function moteurs(): iterable
    {
        yield 'Phaser' => ['phaser'];
        yield 'PixiJS' => ['pixi'];
        yield 'Babylon.js' => ['babylon'];
    }

    #[DataProvider('moteurs')]
    public function testAccepteUnMoteurSousSaLimite(string $moteur): void
    {
        // Le moteur dépasse la limite du JavaScript du jeu, mais pas la sienne
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-'.$moteur.'-abc.js', self::JS_MAX + 1);
        $this->ecrire('public/interactifs/0000-uuid/assets/index-abc.js', 1000);
        $this->ecrire('public/interactifs/0000-uuid/index.html', 500);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('JavaScript 1000, moteur '.(self::JS_MAX + 1), $sortie);
    }

    public function testPlusieursFichiersDUnMoteurComptentDansLeMoteur(): void
    {
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-phaser-abc.js', self::JS_MAX);
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-phaser-def.js', self::JS_MAX);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('JavaScript 0, moteur '.(2 * self::JS_MAX), $sortie);
    }

    public function testRefuseUnMoteurTropLourd(): void
    {
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-phaser-abc.js', self::MOTEUR_MAX + 1);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('public/interactifs/0000-uuid/assets/vendor-phaser-abc.js : moteur', $sortie);
    }

    public function testUnMoteur3DAUnPlafondPlusHaut(): void
    {
        // Babylon.js (3D, #372) : 3 Mo passent sous son plafond ; un moteur 2D de 3 Mo, lui, est refusé
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-babylon-abc.js', 3000000);
        $this->ecrire('public/interactifs/1111-uuid/assets/vendor-phaser-abc.js', 3000000);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('public/interactifs/0000-uuid : build 3000000, JavaScript 0, moteur 3000000', $sortie);
        $this->assertStringNotContainsString('vendor-babylon-abc.js : moteur', $sortie);
        $this->assertStringContainsString(
            'public/interactifs/1111-uuid/assets/vendor-phaser-abc.js : moteur de 3000000 octets (limite '.self::MOTEUR_MAX.')',
            $sortie,
        );
    }

    public function testRefuseUnMoteur3DAuDelaDeSonPlafond(): void
    {
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-babylon-abc.js', self::MOTEUR_MAX_BABYLON + 1);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString(
            'vendor-babylon-abc.js : moteur de '.(self::MOTEUR_MAX_BABYLON + 1).' octets (limite '.self::MOTEUR_MAX_BABYLON.')',
            $sortie,
        );
    }

    public function testRefuseTropDeJavaScriptHorsMoteur(): void
    {
        $this->ecrire('public/interactifs/0000-uuid/assets/index-abc.js', self::JS_MAX - 10);
        $this->ecrire('public/interactifs/0000-uuid/assets/outil-abc.mjs', 11);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('public/interactifs/0000-uuid : '.(self::JS_MAX + 1).' octets de JavaScript', $sortie);
    }

    public function testUnVendorDUnMoteurInconnuCompteDansLeJavaScriptDuJeu(): void
    {
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-maison-abc.js', self::JS_MAX + 1);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('octets de JavaScript hors moteur', $sortie);
    }

    public function testRefuseUnBuildTropLourd(): void
    {
        // Des médias trop lourds dans le build : ils doivent venir de la médiathèque
        $this->ecrire('public/interactifs/0000-uuid/index.html', 500);
        $this->ecrire('public/interactifs/0000-uuid/images/fond.png', self::BUILD_MAX);
        $this->ecrire('public/interactifs/1111-uuid/index.html', 500);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('public/interactifs/0000-uuid : build de '.(self::BUILD_MAX + 500), $sortie);
        $this->assertStringNotContainsString('1111-uuid : build de', $sortie);
    }

    private function ecrire(string $chemin, int $octets): void
    {
        @mkdir(\dirname($this->racine.'/'.$chemin), 0o777, true);
        file_put_contents($this->racine.'/'.$chemin, str_repeat('a', $octets));
    }

    /** @return array{int, string} */
    private function lancer(): array
    {
        exec($this->racine.'/bin/check-poids-interactifs.sh 2>&1', $lignes, $code);

        return [$code, implode("\n", $lignes)];
    }
}
