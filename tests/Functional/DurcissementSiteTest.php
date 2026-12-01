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

        foreach (['X-Frame-Options "SAMEORIGIN"', 'X-Content-Type-Options "nosniff"', 'Referrer-Policy "strict-origin-when-cross-origin"'] as $entete) {
            $this->assertStringContainsString($entete, $site);
        }
        $this->assertMatchesRegularExpression('/request_body @api \{\s*max_size 1MB\s*\}/', $site);
    }
}
