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
use Symfony\Component\Mercure\Update;
use Symfony\Component\Yaml\Yaml;

/**
 * « Les Archives oubliées », phase 3 (#262) : le moteur d'énigmes du jeu, piloté par la configuration. Scénario avec le
 * VRAI schéma du manifeste (`public/interactifs/<id>/navinum.json`) et la VRAIE mission de démonstration (jeu de
 * données `data/jeux/archives-oubliees`) : une énigme de chaque type (code, ordre, choix, zone, association),
 * réponses mises en forme comme le fait le jeu (`src/enigmes/reponses.js`), vérifiées par le serveur ; dépendances,
 * validation à deux, indices progressifs d'équipe, indices répartis, débriefing ; rien de secret dans la
 * configuration publique.
 */
class PartieArchivesEnigmesTest extends WebTestCase
{
    use JoueursTrait;

    private const MANIFESTE = 'public/interactifs/2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65/navinum.json';
    private const JEU = 'data/jeux/archives-oubliees/jeu.yaml';
    /** Champs secrets d'une énigme : jamais dans la configuration publique. */
    private const SECRETS = ['solution', 'indices', 'indicesRepartis', 'explication', 'anecdote'];

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;
    private Interactif $jeu;
    /** @var array<string, mixed> configuration de la mission (placement du jeu de données) */
    private array $mission;

