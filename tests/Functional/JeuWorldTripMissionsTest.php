<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Yaml\Yaml;

/**
 * WorldTrip, missions (#392, partie 1) : chaque mission est une partie solo dont l'épreuve est la liste de ses étapes
 * (`/destinations/<d>/missions/<m>/etapes`). Scénario avec le VRAI schéma du manifeste et la VRAIE mission de
 * démonstration (jeu de données `data/jeux/worldtrip`), réponses envoyées comme le fait le jeu (`src/partie.js` : le
 * numéro du choix, l'étape visée) : verdicts, indices un par un, explication révélée après la réussite seulement, fin
 * de la partie à la dernière étape ; rien de secret dans la configuration publique ni dans le manifeste.
 */
class JeuWorldTripMissionsTest extends WebTestCase
{
    use JoueursTrait;

    private const MANIFESTE = 'public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a/navinum.json';
    private const JEU = 'data/jeux/worldtrip/jeu.yaml';
    private const EPREUVE = '/destinations/0/missions/0/etapes';

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;
    /** @var array<string, mixed> configuration du placement du jeu de données */
    private array $voyage;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-11 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (): string => 'id'));
        $this->s = bin2hex(random_bytes(4));

        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $manifeste = json_decode((string) file_get_contents("$racine/".self::MANIFESTE), true);
        $this->voyage = Yaml::parseFile("$racine/".self::JEU)['parcours']['marche-mediterraneen']['interactifs'][0]['config'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('WorldTrip '.$this->s)
            ->setVariable((string) json_encode($manifeste['configSchema']))
            ->setConfiguration($this->voyage);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122();
        $entetes = $this->enTetesJoueur($this->client, $joueur);
        null === $data ? $this->client->request($methode, $url, server: $entetes) : $this->client->jsonRequest($methode, $url, $data, $entetes);

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Partie solo de la mission, démarrée comme le fait le jeu (`demarrer('etal-de-rosa', { epreuve })`). */
    private function mission(string $joueur, string $epreuve = self::EPREUVE): string
    {
        $nom = 'Mission '.$this->s;
        $this->appel('POST', '/api/session/create', $joueur, ['playerName' => $joueur, 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        $this->appel('POST', "$chemin/start", $joueur, ['playerName' => $joueur, 'variante' => 'etal-de-rosa', 'epreuve' => $epreuve]);

        return $chemin;
    }

    public function testLaConfigurationPubliqueNeContientNiSolutionNiIndiceNiExplication(): void
    {
        $publique = $this->jeu->configurationPublique($this->voyage);
        $mission = $publique['destinations'][0]['missions'][0];
        $this->assertSame('etal-de-rosa', $mission['id']);
        $this->assertCount(2, $mission['etapes']);
        foreach ($mission['etapes'] as $etape) {
            foreach (['solution', 'indices', 'explication'] as $champ) {
                $this->assertArrayNotHasKey($champ, $etape, "« $champ » ne doit pas partir au navigateur");
            }
            $this->assertCount(3, $etape['choix'], 'les choix restent publics');
            // Chaque choix a sa réaction : aucun ne se distingue (le bon n'est pas trahi)
            $this->assertNotContains('', array_map(static fn (array $c): string => $c['reaction'] ?? '', $etape['choix']));
        }
        $publie = (string) json_encode($publique, \JSON_UNESCAPED_UNICODE);
        foreach (['Relis la fiche des citrons', 'craignent le froid', 'abritent la ville', 'salait les sardines'] as $secret) {
            $this->assertStringNotContainsString($secret, $publie);
        }
        // Manifeste public : ni la mission, ni ses secrets
        $manifeste = (string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/'.self::MANIFESTE);
        $this->assertStringNotContainsString('etal-de-rosa', $manifeste);
        $this->assertStringNotContainsString('abritent la ville', $manifeste);
    }

    public function testLaMissionDeRosaJugeeParLeServeurDuQuizAuDialogue(): void
    {
        $chemin = $this->mission('Lea');
        $this->assertResponseIsSuccessful();
        $session = $this->appel('GET', $chemin, 'Lea')['session'];
        $this->assertSame(2, $session['epreuve']['total']);
        $this->assertFalse($session['epreuve']['partage']);
        $this->assertNull($session['epreuve']['essais'], 'essais illimités : une erreur ne bloque jamais');
        $this->assertNull($session['epreuve']['echeance'], 'pas de chrono');
        $this->assertSame('etal-de-rosa', $session['variante']);

        // Quiz : une réponse fausse, puis les indices un par un (jamais avant la demande), puis la bonne
        $faux = $this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => '1', 'element' => 0]);
        $this->assertFalse($faux['juste']);
        $this->assertNull($faux['revele'] ?? null, 'aucune explication avant la réussite');
        $this->assertStringNotContainsString('abritent', (string) $this->client->getResponse()->getContent());
        $i1 = $this->appel('POST', "$chemin/indice", 'Lea', ['element' => 0])['indice'];
        $this->assertSame(['texte' => 'Relis la fiche des citrons.', 'rang' => 1, 'reste' => 1], array_intersect_key($i1, ['texte' => 1, 'rang' => 1, 'reste' => 1]));
        $this->assertStringNotContainsString('craignent le froid', (string) $this->client->getResponse()->getContent(), 'le 2e indice attend sa demande');
        $i2 = $this->appel('POST', "$chemin/indice", 'Lea', ['element' => 0])['indice'];
        $this->assertSame('Les citronniers craignent le froid.', $i2['texte']);
        $this->assertSame(0, $i2['reste']);
        $this->appel('POST', "$chemin/indice", 'Lea', ['element' => 0]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('CONFLIT', json_decode((string) $this->client->getResponse()->getContent(), true)['code']);

        $quiz = $this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => '2', 'element' => 0]);
        $this->assertTrue($quiz['juste']);
        $this->assertStringContainsString('Menton, les montagnes', $quiz['revele']['explication']);
        $moi = $quiz['session']['players'][0];
        $this->assertSame(1, $moi['score'], 'l\'étape en cours du jeu = le score');
        $this->assertSame(2, $moi['indices']);
        $this->assertNull($quiz['session']['epreuve']['fin']);

        // Dialogue : la 2e étape ; la réussir finit la partie (toutes les étapes réglées)
        $this->assertFalse($this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => '1', 'element' => 1])['juste']);
        $dialogue = $this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => '3', 'element' => 1]);
        $this->assertTrue($dialogue['juste']);
        $this->assertStringContainsString('glace pilée', $dialogue['revele']['explication']);
        $this->assertNotNull($dialogue['session']['epreuve']['fin'], 'mission réussie : la partie est finie');
        $this->assertSame(2, $dialogue['session']['players'][0]['score']);
    }

    public function testUneAutreMissionOuUnEmplacementSansMissionEstRefuse(): void
    {
        $this->mission('Tom', '/destinations/0/missions/1/etapes');
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame('VALIDATION', json_decode((string) $this->client->getResponse()->getContent(), true)['code']);
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        // Chargement simulé sans erreur : la configuration du voyage est validée par le schéma du manifeste
        $this->assertContains('parcours:marche-mediterraneen', [...$rapport['crees'], ...$rapport['misAJour']]);
    }
}
