<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #426 : places d'une partie déclarées par l'interactif (`x-navinum.joueurs` : min, max, seul), maximum réduit par la
 * configuration de l'étape, lancement refusé sous le minimum (`JOUEURS_INSUFFISANTS`) sauf seul si le jeu le permet.
 */
class PartiePlacesTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
    }

    private function post(string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    private function interactif(array $joueurs, array $proprietes = []): Interactif
    {
        $schema = ['type' => 'object', 'properties' => $proprietes, 'x-navinum' => ['joueurs' => $joueurs]];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = (new Interactif())->setLibelle('Places '.bin2hex(random_bytes(4)))->setVariable((string) json_encode($schema));
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    /** Partie privée créée par Alice ; renvoie [chemin de base, état]. */
    private function creer(array $source): array
    {
        $res = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'prive' => true] + $source);
        $this->assertSame(200, $res['status'], json_encode($res['body']));
        $suffixe = isset($source['interactif']) ? '?interactif='.$source['interactif'] : '';

        return [fn (string $action) => '/api/session/'.rawurlencode($res['body']['sessionId']).'/'.$action.$suffixe, $res['body']['session']];
    }

    public function testMinimumEtMaximumDeclares(): void
    {
        $jeu = $this->interactif(['min' => 2, 'max' => 3]);
        [$chemin, $etat] = $this->creer(['interactif' => $jeu->getId()->toRfc4122()]);
        $this->assertSame([2, 3, false], [$etat['minPlayers'], $etat['maxPlayers'], $etat['seul']], 'connus des joueurs');

        $refus = $this->post($chemin('start'), 'Alice');
        $this->assertSame([409, 'JOUEURS_INSUFFISANTS'], [$refus['status'], $refus['body']['code']], 'seul sous le minimum');
        $this->assertStringContainsString('au moins 2 joueurs', $refus['body']['error']);

        $code = $etat['code'];
        $this->assertSame(200, $this->post('/api/session/code/'.$code.'/join', 'Bob', ['playerName' => 'Bob'])['status']);
        $this->assertSame(200, $this->post('/api/session/code/'.$code.'/join', 'Chloé', ['playerName' => 'Chloé'])['status']);
        $complet = $this->post('/api/session/code/'.$code.'/join', 'Dan', ['playerName' => 'Dan']);
        $this->assertSame('GROUPE_COMPLET', $complet['body']['code'], 'maximum déclaré');

        $this->assertSame(200, $this->post($chemin('start'), 'Alice')['status'], 'minimum atteint');
    }

    public function testJouerSeulSiLeJeuLePermet(): void
    {
        $jeu = $this->interactif(['min' => 2, 'seul' => true]);
        [$chemin, $etat] = $this->creer(['interactif' => $jeu->getId()->toRfc4122()]);
        $this->assertTrue($etat['seul']);
        $this->assertSame(200, $this->post($chemin('start'), 'Alice')['status']);
    }

    public function testLaConfigurationDeLEtapeReduitLeMaximum(): void
    {
        $jeu = $this->interactif(['max' => 6], ['joueursMax' => ['type' => 'integer', 'default' => 2]]);
        $token = new LaunchToken($jeu);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($token);
        $em->flush();

        [, $etat] = $this->creer(['launchToken' => $token->getToken()]);
        $this->assertSame([1, 2], [$etat['minPlayers'], $etat['maxPlayers']]);
    }

    public function testSansDeclarationRienNeChange(): void
    {
        [$chemin, $etat] = $this->creer([]);
        $this->assertSame([1, 8, false], [$etat['minPlayers'], $etat['maxPlayers'], $etat['seul']]);
        $this->assertSame(200, $this->post($chemin('start'), 'Alice')['status'], 'seul, comme avant');
    }
}
