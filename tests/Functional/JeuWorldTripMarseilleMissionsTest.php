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
 * WorldTrip, Marseille vers 1880 (#493) : les missions du premier voyage (jeu de données `data/jeux/worldtrip`,
 * parcours `marseille-1880`), quatre au niveau Explorateur et deux plus courtes en Découverte (#573), faites des étapes existantes (quiz, dialogue, collecte) et jugées par l'épreuve du
 * serveur, comme les missions du marché (JeuWorldTripMissionsTest) : rien de nouveau dans le socle. Un scénario par
 * mission, joué comme le jeu (`src/partie.js`) : une erreur, puis la bonne réponse à chaque étape, l'explication
 * révélée après la réussite seulement, la partie finie à la dernière étape. Le voyage est aussi vérifié contre la scène
 * (`interactifs/worldtrip/src/scenes/marseille/plan.json`) : emplacements connus, PNJ et objets à leur place,
 * quartiers ouverts après la 1re et la 2e mission.
 */
class JeuWorldTripMarseilleMissionsTest extends WebTestCase
{
    use JoueursTrait;

    private const MANIFESTE = 'public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a/navinum.json';
    private const JEU = 'data/jeux/worldtrip/jeu.yaml';
    private const PLAN = 'interactifs/worldtrip/src/scenes/marseille/plan.json';

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;
    /** @var array<string, mixed> configuration du placement « Marseille vers 1880 » */
    private array $voyage;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-18 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (): string => 'id'));
        $this->s = bin2hex(random_bytes(4));

        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $manifeste = json_decode((string) file_get_contents("$racine/".self::MANIFESTE), true);
        $this->voyage = Yaml::parseFile("$racine/".self::JEU)['parcours']['marseille-1880']['interactifs'][0]['config'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('WorldTrip Marseille '.$this->s)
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

    /**
     * Joue la mission de rang `$rang` comme le jeu : partie solo, épreuve `/destinations/0/missions/<rang>/etapes`. Pour
     * chaque étape, `[mauvaise réponse, bonne réponse, extrait de l'explication]` : la mauvaise est refusée sans rien
     * révéler, la bonne est acceptée avec son explication ; la partie finit à la dernière étape.
     *
     * @param list<array{0: string, 1: string, 2: string}> $etapes
     */
    private function jouer(int $rang, string $id, array $etapes): void
    {
        $joueur = 'J'.$rang;
        $nom = 'Mission '.$this->s.' '.$joueur;
        $this->appel('POST', '/api/session/create', $joueur, ['playerName' => $joueur, 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        $this->appel('POST', "$chemin/start", $joueur, ['playerName' => $joueur, 'variante' => $id, 'epreuve' => "/destinations/0/missions/$rang/etapes"]);
        $this->assertResponseIsSuccessful();
        $session = $this->appel('GET', $chemin, $joueur)['session'];
        $this->assertSame(\count($etapes), $session['epreuve']['total']);
        $this->assertSame($id, $session['variante']);

        foreach ($etapes as $k => [$faux, $juste, $extrait]) {
            $refus = $this->appel('POST', "$chemin/verifier", $joueur, ['reponse' => $faux, 'element' => $k]);
            $this->assertFalse($refus['juste'], "$id, étape $k : « $faux » refusé");
            $this->assertNull($refus['revele'] ?? null, 'aucune explication avant la réussite');
            $this->assertStringNotContainsString($extrait, (string) $this->client->getResponse()->getContent());
            $succes = $this->appel('POST', "$chemin/verifier", $joueur, ['reponse' => $juste, 'element' => $k]);
            $this->assertTrue($succes['juste'], "$id, étape $k : « $juste » accepté");
            $this->assertStringContainsString($extrait, $succes['revele']['explication']);
            $this->assertSame($k + 1, $succes['session']['players'][0]['score'], 'l\'étape en cours du jeu = le score');
            $fin = $succes['session']['epreuve']['fin'];
            $k === \count($etapes) - 1 ? $this->assertNotNull($fin, "$id réussie : partie finie") : $this->assertNull($fin);
        }
    }

    public function testLePasseurDe1880DialogueTraverseeQuiz(): void
    {
        $this->jouer(0, 'passeur-de-1880', [
            ['1', '2', 'tour du port à pied'],
            ['1', '2', 'juin 1880'],
        ]);
    }

    public function testLesCoursesDuRestaurateurSurLesTroisMarches(): void
    {
        $this->jouer(1, 'courses-du-restaurateur', [
            ['1', '2', 'marché couvert du poisson'],
            ['marseille/milieu-du-quai', 'marseille/etal-delacroix', 'soupe des pêcheurs'],
            ['marseille/etal-delacroix', 'marseille/etal-des-capucins', 'bâtie en 1837'],
            ['marseille/place-aux-huiles', 'marseille/milieu-du-quai', 'canal de Suez'],
            ['3', '1', 'Bourse du travail'],
        ]);
    }

    public function testLaPatenteDeSanteLibrePratiqueOuQuarantaine(): void
    {
        $this->jouer(2, 'patente-de-sante', [
            ['2', '1', 'Grand-Saint-Antoine'],
            ['1', '2', 'mis en quarantaine'],
            ['marseille/rue-des-muettes', 'marseille/quai-de-la-consigne', 'ouvert en 1869'],
        ]);
    }

    public function testUneAdresseDansLePanierDApresLesPlaquesDeRue(): void
    {
        $this->jouer(3, 'adresse-dans-le-panier', [
            ['2', '1', 'une plaque donne le nom des rues'],
            ['marseille/etal-des-capucins', 'marseille/rue-des-muettes', 'plaques de rue'],
            ['2', '1', 'chanvre en provençal'],
        ]);
    }

    public function testDecouverteLePasseurDe1880(): void
    {
        $this->jouer(4, 'passeur-de-1880-decouverte', [
            ['3', '2', 'tour du port à pied'],
            ['3', '2', 'juin 1880'],
        ]);
    }

    public function testDecouverteLesCoursesDuRestaurateurEnDeuxEtapes(): void
    {
        $this->jouer(5, 'courses-decouverte', [
            ['marseille/etal-des-capucins', 'marseille/etal-delacroix', 'soupe des pêcheurs'],
            ['1', '2', 'marché couvert du poisson'],
        ]);
    }

    /** #573 : chaque niveau est jouable seul (rien d'une mission n'est réservé à l'autre) et Explorateur garde ses missions. */
    public function testChaqueNiveauADesMissionsFaitesDeSesPersonnagesEtDeSesObjets(): void
    {
        [$destination] = $this->voyage['destinations'];
        $duNiveau = static fn (string $champ, string $niveau): array => array_values(array_filter($destination[$champ],
            static fn (array $e): bool => \in_array($e['niveaux'], [[], [$niveau]], true)));
        $missions = [
            'decouverte' => ['passeur-de-1880-decouverte', 'courses-decouverte'],
            'explorateur' => ['passeur-de-1880', 'courses-du-restaurateur', 'patente-de-sante', 'adresse-dans-le-panier'],
        ];
        foreach ($missions as $niveau => $ids) {
            $this->assertSame($ids, array_column($duNiveau('missions', $niveau), 'id'), $niveau);
            $pnj = array_column($duNiveau('pnj', $niveau), 'emplacement');
            $objets = array_column($duNiveau('objets', $niveau), 'emplacement');
            $this->assertSame('decouverte' === $niveau ? [5, 4] : [7, 6], [\count($pnj), \count($objets)], $niveau);
            foreach ($duNiveau('missions', $niveau) as $mission) {
                $this->assertContains($mission['pnj'], $pnj, $mission['id']);
                foreach ($mission['etapes'] as $k => $etape) {
                    $ici = $mission['id'].', étape '.($k + 1);
                    $this->assertContains($etape['emplacement'] ?? $mission['pnj'], [...$pnj, ...$objets], $ici);
                    if ('collecte' === $etape['type']) {
                        $this->assertSame([], array_diff($etape['solution'], $objets), $ici);
                    }
                    if ('decouverte' === $niveau) {
                        $this->assertCount(3, $etape['indices'], "$ici : 3 indices");
                    }
                }
                // Les personnages absents du niveau ne sont pas cités : le joueur les chercherait en vain
                if ('decouverte' === $niveau) {
                    $this->assertDoesNotMatchRegularExpression('/Consigne|officier|Lazare|Titin|Panier/', (string) json_encode($mission, \JSON_UNESCAPED_UNICODE));
                }
            }
        }
    }

    public function testLeVoyageCorrespondALaSceneEtOuvreLesQuartiersMissionApresMission(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $plan = json_decode((string) file_get_contents("$racine/".self::PLAN), true);
        $emplacements = array_map(static fn (array $e): string => 'marseille/'.$e['id'], $plan['emplacements']);
        // Le Panier et l'entrée du port après la 1re mission, la rive sud après la 2e (src/logique/quartiers.js)
        $this->assertSame(['q1' => null, 'q2' => 1, 'q3' => 2], array_column(array_map(
            static fn (array $q): array => ['id' => $q['id'], 'ouvre' => $q['ouvreApres'] ?? null], $plan['quartiers']), 'ouvre', 'id'));

        [$destination] = $this->voyage['destinations'];
        $this->assertSame('marseille', $destination['scene']);
        $pnj = array_column($destination['pnj'], 'emplacement');
        $objets = array_column($destination['objets'], 'emplacement');
        $tous = [...$pnj, ...$objets];
        $this->assertSame([], array_diff($tous, $emplacements), 'emplacements connus de la scène');
        $this->assertSame($tous, array_unique($tous), 'un seul élément par emplacement');
        $this->assertCount(7, $pnj);
        $this->assertCount(6, $objets);

        // Rosa devient poissonnière, Marco le patron du ferry-boat (#486, q88) ; tous en costume de 1880
        $parNom = array_column($destination['pnj'], null, 'nom');
        $this->assertSame(['poissonnière', 'marseille/halles-delacroix'], [$parNom['Rosa']['metier'], $parNom['Rosa']['emplacement']]);
        $this->assertSame(['patron du ferry-boat', 'marseille/embarcadere-hotel-de-ville'], [$parNom['Marco']['metier'], $parNom['Marco']['emplacement']]);
        $this->assertSame(['passeur', 'restaurateur', 'cordier', 'poissonniere', 'marchande1880', 'officier', 'portefaix'], array_column($destination['pnj'], 'apparence'));

        $missions = $destination['missions'];
        $this->assertSame(['passeur-de-1880', 'courses-du-restaurateur', 'patente-de-sante', 'adresse-dans-le-panier', 'passeur-de-1880-decouverte', 'courses-decouverte'],
            array_column($missions, 'id'), 'l\'épreuve suit le rang : une nouvelle mission s\'ajoute à la fin');
        foreach ($missions as $mission) {
            $this->assertContains($mission['pnj'], $pnj, $mission['id'].' : confiée par un PNJ du voyage');
            foreach ($mission['etapes'] as $k => $etape) {
                $ici = $mission['id'].', étape '.($k + 1);
                if (isset($etape['emplacement'])) {
                    $this->assertContains($etape['emplacement'], 'quiz' === $etape['type'] ? $tous : $pnj, $ici);
                }
                if ('collecte' === $etape['type']) {
                    $this->assertSame([], array_diff($etape['solution'], $objets), "$ici : un objet du voyage à rapporter");
                    // Une seule réaction pour tous les mauvais objets : aucun ne se distingue
                    $this->assertNotEmpty($etape['reaction'], $ici);
                    $this->assertArrayNotHasKey('reactions', $etape, $ici);
                    continue;
                }
                $this->assertCount(3, $etape['choix'], $ici);
                $this->assertNotContains('', array_map(static fn (array $c): string => $c['reaction'] ?? '', $etape['choix']), "$ici : chaque choix a sa réaction");
            }
        }
        // Le cordage du Panier est bien au coin de la rue du Panier et de la rue des Muettes : une plaque y est posée
        $plaques = json_decode((string) file_get_contents("$racine/interactifs/worldtrip/src/scenes/marseille/plaques.json"), true)['plaques'];
        $coin = array_values(array_filter($plaques, static fn (array $p): bool => [] === array_diff(['Rue du Panier', 'Rue des Muettes'], $p['noms'])));
        $this->assertCount(1, $coin);
        $porte = array_values(array_filter($plan['emplacements'], static fn (array $e): bool => 'rue-des-muettes' === $e['id']))[0];
        $this->assertLessThan(5, hypot($porte['x'] - $coin[0]['x'], $porte['z'] - $coin[0]['z']));
    }

    public function testLaConfigurationPubliqueNeContientNiSolutionNiIndiceNiExplication(): void
    {
        $publique = $this->jeu->configurationPublique($this->voyage);
        $publie = (string) json_encode($publique, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        $this->assertCount(6, $publique['destinations'][0]['missions']);
        foreach ($publique['destinations'][0]['missions'] as $mission) {
            foreach ($mission['etapes'] as $etape) {
                foreach (['solution', 'indices', 'explication'] as $champ) {
                    $this->assertArrayNotHasKey($champ, $etape, "« $champ » ne doit pas partir au navigateur");
                }
            }
        }
        foreach ($this->voyage['destinations'][0]['missions'] as $mission) {
            foreach ($mission['etapes'] as $etape) {
                foreach ([$etape['explication'], ...$etape['indices']] as $secret) {
                    $this->assertStringNotContainsString($secret, $publie);
                }
                // La réplique du compagnon (publique) ne trahit pas la bonne réponse
                $bonnes = array_map(static fn (string $n): string => $etape['choix'][(int) $n - 1]['texte'] ?? $n, $etape['solution']);
                foreach ($bonnes as $bonne) {
                    $this->assertStringNotContainsString($bonne, $etape['replique']);
                }
            }
        }
        $manifeste = (string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/'.self::MANIFESTE);
        $this->assertStringNotContainsString('patente-de-sante', $manifeste);
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        // Chargement simulé sans erreur : la configuration est validée par le schéma du manifeste (8 missions au plus)
        $this->assertContains('parcours:marseille-1880', [...$rapport['crees'], ...$rapport['misAJour']]);
    }
}
