<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\TempsReel\JournalNavigateur;
use App\TempsReel\JournalTempsReel;
use App\Tests\Traits\JoueursTrait;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;

/**
 * Journal du navigateur (#425) : `POST /api/session/{id}/journal`, lots d'événements écrits dans le canal
 * `temps_reel` avec le code de la partie, le pseudo du joueur tiré de son jeton et sa connexion ; joueurs de la
 * partie seulement, forme et débit bornés, erreurs du catalogue.
 */
class JournalNavigateurTest extends WebTestCase
{
    use JoueursTrait;

    private TestHandler $journal;

    private function client(): KernelBrowser
    {
        $client = static::createClient();
        $client->disableReboot();
        $conteneur = static::getContainer();
        $conteneur->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (): string => 'id'));
        $this->journal = new TestHandler();
        $conteneur->set(JournalTempsReel::class, new JournalTempsReel(new Logger('temps_reel', [$this->journal]), $conteneur->get(RequestStack::class)));

        return $client;
    }

    /** Partie de Léa (hôte) et Tom ; rend [identifiant du groupe, code]. */
    private function partie(KernelBrowser $client): array
    {
        $id = 'groupe-'.bin2hex(random_bytes(4));
        $client->jsonRequest('POST', '/api/session/create', ['playerName' => 'Léa', 'sessionId' => $id], $this->enTetesJoueur($client, 'Léa'));
        $code = json_decode($client->getResponse()->getContent(), true)['session']['code'];
        $client->jsonRequest('POST', "/api/session/$id/join", ['playerName' => 'Tom'], $this->enTetesJoueur($client, 'Tom'));

        return [$id, $code];
    }

    private function envoyer(KernelBrowser $client, string $id, mixed $corps, ?string $joueur, array $entetes = []): array
    {
        $client->request('POST', "/api/session/$id/journal", server: $this->enTetesJoueur($client, $joueur) + $entetes + ['CONTENT_TYPE' => 'application/json'],
            content: \is_string($corps) ? $corps : json_encode($corps));

        return json_decode($client->getResponse()->getContent(), true) ?? [];
    }

    /** @return list<array<string, mixed>> */
    private function lignesNavigateur(): array
    {
        return array_values(array_map(static fn ($r) => ['message' => $r['message']] + $r['context'],
            array_filter($this->journal->getRecords(), static fn ($r) => str_starts_with($r['message'], 'navigateur.'))));
    }

    public function testLotEcritAvecPartieJoueurEtConnexion(): void
    {
        $client = $this->client();
        [$id, $code] = $this->partie($client);
        $maintenant = (int) (microtime(true) * 1000);

        $reponse = $this->envoyer($client, $id, ['evenements' => [
            ['evenement' => 'connexion.ouverte', 'date' => $maintenant - 5000, 'donnees' => ['reprise' => true, 'tentative' => 2]],
            ['evenement' => 'manche.depart', 'date' => $maintenant - 1000, 'donnees' => ['manche' => 3], 'joueur' => 'Usurpateur'],
            ['evenement' => 'Pas Valable', 'date' => $maintenant],
            ['evenement' => 'page.cachee', 'date' => $maintenant - 3_600_000],
            ['evenement' => 'etat.relu', 'date' => $maintenant, 'donnees' => ['texte' => str_repeat('x', 600)]],
        ]], 'Tom', ['HTTP_X_NAVINUM_CONNEXION' => 'tom-tel-42']);
        $this->assertResponseStatusCodeSame(202);
        $this->assertSame(['recus' => 4], $reponse, 'nom invalide ignoré');

        $lignes = $this->lignesNavigateur();
        $this->assertSame(['navigateur.connexion.ouverte', 'navigateur.manche.depart', 'navigateur.page.cachee', 'navigateur.etat.relu'], array_column($lignes, 'message'));
        $cle = substr(SessionController::sessionTopic($id), \strlen('/navinum/parties/'));
        foreach ($lignes as $ligne) {
            $this->assertSame($cle, $ligne['cle']);
            $this->assertSame($code, $ligne['partie']);
            $this->assertSame('Tom', $ligne['emetteur'], 'pseudo tiré du jeton, jamais du corps');
            $this->assertSame('tom-tel-42', $ligne['connexion']);
            $this->assertSame('api_session_journal', $ligne['route']);
        }
        $this->assertSame(['reprise' => true, 'tentative' => 2], $lignes[0]['donnees']);
        $this->assertSame(JournalNavigateur::iso($maintenant - 5000), $lignes[0]['date'], 'heure de l\'événement, à la milliseconde');
        $this->assertArrayNotHasKey('joueur', $lignes[1]);
        $this->assertTrue($lignes[2]['decale'], 'date hors de la fenêtre admise : heure de réception');
        $this->assertTrue($lignes[3]['tronque']);
        $this->assertArrayNotHasKey('donnees', $lignes[3]);
        $this->assertStringNotContainsString('visiteur', json_encode($lignes));
    }

    public function testRefusAuFormatDuCatalogue(): void
    {
        $client = $this->client();
        [$id] = $this->partie($client);
        $lot = ['evenements' => [['evenement' => 'page.visible', 'date' => (int) (microtime(true) * 1000)]]];

        $this->envoyer($client, $id, $lot, null);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame('NON_IDENTIFIE', json_decode($client->getResponse()->getContent(), true)['code']);

        $this->assertSame('NON_AUTORISE', $this->envoyer($client, $id, $lot, 'Intrus')['code']);
        $this->assertResponseStatusCodeSame(403);

        $this->assertSame('SESSION_INTROUVABLE', $this->envoyer($client, 'inconnu-'.bin2hex(random_bytes(4)), $lot, 'Tom')['code']);
        $this->assertResponseStatusCodeSame(404);

        foreach ([['evenements' => 'non'], ['autre' => []], 'pas du json', ['evenements' => array_fill(0, JournalNavigateur::MAX_EVENEMENTS + 1, $lot['evenements'][0])]] as $corps) {
            $this->assertSame('VALIDATION', $this->envoyer($client, $id, $corps, 'Tom')['code'] ?? null, json_encode($corps));
            $this->assertResponseStatusCodeSame(400);
        }
        $this->assertSame('VALIDATION', $this->envoyer($client, $id, str_repeat(' ', JournalNavigateur::TAILLE_CORPS + 1), 'Tom')['code']);
        $this->assertSame([], $this->lignesNavigateur(), 'rien d\'écrit pour un lot refusé');
    }

    public function testDebitBorneParVisiteur(): void
    {
        $client = $this->client();
        [$id] = $this->partie($client);
        $lot = ['evenements' => [['evenement' => 'page.visible', 'date' => (int) (microtime(true) * 1000)]]];
        for ($i = 0; $i < 30; ++$i) {
            $this->envoyer($client, $id, $lot, 'Tom');
            $this->assertResponseStatusCodeSame(202);
        }
        $this->assertSame('TROP_DE_REQUETES', $this->envoyer($client, $id, $lot, 'Tom')['code']);
        $this->assertResponseStatusCodeSame(429);
        $this->envoyer($client, $id, $lot, 'Léa');
        $this->assertResponseStatusCodeSame(202, 'débit compté par visiteur');
    }

    public function testEnTeteDeConnexionAutoriseParLeCors(): void
    {
        $client = $this->client();
        $client->request('OPTIONS', '/api/session/x/journal', server: [
            'HTTP_ORIGIN' => 'http://interactif.localhost:8002',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'content-type,authorization,x-navinum-connexion',
        ]);
        $this->assertResponseIsSuccessful();
        $this->assertStringContainsStringIgnoringCase('x-navinum-connexion', (string) $client->getResponse()->headers->get('Access-Control-Allow-Headers'));
    }
}
