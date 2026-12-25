<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * `bin/deployer` (#371) : contrôles préalables et plan, sur des dépôts git temporaires (un « origin » nu, un checkout
 * de production, un clone de développement qui publie). Aucun conteneur : `--plan` et les contrôles s'arrêtent avant
 * Docker ; l'ordre des étapes, l'arrêt du worker (#632) et le retour arrière passent par de fausses commandes `docker`
 * et Compose, qui notent leurs appels. Le déploiement réel se vérifie sur un environnement local qui imite la
 * production (docs/projet/environnements.md, « Déployer »).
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
        $this->assertStringContainsString('Worker : arrêté avant la mise à jour du code, relancé après les migrations et cache:clear', $sortie);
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

    /**
     * #632 : entre la mise à jour du code et `cache:clear`, le worker démarrait avec le nouveau code et l'ancien cache
     * compilé (plantage en boucle), ou pouvait traiter une tâche avant les migrations.
     */
    public function testLeWorkerEstArretePendantTouteLaMiseAJour(): void
    {
        $this->ecrire('Caddyfile', "{\n\tdebug\n}\n");
        $this->publier('Configuration');
        $avant = $this->tete('prod');
        $apres = $this->tete('dev');

        [$code, $sortie] = $this->lancerAvecFauxDocker();

        $this->assertSame(0, $code, $sortie);
        $this->assertSame([
            $avant.' docker stop id-worker',
            $apres.' compose up -d app',
            $apres.' composer install',
            $apres.' doctrine:migrations:migrate',
            $apres.' asset-map:compile',
            $apres.' cache:clear',
            $apres.' docker restart id-app',
            $apres.' compose up -d --no-deps --no-build worker',
        ], $this->appels(), $sortie);
        $this->assertMatchesRegularExpression('/Worker relancé, arrêté pendant \d+ s/', $sortie);
        $this->assertMatchesRegularExpression('/  - worker arrêté pendant \d+ s, puis relancé/', $sortie);
        $this->assertStringNotContainsString('LE WORKER EST ARRÊTÉ', $sortie);
        $this->assertTrue($this->workerEnMarche());
    }

    public function testSansChangementDeConfigurationLeMemeWorkerRepart(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');

        [$code, $sortie] = $this->lancerAvecFauxDocker();

        $this->assertSame(0, $code, $sortie);
        $apres = $this->tete('dev');
        $this->assertSame([$apres.' docker restart id-app', $apres.' docker start id-worker'], \array_slice($this->appels(), -2));
        $this->assertStringNotContainsString('compose up', implode("\n", $this->appels()));
    }

    /** L'image du worker est étiquetée alors qu'il est déjà arrêté : `compose ps -q` ne le montre plus. */
    public function testLImageDuWorkerArreteEstGardeePourLeRetour(): void
    {
        $this->ecrire('Dockerfile', "FROM scratch\n# nouvelle couche\n");
        $this->publier('Image');
        $avant = $this->tete('prod');

        [$code, $sortie] = $this->lancerAvecFauxDocker();

        $this->assertSame(0, $code, $sortie);
        $this->assertSame(
            "app image-app:latest image-app:avant-{$this->court($avant)}\nworker image-worker:latest image-worker:avant-{$this->court($avant)}\n",
            file_get_contents($this->sauvegarde().'/images'),
        );

        // Retour arrière : même règle, images d'avant remises, conteneurs recréés
        $apres = $this->tete('prod');
        unlink($this->racine.'/appels');
        [$code, $sortie] = $this->lancerAvecFauxDocker('', '--retour', $this->sauvegarde());

        $this->assertSame(0, $code, $sortie);
        $this->assertSame([
            $apres.' docker stop id-worker',
            $avant.' compose up -d --no-build --force-recreate app',
            $avant.' composer install',
            $avant.' asset-map:compile',
            $avant.' cache:clear',
            $avant.' docker restart id-app',
            $avant.' compose up -d --no-deps --no-build --force-recreate worker',
        ], $this->appels(), $sortie);
        $this->assertMatchesRegularExpression('/Worker relancé, arrêté pendant \d+ s/', $sortie);
        $this->assertTrue($this->workerEnMarche());
    }

    /**
     * Mise à jour restée en route : relancer le worker le ferait planter ou travailler sur une base pas à jour. Il reste
     * arrêté, le script le dit ; le retour arrière le relance.
     */
    #[DataProvider('arretsEnRoute')]
    public function testMiseAJourEnRouteLeWorkerResteArreteEtLeScriptLeDit(string $panne): void
    {
        $this->ecrire('migrations/Version2.php', "<?php\n");
        $this->publier('Migration');

        [$code, $sortie] = $this->lancerAvecFauxDocker($panne);

        $this->assertNotSame(0, $code, $sortie);
        $this->assertFalse($this->workerEnMarche(), $sortie);
        $dossier = $this->sauvegarde();
        foreach ([$sortie, (string) file_get_contents($dossier.'/deploiement.log')] as $texte) {
            $this->assertStringContainsString('ATTENTION : LE WORKER EST ARRÊTÉ', $texte);
            $this->assertStringContainsString('bin/deployer --retour '.$dossier, $texte);
            $this->assertStringContainsString('puis : docker start id-worker', $texte);
        }

        // Un retour qui échoue avant d'avoir rien changé ne relance pas non plus ce worker
        file_put_contents($this->racine.'/prod/migrations/Version2.php', "<?php // modifié\n");
        $this->git($this->racine.'/prod', 'update-index --assume-unchanged migrations/Version2.php');
        [$code, $sortie] = $this->lancerAvecFauxDocker('', '--retour', $dossier);
        $this->assertNotSame(0, $code, $sortie);
        $this->assertFalse($this->workerEnMarche(), $sortie);
        $this->git($this->racine.'/prod', 'update-index --no-assume-unchanged migrations/Version2.php');
        $this->git($this->racine.'/prod', 'checkout -q -- migrations/Version2.php');

        [$code, $sortie] = $this->lancerAvecFauxDocker('', '--retour', $dossier);
        $this->assertSame(0, $code, $sortie);
        $this->assertTrue($this->workerEnMarche(), $sortie);
    }

    /** @return iterable<string, array{string}> */
    public static function arretsEnRoute(): iterable
    {
        yield 'migration en erreur' => ['doctrine:migrations:migrate=exit 1'];
        yield 'connexion SSH coupée' => ['doctrine:migrations:migrate=kill -HUP $PPID'];
        yield 'interruption au clavier' => ['cache:clear=kill -INT $PPID; kill -INT $$'];
    }

    /**
     * Coupure juste après l'arrivée du nouveau code, avant que le script reprenne la main : le worker ne doit pas être
     * relancé avec l'ancien cache.
     */
    public function testCoupurePendantLaMiseAJourDuCodeLeWorkerResteArrete(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');
        $crochets = $this->racine.'/prod/.git/hooks';
        if (!is_dir($crochets)) {
            mkdir($crochets);
        }
        // git lance ce crochet une fois le code en place ; son parent est git, dont le parent est le script
        file_put_contents($crochets.'/post-merge', "#!/bin/sh\nkill -HUP \"\$(ps -o ppid= -p \"\$PPID\" | tr -d ' ')\"\n");
        chmod($crochets.'/post-merge', 0o755);

        [$code, $sortie] = $this->lancerAvecFauxDocker();

        $this->assertNotSame(0, $code, $sortie);
        $this->assertSame($this->tete('dev'), $this->tete('prod'), 'nouveau code en place');
        $this->assertStringContainsString('ATTENTION : LE WORKER EST ARRÊTÉ', $sortie);
        $this->assertFalse($this->workerEnMarche(), $sortie);
    }

    /** Le retour arrière doit marcher même si c'est la nouvelle configuration de Compose qui est cassée. */
    public function testLeRetourMarcheQuandComposeNeRepondPlusAvecLeNouveauCode(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');
        [$code, $sortie] = $this->lancerAvecFauxDocker();
        $this->assertSame(0, $code, $sortie);
        $apres = $this->tete('prod');
        unlink($this->racine.'/appels');
        file_put_contents($this->racine.'/compose-casse', $apres);

        [$code, $sortie] = $this->lancerAvecFauxDocker('', '--retour', $this->sauvegarde());

        $this->assertSame(0, $code, $sortie);
        $this->assertStringContainsString('Compose ne répond pas avec le code actuel', $sortie);
        $avant = $this->tete('prod');
        $this->assertNotSame($apres, $avant);
        $this->assertSame([$avant.' docker stop id-worker', $avant.' compose up -d --no-build app'], \array_slice($this->appels(), 0, 2));
        $this->assertTrue($this->workerEnMarche());
    }

    public function testEchecAvantDeChangerLeCodeLeWorkerRepart(): void
    {
        $this->ecrire('nouveau.txt', "Publié\n");
        $this->publier('Nouveau fichier');
        $avant = $this->tete('prod');
        // Fichier non suivi du même nom sur le serveur : git refuse la mise à jour
        file_put_contents($this->racine.'/prod/nouveau.txt', "Local\n");

        [$code, $sortie] = $this->lancerAvecFauxDocker();

        $this->assertNotSame(0, $code, $sortie);
        $this->assertStringContainsString("ÉCHEC à l'étape « Mise à jour du code »", $sortie);
        $this->assertSame([$avant.' docker stop id-worker', $avant.' docker start id-worker'], $this->appels(), $sortie);
        $this->assertStringContainsString('Worker relancé malgré cet arrêt du script', $sortie);
        $this->assertTrue($this->workerEnMarche());
    }

    public function testEchecUneFoisLaMiseAJourFinieLeWorkerRepart(): void
    {
        $this->ecrire('README.md', "Modifié\n");
        $this->publier('Texte');

        [$code, $sortie] = $this->lancerAvecFauxDocker('docker restart=exit 1');

        $this->assertNotSame(0, $code, $sortie);
        $this->assertStringContainsString('Worker relancé malgré cet arrêt du script', $sortie);
        $this->assertTrue($this->workerEnMarche());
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

    private function court(string $commit): string
    {
        return trim((string) shell_exec('git -C '.escapeshellarg($this->racine.'/prod').' rev-parse --short '.escapeshellarg($commit)));
    }

    /** Dossier de la seule sauvegarde faite. */
    private function sauvegarde(): string
    {
        $dossiers = glob($this->racine.'/sauvegardes/*') ?: [];
        $this->assertCount(1, $dossiers);

        return $dossiers[0];
    }

    /** @return list<string> appels qui changent quelque chose, dans l'ordre, précédés du commit alors en place */
    private function appels(): array
    {
        return file($this->racine.'/appels', \FILE_IGNORE_NEW_LINES) ?: [];
    }

    private function workerEnMarche(): bool
    {
        return !is_file($this->racine.'/worker-arrete');
    }

    /**
     * Lance le script avec de fausses commandes `docker`, `gh` et Compose (`NAVINUM_COMPOSE`), qui répondent comme des
     * conteneurs en bonne santé, retiennent si le worker tourne et notent leurs appels.
     *
     * @param string $panne « <appel>=<commande shell> » : exécutée quand cet appel arrive
     *
     * @return array{int, string}
     */
    private function lancerAvecFauxDocker(string $panne = '', string ...$options): array
    {
        $outils = $this->racine.'/outils';
        if (!is_dir($outils)) {
            mkdir($outils);
            $commun = <<<'SH'
                #!/usr/bin/env bash
                noter() {
                    printf '%s %s\n' "$(git -C "$RACINE/prod" rev-parse HEAD)" "$1" >> "$RACINE/appels"
                    if [ -n "$PANNE" ] && [[ $1 == "${PANNE%%=*}"* ]]; then eval "${PANNE#*=}"; fi
                }
                SH;
            $docker = <<<'SH'

                case "$1 $*" in
                    "stop "*) noter "docker $*"; [ "$2" != id-worker ] || touch "$RACINE/worker-arrete" ;;
                    "start "*) noter "docker $*"; [ "$2" != id-worker ] || rm -f "$RACINE/worker-arrete" ;;
                    "restart "*) noter "docker $*" ;;
                    *.Config.Image*) echo "image-${4#id-}:latest" ;;
                    *.State.Health*) echo healthy ;;
                    *.State.Running*) if [ -e "$RACINE/worker-arrete" ]; then echo 'false false'; else echo 'true false'; fi ;;
                    *pg_dump*) echo base ;;
                    *pg_restore*) cat > /dev/null ;;
                    *debug:scheduler*) echo app:rgpd:purger ;;
                    *bootEnv*) echo 'APP_SECRET oui' ;;
                    *printenv*) exit 1 ;;
                esac
                SH;
            // compose-casse : commit avec lequel Compose refuse toute commande (configuration invalide)
            $compose = <<<'SH'

                if [ -e "$RACINE/compose-casse" ] && [ "$(git -C "$RACINE/prod" rev-parse HEAD)" = "$(cat "$RACINE/compose-casse")" ]; then exit 1; fi
                case "$*" in
                    "ps -q worker") [ -e "$RACINE/worker-arrete" ] || echo id-worker ;;
                    "ps -a -q worker") echo id-worker ;;
                    "ps -q "*) echo "id-$3" ;;
                    up*worker) noter "compose $*"; rm -f "$RACINE/worker-arrete" ;;
                    up*) noter "compose $*" ;;
                    run*composer*) noter 'composer install' ;;
                    run*) for mot in "$@"; do case $mot in *:*) noter "$mot"; break ;; esac; done ;;
                esac
                SH;
            foreach (['docker' => $commun.$docker, 'compose' => $commun.$compose, 'gh' => "#!/bin/sh\necho 'completed success'\n"] as $nom => $contenu) {
                file_put_contents($outils.'/'.$nom, $contenu."\n");
                chmod($outils.'/'.$nom, 0o755);
            }
        }
        $env = 'RACINE='.escapeshellarg($this->racine).' PANNE='.escapeshellarg($panne)
            .' NAVINUM_SAUVEGARDES='.escapeshellarg($this->racine.'/sauvegardes').' NAVINUM_COMPOSE='.escapeshellarg($outils.'/compose')
            .' NAVINUM_ATTENTE=0 PATH='.escapeshellarg($outils).':/usr/local/bin:/usr/bin:/bin ';
        exec($env.escapeshellarg($this->racine.'/prod/bin/deployer').' '.implode(' ', array_map('escapeshellarg', $options)).' 2>&1', $lignes, $code);

        return [$code, implode("\n", $lignes)];
    }

    /** @return array{int, string} */
    private function lancer(string ...$options): array
    {
        $env = 'NAVINUM_SAUVEGARDES='.escapeshellarg($this->racine.'/sauvegardes').' NAVINUM_COMPOSE=false PATH=/usr/local/bin:/usr/bin:/bin ';
        exec($env.escapeshellarg($this->racine.'/prod/bin/deployer').' '.implode(' ', array_map('escapeshellarg', $options)).' 2>&1', $lignes, $code);

        return [$code, implode("\n", $lignes)];
    }
}
