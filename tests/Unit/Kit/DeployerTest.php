<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;

/**
 * `bin/deployer` (#371) : contrôles préalables et plan, sur des dépôts git temporaires (un « origin » nu, un checkout
 * de production, un clone de développement qui publie). Aucun conteneur : `--plan` et les contrôles s'arrêtent avant
 * Docker. Le déploiement complet et le retour arrière se vérifient sur un environnement local qui imite la production
 * (docs/projet/environnements.md, « Déployer »).
 */
final class DeployerTest extends TestCase
{
    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/deployer-'.bin2hex(random_bytes(4));
        mkdir($this->racine, 0o777, true);
        $this->git($this->racine, 'init -q --bare -b main origine.git');
        $this->git($this->racine, 'clone -q origine.git dev');
        $dev = $this->racine.'/dev';
        mkdir($dev.'/bin');
        copy(\dirname(__DIR__, 3).'/bin/deployer', $dev.'/bin/deployer');
        chmod($dev.'/bin/deployer', 0o755);
        $this->ecrire('Dockerfile', "FROM scratch\n");
        $this->ecrire('Caddyfile', "{\n}\n");
        $this->ecrire('README.md', "Essai\n");
        $this->ecrire('migrations/Version1.php', "<?php\n");
        $this->ecrire('public/interactifs/abc/navinum.json', "{\"version\": \"1.0.0\"}\n");
        $this->ecrire('public/interactifs/def/navinum.json', "{\"version\": \"1.0.0\"}\n");
        $this->ecrire('data/jeux/demo/jeu.yaml', "nom: demo\n");
        $this->publier('Départ');
        $this->git($this->racine, 'clone -q -b main origine.git prod');
        $this->reglages("NAVINUM_DOMAINE=site.test\nINTERACTIFS_DOMAINE=interactif.site.test\nCORS_ALLOW_ORIGIN='^https://(interactif\\.)?site\\.test$'\n");
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    public function testLePlanListeCeQueLeDeploiementFera(): void
    {
        $this->ecrire('Dockerfile', "FROM scratch\n# nouvelle couche\n");
        $this->ecrire('migrations/Version2.php', "<?php\n");
        $this->ecrire('migrations/Version1.php', "<?php // modifiée, pas nouvelle\n");
        $this->ecrire('public/interactifs/abc/navinum.json', "{\"version\": \"1.1.0\"}\n");
        $this->ecrire('data/jeux/demo/jeu.yaml', "nom: demo 2\n");
        $this->publier('Changements');
        $avant = $this->tete('prod');

        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Image : le Dockerfile change → images actuelles étiquetées avant-', $sortie);
        $this->assertStringContainsString('Conteneurs : recréés', $sortie);
        $this->assertStringContainsString("Migrations nouvelles (1) :\n    migrations/Version2.php", $sortie);
        $this->assertStringNotContainsString('Version1.php', $sortie);
        $this->assertStringContainsString("Manifestes à importer (1) :\n    public/interactifs/abc/navinum.json", $sortie);
        $this->assertStringNotContainsString('interactifs/def', $sortie);
        $this->assertStringContainsString('Jeux de données modifiés (non chargés sans --jeu <nom>) : demo', $sortie);
        $this->assertStringContainsString("(--plan : rien n'a été fait)", $sortie);
        // Rien n'a bougé : ni le code en place, ni dossier de sauvegarde
        $this->assertSame($avant, $this->tete('prod'));
        $this->assertDirectoryDoesNotExist($this->racine.'/sauvegardes');
    }

    public function testSansChangementDeConfigurationLesConteneursSontGardes(): void
    {
        $this->ecrire('README.md', "Essai modifié\n");
        $this->publier('Texte');

        [$code, $sortie] = $this->lancer('--plan', '--jeu', 'demo');

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Image : inchangée', $sortie);
        $this->assertStringContainsString('Conteneurs : gardés', $sortie);
        $this->assertStringContainsString('Migrations : aucune nouvelle', $sortie);
        $this->assertStringContainsString('Manifestes : aucun modifié', $sortie);
        $this->assertStringContainsString('Jeux de données à charger (--jeu) : demo', $sortie);
    }

    public function testLeCaddyfileRecreeLesConteneursSansReconstruireLImage(): void
    {
        $this->ecrire('Caddyfile', "{\n\tdebug\n}\n");
        $this->publier('Caddyfile');

        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Image : inchangée', $sortie);
        $this->assertStringContainsString('Conteneurs : recréés', $sortie);
    }