    /** @var list<Update> */
    private array $publiees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-02 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        $this->s = bin2hex(random_bytes(4));

        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $manifeste = json_decode((string) file_get_contents("$racine/".self::MANIFESTE), true);
        $this->mission = Yaml::parseFile("$racine/".self::JEU)['parcours']['salle-des-archives']['interactifs'][0]['config'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Archives '.$this->s)
            ->setVariable((string) json_encode($manifeste['configSchema']))
            ->setConfiguration($this->mission);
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

    /** Partie démarrée comme le fait le jeu (`demarrer('salle-archives', { epreuve: '/enigmes' })`). */
    private function partie(string ...$joueurs): string
    {
        $nom = 'Equipe '.$this->s;
        $this->appel('POST', '/api/session/create', $joueurs[0], ['playerName' => $joueurs[0], 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        foreach (\array_slice($joueurs, 1) as $j) {
            $this->appel('POST', "$chemin/join", $j, ['playerName' => $j]);
        }
        $this->appel('POST', "$chemin/start", $joueurs[0], ['playerName' => $joueurs[0], 'variante' => 'salle-archives', 'epreuve' => '/enigmes']);
        $this->assertResponseIsSuccessful();

        return $chemin;
    }

    private function verifier(string $chemin, string $joueur, string $reponse, int $element): array
    {
        return $this->appel('POST', "$chemin/verifier", $joueur, ['reponse' => $reponse, 'element' => $element]);
    }

    /** Rang d'une énigme de la mission d'après son identifiant. */
    private function rang(string $id): int
    {
        return (int) array_search($id, array_column($this->mission['enigmes'], 'id'), true);
    }

    public function testLaConfigurationPubliqueNeContientAucunSecretDesEnigmes(): void
    {
        $publique = $this->jeu->configurationPublique($this->mission);
        $this->assertCount(5, $publique['enigmes']);
        foreach ($publique['enigmes'] as $enigme) {
            foreach (self::SECRETS as $champ) {
                $this->assertArrayNotHasKey($champ, $enigme, "« $champ » de « {$enigme['id']} » ne doit pas partir au navigateur");
            }
            $this->assertNotEmpty($enigme['titre']);
            $this->assertNotEmpty($enigme['enonce']);
        }
        $this->assertSame(['Le papier', 'La tablette d\'argile', 'Le parchemin', 'Le papyrus'], $publique['enigmes'][$this->rang('supports')]['choix'], 'les éléments à classer restent visibles');
        $publie = (string) json_encode($publique, \JSON_UNESCAPED_UNICODE);
        $this->assertStringNotContainsString('1455', $publie);
        $this->assertStringNotContainsString('Mayence', $publie, 'explication secrète');
    }

    public function testUneEnigmeDeChaqueTypeVerifieeParLeServeurJusquALaVictoireDeLEquipe(): void
    {
        $chemin = $this->partie('Alice', 'Bob');
        $session = $this->appel('GET', $chemin, 'Alice')['session'];
        $this->assertSame('cooperatif', $session['epreuve']['mode']);
        $this->assertSame(5, $session['epreuve']['total']);
        $this->assertSame($session['debut'] + 1500 * 1000, $session['epreuve']['echeance'], 'durée de la mission : 25 min (configuration)');

        // Dépendances : les « supports » attendent le registre ; la vitrine, les quatre autres
        $this->verifier($chemin, 'Alice', '2,4,3,1', $this->rang('supports'));
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('VERROUILLE', json_decode((string) $this->client->getResponse()->getContent(), true)['code']);

        // code : texte saisi
        $this->assertFalse($this->verifier($chemin, 'Alice', '1454', $this->rang('registre'))['juste']);
        $registre = $this->verifier($chemin, 'Alice', ' 1455 ', $this->rang('registre'));
        $this->assertTrue($registre['juste']);
        $this->assertSame([$this->rang('supports')], $registre['debloques']);
        $this->assertStringContainsString('Mayence', $registre['revele']['explication'], 'débriefing : explication');
        $this->assertStringContainsString('parchemin', $registre['revele']['anecdote'], 'débriefing : anecdote');

        // ordre : numéros des éléments dans l'ordre choisi
        $this->assertFalse($this->verifier($chemin, 'Bob', '1,2,3,4', $this->rang('supports'))['juste']);
        $this->assertTrue($this->verifier($chemin, 'Bob', '2,4,3,1', $this->rang('supports'))['juste']);
        // choix : texte du choix
        $this->assertTrue($this->verifier($chemin, 'Bob', '1991', $this->rang('pays-disparu'))['juste']);
        // zone : case de la grille (majuscules ignorées)
        $this->assertFalse($this->verifier($chemin, 'Alice', 'G2', $this->rang('etoile-du-nord'))['juste']);
        $zone = $this->verifier($chemin, 'Alice', 'f2', $this->rang('etoile-du-nord'));
        $this->assertTrue($zone['juste']);
        $this->assertSame([$this->rang('pli-scelle')], $zone['debloques'], 'la vitrine s\'ouvre');

        // association, à valider à deux : Alice seule ne suffit pas
        $alice = $this->verifier($chemin, 'Alice', '3,1,2', $this->rang('pli-scelle'));
        $this->assertTrue($alice['juste']);
        $this->assertNull($alice['revele']);
        $this->assertSame(1, $alice['attente']['prets']);
        $this->assertSame(2, $alice['attente']['requis']);
        $this->horloge->sleep(2);
        $bob = $this->verifier($chemin, 'Bob', '3,1,2', $this->rang('pli-scelle'));
        $this->assertSame(2, $bob['attente']['prets']);
        $this->assertSame('finished', $bob['session']['status']);
        $this->assertSame('gagne', $bob['session']['epreuve']['resultat']);
        $this->assertCount(5, $bob['session']['epreuve']['resolus']);
        foreach ($bob['session']['epreuve']['resolus'] as $r) {
            $this->assertNotEmpty($r['revele']['explication'], 'chaque énigme résolue a son débriefing, pour toute l\'équipe');
        }
    }

    public function testLEntrainementSeulValideLEnigmeADeuxEnDeuxTemps(): void
    {
        $chemin = $this->partie('Alice');
        foreach (['registre' => '1455', 'supports' => '2,4,3,1', 'pays-disparu' => '1991', 'etoile-du-nord' => 'F2'] as $id => $reponse) {
            $this->assertTrue($this->verifier($chemin, 'Alice', $reponse, $this->rang($id))['juste']);
        }
        $premiere = $this->verifier($chemin, 'Alice', '3,1,2', $this->rang('pli-scelle'));
        $this->assertSame(1, $premiere['attente']['prets']);
        $this->horloge->sleep(0.2);
        $this->assertFalse($this->verifier($chemin, 'Alice', '3,1,2', $this->rang('pli-scelle'))['attente']['compte'], 'trop tôt : la même main ne compte pas deux fois');
        $this->horloge->sleep(1.5);
        $seconde = $this->verifier($chemin, 'Alice', '3,1,2', $this->rang('pli-scelle'));
        $this->assertSame('gagne', $seconde['session']['epreuve']['resultat']);
    }

    public function testIndicesProgressifsPartagesALEquipeEtIndicesRepartisEntreLesJoueurs(): void
    {
        $chemin = $this->partie('Alice', 'Bob');
        $this->publiees = [];
        $premier = $this->appel('POST', "$chemin/indice", 'Bob', ['element' => $this->rang('registre')]);
        $this->assertSame(['texte' => 'Le XVe siècle va de l\'an 1401 à l\'an 1500.', 'rang' => 1, 'reste' => 2, 'index' => 0], $premier['indice']);
        $second = $this->appel('POST', "$chemin/indice", 'Alice', ['element' => $this->rang('registre')]);
        $this->assertSame(2, $second['indice']['rang'], 'progression commune à l\'équipe');
        $this->assertSame(['Bob', 'Alice'], array_column($second['session']['epreuve']['indices'][(string) $this->rang('registre')], 'joueur'));
        // Pas d'indice pour une énigme encore fermée
        $this->appel('POST', "$chemin/indice", 'Alice', ['element' => $this->rang('pli-scelle')]);
        $this->assertResponseStatusCodeSame(409);

        // Indices répartis : chacun les siens, ensemble tous ceux de la mission, aucun en double
        $alice = $this->appel('GET', "$chemin/part", 'Alice')['part'];
        $bob = $this->appel('GET', "$chemin/part", 'Bob')['part'];
        $tous = array_merge(...array_map(static fn (array $e): array => $e['indicesRepartis'], $this->mission['enigmes']));
        $this->assertEqualsCanonicalizing($tous, array_merge(array_column($alice, 'valeur'), array_column($bob, 'valeur')));
        $this->assertSame([], array_intersect(array_column($alice, 'element'), array_column($bob, 'element')));
        $this->assertMatchesRegularExpression('#^/enigmes/\d+/indicesRepartis/\d+$#', $alice[0]['element'], 'le jeu retrouve l\'énigme d\'un indice par son pointeur');
        // Ce que Bob détient n'est jamais publié tant qu'il ne l'a pas partagé
        $publie = implode("\n", array_map(static fn (Update $u): string => $u->getData(), $this->publiees));
        foreach (array_column($bob, 'valeur') as $texte) {
            $this->assertStringNotContainsString((string) json_encode($texte), $publie);
        }

        $partage = $this->appel('POST', "$chemin/partager", 'Bob', ['element' => $bob[0]['element']]);
        $this->assertSame($bob[0]['valeur'], $partage['partage']['valeur']);
        $this->assertSame('Bob', $partage['session']['repartition']['partages'][0]['joueur']);
    }

    /**
     * #263 : la mission complète est jouable de bout en bout. Chaque énigme est dans un objet d'une carte, les salles
     * requièrent des énigmes qui existent, et en ouvrant les salles au fil des résolutions, toutes les énigmes se
     * résolvent (aucune porte ni dépendance ne bloque) ; la finale, à deux, est la dernière.
     */
    public function testLaMissionCompleteSeResoutSansBlocageDeSalleEnSalle(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65/';
        $salleDeObjet = [];
        foreach ($this->mission['salles'] as $salle) {
            $carte = json_decode((string) file_get_contents($racine.$salle['carte']), true);
            $this->assertIsArray($carte, "carte de {$salle['id']}");
            foreach (array_column($carte['layers'], null, 'name')['objets']['objects'] as $o) {
                foreach ($o['properties'] ?? [] as $p) {
                    if ('id' === $p['name']) {
                        $this->assertArrayNotHasKey($p['value'], $salleDeObjet, "objet {$p['value']} dans une seule salle");
                        $salleDeObjet[$p['value']] = $salle['id'];
                    }
                }
            }
        }
        $enigmes = array_column($this->mission['enigmes'], null, 'id');
        $this->assertCount(5, $enigmes);
        $this->assertSame(['code', 'ordre', 'choix', 'zone', 'association'], array_column($this->mission['enigmes'], 'type'), 'une énigme de chaque type');
        foreach ($enigmes as $id => $e) {
            $this->assertArrayHasKey($e['objet'], $salleDeObjet, "l'objet de « $id » est sur une carte");
        }
        $requis = array_column($this->mission['salles'], 'requiert', 'id');
        foreach ($requis as $salle => $liste) {
            foreach ($liste ?? [] as $id) {
                $this->assertArrayHasKey($id, $enigmes, "la salle $salle requiert une énigme qui existe");
            }
        }

        // Partie simulée : on résout tout ce qui est accessible, jusqu'à ne plus rien pouvoir faire
        $resolues = [];
        do {
            $avant = \count($resolues);
            foreach ($enigmes as $id => $e) {
                $salleOuverte = [] === array_diff($requis[$salleDeObjet[$e['objet']]] ?? [], $resolues);
                if (!\in_array($id, $resolues, true) && $salleOuverte && [] === array_diff($e['requiert'] ?? [], $resolues)) {
                    $resolues[] = $id;
                }
            }
        } while (\count($resolues) > $avant);
        $this->assertEqualsCanonicalizing(array_keys($enigmes), $resolues, 'toutes les énigmes se résolvent');
        $this->assertSame('pli-scelle', end($resolues), 'la finale à deux est la dernière');
        $this->assertTrue($enigmes['pli-scelle']['ensemble']);
        $this->assertSame('observatoire', $salleDeObjet[$enigmes['pli-scelle']['objet']]);
    }

    /**
     * #283 : indice de coopération compté par le serveur, publié avec chaque joueur. Bob partage un indice du registre
     * qu'Alice résout ensuite (+1 pour Bob) ; la vitrine se valide à deux (+1 chacun). Les signaux ne comptent pas.
     */
    public function testIndiceDeCooperationPartageUtileEtValidationADeux(): void
    {
        $chemin = $this->partie('Alice', 'Bob');
        $bob = $this->appel('GET', "$chemin/part", 'Bob')['part'];
        $indiceDuRegistre = array_values(array_filter($bob, fn (array $e): bool => str_starts_with($e['element'], '/enigmes/'.$this->rang('registre').'/')))[0]
            ?? $this->fail('Bob détient au moins un indice du registre (répartition en tourniquet)');
        $this->appel('POST', "$chemin/partager", 'Bob', ['element' => $indiceDuRegistre['element']]);
        $this->appel('POST', "$chemin/signal", 'Alice', ['type' => 'aide', 'donnees' => ['x' => 1, 'y' => 1]]);

        $this->horloge->sleep(1);
        $session = $this->verifier($chemin, 'Alice', '1455', $this->rang('registre'))['session'];
        $this->assertSame(['Alice' => 0, 'Bob' => 1], array_column($session['players'], 'cooperation', 'name'), 'l\'indice partagé a servi ; le signal ne compte pas');

        foreach (['supports' => '2,4,3,1', 'pays-disparu' => '1991', 'etoile-du-nord' => 'F2'] as $id => $reponse) {
            $this->verifier($chemin, 'Bob', $reponse, $this->rang($id));
        }
        $this->verifier($chemin, 'Alice', '3,1,2', $this->rang('pli-scelle'));
        $fin = $this->verifier($chemin, 'Bob', '3,1,2', $this->rang('pli-scelle'))['session'];
        $this->assertSame('gagne', $fin['epreuve']['resultat']);
        $this->assertSame(['Alice' => 1, 'Bob' => 2], array_column($fin['players'], 'cooperation', 'name'), 'validation à deux : +1 chacun');
        $this->assertSame(['Alice', 'Bob'], $fin['epreuve']['resolus'][$this->rang('pli-scelle')]['participants']);
    }

    public function testLeJeuDeDonneesDeLaMissionEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('archives-oubliees', simuler: true);
        // Chargement simulé sans erreur : la configuration de la mission est validée par le schéma du manifeste
        $this->assertContains('parcours:salle-des-archives', [...$rapport['crees'], ...$rapport['misAJour']]);
    }
}
