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
 * WorldTrip, missions (#392) : chaque mission est une partie solo dont l'épreuve est la liste de ses étapes
 * (`/destinations/<d>/missions/<m>/etapes`). Scénario avec le VRAI schéma du manifeste et les VRAIES missions de
 * démonstration (jeu de données `data/jeux/worldtrip`), réponses envoyées comme le fait le jeu (`src/partie.js` : le
 * numéro du choix, ou « scène/emplacement » de l'objet donné pour une collecte ; l'étape visée) : verdicts, indices un
 * par un, explication révélée après la réussite seulement, fin de la partie à la dernière étape ; rien de secret dans
 * la configuration publique ni dans le manifeste ; deux placements, deux voyages aux missions différentes.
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
    /** @var array<string, mixed> configuration de l'autre placement (le village côtier) */
    private array $village;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-11 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (): string => 'id'));
        $this->s = bin2hex(random_bytes(4));

        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $manifeste = json_decode((string) file_get_contents("$racine/".self::MANIFESTE), true);
        $parcours = Yaml::parseFile("$racine/".self::JEU)['parcours'];
        $this->voyage = $parcours['marche-mediterraneen']['interactifs'][0]['config'];
        $this->village = $parcours['village-cotier']['interactifs'][0]['config'];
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
    private function mission(string $joueur, string $epreuve = self::EPREUVE, string $variante = 'etal-de-rosa'): string
    {
        $nom = 'Mission '.$this->s.' '.$joueur;
        $this->appel('POST', '/api/session/create', $joueur, ['playerName' => $joueur, 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        $this->appel('POST', "$chemin/start", $joueur, ['playerName' => $joueur, 'variante' => $variante, 'epreuve' => $epreuve]);

        return $chemin;
    }

    /** Tutoriel (#581) : ses textes, par défaut et du jeu de données, passent le nettoyage du serveur sans changer. */
    public function testLesTextesDuTutorielPassentLeNettoyageSansChanger(): void
    {
        $texte = $this->voyage['destinations'][0]['accueilTutoriel']['texte'];
        $this->assertStringContainsString('<strong>', $texte);
        $this->assertStringContainsString('{personnage}', $texte);
        $this->assertSame($texte, $this->jeu->getConfiguration()['destinations'][0]['accueilTutoriel']['texte']);

        $proprietes = $this->jeu->getConfigSchema()['properties'];
        $defauts = ['destinations' => $proprietes['destinations']['default'], 'tutoriel' => $proprietes['tutoriel']['default']];
        $this->assertCount(5, $defauts['tutoriel']['ecrans']);
        $this->assertSame($defauts, $this->jeu->setConfiguration($defauts)->getConfiguration());
    }

    public function testLaConfigurationPubliqueNeContientNiSolutionNiIndiceNiExplication(): void
    {
        $publique = $this->jeu->configurationPublique($this->voyage);
        $mission = $publique['destinations'][0]['missions'][0];
        $this->assertSame('etal-de-rosa', $mission['id']);
        $this->assertSame(['quiz', 'dialogue', 'collecte'], array_column($mission['etapes'], 'type'));
        // Réplique du compagnon (#484) : publique, dite quand l'étape commence ; elle ne trahit aucune solution
        $this->assertSame([
            'Les citrons de Menton ! Lis bien leur fiche avant de répondre.',
            'Rosa a l\'air inquiète… Écoute-la bien.',
            'Un objet de ton carnet pourrait l\'aider. Lequel ?',
        ], array_column($mission['etapes'], 'replique'));
        foreach ($this->voyage['destinations'][0]['missions'][0]['etapes'] as $etape) {
            $bonnes = array_map(static fn (string $n): string => $etape['choix'][(int) $n - 1]['texte'] ?? $n, $etape['solution']);
            foreach ([...$bonnes, ...$etape['indices']] as $secret) {
                $this->assertStringNotContainsString($secret, $etape['replique']);
            }
        }
        foreach ($mission['etapes'] as $etape) {
            foreach (['solution', 'indices', 'explication'] as $champ) {
                $this->assertArrayNotHasKey($champ, $etape, "« $champ » ne doit pas partir au navigateur");
            }
            if ('collecte' === $etape['type']) {
                // Chaque objet de la destination a sa réaction : aucun ne se distingue
                $this->assertCount(2, $etape['reactions']);
                continue;
            }
            $this->assertCount(3, $etape['choix'], 'les choix restent publics');
            // Chaque choix a sa réaction : aucun ne se distingue (le bon n'est pas trahi)
            $this->assertNotContains('', array_map(static fn (array $c): string => $c['reaction'] ?? '', $etape['choix']));
        }
        $publie = (string) json_encode([$publique, $this->jeu->configurationPublique($this->village)], \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        $this->assertStringContainsString('"objet":"marche/pres-fontaine"', $publie, 'contrôle : les barres obliques ne sont pas échappées');
        foreach (['Relis la fiche des citrons', 'craignent le froid', 'abritent la ville', 'salait les sardines', 'grand récipient en terre cuite',
            'Romains en remplissaient', 'pres-fontaine"]', 'village/pres-filets"]', 'brise de l', 'rincé à l\'eau douce'] as $secret) {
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
        $this->assertSame(3, $session['epreuve']['total']);
        $this->assertTrue($session['epreuve']['partage'], 'épreuve partagée (#406) : seul, une équipe d\'un');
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

        // Dialogue : la 2e étape
        $this->assertFalse($this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => '1', 'element' => 1])['juste']);
        $dialogue = $this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => '3', 'element' => 1]);
        $this->assertTrue($dialogue['juste']);
        $this->assertStringContainsString('glace pilée', $dialogue['revele']['explication']);
        $this->assertNull($dialogue['session']['epreuve']['fin']);

        // Collecte : l'objet donné (« scène/emplacement ») ; les citrons sont rendus, l'amphore finit la partie
        $citrons = $this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => 'marche/devant-citrons', 'element' => 2]);
        $this->assertFalse($citrons['juste']);
        $this->assertStringNotContainsString('remplissaient', (string) $this->client->getResponse()->getContent());
        $amphore = $this->appel('POST', "$chemin/verifier", 'Lea', ['reponse' => 'marche/pres-fontaine', 'element' => 2]);
        $this->assertTrue($amphore['juste']);
        $this->assertStringContainsString('amphore en terre cuite', $amphore['revele']['explication']);
        $this->assertNotNull($amphore['session']['epreuve']['fin'], 'mission réussie : la partie est finie');
        $moi = $amphore['session']['players'][0];
        $this->assertSame(3, $moi['score']);
        $this->assertSame(2, $moi['indices']);
    }

    public function testDeuxPlacementsDeuxVoyagesAuxMissionsDifferentes(): void
    {
        // Même interactif, autre configuration : le village côtier et la mission de Marco, jugée avec SES solutions
        $this->jeu->setConfiguration($this->village);
        static::getContainer()->get(EntityManagerInterface::class)->flush();
        $publique = $this->jeu->configurationPublique($this->village);
        $this->assertSame('village', $publique['destinations'][0]['scene']);
        $this->assertSame(['filet-de-marco'], array_column($publique['destinations'][0]['missions'], 'id'));

        $chemin = $this->mission('Noe', self::EPREUVE, 'filet-de-marco');
        $this->assertResponseIsSuccessful();
        $this->assertFalse($this->appel('POST', "$chemin/verifier", 'Noe', ['reponse' => '3', 'element' => 0])['juste'], 'la réponse de Rosa ne vaut rien ici');
        $this->assertTrue($this->appel('POST', "$chemin/verifier", 'Noe', ['reponse' => '2', 'element' => 0])['juste']);
        $this->assertFalse($this->appel('POST', "$chemin/verifier", 'Noe', ['reponse' => 'marche/pres-fontaine', 'element' => 1])['juste']);
        $filet = $this->appel('POST', "$chemin/verifier", 'Noe', ['reponse' => 'village/pres-filets', 'element' => 1]);
        $this->assertTrue($filet['juste']);
        $this->assertNotNull($filet['session']['epreuve']['fin']);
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
        $this->assertContains('parcours:village-cotier', [...$rapport['crees'], ...$rapport['misAJour']]);
    }

    /**
     * « Où chercher » (#673) de toutes les collectes du jeu de données : un emplacement de la scène, à 15 m au plus de
     * chaque objet accepté (RAYON_RECHERCHE du jeu : sinon le bon objet ramassé ne ramènerait pas au personnage). Sans
     * ce champ : seulement les missions où trouver l'endroit fait partie du jeu.
     */
    public function testLEndroitOuChercherEstPresDeLObjet(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $sans = [];
        $avec = 0;
        $avant = 0;
        foreach (Yaml::parseFile("$racine/".self::JEU)['parcours'] as $parcours) {
            foreach ($parcours['interactifs'][0]['config']['destinations'] as $destination) {
                $plan = json_decode((string) file_get_contents("$racine/interactifs/worldtrip/src/scenes/{$destination['scene']}/plan.json"), true);
                $places = [];
                foreach ($plan['emplacements'] as $e) {
                    $places["{$destination['scene']}/{$e['id']}"] = $e;
                }
                foreach ($destination['missions'] ?? [] as $mission) {
                    foreach ($mission['etapes'] as $k => $etape) {
                        $ici = "{$mission['id']}, étape ".($k + 1);
                        if ('collecte' !== $etape['type']) {
                            // Objet à ramasser avant de répondre (#690) : posé là
                            if (isset($etape['ouChercher'])) {
                                ++$avant;
                                $this->assertContains($etape['ouChercher'], array_column($destination['objets'], 'emplacement'), $ici);
                            }
                            continue;
                        }
                        if (!isset($etape['ouChercher'])) {
                            $sans[] = $ici;
                            continue;
                        }
                        ++$avec;
                        $this->assertArrayHasKey($etape['ouChercher'], $places, $ici);
                        $lieu = $places[$etape['ouChercher']];
                        foreach ($etape['solution'] as $objet) {
                            $this->assertLessThanOrEqual(15, hypot($places[$objet]['x'] - $lieu['x'], $places[$objet]['z'] - $lieu['z']), $ici);
                        }
                    }
                }
            }
        }
        $this->assertSame(9, $avec);
        $this->assertSame(2, $avant);
        $this->assertEqualsCanonicalizing([
            'etal-de-rosa, étape 3', // devinette : quel objet garde l'huile ?
            'filet-de-marco, étape 2', // « quelque part sur le port »
            'patente-de-sante, étape 3', // le texte ne dit pas où est le registre
            'adresse-dans-le-panier, étape 2', // trouver l'adresse en lisant les plaques est l'exercice
            'chai-du-negociant, étape 2', // « par le fleuve » seulement ; le quai est donné par un indice payant
            // Nantes (#667) : l'endroit n'est dit que par les indices payants, jamais par la mission
            'tramway-sans-chevaux, étape 2',
            'boite-de-sardines, étape 2',
            'boite-de-sardines, étape 3',
            'visages-de-pierre, étape 2',
            'chantier-de-la-cathedrale, étape 2',
            'ile-au-milieu-de-la-ville, étape 2',
        ], $sans);
    }
}
