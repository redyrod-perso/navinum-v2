<?php

namespace App\Tests\Functional;

use App\Incidents\JournalIncidents;
use App\Incidents\LotIncidents;
use App\Tests\Traits\JoueursTrait;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;

/**
 * Incidents des interactifs (#546) : `POST /api/incidents`, lots de la librairie écrits dans le canal `incidents`,
 * sans donnée personnelle en clair ; joueurs identifiés seulement, débit et taille bornés, erreurs du catalogue.
 */
class IncidentsTest extends WebTestCase
{
    use JoueursTrait;

    private TestHandler $journal;

    private function client(): KernelBrowser
    {
        $client = static::createClient();
        $client->disableReboot();
        $this->journal = new TestHandler();
        static::getContainer()->set(JournalIncidents::class, new JournalIncidents(new Logger('incidents', [$this->journal])));

        return $client;
    }

    private function envoyer(KernelBrowser $client, mixed $corps, ?string $joueur, array $entetes = []): array
    {
        $client->request('POST', '/api/incidents', server: $this->enTetesJoueur($client, $joueur) + $entetes + ['CONTENT_TYPE' => 'application/json'],
            content: \is_string($corps) ? $corps : json_encode($corps));

        return json_decode($client->getResponse()->getContent(), true) ?? [];
    }

    /** @return list<array<string, mixed>> */
    private function lignes(): array
    {
        return array_map(static fn ($r) => ['message' => $r['message']] + $r['context'], $this->journal->getRecords());
    }

    private static function lot(array $incidents, array $plus = []): array
    {
        return ['incidents' => $incidents, 'contexte' => [
            'interactif' => '01a1ff1a-e2c7-7a84-a105-14bce90f8e06', 'versionInteractif' => '1.6.2', 'versionLibrairie' => '0.75.0',
            'appareil' => ['type' => 'telephone', 'systeme' => 'android', 'navigateur' => 'chrome'],
        ]] + $plus;
    }

    public function testIncidentsJournalisesSansDonneePersonnelle(): void
    {
        $client = $this->client();
        $maintenant = (int) (microtime(true) * 1000);
        $reponse = $this->envoyer($client, self::lot([
            ['module' => 'api', 'code' => 'SERVEUR', 'nombre' => 2, 'premiere' => $maintenant - 3000, 'derniere' => $maintenant - 1000, 'statut' => 500,
                'message' => 'Échec pour lea@exemple.fr', 'requete' => ['methode' => 'PUT', 'chemin' => '/api/session/Classe%20des%20Dupont/etat']],
            ['module' => 'temps-reel', 'code' => 'RESEAU', 'nombre' => 1],
            ['module' => 'api', 'code' => 'INTROUVABLE', 'requete' => ['methode' => 'GET', 'chemin' => '/api/nulle-part/42']],
            ['module' => 'Invalide', 'code' => 'X'],
        ], ['perdus' => 4]), 'Léa', ['HTTP_X_NAVINUM_CONNEXION' => 'ctel42abcdefghij']);
        $this->assertResponseStatusCodeSame(202);
        $this->assertSame(['recus' => 3], $reponse);

        $lignes = $this->lignes();
        $this->assertSame(['incident', 'incident', 'incident', 'incidents.perdus'], array_column($lignes, 'message'));
        $premier = $lignes[0];
        $this->assertSame('api_session_etat_ecrire', $premier['route'], 'nom de la route, jamais le chemin');
        $this->assertSame('PUT', $premier['methode']);
        $this->assertSame('Échec pour [e-mail]', $premier['detail'] ?? null);
        $this->assertSame(['api', 'SERVEUR', 2, 500], [$premier['module'], $premier['code'], $premier['nombre'], $premier['statut']]);
        $this->assertSame('ctel42abcdefghij', $premier['connexion']);
        $this->assertSame('01a1ff1a-e2c7-7a84-a105-14bce90f8e06', $premier['interactif']);
        $this->assertSame(['type' => 'telephone', 'systeme' => 'android', 'navigateur' => 'chrome'], $premier['appareil']);
        $this->assertMatchesRegularExpression('/^[0-9a-f]{16}$/', $premier['visiteur']);
        $this->assertNull($lignes[2]['route'], 'route inconnue');
        $this->assertSame([4, 1], [$lignes[3]['perdus'], $lignes[3]['ignores']], 'perdus et ignorés comptés');

        $tout = json_encode($lignes, \JSON_UNESCAPED_UNICODE);
        foreach (['Dupont', 'lea@', 'Léa', 'nvv2', 'chemin', '127.0.0.1'] as $interdit) {
            $this->assertStringNotContainsString($interdit, $tout, "pas de « $interdit » dans le journal");
        }

        $this->envoyer($client, self::lot([['module' => 'api', 'code' => 'RESEAU']]), 'Léa');
        $this->assertSame($premier['visiteur'], $this->lignes()[4]['visiteur'], 'empreinte stable pour un même joueur');
        $this->envoyer($client, self::lot([['module' => 'api', 'code' => 'RESEAU']]), 'Tom');
        $this->assertNotSame($premier['visiteur'], $this->lignes()[5]['visiteur']);
    }

    public function testRefusAuFormatDuCatalogue(): void
    {
        $client = $this->client();
        $lot = self::lot([['module' => 'api', 'code' => 'RESEAU']]);

        $this->assertSame('NON_IDENTIFIE', $this->envoyer($client, $lot, null)['code'] ?? null);
        $this->assertResponseStatusCodeSame(401);
        $client->request('POST', '/api/incidents', server: ['HTTP_AUTHORIZATION' => 'Bearer nvv2.faux.jeton', 'CONTENT_TYPE' => 'application/json'], content: json_encode($lot));
        $this->assertResponseStatusCodeSame(401);

        foreach ([['incidents' => 'non'], ['autre' => []], 'pas du json', self::lot(array_fill(0, LotIncidents::MAX_INCIDENTS + 1, $lot['incidents'][0]))] as $corps) {
            $reponse = $this->envoyer($client, $corps, 'Tom');
            $this->assertResponseStatusCodeSame(400);
            $this->assertSame('VALIDATION', $reponse['code'] ?? null, json_encode($corps));
            $this->assertIsString($reponse['error'] ?? null);
        }
        $this->assertSame('VALIDATION', $this->envoyer($client, str_repeat(' ', LotIncidents::TAILLE_CORPS + 1), 'Tom')['code'] ?? null);
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame([], $this->lignes(), 'rien d\'écrit pour un lot refusé');
    }

    public function testDebitBorneParVisiteur(): void
    {
        $client = $this->client();
        $lot = self::lot([['module' => 'api', 'code' => 'RESEAU']]);
        for ($i = 0; $i < 6; ++$i) {
            $this->envoyer($client, $lot, 'Tom');
            $this->assertResponseStatusCodeSame(202);
        }
        $this->assertSame('TROP_DE_REQUETES', $this->envoyer($client, $lot, 'Tom')['code'] ?? null);
        $this->assertResponseStatusCodeSame(429);
        $this->assertCount(6, $this->lignes(), 'rien d\'écrit au-delà du débit');
        $this->envoyer($client, $lot, 'Léa');
        $this->assertResponseStatusCodeSame(202, 'débit compté par visiteur');
    }
}