    /**
     * Plus de 40 commits à déployer (#395) : la liste du plan s'arrête à 40 et annonce les autres. Avant le correctif,
     * `git log | head -40` sous `pipefail` faisait échouer le plan (code 141, SIGPIPE) dès qu'un serveur avait pris du
     * retard.
     */
    public function testPlusDeQuaranteCommitsLePlanResteLisible(): void
    {
        // Assez de commits pour dépasser le tampon du tube : git log est encore en train d'écrire quand head ferme
        for ($i = 1; $i <= 300; ++$i) {
            $this->ecrire('README.md', "Essai $i\n");
            $this->git($this->racine.'/dev', 'commit -q -am '.escapeshellarg("Changement $i : ".str_repeat('texte assez long pour remplir le tube ', 8)));
        }
        $this->git($this->racine.'/dev', 'push -q origin main');

        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('(300 commit(s))', $sortie);
        $this->assertSame(40, substr_count($sortie, '    - '), 'les 40 derniers commits listés');
        $this->assertStringContainsString('Changement 300 :', $sortie);
        $this->assertStringNotContainsString('Changement 260 :', $sortie);
        $this->assertStringContainsString('… et 260 autres', $sortie);
        $this->assertStringContainsString("(--plan : rien n'a été fait)", $sortie);
    }

    public function testDejaAJour(): void
    {
        [$code, $sortie] = $this->lancer();

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Déjà à jour', $sortie);
        // Un déploiement sans rien à faire ne laisse pas de dossier de sauvegarde vide
        $this->assertSame([], glob($this->racine.'/sauvegardes/*') ?: []);
    }

    public function testUnFichierSuiviModifieSurLeServeurArreteTout(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');
        file_put_contents($this->racine.'/prod/Caddyfile', "modifié à la main\n");

        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('ÉCHEC à l\'étape « Contrôles préalables » : fichiers suivis modifiés', $sortie);
        $this->assertStringContainsString('Caddyfile', $sortie);
        $this->assertStringNotContainsString('=== Plan', $sortie);
    }

    public function testUnHistoriqueDivergentArreteTout(): void
    {
        $this->ecrire('README.md', "Publié\n");
        $this->publier('Publié');
        $this->git($this->racine.'/prod', 'commit -q --allow-empty -m Local');

        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('n\'est pas une avance rapide', $sortie);
    }

    /**
     * Retour de relecture (#371) : « compose run » recopie les labels du service `app`, dont ceux de Traefik. Le
     * conteneur ponctuel des commandes de mise à jour (composer, migrations, cache) ne sert pas le site : sans
     * `traefik.enable=false`, Traefik l'ajouterait au répartiteur et une partie des requêtes recevrait une 502.
     */
    public function testLeConteneurPonctuelEstTenuHorsDeTraefik(): void
    {
        $script = (string) file_get_contents(\dirname(__DIR__, 3).'/bin/deployer');

        $this->assertSame(1, preg_match('/^outil\(\) \{ (.*) \}$/m', $script, $definition), 'fonction outil() introuvable');
        $this->assertStringContainsString('compose run ', $definition[1]);
        $this->assertMatchesRegularExpression('/--label traefik\.enable=false\b.* app "\$@"/', $definition[1]);
        // Toutes les commandes de mise à jour passent par outil() : aucun autre « compose run » dans le script
        $this->assertSame(1, preg_match_all('/^[^#\n]*\bcompose run /m', $script));
    }

    /**
     * #419 : les domaines ne sont plus dans le dépôt. Sans les réglages du serveur dans .env.prod.local (ou laissés à
     * l'exemple), le déploiement s'arrête aux contrôles préalables, avant toute modification.
     */
    public function testLesReglagesDuServeurSontExigesAvantToutChangement(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');
        $avant = $this->tete('prod');

        $this->reglages("NAVINUM_DOMAINE=site.test\nCORS_ALLOW_ORIGIN='^https://(interactif\\.)?navinum\\.example$'\n");
        [$code, $sortie] = $this->lancer();

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('ÉCHEC à l\'étape « Contrôles préalables » : réglages absents ou laissés à l\'exemple dans .env.prod.local : INTERACTIFS_DOMAINE CORS_ALLOW_ORIGIN', $sortie);
        $this->assertStringNotContainsString('NAVINUM_DOMAINE CORS', $sortie);
        $this->assertSame($avant, $this->tete('prod'), 'code en place inchangé');

        unlink($this->racine.'/prod/.env.prod.local');
        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('.env.prod.local absent', $sortie);
        $this->assertStringNotContainsString('=== Plan', $sortie);
    }

