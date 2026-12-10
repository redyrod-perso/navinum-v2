<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Garde-fou de la CI `bin/check-interactifs.sh` : un interactif ne passe que par `@navinum/api`.
 * Il ignore la sortie locale d'asset-map:compile (`public/assets`, à la racine seulement) mais vérifie toujours les
 * dossiers « assets » des interactifs (#214) ; il détecte toutes les API réseau et de stockage, dans toutes les
 * extensions, sans signaler un commentaire, et n'exclut d'un build que le fichier d'un moteur de jeu connu (#231).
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

    /** @return iterable<string, array{string}> */
    public static function appelsInterdits(): iterable
    {
        yield 'fetch' => ['fetch("/api/x");'];
        yield 'fetch avec espace' => ['await fetch ("/api/x");'];
        yield 'window.fetch avec espace' => ['window.fetch ("/api/x");'];
        yield 'window.fetch sans appel' => ['const envoyer = window.fetch;'];
        yield 'globalThis?.fetch' => ['globalThis?.fetch(u);'];
        yield "window['fetch']" => ["window['fetch'](u);"];
        yield 'window["fetch"]' => ['window["fetch"](u);'];
        yield 'XMLHttpRequest' => ['const r = new XMLHttpRequest();'];
        yield 'EventSource' => ['const flux = new EventSource(u);'];
        yield 'WebSocket' => ['const ws = new WebSocket("wss://exemple.org");'];
        yield 'navigator.sendBeacon' => ['navigator.sendBeacon(u, donnees);'];
        yield 'localStorage' => ['localStorage.setItem("x", 1);'];
        yield "window['localStorage']" => ["window['localStorage'].setItem('x', 1);"];
        yield 'sessionStorage' => ['sessionStorage.getItem("x");'];
        yield 'indexedDB' => ['const base = indexedDB.open("jeu");'];
        yield 'document.cookie' => ['document.cookie = "a=1";'];
        yield "document['cookie']" => ["const c = document['cookie'];"];
        yield 'importScripts' => ['importScripts("outil.js");'];
        yield 'après une URL sur la ligne' => ['const u = "https://exemple.org"; fetch(u);'];
        yield 'après "image/*" sur la ligne' => ['const t = "image/*"; fetch(t); const f = "*/";'];
        yield "après la fin d'une licence (build minifié)" => [" * @license MIT\n */var r=new XMLHttpRequest;r.open('GET',u);"];
        yield 'entre deux commentaires' => ['a(); /* un */ fetch(1); /* deux */'];
    }

    #[DataProvider('appelsInterdits')]
    public function testDetecteChaqueAppelDirect(string $source): void
    {
        $this->ecrire('interactifs/mon-jeu/src/main.js', $source);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('interactifs/mon-jeu/src/main.js', $sortie);
    }

    /** @return iterable<string, array{string}> */
    public static function extensions(): iterable
    {
        foreach (['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'html'] as $extension) {
            yield $extension => [$extension];
        }
    }

    #[DataProvider('extensions')]
    public function testVerifieChaqueExtensionDeSource(string $extension): void
    {
        $this->ecrire('interactifs/mon-jeu/src/outil.'.$extension, 'localStorage.setItem("x", 1);');

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('interactifs/mon-jeu/src/outil.'.$extension, $sortie);
    }

    /** @return iterable<string, array{string}> */
    public static function codeAutorise(): iterable
    {
        yield 'bloc de commentaire sur la ligne' => ['/* fetch(1) */ demarrer();'];
        yield 'commentaire en fin de ligne' => ['demarrer(); // sans fetch( ni localStorage'];
        yield 'ligne de commentaire' => ['// fetch("/api/x")'];
        yield 'bloc de documentation' => ["/**\n * N'appelle jamais fetch() ni localStorage.\n */\ndemarrer();"];
        yield 'noms qui contiennent fetch' => ['refetch(x); prefetchDonnees(); const fetcher = 1;'];
        yield 'API de la librairie' => ['const { session } = await Navinum.demarrer(); await partie.enregistrer(score);'];
    }

    #[DataProvider('codeAutorise')]
    public function testNeSignalePasUnCodeAutorise(string $source): void
    {
        $this->ecrire('interactifs/mon-jeu/src/main.js', $source);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
    }

    /** @return iterable<string, array{string}> */
    public static function moteurs(): iterable
    {
        yield 'Phaser' => ['phaser'];
        yield 'PixiJS' => ['pixi'];
        yield 'Babylon.js' => ['babylon'];
    }

    #[DataProvider('moteurs')]
    public function testExclutLeFichierDuMoteurDeJeuDansLeBuild(string $moteur): void
    {
        $this->ecrire(
            'public/interactifs/0000-uuid/assets/vendor-'.$moteur.'-Bga4hU0l.js',
            'var r=new XMLHttpRequest;localStorage.getItem("x");fetch(u);',
        );
        $this->ecrire('public/interactifs/0000-uuid/assets/index-abc.js', 'import "./vendor-'.$moteur.'-Bga4hU0l.js";');

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
    }

    #[DataProvider('moteurs')]
    public function testNExclutQueLeFichierDuMoteurNommeDansLeBuild(string $moteur): void
    {
        $source = 'fetch("/api/x");';
        // Le code du jeu, dans le même build que le moteur, reste vérifié
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-'.$moteur.'-Bga4hU0l.js', $source);
        $this->ecrire('public/interactifs/0000-uuid/assets/index-abc.js', $source);
        // Un moteur inconnu n'est pas exclu
        $this->ecrire('public/interactifs/0000-uuid/assets/vendor-maison-abc.js', $source);
        // Le nom réservé ne vaut que dans les assets d'un build, pas dans les sources ni ailleurs dans public/
        $this->ecrire('interactifs/mon-jeu/src/vendor-'.$moteur.'-outil.js', $source);
        $this->ecrire('public/interactifs/0000-uuid/vendor-'.$moteur.'-abc.js', $source);
        // config.js n'est exclu qu'en dehors des interactifs
        $this->ecrire('interactifs/mon-jeu/src/config.js', $source);
        $this->ecrire('public/interactifs/0000-uuid/assets/config.js', $source);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code);
        $this->assertStringNotContainsString('assets/vendor-'.$moteur.'-Bga4hU0l.js', $sortie);
        foreach ([
            'public/interactifs/0000-uuid/assets/index-abc.js',
            'public/interactifs/0000-uuid/assets/vendor-maison-abc.js',
            'interactifs/mon-jeu/src/vendor-'.$moteur.'-outil.js',
            'public/interactifs/0000-uuid/vendor-'.$moteur.'-abc.js',
            'interactifs/mon-jeu/src/config.js',
            'public/interactifs/0000-uuid/assets/config.js',
        ] as $fichier) {
            $this->assertStringContainsString($fichier.':1:', $sortie);
        }
    }

    public function testIgnoreLesDependancesInstallees(): void
    {
        $this->ecrire('interactifs/mon-jeu/node_modules/phaser/dist/phaser.js', 'new XMLHttpRequest();');

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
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
