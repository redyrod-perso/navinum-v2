<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Tag\TaggedValue;
use Symfony\Component\Yaml\Yaml;

/**
 * Mode HTTPS local, facultatif (#651) : adresses cohérentes entre elles et avec le Caddyfile de ce mode, et rien de ce
 * mode dans les fichiers du mode http ni dans ceux de la production.
 */
final class ComposeHttpsTest extends TestCase
{
    private const ADRESSES = ['NAVINUM_URL', 'INTERACTIFS_URL', 'RESSOURCES_URL', 'DEFAULT_URI'];

    private static function lire(string $fichier): string
    {
        return (string) file_get_contents(\dirname(__DIR__, 3).'/'.$fichier);
    }

    /** @return array<string, mixed> */
    private static function services(): array
    {
        return Yaml::parse(self::lire('docker-compose.https.yaml'), Yaml::PARSE_CUSTOM_TAGS)['services'];
    }

    public function testLApplicationEtLeWorkerOntLesMemesAdressesEnHttps(): void
    {
        $services = self::services();
        $adresses = $services['app']['environment'];
        $this->assertSame(self::ADRESSES, array_keys($adresses));
        $this->assertSame($adresses, $services['worker']['environment'], 'liens des e-mails envoyés par le worker');
        $this->assertSame($adresses['NAVINUM_URL'], $adresses['DEFAULT_URI']);
        $this->assertSame($adresses['INTERACTIFS_URL'].'/ressources', $adresses['RESSOURCES_URL']);

        $ports = $services['app']['ports'];
        $this->assertInstanceOf(TaggedValue::class, $ports);
        $this->assertSame('override', $ports->getTag(), 'sinon Compose ajoute ces ports à ceux du mode http');
        $caddyfile = self::lire('Caddyfile-https');
        foreach (['NAVINUM_URL', 'INTERACTIFS_URL'] as $nom) {
            $adresse = parse_url($adresses[$nom]);
            $this->assertSame('https', $adresse['scheme']);
            $this->assertContains($adresse['port'].':443', $ports->getValue());
            $this->assertStringContainsString('https://'.$adresse['host'], $caddyfile, 'hôte servi en HTTPS');
        }
    }

    public function testLeCorsParDefautAccepteLesInteractifsEnHttps(): void
    {
        $this->assertSame(1, preg_match("/^CORS_ALLOW_ORIGIN='(.+)'$/m", self::lire('.env'), $m));
        $this->assertMatchesRegularExpression('{'.$m[1].'}', self::services()['app']['environment']['INTERACTIFS_URL']);
    }

    public function testLeCaddyfileCommunEstImporteEtNeChangePas(): void
    {
        $this->assertMatchesRegularExpression('{^import /etc/frankenphp/Caddyfile$}m', self::lire('Caddyfile-https'));
        $commun = self::lire('Caddyfile');
        $this->assertStringContainsString("\tauto_https off\n", $commun);
        $this->assertMatchesRegularExpression('/^:80 \{$/m', $commun);
        foreach (['docker-compose.yaml', 'docker-compose.dev.yaml', 'docker-compose.prod.yml', 'bin/compose-prod', 'bin/deployer', '.env'] as $fichier) {
            $contenu = self::lire($fichier);
            $this->assertStringNotContainsString('Caddyfile-https', $contenu, $fichier);
            $this->assertStringNotContainsString('docker-compose.https', $contenu, $fichier);
        }
    }
}
