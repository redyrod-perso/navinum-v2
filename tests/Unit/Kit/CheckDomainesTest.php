<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Garde-fou de la CI `bin/check-domaines.sh` (#419) : aucun domaine réel dans les fichiers suivis du dépôt public, hors
 * noms réservés aux exemples et services publics de `bin/domaines-publics.txt`. Essais sur un dépôt git temporaire ;
 * les domaines « réels » sont inventés, et écrits en @JETON@ remplacés à l'exécution (sinon le garde-fou les trouverait
 * dans ce fichier suivi).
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
        yield 'adresse IP (autre contrôle)' => ['.env', 'TRUSTED_PROXIES=@IP@/8'];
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
        yield 'adresse dans la doc' => ['docs/projet/a.md', "Ligne 1\nLe site : https://@REEL@/admin", 'docs/projet/a.md:2: @REEL@'];
        yield 'sous-domaine d\'un service non listé' => ['src/A.php', "// https://@SERVEUR@\n", 'src/A.php:1: @SERVEUR@'];
        yield 'nom nu dans .env' => ['.env.prod', "# Serveur : @HOTE@\n", '.env.prod:1: @HOTE@'];
        yield 'expression régulière de CORS' => ['.env.prod', "CORS_ALLOW_ORIGIN='^https://(interactif\\.)?@REEL_ECHAPPE@$'", '.env.prod:1: @REEL@'];
        yield 'règle Traefik' => ['docker-compose.prod.yml', '- "traefik.http.routers.navinum.rule=Host(`interactif.@REEL@`)"', 'docker-compose.prod.yml:1: interactif.@REEL@'];
        yield 'majuscules' => ['README.md', 'HTTPS://@REEL_MAJ@', 'README.md:1: @REEL@'];
    }

    #[DataProvider('domainesRefuses')]
    public function testSignaleUnDomaineReel(string $fichier, string $contenu, string $attendu): void
    {
        $this->suivre($fichier, $contenu);

        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString(self::remplir($attendu), $sortie);
        $this->assertStringContainsString('.env.prod.local', $sortie, 'le message dit où mettre la valeur');
    }

    public function testIgnoreLesFichiersGeneresEtNonSuivis(): void
    {
        $this->suivre('public/interactifs/abc/assets/vendor-moteur.js', 'x="https://@TIERS@/a"');
        $this->suivre('public/build/navinum-api.js', 'x="https://@TIERS@/a"');
        $this->suivre('composer.lock', '"url": "https://@DEPOT@/x"');
        $this->ecrire('.env.prod.local', 'NAVINUM_DOMAINE=@REEL@'); // non suivi : c'est sa place

        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
    }

    /** Hors d'un dépôt git, il échoue au lieu de réussir sans rien lire. */
    public function testEchoueHorsDUnDepotGit(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine.'/.git'));

        [$code, $sortie] = $this->lancer();

        $this->assertSame(2, $code, $sortie);
        $this->assertStringContainsString('pas un dépôt git', $sortie);
    }

    /** Le dépôt lui-même passe le garde-fou (aucun domaine réel, ni dans ce test). */
    public function testLeDepotPasseLeGardeFou(): void
    {
        $racine = \dirname(__DIR__, 3);
        exec(escapeshellarg($racine.'/bin/check-domaines.sh').' 2>&1', $lignes, $code);

        $this->assertSame(0, $code, implode("\n", $lignes));
    }

    /** Remplace les @JETON@ par les hôtes inventés, construits ici pour ne jamais figurer en clair dans le fichier. */
    private static function remplir(string $texte): string
    {
        $reel = 'musee-prive'.'.'.'online';

        return strtr($texte, [
            '@REEL_ECHAPPE@' => str_replace('.', '\\.', $reel),
            '@REEL_MAJ@' => strtoupper($reel),
            '@REEL@' => $reel,
            '@SERVEUR@' => 'outil.serveur42'.'.'.'cloud',
            '@HOTE@' => 'vps1.hebergeur-prive'.'.'.'cloud',
            '@TIERS@' => 'cdn.moteur-tiers'.'.'.'io',
            '@DEPOT@' => 'depot-prive'.'.'.'io',
            '@IP@' => implode('.', ['127', '0', '0', '0']),
        ]);
    }

    private function ecrire(string $chemin, string $contenu): void
    {
        $contenu = self::remplir($contenu);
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
