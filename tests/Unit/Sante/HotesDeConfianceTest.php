<?php

namespace App\Tests\Unit\Sante;

use App\Sante\HotesDeConfiance;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;

/** Hôtes acceptés (#474) : noms simples, hôte de NAVINUM_URL et DEFAULT_URI ajouté d'office, motif bien ancré. */
final class HotesDeConfianceTest extends TestCase
{
    protected function tearDown(): void
    {
        Request::setTrustedHosts([]);
    }

    /** @param array<string, string> $env */
    private static function motifs(array $env): array
    {
        $chaine = (new HotesDeConfiance())->getEnv('hotes', 'TRUSTED_HOSTS', static function (string $nom) use ($env): string {
            if (!\array_key_exists($nom, $env)) {
                throw new \RuntimeException('Variable absente : '.$nom);
            }

            return $env[$nom];
        });

        // Découpage fait par Kernel::boot()
        return '' === $chaine ? [] : preg_split('/\s*+,\s*+(?![^{]*})/', $chaine);
    }

    private static function accepte(array $motifs, string $hote): bool
    {
        Request::setTrustedHosts($motifs);
        try {
            return strtolower($hote) === Request::create('http://'.$hote.'/')->getHost();
        } catch (\Throwable) {
            return false;
        }
    }

    public function testNomsSimplesEtHoteDuSiteAjouteDOffice(): void
    {
        $motifs = self::motifs([
            'TRUSTED_HOSTS' => ' localhost, app ,127.0.0.1',
            'NAVINUM_URL' => 'https://musee.exemple.org',
            'DEFAULT_URI' => 'http://navinum-v2',
        ]);

        foreach (['localhost', 'app', '127.0.0.1', 'musee.exemple.org', 'MUSEE.exemple.org', 'navinum-v2'] as $hote) {
            $this->assertTrue(self::accepte($motifs, $hote), $hote.' doit être accepté');
        }
        foreach (['autre.exemple', 'musee.exemple.org.autre.exemple', 'xlocalhost', 'localhostx', 'museeXexemple.org', 'app.autre.exemple'] as $hote) {
            $this->assertFalse(self::accepte($motifs, $hote), $hote.' doit être refusé');
        }
    }

    public function testVariablesAbsentesOuVides(): void
    {
        $motifs = self::motifs(['TRUSTED_HOSTS' => '']);

        $this->assertSame([], $motifs, 'rien de déclaré : aucun motif (Symfony accepte alors tout hôte, comme avant)');
        $this->assertSame(['^(?:localhost)$'], self::motifs(['TRUSTED_HOSTS' => 'localhost', 'NAVINUM_URL' => '', 'DEFAULT_URI' => 'pas une adresse']));
    }

    public function testAncienneFormeGardeeEtDoublonsRetires(): void
    {
        $this->assertSame(
            ['^(?:localhost|musee\.exemple\.org)$', '^(navinum-v2|interne)$'],
            HotesDeConfiance::motifs(['localhost', 'Musee.exemple.org', '^(navinum-v2|interne)$', 'LOCALHOST', 'musee.exemple.org']),
        );
    }

    public function testConfigurationDeLApplication(): void
    {
        $framework = (string) file_get_contents(\dirname(__DIR__, 3).'/config/packages/framework.yaml');
        $this->assertStringContainsString("trusted_hosts: '%env(hotes:TRUSTED_HOSTS)%'", $framework);
        foreach (['.env', '.env.prod'] as $fichier) {
            $this->assertMatchesRegularExpression('/^TRUSTED_HOSTS=[a-z0-9.,-]+$/m', (string) file_get_contents(\dirname(__DIR__, 3).'/'.$fichier), $fichier.' : noms simples');
        }
    }
}
