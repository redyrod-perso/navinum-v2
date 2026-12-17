<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Garde-fou de la CI `bin/check-domaines.sh` (#419) : aucun domaine réel dans les fichiers suivis du dépôt public, hors
 * noms réservés aux exemples et services publics de `bin/domaines-publics.txt`. Essais sur un dépôt git temporaire ;
 * les domaines « réels » ci-dessous sont inventés.
 */
final class CheckDomainesTest extends TestCase
{
    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/check-domaines-'.bin2hex(random_bytes(4));
        mkdir($this->racine.'/bin', 0o777, true);
        copy(\dirname(__DIR__, 3).'/bin/check-domaines.sh', $this->racine.'/bin/check-domaines.sh');
        chmod($this->racine.'/bin/check-domaines.sh', 0o755);
        $this->ecrire('bin/domaines-publics.txt', "# services publics\nsymfony.com\ngithub.com # forge\n");
        exec('git -C '.escapeshellarg($this->racine).' init -q 2>&1');
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    /** @return iterable<string, array{string, string}> */
    public static function domainesAutorises(): iterable
    {
        yield 'localhost' => ['docs/a.md', 'Voir http://localhost:8002/admin et http://interactif.localhost:8002/.'];
        yield 'domaines réservés' => ['docs/a.md', 'https://navinum.example https://jeu.exemple.org http://musee.test https://x.invalid https://example.com/y'];
        yield 'service public et sous-domaine' => ['docs/a.md', 'https://symfony.com/doc et https://api.github.com/repos'];
        yield 'nom de service Docker' => ['.env', "DATABASE_URL=postgresql://navinum:x@database:5432/navinum\nSERVER_NAME=navinum-v2:80"];
        yield 'gabarits' => ['docker-compose.prod.yml', "NAVINUM_URL: https://\${NAVINUM_DOMAINE:?}\nlabel: \"traefik.http.routers.navinum.rule=Host(`\${NAVINUM_DOMAINE:?}`)\""];
        yield 'noms de fichiers et labels' => ['docker-compose.prod.yml', "# docker-compose.yaml, .env.prod.local et ci.yml\n- \"traefik.http.routers.navinum.tls=true\""];
        yield 'adresse IP (autre contrôle)' => ['.env', 'TRUSTED_PROXIES=127.0.0.0/8'];
        yield 'expression régulière d\'exemple' => ['.env.prod', "CORS_ALLOW_ORIGIN='^https://(interactif\\.)?navinum\\.example$'"];
    }

    #[DataProvider('domainesAutorises')]
    public function testNeSignalePasUnDomaineAutorise(string $fichier, string $contenu): void
    {
        $this->suivre($fichier, $contenu);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function domainesRefuses(): iterable
    {
        yield 'adresse dans la doc' => ['docs/projet/a.md', "Ligne 1\nLe site : https://musee-prive.online/admin", 'docs/projet/a.md:2: musee-prive.online'];
        yield 'sous-domaine d\'un service non listé' => ['src/A.php', "// https://outil.serveur42.cloud\n", 'src/A.php:1: outil.serveur42.cloud'];
        yield 'nom nu dans .env' => ['.env.prod', "# Serveur : vps1.hebergeur-prive.cloud\n", '.env.prod:1: vps1.hebergeur-prive.cloud'];
        yield 'expression régulière de CORS' => ['.env.prod', "CORS_ALLOW_ORIGIN='^https://(interactif\\.)?musee-prive\\.online$'", '.env.prod:1: musee-prive.online'];
        yield 'règle Traefik' => ['docker-compose.prod.yml', '- "traefik.http.routers.navinum.rule=Host(`interactif.musee-prive.online`)"', 'docker-compose.prod.yml:1: interactif.musee-prive.online'];
        yield 'majuscules' => ['README.md', 'HTTPS://MUSEE-PRIVE.ONLINE', 'README.md:1: musee-prive.online'];
    }

    #[DataProvider('domainesRefuses')]
    public function testSignaleUnDomaineReel(string $fichier, string $contenu, string $attendu): void
    {
        $this->suivre($fichier, $contenu);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString($attendu, $sortie);
        $this->assertStringContainsString('.env.prod.local', $sortie, 'le message dit où mettre la valeur');
    }

    public function testIgnoreLesFichiersGeneresEtNonSuivis(): void
    {
        $this->suivre('public/interactifs/abc/assets/vendor-moteur.js', 'x="https://cdn.moteur-tiers.io/a"');
        $this->suivre('public/build/navinum-api.js', 'x="https://cdn.moteur-tiers.io/a"');
        $this->suivre('composer.lock', '"url": "https://depot-prive.io/x"');
        $this->ecrire('.env.prod.local', 'NAVINUM_DOMAINE=musee-prive.online'); // non suivi : c'est sa place

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
    }

    private function ecrire(string $chemin, string $contenu): void
    {
        $fichier = $this->racine.'/'.$chemin;
        if (!is_dir(\dirname($fichier))) {
            mkdir(\dirname($fichier), 0o777, true);
        }
        file_put_contents($fichier, $contenu);
    }

    private function suivre(string $chemin, string $contenu): void
    {
        $this->ecrire($chemin, $contenu);
        exec('git -C '.escapeshellarg($this->racine).' add -f '.escapeshellarg($chemin).' 2>&1', $sortie, $code);
        $this->assertSame(0, $code, implode("\n", $sortie));
    }

    /** @return array{int, string} */
    private function lancer(): array
    {
        exec(escapeshellarg($this->racine.'/bin/check-domaines.sh').' 2>&1', $lignes, $code);

        return [$code, implode("\n", $lignes)];
    }
}
