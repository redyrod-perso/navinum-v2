<?php

namespace App\Tests\Functional;

use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\Request;

/** Hôtes acceptés par l'application (#474) : ceux de la configuration répondent, tout autre hôte reçoit 400. */
class HotesAcceptesTest extends WebTestCase
{
    protected function tearDown(): void
    {
        parent::tearDown();
        Request::setTrustedHosts([]); // réglage statique : ne pas le laisser aux autres tests
    }

    public function testHotesDeLaConfiguration(): void
    {
        $client = static::createClient();
        foreach (['localhost', 'app', '127.0.0.1'] as $hote) {
            $client->request('GET', '/api/horloge', server: ['HTTP_HOST' => $hote]);
            $this->assertResponseIsSuccessful($hote);
        }
        // Hôte de NAVINUM_URL, ajouté d'office
        $site = (string) parse_url((string) $_SERVER['NAVINUM_URL'], \PHP_URL_HOST);
        $client->request('GET', '/api/horloge', server: ['HTTP_HOST' => $site]);
        $this->assertResponseIsSuccessful($site);
    }

    public function testAutreHoteRefuse(): void
    {
        $client = static::createClient();
        foreach (['autre.exemple', 'localhost.autre.exemple', 'xlocalhost'] as $hote) {
            $client->request('GET', '/api/horloge', server: ['HTTP_HOST' => $hote]);
            $this->assertResponseStatusCodeSame(400, $hote);
        }
    }

    public function testEnTeteTransmisParLeProxyAussiControle(): void
    {
        $client = static::createClient();
        $client->request('GET', '/api/horloge', server: ['HTTP_HOST' => 'localhost', 'HTTP_X_FORWARDED_HOST' => 'autre.exemple', 'REMOTE_ADDR' => '172.18.0.2']);
        $this->assertResponseStatusCodeSame(400);
    }
}
