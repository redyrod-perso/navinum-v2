<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * #609 : le hub Mercure est dans le conteneur de l'application. Le worker, qui hérite de ses réglages, le cherchait sur
 * lui-même (`localhost`) : présence jamais lue, publications perdues.
 */
final class ComposeWorkerTest extends TestCase
{
    /** @return array<string, mixed> */
    private static function services(string $fichier): array
    {
        return Yaml::parseFile(\dirname(__DIR__, 3).'/'.$fichier, Yaml::PARSE_CUSTOM_TAGS)['services'];
    }

    public function testLeWorkerJointLeHubDeLApplication(): void
    {
        $services = self::services('docker-compose.yaml');
        $url = $services['worker']['environment']['MERCURE_URL'] ?? null;
        $this->assertNotNull($url, 'adresse du hub propre au worker');
        $this->assertSame(1, preg_match('/^\$\{MERCURE_URL_WORKER:-(.+)\}$/', $url, $m), 'réglable, avec une valeur par défaut');
        $this->assertSame($services['app']['container_name'], parse_url($m[1], \PHP_URL_HOST));
        $this->assertSame('/.well-known/mercure', parse_url($m[1], \PHP_URL_PATH));
        $this->assertStringContainsString('MERCURE_URL_WORKER='.$m[1]."\n", (string) file_get_contents(\dirname(__DIR__, 3).'/.env'), 'même valeur dans .env');
    }

    public function testLesAutresFichiersNeLaRemplacentPas(): void
    {
        foreach (['docker-compose.dev.yaml', 'docker-compose.prod.yml'] as $fichier) {
            $this->assertArrayNotHasKey('MERCURE_URL', self::services($fichier)['worker']['environment'], $fichier);
        }
    }
}
