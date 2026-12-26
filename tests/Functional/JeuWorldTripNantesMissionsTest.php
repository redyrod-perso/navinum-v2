<?php

namespace App\Tests\Functional;

use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\MissionsWorldTripTrait;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * WorldTrip, Nantes vers 1880 (#667) : les missions du parcours `nantes-1880` du jeu de données, quatre au niveau
 * Explorateur et deux plus courtes en Découverte, jouées de bout en bout et jugées par le serveur, comme celles de
 * Bordeaux. Le voyage est vérifié contre la scène (`interactifs/worldtrip/src/scenes/nantes/plan.json`) :
 * emplacements connus, et chaque mission faisable avec les seuls quartiers ouverts quand vient son tour.
 */
class JeuWorldTripNantesMissionsTest extends WebTestCase
{
    use MissionsWorldTripTrait;

    private const PLAN = 'interactifs/worldtrip/src/scenes/nantes/plan.json';

    private const MISSIONS = [
        'explorateur' => ['tramway-sans-chevaux', 'boite-de-sardines', 'visages-de-pierre', 'chantier-de-la-cathedrale'],
        'decouverte' => ['tramway-decouverte', 'ile-au-milieu-de-la-ville'],
    ];

    protected function setUp(): void
    {
        $this->preparerVoyage('nantes-1880');
    }

    public function testLeTramwaySansChevaux(): void
    {
        $this->jouer(0, 'tramway-sans-chevaux', [
            ['1', '3', 'réservoirs'],
            ['nantes/quai-turenne', 'nantes/billet-commerce', '12 février 1879'],
            ['2', '1', 'Cassard'],
        ]);
    }

    public function testLaBoiteDeSardines(): void
    {
        $this->jouer(1, 'boite-de-sardines', [
            ['1', '2', 'Nicolas Appert'],
            ['nantes/caisse-de-sardines', 'nantes/caisse-de-fer-blanc', 'à la main'],
            ['nantes/caisse-de-fer-blanc', 'nantes/caisse-de-sardines', '200 000 boîtes'],
            ['1', '3', 'Henri Driollet'],
        ]);
    }

    public function testLesVisagesDePierre(): void
    {
        $this->jouer(2, 'visages-de-pierre', [
            ['1', '2', 'Pierre Rousseau'],
            ['nantes/billet-commerce', 'nantes/quai-turenne', 'connaître la vérité'],
            ['3', '1', 'un mémorial'],
        ]);
    }

    public function testLePlusLongChantierDeNantes(): void
    {
        $this->jouer(3, 'chantier-de-la-cathedrale', [
            ['2', '3', '457 ans'],
            ['nantes/caisse-de-fer-blanc', 'nantes/chantier-de-la-cathedrale', 'style gothique'],
            ['3', '2', 'Anne de Bretagne'],
            ['1', '3', 'quatre de ses affluents'],
        ]);
    }

    public function testDecouverteLeTramwaySansChevaux(): void
    {
        $this->jouer(4, 'tramway-decouverte', [
            ['1', '3', 'pas de crottin'],
            ['3', '1', 'tout vient de la mer'],
        ]);
    }

    public function testDecouverteLIleAuMilieuDeLaVille(): void
    {
        $this->jouer(5, 'ile-au-milieu-de-la-ville', [
            ['2', '1', 'plusieurs bras'],
            ['nantes/billet-commerce', 'nantes/cale-de-la-petite-hollande', 'cinquantaine de kilomètres'],
        ]);
    }

    public function testLeVoyageCorrespondALaScene(): void
    {
        [$destination] = $this->voyage['destinations'];
        $this->assertSame('nantes', $destination['scene']);
        $pnj = array_column($destination['pnj'], 'emplacement');
        $objets = array_column($destination['objets'], 'emplacement');
        $tous = [...$pnj, ...$objets];
        $this->assertSame([], array_diff($tous, array_keys($this->quartiers())), 'emplacements connus de la scène');
        $this->assertSame($tous, array_unique($tous), 'un seul élément par emplacement');
        $this->assertSame([...self::MISSIONS['explorateur'], ...self::MISSIONS['decouverte']], array_column($destination['missions'], 'id'),
            'l\'épreuve suit le rang : une nouvelle mission s\'ajoute à la fin');
        foreach ($destination['missions'] as $mission) {
            foreach ($mission['etapes'] as $k => $etape) {
                $ici = $mission['id'].', étape '.($k + 1);
                if ('collecte' === $etape['type']) {
                    // Une seule réaction pour tous les mauvais objets : aucun ne se distingue
                    $this->assertNotEmpty($etape['reaction'], $ici);
                    $this->assertArrayNotHasKey('reactions', $etape, $ici);
                    continue;
                }
                $this->assertCount(3, $etape['choix'], $ici);
                $this->assertNotContains('', array_map(static fn (array $c): string => $c['reaction'] ?? '', $etape['choix']), "$ici : chaque choix a sa réaction");
            }
        }
    }

    /** Chaque niveau se joue seul, et aucune mission ne demande un quartier que les précédentes n'ont pas ouvert. */
    public function testChaqueMissionEstFaisableQuandVientSonTour(): void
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
            $this->assertSame('decouverte' === $niveau ? [2, 3] : [7, 6], [\count($pnj), \count($objets)], $niveau);
            $noms = array_column($duNiveau('pnj', $niveau), 'nom');
            $this->assertSame($noms, array_unique($noms), "$niveau : un nom, une personne");
            foreach ($missions as $rang => $mission) {
                foreach ($mission['etapes'] as $k => $etape) {
                    $ici = "$niveau, {$mission['id']}, étape ".($k + 1);
                    $devant = $etape['emplacement'] ?? $mission['pnj'];
                    $this->assertContains($devant, 'quiz' === $etape['type'] ? [...$pnj, ...$objets] : $pnj, $ici);
                    $this->assertCount('decouverte' === $niveau ? 3 : 2, $etape['indices'], $ici);
                    $aRapporter = 'collecte' === $etape['type'] ? $etape['solution'] : [];
                    $this->assertSame([], array_diff($aRapporter, $objets), "$ici : un objet du niveau");
                    foreach ([$mission['pnj'], $devant, ...$aRapporter] as $emplacement) {
                        ['id' => $quartier, 'ouvreApres' => $apres] = $quartiers[$emplacement];
                        $this->assertLessThanOrEqual($rang, $apres, "$ici : $emplacement ($quartier) encore fermé");
                        if ('decouverte' === $niveau) {
                            $this->assertSame('q1', $quartier, "$ici : $emplacement hors du cœur du port");
                        }
                    }
                }
                // Les personnages absents du niveau ne sont pas cités : le joueur les chercherait en vain
                if ('decouverte' === $niveau) {
                    $this->assertDoesNotMatchRegularExpression('/Anselme|Perrine|Émile|Hortense|Mathurin/', (string) json_encode($mission, \JSON_UNESCAPED_UNICODE));
                }
            }
        }
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        $this->assertContains('parcours:nantes-1880', [...$rapport['crees'], ...$rapport['misAJour']]);
    }

    /** @return array<string, array{id: string, ouvreApres: int}> quartier de chaque emplacement de la scène */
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
                    $trouves['nantes/'.$e['id']] = ['id' => $q['id'], 'ouvreApres' => $q['ouvreApres'] ?? 0];
                    break;
                }
            }
        }

        return $trouves;
    }
}
