<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\ConfigurationPartie;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/**
 * Garde-fou des performances de l'API des parties (#452) : nombre de requêtes SQL de chaque route de session, à 4 et
 * à 16 joueurs (un quiz fictif à éléments secrets). Bornes = mesure du #452 ; une requête de plus sur une route
 * appelée à chaque geste d'un joueur doit être un choix, pas un accident.
 *
 * - le nombre de requêtes ne dépend pas du nombre de joueurs (pas de N+1 : la partie est un seul JSON) ;
 * - authentification du visiteur : une seule requête (appareil et visiteur joints) ;
 * - la partie est lue une seule fois par appel : jamais relue après son enregistrement pour être publiée ou rendue.
 */
class PartieRequetesTest extends WebTestCase
{
    use JoueursTrait;

    /**
     * Requêtes au plus par route : authentification 1, interactif 1, partie 1 ; sous verrou + transaction (début,
     * verrou, fin) 3 ; enregistrement 1. `create` : + nettoyage des vieilles parties et code d'invitation libre.
     * Interactif : son existence seulement (une ligne, #609) ; `create` et `start` lisent en plus sa configuration, une fois.
     * `start` la garde avec la partie (#821, une écriture) ; `verifier` et `indice` lisent celle-là, une fois.
     */
    private const BORNES = [
        'create' => 11,
        'join' => 7,
        'start' => 9,
        'get' => 3,
        'abonnement' => 3,
        'etat.lire' => 3,
        'etat.ecrire' => 7,
        'signal' => 3,
        'verifier' => 8,
        'indice' => 7,
        'part' => 6,
        'leave' => 7,
    ];

