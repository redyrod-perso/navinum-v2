<?php

namespace App\Tests\Unit\Sante;

use App\Sante\ReglagesProduction;
use PHPUnit\Framework\TestCase;

/** Secrets de production propres au serveur (#474) : ni vides, ni trop courts, ni laissés aux valeurs versionnées. */
final class ReglagesProductionTest extends TestCase
{
    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/reglages-'.bin2hex(random_bytes(4));
        mkdir($this->racine);
        file_put_contents($this->racine.'/.env', "APP_SECRET=exemple-de-dev-0123456789abcdef0123456789\nMERCURE_JWT_SECRET=jwt-de-dev-0123456789abcdef0123456789abcd\n");
        file_put_contents($this->racine.'/.env.prod', "APP_SECRET=CHANGE_ME_WITH_SECURE_RANDOM_SECRET_IN_PRODUCTION\n");
    }

    protected function tearDown(): void
    {
        array_map('unlink', glob($this->racine.'/.env*') ?: []);
        rmdir($this->racine);
    }

    /** @param array<string, string> $valeurs */
    private function reglages(array $valeurs, string $environnement = 'prod'): ReglagesProduction
    {
        // Clé des badges (#5) : correcte, sauf dans les tests qui la donnent
        return new ReglagesProduction($environnement, $this->racine, $valeurs + ['BADGE_CLE' => str_repeat('c3', 32)]);
    }

    public function testHorsProductionRienNEstControle(): void
    {
        $reglages = $this->reglages(['APP_SECRET' => '', 'MERCURE_JWT_SECRET' => ''], 'dev');

        $this->assertFalse($reglages->concerne());
        $this->assertSame([], $reglages->problemes());
    }

    public function testSecretsPropresAuServeur(): void
    {
        $this->assertSame([], $this->reglages(['APP_SECRET' => str_repeat('a1', 32), 'MERCURE_JWT_SECRET' => str_repeat('b2', 32)])->problemes());
    }

    public function testValeursVersionneesRefusees(): void
    {
        $problemes = $this->reglages([
            'APP_SECRET' => 'CHANGE_ME_WITH_SECURE_RANDOM_SECRET_IN_PRODUCTION', // valeur de .env.prod
            'MERCURE_JWT_SECRET' => 'jwt-de-dev-0123456789abcdef0123456789abcd', // valeur de .env
        ])->problemes();

        $this->assertCount(2, $problemes);
        $this->assertStringStartsWith('APP_SECRET a la valeur d\'exemple', $problemes[0]);
        $this->assertStringStartsWith('MERCURE_JWT_SECRET a la valeur d\'exemple', $problemes[1]);
    }

    public function testVideOuTropCourt(): void
    {
        $problemes = $this->reglages(['APP_SECRET' => '', 'MERCURE_JWT_SECRET' => 'court'])->problemes();

        $this->assertCount(2, $problemes);
        $this->assertStringContainsString('APP_SECRET est vide', $problemes[0]);
        $this->assertStringContainsString('MERCURE_JWT_SECRET est trop court', $problemes[1]);
    }

    public function testAucuneValeurDansLesMessages(): void
    {
        $secret = 'CHANGE_ME_WITH_SECURE_RANDOM_SECRET_IN_PRODUCTION';
        foreach ($this->reglages(['APP_SECRET' => $secret, 'MERCURE_JWT_SECRET' => 'court'])->problemes() as $message) {
            $this->assertStringNotContainsString($secret, $message);
            $this->assertStringNotContainsString('court', str_replace('trop court', '', $message));
        }
    }

    public function testLesFichiersDuDepotSontDesExemples(): void
    {
        // Les vrais .env et .env.prod du dépôt : leurs valeurs ne passent jamais le contrôle
        $racine = \dirname(__DIR__, 3);
        foreach (['.env', '.env.prod'] as $fichier) {
            $valeurs = (new \Symfony\Component\Dotenv\Dotenv())->parse((string) file_get_contents($racine.'/'.$fichier));
            $reglages = new ReglagesProduction('prod', $racine, ['APP_SECRET' => $valeurs['APP_SECRET'] ?? '', 'MERCURE_JWT_SECRET' => $valeurs['MERCURE_JWT_SECRET'] ?? '', 'BADGE_CLE' => $valeurs['BADGE_CLE'] ?? '']);
            $this->assertCount(3, $reglages->problemes(), $fichier);
        }
    }
}
