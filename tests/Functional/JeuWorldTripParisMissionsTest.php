<?php

namespace App\Tests\Functional;

use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\MissionsWorldTripTrait;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * WorldTrip, Paris, juillet 1880 (#759) : les missions du parcours `paris-1880` du jeu de données, deux nouvelles à chacun de ses trois
 * niveaux, jouées de bout en bout et jugées par le serveur, comme celles des autres villes. Le voyage est vérifié contre la scène (`interactifs/worldtrip/src/scenes/paris/plan.json`) :
 * emplacements connus, et chaque mission faisable à son niveau.
 */
class JeuWorldTripParisMissionsTest extends WebTestCase
{
    use MissionsWorldTripTrait;

    private const PLAN = 'interactifs/worldtrip/src/scenes/paris/plan.json';

    private const MISSIONS = [
        'decouverte' => ['premiere-fete', 'vrai-ou-faux-moyen-age'],
        'explorateur' => ['vieilles-rues', 'rien-ne-se-perd'],
        'troisieme' => ['ville-brulee', 'tour-introuvable'],
    ];

    /** Quartiers ouverts à chaque niveau : l'île, puis la rive droite, puis toute la ville. */
    private const QUARTIERS = ['decouverte' => ['q1'], 'explorateur' => ['q1', 'q2'], 'troisieme' => ['q1', 'q2', 'q3', 'q4']];

    protected function setUp(): void
    {
        $this->preparerVoyage('paris-1880');
    }

    public function testLaPremiereFete(): void
    {
        $this->jouer(0, 'premiere-fete', [
            ['1', '2', 'La loi date du 6 juillet 1880'],
            ['paris/notre-dame-tour', 'paris/pont-neuf-caisse', 'Il a fallu faire vite'],
            ['1', '3', 'la loi donne le jour, sans l\'année'],
        ]);
    }

    public function testVraiOuFauxMoyenAge(): void
    {
        $this->jouer(1, 'vrai-ou-faux-moyen-age', [
            ['2', '1', 'Le Pont Neuf est fini en 1607'],
            [false, true, 'quinze grandes verrières'],
            ['1', '3', 'Celle-ci date de 1859'],
            ['paris/pont-neuf-caisse', 'paris/notre-dame-tour', 'Viollet-le-Duc, ajoute aussi'],
            ['3', '1', 'les rois de Juda'],
        ]);
    }

    /** Mini-jeu (#851) : dans la mission d'Augustine, devant elle, entre deux questions qui se jouent au même endroit : aucun pas de plus. */
    public function testRayonDeSoleilSansDetour(): void
    {
        $mission = $this->voyage['destinations'][0]['missions'][1];
        $this->assertSame(['quiz', 'mini-jeu', 'quiz', 'collecte', 'dialogue'], array_column($mission['etapes'], 'type'));
        $this->assertArrayNotHasKey('emplacement', $mission['etapes'][1]);
        $this->assertArrayNotHasKey('aVoir', $mission['etapes'][1]);
        $this->assertSame('Regarde le sol : on marche sur les couleurs !', $mission['etapes'][1]['miniJeu']['apres']);
        $this->assertContains('paris/palais-de-justice', $mission['enChemin'], 'le joueur vient de longer la chapelle');
    }

    public function testLesVieillesRues(): void
    {
        $this->jouer(2, 'vieilles-rues', [
            ['1', '2', 'le préfet Haussmann'],
            ['2', '1', 'Il ne reste que son clocher'],
            ['paris/quai-de-gesvres', 'paris/place-du-chatelet-fontaine', 'beaucoup de petites églises ont disparu'],
            ['3', '1', 'Les deux sont vrais en même temps'],
        ]);
    }

    public function testRienNeSePerd(): void
    {
        $this->jouer(3, 'rien-ne-se-perd', [
            ['1', '2', 'le bois les a remplacés'],
            ['paris/place-du-chatelet-fontaine', 'paris/quai-de-gesvres', 'les os pour la colle'],
            ['1', '2', 'Eugène Poubelle'],
        ]);
    }

    public function testLaVilleBrulee(): void
    {
        $this->jouer(4, 'ville-brulee', [
            ['1', '3', 'une guerre civile'],
            ['paris/quai-de-gesvres', 'paris/ruines-des-tuileries', 'Antoine est un personnage imaginé'],
            ['1', '2', 'de 6 000 à 20 000 morts'],
            ['3', '1', 'Celle du 11 juillet 1880'],
        ]);
    }

    public function testLaTourIntrouvable(): void
    {
        $this->jouer(5, 'tour-introuvable', [
            ['1', '2', 'En 1878, l\'Exposition universelle'],
            ['2', '3', 'de 1887 à 1889'],
        ]);
    }

    /** La mission sur la Commune, et elle seule, a un ton sobre ; ni « ! » ni plaisanterie chez Lou et Eugénie. */
    public function testLaMissionSurLaCommuneResteSobre(): void
    {
        foreach ($this->voyage['destinations'][0]['missions'] as $mission) {
            $this->assertSame('ville-brulee' === $mission['id'] ? 'sobre' : null, $mission['ton'] ?? null, $mission['id']);
            foreach ('ville-brulee' === $mission['id'] ? $mission['etapes'] : [] as $etape) {
                $dites = [$etape['replique'], $etape['reaction'] ?? '', ...array_column($etape['choix'] ?? [], 'reaction')];
                $this->assertStringNotContainsString('!', implode(' ', $dites));
            }
        }
    }

    public function testLeVoyageCorrespondALaScene(): void
    {
        [$destination] = $this->voyage['destinations'];
        $this->assertSame('paris', $destination['scene']);
        $pnj = array_column($destination['pnj'], 'emplacement');
        $objets = array_column($destination['objets'], 'emplacement');
        $tous = [...$pnj, ...$objets];
        $this->assertSame([], array_diff($tous, array_keys($this->quartiers())), 'emplacements connus de la scène');
        $this->assertSame($tous, array_unique($tous), 'un seul élément par emplacement');
        $this->assertSame(array_merge(...array_values(self::MISSIONS)), array_column($destination['missions'], 'id'),
            'l\'épreuve suit le rang : une nouvelle mission s\'ajoute à la fin');
        foreach ($destination['missions'] as $mission) {
            foreach ($mission['enChemin'] ?? [] as $lieu) {
                $this->assertContains(substr($lieu, 6), $this->lieux(), "$lieu : un lieu de la carte");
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
                    $this->assertSame(['rayon-de-soleil', ['mini-jeu']], [$etape['miniJeu']['jeu'], $etape['solution']], $ici);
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
            $this->assertSame(['decouverte' => [2, 2], 'explorateur' => [4, 4], 'troisieme' => [6, 5]][$niveau], [\count($pnj), \count($objets)], $niveau);
            $noms = array_column($duNiveau('pnj', $niveau), 'nom');
            $this->assertSame($noms, array_unique($noms), "$niveau : un nom, une personne");
            foreach ($missions as $mission) {
                foreach ($mission['etapes'] as $k => $etape) {
                    $ici = "$niveau, {$mission['id']}, étape ".($k + 1);
                    $devant = $etape['emplacement'] ?? $mission['pnj'];
                    $this->assertContains($devant, 'quiz' === $etape['type'] ? [...$pnj, ...$objets] : $pnj, $ici);
                    $this->assertCount('mini-jeu' === $etape['type'] ? 0 : 3, $etape['indices'] ?? [], $ici);
                    $aRapporter = 'collecte' === $etape['type'] ? $etape['solution'] : [];
                    $this->assertSame([], array_diff($aRapporter, $objets), "$ici : un objet du niveau");
                    foreach ([$mission['pnj'], $devant, ...$aRapporter] as $emplacement) {
                        $this->assertContains($quartiers[$emplacement], self::QUARTIERS[$niveau], "$ici : $emplacement hors des quartiers du niveau");
                    }
                }
                // Les personnages absents du niveau ne sont pas cités : le joueur les chercherait en vain
                $absents = ['decouverte' => '/Baptiste|Ernest|Eugénie|Léon/', 'explorateur' => '/Eugénie|Léon/'][$niveau] ?? null;
                if ($absents) {
                    $this->assertDoesNotMatchRegularExpression($absents, (string) json_encode($mission, \JSON_UNESCAPED_UNICODE));
                }
            }
        }
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        $this->assertContains('parcours:paris-1880', [...$rapport['crees'], ...$rapport['misAJour']]);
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
                    $trouves['paris/'.$e['id']] = $q['id'];
                    break;
                }
            }
        }

        return $trouves;
    }
}
