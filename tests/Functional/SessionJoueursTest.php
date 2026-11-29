<?php

namespace App\Tests\Functional;

use App\Tests\Traits\JoueursTrait;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #58 : le joueur d'une partie est identifié par son jeton visiteur ; son nom n'est qu'un libellé, unique dans le
 * groupe. L'état d'une partie n'est lu que par ses joueurs.
 */
class SessionJoueursTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $groupe;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->groupe = 'Groupe '.bin2hex(random_bytes(4));
    }

    /** Appel au nom du visiteur `$visiteur` (null : sans jeton). */
    private function appel(string $methode, string $chemin, ?string $visiteur, array $data = []): array
    {
        $url = '/api/session/'.rawurlencode($this->groupe).$chemin;
        $this->client->jsonRequest($methode, $url, $data, $this->enTetesJoueur($this->client, $visiteur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode($this->client->getResponse()->getContent(), true)];
    }

    private function creer(string $visiteur, string $nom): array
    {
        $this->client->jsonRequest('POST', '/api/session/create', ['playerName' => $nom, 'sessionId' => $this->groupe], $this->enTetesJoueur($this->client, $visiteur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode($this->client->getResponse()->getContent(), true)];
    }

    public function testSansJetonVisiteurOnNeJouePas(): void
    {
        $this->client->jsonRequest('POST', '/api/session/create', ['playerName' => 'Léa', 'sessionId' => $this->groupe]);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame('NON_IDENTIFIE', json_decode($this->client->getResponse()->getContent(), true)['code']);

        $this->creer('v1', 'Léa');
        foreach ([['POST', '/join', ['playerName' => 'Tom']], ['GET', '', []], ['POST', '/leave', []], ['POST', '/score', ['score' => 1]], ['POST', '/start', ['variante' => 'histoire']], ['POST', '/fin', []]] as [$methode, $chemin, $data]) {
            $res = $this->appel($methode, $chemin, null, $data);
            $this->assertSame([401, 'NON_IDENTIFIE'], [$res['status'], $res['body']['code']], $methode.' '.$chemin);
        }
    }

    public function testDeuxVisiteursNePeuventPasPorterLeMemeNom(): void
    {
        $this->creer('v1', 'Léa');
        $res = $this->appel('POST', '/join', 'v2', ['playerName' => 'léa ']);
        $this->assertSame([409, 'NOM_DEJA_PRIS'], [$res['status'], $res['body']['code']], 'casse et espaces ignorés');
        $this->assertSame(409, $this->creer('v2', 'Léa')['status']);

        $this->assertSame(200, $this->appel('POST', '/join', 'v2', ['playerName' => 'Léa B.'])['status']);
        $session = $this->appel('GET', '', 'v1')['body']['session'];
        $this->assertSame(['Léa', 'Léa B.'], array_column($session['players'], 'name'));
    }

    public function testLeMemeVisiteurRevientSansDoublon(): void
    {
        $this->creer('v1', 'Léa');
        $this->appel('POST', '/join', 'v2', ['playerName' => 'Tom']);
        $res = $this->appel('POST', '/join', 'v1', ['playerName' => 'Léa M.']);
        $this->assertSame(200, $res['status']);
        $this->assertSame(['Léa M.', 'Tom'], array_column($res['body']['session']['players'], 'name'), 'même joueur, libellé mis à jour');
        $this->assertSame('Léa M.', $res['body']['session']['leader']);
    }

    public function testLeNomEnvoyeNeDesignePasLeJoueur(): void
    {
        $this->creer('v1', 'Léa');
        $this->appel('POST', '/join', 'v2', ['playerName' => 'Tom']);

        // Tom envoie le nom de Léa : c'est toujours Tom qui agit
        $this->assertSame('NON_LEADER', $this->appel('POST', '/start', 'v2', ['playerName' => 'Léa', 'variante' => 'histoire'])['body']['code']);
        $this->assertSame(200, $this->appel('POST', '/start', 'v1', ['variante' => 'histoire'])['status']);
        $this->appel('POST', '/score', 'v2', ['playerName' => 'Léa', 'score' => 1]);
        $session = $this->appel('GET', '', 'v1')['body']['session'];
        $this->assertSame(['Léa' => 0, 'Tom' => 1], array_column($session['players'], 'score', 'name'));

        $this->appel('POST', '/leave', 'v2', ['playerName' => 'Léa']);
        $this->assertSame(['Léa'], array_column($this->appel('GET', '', 'v1')['body']['session']['players'], 'name'), 'Tom est parti, pas Léa');
    }

    public function testLEtatEstReserveAuxJoueursEtSansIdentifiantDeVisiteur(): void
    {
        $this->creer('v1', 'Léa');
        $res = $this->appel('GET', '', 'v3');
        $this->assertSame([403, 'NON_AUTORISE'], [$res['status'], $res['body']['code']]);
        $this->assertSame(403, $this->appel('POST', '/fin', 'v3')['status']);
        $this->assertSame(403, $this->appel('POST', '/leave', 'v3')['status']);

        $joueur = $this->appel('GET', '', 'v1')['body']['session']['players'][0];
        $this->assertArrayNotHasKey('visiteur', $joueur);
        $this->assertStringNotContainsString('visiteur', (string) json_encode($this->creer('v1', 'Léa')['body']['session']));
    }
}
