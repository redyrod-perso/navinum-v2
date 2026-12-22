<?php

namespace App\Tests\Functional;

use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\RateLimiter\RateLimiterFactory;

/** Limites contre les abus : connexion à l'admin, création d'invités, taille des requêtes et en-têtes du site. */
final class DurcissementSiteTest extends WebTestCase
{
    public function testConnexionALAdminLimiteeApresCinqEchecs(): void
    {
        $client = static::createClient();
        $email = 'inconnu-'.bin2hex(random_bytes(4)).'@test.local';
        for ($i = 0; $i < 6; ++$i) {
            $crawler = $client->request('GET', '/login');
            // Saisie quelconque, tirée au hasard (aucune valeur fixe dans le dépôt)
            $client->submit($crawler->filter('form')->form(['_username' => $email, '_password' => bin2hex(random_bytes(8))]));
            $client->followRedirect();
        }

        $this->assertSelectorTextContains('.alert-danger', 'Too many failed login attempts');
    }

    public function testCreationDInvitesLimitee(): void
    {
        $client = static::createClient();
        $client->disableReboot(); // même conteneur (et même stockage du limiteur) pour toutes les requêtes
        $client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Invité']);
        $this->assertResponseStatusCodeSame(201);

        // Épuise le limiteur de cette adresse IP (sa valeur de test est très large), puis rétablit l'état initial
        /** @var RateLimiterFactory $limiteur */
        $limiteur = static::getContainer()->get('limiter.invite_visiteur');
        $limite = $limiteur->create('127.0.0.1');
        try {
            foreach ([1000, 1] as $paquet) {
                while ($limite->consume($paquet)->isAccepted()) {
                }
            }
            $client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Invité']);
            $this->assertResponseStatusCodeSame(429);
            $this->assertSame('TROP_DE_TENTATIVES', json_decode($client->getResponse()->getContent(), true)['code']);
        } finally {
            $limite->reset();
        }
    }

    public function testCaddyfileEnTetesDuSiteEtTailleDesRequetesDeLApi(): void
    {
        $caddyfile = (string) file_get_contents(\dirname(__DIR__, 2).'/Caddyfile');
        // Bloc du site principal (après le bloc du sous-domaine des interactifs)
        $site = substr($caddyfile, (int) strpos($caddyfile, '# Site principal'));

        foreach (['X-Content-Type-Options "nosniff"', 'Referrer-Policy "strict-origin-when-cross-origin"'] as $entete) {
            $this->assertStringContainsString($entete, $site);
        }
        // Jamais encadré par un autre site, sauf le profil ouvert depuis un jeu (#542), qui pose son frame-ancestors
        $this->assertMatchesRegularExpression('#@encadrementInterdit not path /profil/jeu\s+header @encadrementInterdit X-Frame-Options "SAMEORIGIN"#', $site);
        $this->assertSame(1, substr_count($site, 'X-Frame-Options'), 'une seule règle d\'encadrement');
        $this->assertMatchesRegularExpression('/request_body @api \{\s*max_size 1MB\s*\}/', $site);
    }

    /**
     * CSP du sous-domaine des interactifs (#232) : les moteurs de jeu (Phaser, PixiJS) tournent sans eval, sans
     * WebAssembly et sans worker. L'ouvrir se décide dans une PR relue, avec un jeu d'essai (voir le kit du développeur).
     */
    public function testCaddyfileCspDuSousDomaineDesInteractifs(): void
    {
        $caddyfile = (string) file_get_contents(\dirname(__DIR__, 2).'/Caddyfile');
        $debut = (int) strpos($caddyfile, 'handle @hoteInteractifs');
        $bloc = substr($caddyfile, $debut, (int) strpos($caddyfile, '# Site principal') - $debut);
        $this->assertSame(1, preg_match('/Content-Security-Policy "([^"]+)"/', $bloc, $csp));

        $directives = [];
        foreach (explode(';', $csp[1]) as $directive) {
            $mots = preg_split('/\s+/', trim($directive)) ?: [];
            $directives[array_shift($mots)] = $mots;
        }

        $this->assertSame(["'self'"], $directives['default-src']);
        $this->assertSame(["'self'", "'unsafe-inline'"], $directives['script-src']);
        $this->assertSame(["'none'"], $directives['object-src']);
        // Popin du profil (#542) : seul le site principal, dont seule la page /profil/jeu se laisse encadrer
        $this->assertSame(["'self'", '{$NAVINUM_URL:http://localhost:8002}'], $directives['frame-src']);
        foreach (['worker-src', 'child-src', 'script-src-elem'] as $directive) {
            $this->assertArrayNotHasKey($directive, $directives);
        }
        foreach (["'unsafe-eval'", "'wasm-unsafe-eval'"] as $source) {
            $this->assertStringNotContainsString($source, $csp[1]);
        }
    }

