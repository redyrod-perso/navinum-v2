<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Contrôle « couleur en dur » de `bin/verifier-pr.sh` (#776) : seules les définitions des variables `--adm-*`, dans
 * `assets/styles/admin.css`, y échappent. Essais sur un dépôt git temporaire.
 */
final class VerifierPrCouleursTest extends TestCase
{
    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/verifier-pr-'.bin2hex(random_bytes(4));
        mkdir($this->racine.'/bin', 0o777, true);
        copy(\dirname(__DIR__, 3).'/bin/verifier-pr.sh', $this->racine.'/bin/verifier-pr.sh');
        $this->git('init -q -b base');
        $this->git('config user.email essai@navinum.example');
        $this->git('config user.name essai');
        $this->commit('base');
        $this->git('checkout -q -b branche');
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    /** @return iterable<string, array{string, string, bool}> */
    public static function ajouts(): iterable
    {
        yield 'définition de l\'admin' => ['assets/styles/admin.css', "    --adm-fond: #e7eceb;\n    --adm-voile: rgba(10, 18, 36, .5);\n", true];
        yield 'couleur hors variable, même feuille' => ['assets/styles/admin.css', "    color: #e7eceb;\n", false];
        yield 'couleur après une définition' => ['assets/styles/admin.css', "    --adm-fond: #e7eceb; color: #123456;\n", false];
        yield 'définition dans une autre feuille' => ['assets/styles/autre.css', "    --adm-fond: #e7eceb;\n", false];
        yield 'gabarit' => ['templates/x.html.twig', "<p style=\"color: #123456\">\n", false];
    }

    #[DataProvider('ajouts')]
    public function testCouleurEnDur(string $fichier, string $contenu, bool $accepte): void
    {
        mkdir(\dirname($this->racine.'/'.$fichier), 0o777, true);
        file_put_contents($this->racine.'/'.$fichier, $contenu);
        $this->commit('style');
        exec('cd '.escapeshellarg($this->racine).' && bash bin/verifier-pr.sh --base base --sans-build 2>&1', $lignes);
        $this->assertStringContainsString($accepte ? 'OK            pas de couleur en dur' : 'ÉCHEC         couleur en dur', implode("\n", $lignes));
    }

    private function commit(string $message): void
    {
        $this->git('add -A');
        $this->git('commit -q -m '.escapeshellarg($message));
    }

    private function git(string $commande): void
    {
        exec('git -C '.escapeshellarg($this->racine).' '.$commande.' 2>&1', $sortie, $code);
        $this->assertSame(0, $code, implode("\n", $sortie));
    }
}
