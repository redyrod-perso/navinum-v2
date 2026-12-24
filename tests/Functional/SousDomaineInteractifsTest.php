<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\ReglagesPortail;
use App\Entity\Visiteur;
use App\Service\LaunchService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/**
 * #118 : interactifs servis sur leur sous-domaine. Le joueur du portail leur est remis une fois par le lancement
 * (le navigateur ne partage pas son stockage entre domaines) ; CORS, OAuth et page de connexion acceptent le
 * sous-domaine, et lui seul.
 */
final class SousDomaineInteractifsTest extends WebTestCase
{
    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private string $interactifs;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->interactifs = rtrim($_SERVER['INTERACTIFS_URL'], '/');
    }

    private function json(string $method, string $url, array $data = [], ?string $token = null): array
    {
        $this->client->jsonRequest($method, $url, $data, $token ? ['HTTP_AUTHORIZATION' => 'Bearer '.$token] : []);

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    /** @return array{0: string, 1: string} identifiant et jeton d'un invité */
    private function invite(string $pseudo = 'Léa'): array
    {
        $r = $this->json('POST', '/api/visiteur/invite', ['pseudo' => $pseudo]);

        return [$r['body']['visiteur']['id'], $r['body']['token']];
    }

    private function lancement(?string $visiteurId, bool $borne = false): LaunchToken
    {
        $interactif = (new Interactif())->setLibelle('Hébergé '.bin2hex(random_bytes(3)))->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)
            ->setVariable(json_encode(['type' => 'object', 'properties' => ['modeBorne' => ['type' => 'boolean', 'default' => false]]]));
        $parcours = (new Parcours())->setLibelle('Parcours '.bin2hex(random_bytes(3)));
        $placement = new ParcoursInteractif($parcours, $interactif);
        // Le mode de l'exposition décide (#313), pas la valeur enregistrée dans l'étape
        $placement->setConfig(['modeBorne' => !$borne]);
        $exposition = (new Exposition())->setLibelle('Exposition '.bin2hex(random_bytes(3)))->setMode($borne ? ReglagesPortail::SUR_PLACE : ReglagesPortail::EN_LIGNE);
        $parcours->addExposition($exposition);
        foreach ([$interactif, $exposition, $parcours, $placement] as $e) {
            $this->em->persist($e);
        }
        $this->em->flush();
        $visiteur = null === $visiteurId ? null : $this->em->find(Visiteur::class, Uuid::fromString($visiteurId));

        return static::getContainer()->get(LaunchService::class)->createToken($interactif, $placement, $visiteur);
    }

    public function testLeLienDeLancementPointeVersLeSousDomaine(): void
    {
        $token = $this->lancement(null);
        $url = static::getContainer()->get(LaunchService::class)->launchUrl($token);
        $this->assertSame($this->interactifs.$token->getInteractif()->getDossier().'index.html?nv='.$token->getToken(), $url);
    }

    public function testLeJoueurDuPortailEstRemisUneSeuleFoisALInteractif(): void
    {
        [$id] = $this->invite();
        $token = $this->lancement($id)->getToken();

        $remise = $this->json('POST', "/api/launch/$token/joueur");
        $this->assertSame(200, $remise['status']);
        $this->assertSame($id, $remise['body']['visiteur']['id']);
        $this->assertStringStartsWith('nvv2.', $remise['body']['token']);
        $this->assertStringStartsWith('nva1.', $remise['body']['appareil'], 'nouvel appareil : celui du sous-domaine');
        $this->assertSame(200, $this->json('GET', '/api/visiteur/moi', [], $remise['body']['token'])['status'], 'jeton utilisable');

        $encore = $this->json('POST', "/api/launch/$token/joueur");
        $this->assertSame(401, $encore['status'], 'une seule fois');
        $this->assertSame('NON_IDENTIFIE', $encore['body']['code']);
    }

    public function testPasDeRemiseHorsDelaiNiSansJoueurNiEnModeBorne(): void
    {
        [$id] = $this->invite();

        $tard = $this->lancement($id);
        $tard->setRemiseJoueurAvant(new \DateTimeImmutable('-1 minute'));
        $this->em->flush();
        $this->assertSame(401, $this->json('POST', '/api/launch/'.$tard->getToken().'/joueur')['status'], 'délai dépassé');

        $this->assertSame(401, $this->json('POST', '/api/launch/'.$this->lancement(null)->getToken().'/joueur')['status'], 'lancement anonyme');
        $this->assertSame(401, $this->json('POST', '/api/launch/'.$this->lancement($id, borne: true)->getToken().'/joueur')['status'], 'borne partagée');
        $this->assertSame(404, $this->json('POST', '/api/launch/'.str_repeat('a', 48).'/joueur')['status']);
    }

    public function testApresLaConnexionAuPortailLeJoueurRattacheEstRemis(): void
    {
        // Lancement sans joueur ; l'interactif renvoie au portail, qui rattache le joueur connecté au lancement
        $token = $this->lancement(null)->getToken();
        [$id, $jeton] = $this->invite('Noé');
        $this->assertSame(200, $this->json('POST', "/api/launch/$token/visiteur", [], $jeton)['status']);

        $remise = $this->json('POST', "/api/launch/$token/joueur");
        $this->assertSame(200, $remise['status']);
        $this->assertSame($id, $remise['body']['visiteur']['id']);
    }

    public function testCorsEtOAuthOuvertsAuSousDomaineSeulement(): void
    {
        $this->client->request('OPTIONS', '/api/launch/'.str_repeat('a', 48), [], [], [
            'HTTP_ORIGIN' => $this->interactifs, 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST', 'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'content-type,authorization',
        ]);
        $this->assertSame($this->interactifs, $this->client->getResponse()->headers->get('Access-Control-Allow-Origin'));
        $this->client->request('OPTIONS', '/api/launch/'.str_repeat('a', 48), [], [], [
            'HTTP_ORIGIN' => 'https://pirate.test', 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
        ]);
        $this->assertNull($this->client->getResponse()->headers->get('Access-Control-Allow-Origin'));

        $page = $this->interactifs.'/interactifs/demo/index.html?nv=abc';
        $this->assertSame(200, $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => $page])['status'], 'retour vers le sous-domaine accepté');
        $this->assertSame(400, $this->json('POST', '/api/visiteur/oauth/google/demarrer', ['retour' => 'https://pirate.test/'])['status']);
    }

    public function testLaPageDeConnexionConnaitLeSousDomaine(): void
    {
        $crawler = $this->client->request('GET', '/connexion?retour='.rawurlencode($this->interactifs.'/interactifs/demo/index.html?nv=abc'));
        $this->assertResponseIsSuccessful();
        $this->assertSame($_SERVER['INTERACTIFS_URL'], $crawler->filter('[data-controller="portail--connexion"]')->attr('data-portail--connexion-interactifs-value'));
    }
}
