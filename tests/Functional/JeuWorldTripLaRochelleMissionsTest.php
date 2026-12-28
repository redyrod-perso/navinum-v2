<?php

namespace App\Tests\Functional;

use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\MissionsWorldTripTrait;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * WorldTrip, La Rochelle vers 1880 (#724) : les missions du parcours `la-rochelle-1880` du jeu de données, deux au premier
 * niveau et deux nouvelles au second, jouées de bout en bout et jugées par le serveur, comme celles de Nantes. Le voyage est vérifié contre la scène (`interactifs/worldtrip/src/scenes/la-rochelle/plan.json`) :
 * emplacements connus, et chaque mission faisable à son niveau.
 */
class JeuWorldTripLaRochelleMissionsTest extends WebTestCase
{
    use MissionsWorldTripTrait;

    private const PLAN = 'interactifs/worldtrip/src/scenes/la-rochelle/plan.json';

    private const MISSIONS = [
        'decouverte' => ['port-qui-se-vide', 'nouveau-port'],
        'explorateur' => ['derriere-la-facade', 'ville-assiegee'],
    ];

    protected function setUp(): void
    {
        $this->preparerVoyage('la-rochelle-1880');
    }

    public function testLePortQuiSeVide(): void
    {
        $this->jouer(0, 'port-qui-se-vide', [
            ['2', '1', 'la marée basse'],
            ['la-rochelle/filet-de-peche', 'la-rochelle/registre-des-marees', 'plus de cinq mètres'],
            ['1', '2', 'un bassin à flot'],
            ['2', '3', 'une chasse'],
        ]);
    }

    public function testUnPortPourDemain(): void
    {
        $this->jouer(1, 'nouveau-port', [
            ['3', '1', 'la Chambre de commerce demande'],
            ['la-rochelle/registre-des-marees', 'la-rochelle/carte-des-fonds', 'Bouquet de La Grye'],
            ['1', '3', 'le 2 avril 1880'],
            ['3', '2', 'août 1890'],
        ]);
    }

    public function testDerriereLaFacade(): void
    {
        $this->jouer(2, 'derriere-la-facade', [
            ['3', '2', 'une sucrerie à Saint-Domingue'],
            ['la-rochelle/recit-du-siege', 'la-rochelle/liste-des-navires', 'achat et la vente'],
            ['1', '3', '27 avril 1848'],
        ]);
    }

    public function testLaVilleAssiegee(): void
    {
        $this->jouer(3, 'ville-assiegee', [
            ['1', '2', 'les secours venus'],
            ['la-rochelle/liste-des-navires', 'la-rochelle/recit-du-siege', '28 octobre 1628'],
            ['2', '1', 'Les murailles sont rasées'],
            ['1', '3', 'une étude de 2014'],
        ]);
    }

    /** La mission sur l'esclavage, et elle seule, a un ton sobre ; ni « ! » ni plaisanterie chez Lou et Adèle. */
    public function testLaMissionSurLEsclavageResteSobre(): void
    {
        foreach ($this->voyage['destinations'][0]['missions'] as $mission) {
            $this->assertSame('derriere-la-facade' === $mission['id'] ? 'sobre' : null, $mission['ton'] ?? null, $mission['id']);
            foreach ('derriere-la-facade' === $mission['id'] ? $mission['etapes'] : [] as $etape) {
                $dites = [$etape['replique'], $etape['reaction'] ?? '', ...array_column($etape['choix'] ?? [], 'reaction')];
                $this->assertStringNotContainsString('!', implode(' ', $dites));
            }
        }
    }

    public function testLeVoyageCorrespondALaScene(): void
    {
        [$destination] = $this->voyage['destinations'];
        $this->assertSame('la-rochelle', $destination['scene']);
        $pnj = array_column($destination['pnj'], 'emplacement');
        $objets = array_column($destination['objets'], 'emplacement');
        $tous = [...$pnj, ...$objets];
        $this->assertSame([], array_diff($tous, array_keys($this->quartiers())), 'emplacements connus de la scène');
        $this->assertSame($tous, array_unique($tous), 'un seul élément par emplacement');
        $this->assertSame(array_merge(...array_values(self::MISSIONS)), array_column($destination['missions'], 'id'),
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
            $this->assertSame('decouverte' === $niveau ? [4, 3] : [6, 5], [\count($pnj), \count($objets)], $niveau);
            $noms = array_column($duNiveau('pnj', $niveau), 'nom');
            $this->assertSame($noms, array_unique($noms), "$niveau : un nom, une personne");
            foreach ($missions as $mission) {
                foreach ($mission['etapes'] as $k => $etape) {
                    $ici = "$niveau, {$mission['id']}, étape ".($k + 1);
                    $devant = $etape['emplacement'] ?? $mission['pnj'];
                    $this->assertContains($devant, 'quiz' === $etape['type'] ? [...$pnj, ...$objets] : $pnj, $ici);
                    $this->assertCount(3, $etape['indices'], $ici);
                    $aRapporter = 'collecte' === $etape['type'] ? $etape['solution'] : [];
                    $this->assertSame([], array_diff($aRapporter, $objets), "$ici : un objet du niveau");
                    foreach ([$mission['pnj'], $devant, ...$aRapporter] as $emplacement) {
                        // Au second niveau, toute la ville est ouverte dès l'arrivée (#697)
                        if ('decouverte' === $niveau) {
                            $this->assertSame('q1', $quartiers[$emplacement], "$ici : $emplacement hors du port");
                        }
                    }
                }
                // Les personnages absents du niveau ne sont pas cités : le joueur les chercherait en vain
                if ('decouverte' === $niveau) {
                    $this->assertDoesNotMatchRegularExpression('/Samuel|Adèle/', (string) json_encode($mission, \JSON_UNESCAPED_UNICODE));
                }
            }
        }
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        $this->assertContains('parcours:la-rochelle-1880', [...$rapport['crees'], ...$rapport['misAJour']]);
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
                    $trouves['la-rochelle/'.$e['id']] = $q['id'];
                    break;
                }
            }
        }

        return $trouves;
    }
}
