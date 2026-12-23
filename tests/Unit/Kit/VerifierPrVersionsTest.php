<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Contrôle « une seule version par jeu » de `bin/verifier-pr.sh` (#569) : la version du manifeste d'un interactif est
 * aussi celle de son `package.json` et de son `package-lock.json`. Essais sur un dépôt git temporaire.
 */
final class VerifierPrVersionsTest extends TestCase
{
    private const OK = 'OK            versions des interactifs';
    private const ECHEC = "ÉCHEC         version d'un interactif différente de son manifeste";

    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/verifier-pr-'.bin2hex(random_bytes(4));
        mkdir($this->racine.'/bin', 0o777, true);
        copy(\dirname(__DIR__, 3).'/bin/verifier-pr.sh', $this->racine.'/bin/verifier-pr.sh');
        chmod($this->racine.'/bin/verifier-pr.sh', 0o755);
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    public function testMemeVersionPartout(): void
    {
        $this->jeu('1.2.0', '1.2.0', '1.2.0', '1.2.0');

        $sortie = $this->lancer();

        $this->assertStringContainsString(self::OK, $sortie);
        $this->assertStringNotContainsString(self::ECHEC, $sortie);
    }

    #[DataProvider('ecarts')]
    public function testEcartSignale(?string $manifeste, ?string $paquet, ?string $verrou, ?string $verrouPaquet, string $attendu): void
    {
        $this->jeu($manifeste, $paquet, $verrou, $verrouPaquet);

        $sortie = $this->lancer();

        $this->assertStringContainsString(self::ECHEC, $sortie);
        $this->assertStringContainsString($attendu, $sortie);
        $this->assertSame(1, substr_count($sortie, 'essai : '), 'seul le fichier en écart est cité');
    }

    /** @return iterable<string, array{?string, ?string, ?string, ?string, string}> */
    public static function ecarts(): iterable
    {
        yield 'package.json oublié' => ['1.2.0', '1.1.0', '1.2.0', '1.2.0', 'essai : package.json en 1.1.0, manifeste en 1.2.0'];
        yield 'package-lock.json oublié' => ['1.2.0', '1.2.0', '1.1.0', '1.2.0', 'essai : package-lock.json en 1.1.0, manifeste en 1.2.0'];
        yield 'paquet racine du verrou oublié' => ['1.2.0', '1.2.0', '1.2.0', '1.1.0', 'essai : package-lock.json (packages) en 1.1.0, manifeste en 1.2.0'];
        yield 'version absente' => ['1.2.0', null, '1.2.0', '1.2.0', 'essai : package.json en version absente, manifeste en 1.2.0'];
    }

    public function testMoteurPartageSansManifeste(): void
    {
        $this->jeu('1.2.0', '1.2.0', '1.2.0', '1.2.0');
        $this->ecrire('interactifs/moteur/package.json', ['version' => '0.1.0']);

        $this->assertStringContainsString(self::OK, $this->lancer());
    }

    public function testInteractifsDuDepot(): void
    {
        $manifestes = glob(\dirname(__DIR__, 3).'/interactifs/*/public/navinum.json');
        $this->assertNotEmpty($manifestes);
        foreach ($manifestes as $manifeste) {
            $dossier = \dirname($manifeste, 2);
            $version = $this->lire($manifeste)['version'];
            $verrou = $this->lire($dossier.'/package-lock.json');
            $this->assertSame($version, $this->lire($dossier.'/package.json')['version'], basename($dossier).' : package.json');
            $this->assertSame($version, $verrou['version'], basename($dossier).' : package-lock.json');
            $this->assertSame($version, $verrou['packages']['']['version'], basename($dossier).' : package-lock.json (packages)');
        }
    }

    private function jeu(?string $manifeste, ?string $paquet, ?string $verrou, ?string $verrouPaquet): void
    {
        $this->ecrire('interactifs/essai/public/navinum.json', ['version' => $manifeste]);
        $this->ecrire('interactifs/essai/package.json', ['version' => $paquet]);
        $this->ecrire('interactifs/essai/package-lock.json', ['version' => $verrou, 'packages' => ['' => ['version' => $verrouPaquet]]]);
    }

    private function lancer(): string
    {
        exec('cd '.escapeshellarg($this->racine).' && git init -q -b base && git config user.email essai@navinum.example'
            .' && git config user.name essai && git add -A && git commit -q -m base && bin/verifier-pr.sh --base base --sans-build 2>&1', $lignes);

        return implode("\n", $lignes);
    }

    /** @param array<string, mixed> $contenu */
    private function ecrire(string $chemin, array $contenu): void
    {
        $fichier = $this->racine.'/'.$chemin;
        if (!is_dir(\dirname($fichier))) {
            mkdir(\dirname($fichier), 0o777, true);
        }
        // Mise en forme de npm : deux espaces par niveau
        $json = json_encode($contenu, \JSON_THROW_ON_ERROR | \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES);
        file_put_contents($fichier, str_replace('    ', '  ', $json)."\n");
    }

    /** @return array<string, mixed> */
    private function lire(string $fichier): array
    {
        return json_decode((string) file_get_contents($fichier), true, 512, \JSON_THROW_ON_ERROR);
    }
}