    private KernelBrowser $client;
    private Interactif $quiz;
    /** @var array<string, list<string>> Requêtes SQL de chaque route, dans l'ordre */
    private array $requetes = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (Update $u): string => 'id'));
        $question = static fn (string $q, int $c): array => ['question' => $q, 'reponses' => ['a', 'b', 'c'], 'correcte' => $c];
        $schema = ['type' => 'object', 'x-navinum' => ['joueurs' => ['max' => 16]], 'properties' => ['questions' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
            'question' => ['type' => 'string'],
            'reponses' => ['type' => 'array'],
            'correcte' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => false, 'essais' => 5]]],
        ]]]]];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->quiz = (new Interactif())->setLibelle('Quiz requêtes '.bin2hex(random_bytes(3)))
            ->setVariable((string) json_encode($schema))
            ->setConfiguration(['questions' => array_map(static fn (int $i): array => $question("Q$i", $i % 3), range(0, 9))]);
        $em->persist($this->quiz);
        $em->flush();
    }

    /** Appelle la route et note ses requêtes SQL (gestionnaire d'entités vidé : chaque appel part à froid). */
    private function appeler(string $route, string $methode, string $url, string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->quiz->getId()->toRfc4122();
        $entetes = $this->enTetesJoueur($this->client, $joueur);
        static::getContainer()->get(EntityManagerInterface::class)->clear();
        $this->client->enableProfiler();
        null === $data ? $this->client->request($methode, $url, server: $entetes) : $this->client->jsonRequest($methode, $url, $data, $entetes);
        $reponse = $this->client->getResponse();
        $this->assertLessThan(500, $reponse->getStatusCode(), $route.' : '.$reponse->getContent());
        $sql = [];
        foreach ($this->client->getProfile()->getCollector('db')->getQueries() as $connexion) {
            foreach ($connexion as $requete) {
                $sql[] = (string) preg_replace('/\s+/', ' ', $requete['sql']);
            }
        }
        $this->requetes[$route] = $sql;

        return ['status' => $reponse->getStatusCode(), 'body' => json_decode((string) $reponse->getContent(), true)];
    }

    /** @return array<string, int> Nombre de requêtes par route, pour une partie de `$n` joueurs */
    private function jouer(int $n): array
    {
        $g = 'Requetes '.$n.' '.bin2hex(random_bytes(2));
        $u = rawurlencode($g);
        $id = $this->quiz->getId()->toRfc4122();
        $this->assertSame(200, $this->appeler('create', 'POST', '/api/session/create', 'J1', ['playerName' => 'J1', 'sessionId' => $g, 'interactif' => $id])['status']);
        for ($i = 2; $i <= $n; ++$i) {
            $this->assertSame(200, $this->appeler('join', 'POST', "/api/session/$u/join", "J$i", ['playerName' => "J$i", 'interactif' => $id])['status'], "J$i entre");
        }
        $this->assertSame(200, $this->appeler('start', 'POST', "/api/session/$u/start", 'J1', ['epreuve' => '/questions'])['status']);
        $this->assertSame($n, \count($this->appeler('get', 'GET', "/api/session/$u", 'J2')['body']['session']['players']));
        $this->assertSame(200, $this->appeler('abonnement', 'POST', "/api/session/$u/abonnement", 'J2', [])['status']);
        $etat = $this->appeler('etat.lire', 'GET', "/api/session/$u/etat", 'J2');
        $this->assertSame(200, $this->appeler('etat.ecrire', 'PUT', "/api/session/$u/etat", 'J2', ['etat' => ['carte' => 1], 'version' => $etat['body']['version']])['status']);
        $this->assertSame(202, $this->appeler('signal', 'POST', "/api/session/$u/signal", 'J3', ['type' => 'position', 'donnees' => ['x' => 1]])['status']);
        $juste = $this->appeler('verifier', 'POST', "/api/session/$u/verifier", 'J2', ['element' => 1, 'reponse' => 1]);
        $this->assertTrue($juste['body']['juste'], (string) json_encode($juste['body']));
        $this->assertSame(1, $juste['body']['session']['players'][1]['score'], 'réponse rendue avec la partie enregistrée');
        $this->appeler('indice', 'POST', "/api/session/$u/indice", 'J3', ['element' => 2]); // pas d'indice déclaré : 409, requêtes comptées
        $this->assertSame(200, $this->appeler('part', 'GET', "/api/session/$u/part", 'J2')['status']);
        $this->assertSame(200, $this->appeler('leave', 'POST', "/api/session/$u/leave", "J$n", [])['status']);

        return array_map('count', $this->requetes);
    }

    #[DataProvider('joueurs')]
    public function testChaqueRouteResteSousSaBorne(int $n): void
    {
        $nombres = $this->jouer($n);
        $this->assertSame(array_keys(self::BORNES), array_keys($nombres), 'toutes les routes mesurées');
        foreach (self::BORNES as $route => $borne) {
            $this->assertLessThanOrEqual($borne, $nombres[$route], "$route : ".implode("\n", $this->requetes[$route]));
        }
    }

    public static function joueurs(): array
    {
        return ['4 joueurs' => [4], '16 joueurs' => [16]];
    }

    public function testLeNombreDeRequetesNeDependPasDuNombreDeJoueurs(): void
    {
        $quatre = $this->jouer(4);
        $this->requetes = [];
        $this->assertSame($quatre, $this->jouer(16));
    }

    public function testLaPartieEstLueUneFoisEtLeVisiteurEnUneRequete(): void
    {
        $this->jouer(4);
        foreach ($this->requetes as $route => $sql) {
            $lectures = array_filter($sql, static fn (string $r): bool => str_starts_with($r, 'SELECT donnees FROM partie'));
            $this->assertCount(1, $lectures, "$route : partie relue après son enregistrement\n".implode("\n", $sql));
            $visiteur = array_filter($sql, static fn (string $r): bool => (bool) preg_match('/\bFROM (visiteur_appareil|visiteur)\b/', $r));
            $this->assertCount(1, $visiteur, "$route : authentification en plus d'une requête\n".implode("\n", $sql));
        }
    }

    /**
     * #609 : la fiche de l'interactif (schéma et réglages, jusqu'à plusieurs centaines de Ko) n'est lue que par les routes
     * qui s'en servent. Les autres, dont les positions envoyées plusieurs fois par seconde, vérifient seulement qu'il
     * existe. Contrôle sur les colonnes demandées à la base : le nombre de requêtes ne le verrait pas.
     */
    public function testLaConfigurationDeLInteractifNEstPasLueSansBesoin(): void
    {
        $this->jouer(4);
        $table = static::getContainer()->get(EntityManagerInterface::class)->getClassMetadata(Interactif::class);
        $lourdes = array_map($table->getColumnName(...), ['variable', 'configuration']);
        $lisent = [];
        foreach ($this->requetes as $route => $sql) {
            foreach ($sql as $requete) {
                // « SELECT … FROM interactif » ou une jointure : une colonne lourde, ou toutes (« * »)
                if (preg_match('/\b(FROM|JOIN) interactif\b/', $requete) && preg_match('/\b('.implode('|', $lourdes).')\b|\*/', $requete)) {
                    $lisent[$route] = $requete;
                }
            }
        }
        $this->assertArrayHasKey('start', $lisent, 'témoin : le départ lit bien la configuration');
        foreach (['get', 'abonnement', 'etat.lire', 'etat.ecrire', 'signal', 'verifier', 'indice', 'leave'] as $route) {
            $this->assertArrayNotHasKey($route, $lisent, $route.' : '.($lisent[$route] ?? ''));
        }
        // Réglages gardés avec la partie (#821) : même poids, lus seulement pour juger une réponse ou donner un indice
        $gardes = array_keys(array_filter($this->requetes, static fn (array $sql): bool => [] !== preg_grep('/^SELECT reglages FROM partie/', $sql)));
        $this->assertSame(['verifier', 'indice'], $gardes);
    }

    /** #609 : l'existence de l'interactif compte toujours. Inconnu ou mal formé : la partie n'a que le nom de son groupe. */
    public function testUnInteractifInconnuNeDesigneAucunePartie(): void
    {
        $configurations = static::getContainer()->get(ConfigurationPartie::class);
        $id = $this->quiz->getId()->toRfc4122();
        $this->assertSame($id, $configurations->interactif(null, $id));
        $this->assertSame($id, $configurations->interactif(null, strtoupper($id)), 'toujours la même écriture');
        $this->assertNull($configurations->interactif(null, Uuid::v7()->toRfc4122()));
        $this->assertNull($configurations->interactif(null, 'pas-un-identifiant'));
        $this->assertNull($configurations->interactif('jeton-inconnu', null));
    }
}