    /**
     * Médiathèque lisible par le seul sous-domaine des interactifs (#232) : un moteur de jeu charge les médias de sa
     * configuration par XHR ou fetch pour WebGL. Sans cookie : jamais d'Allow-Credentials ni d'origine « * ».
     */
    public function testCaddyfileMediasLisiblesParLesInteractifsSeulement(): void
    {
        $caddyfile = (string) file_get_contents(\dirname(__DIR__, 2).'/Caddyfile');
        $this->assertSame(1, preg_match('/header @medias \{(.*?)\n\t\t\}/s', $caddyfile, $medias));

        $this->assertStringContainsString('Access-Control-Allow-Origin "{$INTERACTIFS_URL:http://interactif.localhost}"', $medias[1]);
        $this->assertSame(2, substr_count($caddyfile, 'Access-Control-Allow-Origin'), 'médiathèque et ressources lourdes seulement');
        $this->assertStringNotContainsString('Access-Control-Allow-Credentials', $caddyfile);
    }

    /**
     * Ressources lourdes des interactifs (#485) : servies sur le seul sous-domaine des interactifs (404 sur le site),
     * cache d'un an, CORS limité aux interactifs ; leur hôte (RESSOURCES_URL) ouvert dans la CSP du sous-domaine
     * (connect-src, img-src, media-src) et donné à la librairie par /config.js.
     */
    public function testCaddyfileRessourcesLourdes(): void
    {
        $caddyfile = (string) file_get_contents(\dirname(__DIR__, 2).'/Caddyfile');
        $this->assertSame(1, preg_match('/header @ressources \{(.*?)\n\t\t\}/s', $caddyfile, $ressources));
        $this->assertStringContainsString('Access-Control-Allow-Origin "{$INTERACTIFS_URL:http://interactif.localhost}"', $ressources[1]);
        $this->assertStringContainsString('Cache-Control "public, max-age=31536000, immutable"', $ressources[1]);
        $this->assertStringContainsString('respond /ressources/* 404', $caddyfile);

        $this->assertSame(1, preg_match('/Content-Security-Policy "(default-src [^"]+)"/', $caddyfile, $csp));
        $hote = '{$RESSOURCES_URL:http://interactif.localhost/ressources}/';
        foreach (explode('; ', $csp[1]) as $directive) {
            $nom = strtok($directive, ' ');
            $this->assertSame(\in_array($nom, ['connect-src', 'img-src', 'media-src'], true), str_contains($directive, $hote), $nom);
        }
        $this->assertStringContainsString('RESSOURCES_URL: "{$RESSOURCES_URL:http://interactif.localhost/ressources}"', $caddyfile);
    }

    /**
     * Compression (#385) : les modèles 3D glTF des interactifs sont compressés en plus des types par défaut de Caddy, une
     * ligne « header Content-Type » par type (écrits sur une seule ligne, plus rien n'était compressé, HTML compris) ;
     * les images, déjà compressées, restent hors de la liste.
     */
    public function testCaddyfileCompresseLesModeles3DEtLesTextesPasLesImages(): void
    {
        $caddyfile = (string) file_get_contents(\dirname(__DIR__, 2).'/Caddyfile');
        $this->assertSame(1, preg_match('/\n\tencode zstd br gzip \{\n\t\t(?:#[^\n]*\n\t\t)?match \{\n(.*?)\n\t\t\}\n\t\}/s', $caddyfile, $encode));
        $lignes = array_map('trim', explode("\n", $encode[1]));
        foreach ($lignes as $ligne) {
            $this->assertMatchesRegularExpression('#^header Content-Type [a-z0-9.+/*-]+$#', $ligne, 'un seul type par ligne');
        }
        $types = array_map(static fn (string $ligne): string => substr($ligne, \strlen('header Content-Type ')), $lignes);
        foreach (['model/gltf-binary*', 'model/gltf+json*', 'text/*', 'application/javascript*', 'application/json*', 'image/svg+xml*'] as $type) {
            $this->assertContains($type, $types);
        }
        foreach ($types as $type) {
            $this->assertDoesNotMatchRegularExpression('#^(image/(png|jpe?g|webp|gif|avif)|audio/|video/)#', $type);
        }
        $this->assertSame(1, substr_count($caddyfile, 'encode '), 'une seule directive encode');
    }
}