    public function testLesReglagesDuServeurPresentsSontAnnonces(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');
        $this->reglages("export NAVINUM_DOMAINE=\"site.test\"\nINTERACTIFS_DOMAINE=interactif.site.test\nCORS_ALLOW_ORIGIN='^https://(interactif\\.)?site\\.test$'\n");

        [$code, $sortie] = $this->lancer('--plan');

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('OK   réglages du serveur présents dans .env.prod.local', $sortie);
    }

    public function testUnJeuDeDonneesInconnuEstRefuseAvantToutChangement(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');

        [$code, $sortie] = $this->lancer('--plan', '--jeu', 'inconnu');

        $this->assertSame(1, $code, $sortie);
        $this->assertStringContainsString('jeu de données inconnu : inconnu', $sortie);
    }

    public function testOptionsRefusees(): void
    {
        [$code, $sortie] = $this->lancer('--inconnue');
        $this->assertSame(1, $code);
        $this->assertStringContainsString('option inconnue : --inconnue', $sortie);

        [$code, $sortie] = $this->lancer('--avec-base');
        $this->assertSame(1, $code);
        $this->assertStringContainsString('--avec-base ne s\'emploie qu\'avec --retour', $sortie);

        [$code, $sortie] = $this->lancer('--retour', $this->racine.'/nulle-part');
        $this->assertSame(1, $code);
        $this->assertStringContainsString("n'est pas une sauvegarde de bin/deployer", $sortie);
    }

    public function testAideSansRienFaire(): void
    {
        [$code, $sortie] = $this->lancer('--aide');

        $this->assertSame(0, $code);
        $this->assertStringContainsString('bin/deployer --retour <dossier> --avec-base', $sortie);
        $this->assertStringNotContainsString('===', $sortie);
    }

    /** Dépôt public : aucune adresse, aucun hôte, aucun secret dans le script. */
    public function testAucuneAdresseNiHoteDansLeScript(): void
    {
        $script = (string) file_get_contents(\dirname(__DIR__, 3).'/bin/deployer');

        $this->assertDoesNotMatchRegularExpression('/\b\d{1,3}(\.\d{1,3}){3}\b/', $script, 'adresse IP');
        $this->assertDoesNotMatchRegularExpression('#https?://#', $script, 'URL');
        $this->assertDoesNotMatchRegularExpression('/\b[a-z0-9-]+\.(online|com|fr|org|net|io)\b/i', $script, 'nom d\'hôte');
        $this->assertStringContainsString('set -Eeuo pipefail', $script);
    }

    /** .env.prod.local du checkout de production (non suivi). */
    private function reglages(string $contenu): void
    {
        file_put_contents($this->racine.'/prod/.env.prod.local', $contenu);
    }

    private function ecrire(string $chemin, string $contenu): void
    {
        $fichier = $this->racine.'/dev/'.$chemin;
        if (!is_dir(\dirname($fichier))) {
            mkdir(\dirname($fichier), 0o777, true);
        }
        file_put_contents($fichier, $contenu);
    }

    private function publier(string $message): void
    {
        $this->git($this->racine.'/dev', 'add -A');
        $this->git($this->racine.'/dev', 'commit -q -m '.escapeshellarg($message));
        $this->git($this->racine.'/dev', 'push -q origin HEAD:main');
    }

    private function tete(string $depot): string
    {
        return trim((string) shell_exec('git -C '.escapeshellarg($this->racine.'/'.$depot).' rev-parse HEAD'));
    }

    private function git(string $dossier, string $arguments): void
    {
        exec('git -C '.escapeshellarg($dossier).' -c user.name=Essai -c user.email=essai@exemple.invalid '.$arguments.' 2>&1', $sortie, $code);
        $this->assertSame(0, $code, implode("\n", $sortie));
    }

    /** @return array{int, string} */
    private function lancer(string ...$options): array
    {
        $env = 'NAVINUM_SAUVEGARDES='.escapeshellarg($this->racine.'/sauvegardes').' NAVINUM_COMPOSE=false PATH=/usr/local/bin:/usr/bin:/bin ';
        exec($env.escapeshellarg($this->racine.'/prod/bin/deployer').' '.implode(' ', array_map('escapeshellarg', $options)).' 2>&1', $lignes, $code);

        return [$code, implode("\n", $lignes)];
    }
}
