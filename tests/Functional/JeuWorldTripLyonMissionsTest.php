<?php

namespace App\Tests\Functional;

use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\MissionsWorldTripTrait;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * WorldTrip, Lyon, décembre 1880 (#868) : les missions du parcours `lyon-1880` du jeu de données, deux nouvelles à chacun de ses trois
 * niveaux, jouées de bout en bout et jugées par le serveur, comme celles des autres villes. Le voyage est vérifié contre la scène (`interactifs/worldtrip/src/scenes/lyon/plan.json`) :
 * emplacements connus, et chaque mission faisable à son niveau.
 */
class JeuWorldTripLyonMissionsTest extends WebTestCase
{
    use MissionsWorldTripTrait;

    private const PLAN = 'interactifs/worldtrip/src/scenes/lyon/plan.json';

    private const MISSIONS = [
        'decouverte' => ['allee-noire', 'marionnette-perdue'],
        'explorateur' => ['prix-du-travail', 'mille-lumieres'],
        'troisieme' => ['trous-qui-dessinent', 'drole-de-ficelle'],
    ];

    /** Quartiers ouverts à chaque niveau : le Vieux-Lyon, puis la presqu'île, puis les Terreaux. */
    private const QUARTIERS = ['decouverte' => ['q1'], 'explorateur' => ['q1', 'q2'], 'troisieme' => ['q1', 'q2', 'q3']];

    protected function setUp(): void
    {
        $this->preparerVoyage('lyon-1880');
    }

    public function testUnRaccourciDansLeNoir(): void
    {
        $this->jouer(0, 'allee-noire', [
            ['1', '2', 'aucune flèche'],
            ['1', '2', 'Il y en a vingt-quatre'],
            ['2', '1', 'On les appelle aujourd\'hui des traboules'],
            ['lyon/banc-de-guignol', 'lyon/cour-de-la-longue-allee', 'il faut deux sortes de fils'],
        ]);
    }

    public function testGuignolADisparu(): void
    {
        $this->jouer(1, 'marionnette-perdue', [
            ['2', '1', 'Guignol naît vers 1808'],
            ['lyon/banc-de-gnafron', 'lyon/banc-de-guignol', 'se moque des puissants'],
            ['1', '3', 'un temple protestant en 1803'],
        ]);
    }

    public function testLePrixDuTravail(): void
    {
        $this->jouer(2, 'prix-du-travail', [
            ['2', '3', 'Le 26 octobre 1831, le tarif est signé'],
            ['lyon/porche-de-saint-nizier', 'lyon/cour-de-la-galerie', 'Vivre en travaillant ou mourir en combattant'],
            ['3', '1', 'Les deux peurs étaient vraies'],
            ['lyon/cour-de-la-galerie', 'lyon/porche-de-saint-nizier', 'Plus de 150 personnes sont mortes, des deux côtés'],
        ]);
    }

    public function testMillePetitesLumieres(): void
    {
        $this->jouer(3, 'mille-lumieres', [
            ['2', '1', 'la colline de Fourvière'],
            ['lyon/cour-de-la-galerie', 'lyon/caisse-de-verres', 'on danse, on rit'],
            ['1', '3', 'vers le milieu du XIXe siècle'],
        ]);
    }

    public function testLesTrousQuiDessinent(): void
    {
        $this->jouer(4, 'trous-qui-dessinent', [
            ['1', '3', 'une aiguille passe et un fil se lève'],
            ['lyon/panier-de-marrons', 'lyon/passage-des-terreaux', 'plus de 90 000'],
            ['2', '1', 'C\'est Henri IV'],
            [false, true, 'des cartes percées'],
        ]);
    }

    public function testUneDroleDeFicelle(): void
    {
        $this->jouer(5, 'drole-de-ficelle', [
            ['2', '1', 'Cela s\'appelle un funiculaire'],
            ['lyon/panier-de-marrons', 'lyon/lanterne-de-la-gare', 's\'arrête en 1967'],
            ['1', '3', 'environ quatre mètres de haut'],
        ]);
    }

    /** La mission sur 1831, et elle seule, a un ton sobre ; ni « ! » ni plaisanterie chez Lou et les personnages. */
    public function testLaMissionSur1831ResteSobre(): void
    {
        foreach ($this->voyage['destinations'][0]['missions'] as $mission) {
            $this->assertSame('prix-du-travail' === $mission['id'] ? 'sobre' : null, $mission['ton'] ?? null, $mission['id']);
            foreach ('prix-du-travail' === $mission['id'] ? $mission['etapes'] : [] as $etape) {
                $dites = [$etape['replique'], $etape['reaction'] ?? '', ...array_column($etape['choix'] ?? [], 'reaction')];
                $this->assertStringNotContainsString('!', implode(' ', $dites));
            }
        }
    }

    /** Mini-jeu (#867) chez Étienne, une fois la statue vue ; une autre conclusion pour qui l'a passé. */
    public function testLesCartonsPerces(): void
    {
        $mission = $this->voyage['destinations'][0]['missions'][4];
        $this->assertSame(['dialogue', 'collecte', 'quiz', 'mini-jeu'], array_column($mission['etapes'], 'type'));
        $this->assertSame('Regarde : le lion est complet. Et il sourit !', $mission['etapes'][3]['miniJeu']['apres']);
        $this->assertStringStartsWith('J\'ai fini les derniers cartons', $mission['conclusionSiPasse']);
    }

    /** Jusqu'à la fin du lot (#869), la ville est dans une exposition que les visiteurs ne voient pas. */
    public function testLaVilleResteCacheeDesVisiteurs(): void
    {
        $jeu = Yaml::parseFile(static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/worldtrip/jeu.yaml');
        $this->assertSame(['@exposition:lyon-en-preparation'], $jeu['parcours']['lyon-1880']['expositions']);
        $this->assertTrue($jeu['exposition']['lyon-en-preparation']['enPreparation']);
    }

    public function testLeVoyageCorrespondALaScene(): void
    {
        [$destination] = $this->voyage['destinations'];
        $this->assertSame('lyon', $destination['scene']);
        $pnj = array_column($destination['pnj'], 'emplacement');
        $objets = array_column($destination['objets'], 'emplacement');
        $tous = [...$pnj, ...$objets];
        $this->assertSame([], array_diff($tous, array_keys($this->quartiers())), 'emplacements connus de la scène');
        $this->assertSame($tous, array_unique($tous), 'un seul élément par emplacement');
        $this->assertSame(array_merge(...array_values(self::MISSIONS)), array_column($destination['missions'], 'id'),
            'l\'épreuve suit le rang : une nouvelle mission s\'ajoute à la fin');
        foreach ($destination['missions'] as $mission) {
            foreach ($mission['enChemin'] ?? [] as $lieu) {
                $this->assertContains(substr($lieu, 5), $this->lieux(), "$lieu : un lieu de la carte");
            }
            foreach ($mission['etapes'] as $k => $etape) {
                $ici = $mission['id'].', étape '.($k + 1);
                if ('collecte' === $etape['type']) {
                    // Une seule réaction pour tous les mauvais objets : aucun ne se distingue
                    $this->assertNotEmpty($etape['reaction'], $ici);
                    $this->assertArrayNotHasKey('reactions', $etape, $ici);
                    continue;
                }
                if ('mini-jeu' === $etape['type']) {
                    $this->assertSame(['cartons-perces', ['mini-jeu']], [$etape['miniJeu']['jeu'], $etape['solution']], $ici);
                    continue;
                }
                $this->assertCount(3, $etape['choix'], $ici);
                $this->assertNotContains('', array_map(static fn (array $c): string => $c['reaction'] ?? '', $etape['choix']), "$ici : chaque choix a sa réaction");
            }
        }
    }

    /** Chaque niveau se joue seul, avec ses personnages, ses objets et ses quartiers. */
    public function testChaqueMissionEstFaisableASonNiveau(): void
    {
        [$destination] = $this->voyage['destinations'];
        $quartiers = $this->quartiers();
        $duNiveau = static fn (string $champ, string $niveau): array => array_values(array_filter($destination[$champ],
            static fn (array $e): bool => \in_array($niveau, $e['niveaux'] ?? [$niveau], true)));
        foreach (self::MISSIONS as $niveau => $ids) {
            $missions = $duNiveau('missions', $niveau);
            $this->assertSame($ids, array_column($missions, 'id'), $niveau);
            $pnj = array_column($duNiveau('pnj', $niveau), 'emplacement');
            $objets = array_column($duNiveau('objets', $niveau), 'emplacement');
            $this->assertSame(['decouverte' => [5, 3], 'explorateur' => [4, 3], 'troisieme' => [5, 3]][$niveau], [\count($pnj), \count($objets)], $niveau);
            $noms = array_column($duNiveau('pnj', $niveau), 'nom');
            $this->assertSame($noms, array_unique($noms), "$niveau : un nom, une personne");
            foreach ($missions as $mission) {
                foreach ($mission['etapes'] as $k => $etape) {
                    $ici = "$niveau, {$mission['id']}, étape ".($k + 1);
                    $devant = $etape['emplacement'] ?? $mission['pnj'];
                    $this->assertContains($devant, 'quiz' === $etape['type'] ? [...$pnj, ...$objets] : $pnj, $ici);
                    $this->assertCount(3, $etape['indices'] ?? [], $ici);
                    $aRapporter = 'collecte' === $etape['type'] ? $etape['solution'] : [];
                    $this->assertSame([], array_diff($aRapporter, $objets), "$ici : un objet du niveau");
                    foreach ([$mission['pnj'], $devant, ...$aRapporter] as $emplacement) {
                        $this->assertContains($quartiers[$emplacement], self::QUARTIERS[$niveau], "$ici : $emplacement hors des quartiers du niveau");
                    }
                }
                // Les personnages absents du niveau ne sont pas cités : le joueur les chercherait en vain
                $absents = ['decouverte' => '/Pierrette|Vernay|Marguerite|Lucie|Étienne|Anthelme/', 'explorateur' => '/Joseph|Rosalie|Philibert|Lucie|Étienne|Anthelme/'][$niveau] ?? null;
                if ($absents) {
                    $this->assertDoesNotMatchRegularExpression($absents, (string) json_encode($mission, \JSON_UNESCAPED_UNICODE));
                }
            }
        }
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        $this->assertContains('parcours:lyon-1880', [...$rapport['crees'], ...$rapport['misAJour']]);
    }

    /** @return list<string> lieux de la carte */
    private function lieux(): array
    {
        return array_column(json_decode((string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/'.self::PLAN), true)['lieux'], 'id');
    }

    /** @return array<string, string> quartier de chaque emplacement de la scène */
    private function quartiers(): array
    {
        $plan = json_decode((string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/'.self::PLAN), true);
        $trouves = [];
        foreach ($plan['emplacements'] as $e) {
            foreach ($plan['quartiers'] as $q) {
                $dedans = false;
                $sommets = $q['polygone'];
                foreach ($sommets as $i => [$xa, $za]) {
                    [$xb, $zb] = $sommets[($i + 1) % \count($sommets)];
                    if (($za > $e['z']) !== ($zb > $e['z']) && $e['x'] < ($xb - $xa) * ($e['z'] - $za) / ($zb - $za) + $xa) {
                        $dedans = !$dedans;
                    }
                }
                if ($dedans) {
                    $trouves['lyon/'.$e['id']] = $q['id'];
                    break;
                }
            }
        }

        return $trouves;
    }
}
