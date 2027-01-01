<?php

namespace App\Tests\Functional;

use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\MissionsWorldTripTrait;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * WorldTrip, Bordeaux vers 1880 (#557) : les missions du parcours `bordeaux-1880` du jeu de données, trois au nord au
 * premier niveau et trois au sud au second (#745, #852), jouées de bout en bout et jugées par le serveur, comme celles de
 * Marseille. Le voyage est vérifié contre la scène (`interactifs/worldtrip/src/scenes/bordeaux/plan.json`) :
 * emplacements connus, et chaque mission faisable à son niveau.
 */
class JeuWorldTripBordeauxMissionsTest extends WebTestCase
{
    use MissionsWorldTripTrait;

    private const PLAN = 'interactifs/worldtrip/src/scenes/bordeaux/plan.json';

    private const MISSIONS = [
        'decouverte' => ['premier-tramway-decouverte', 'chai-du-negociant', 'lever-de-rideau'],
        'explorateur' => ['gabarrier-decouverte', 'jambes-du-sonneur', 'cloche-de-la-ville'],
    ];

    protected function setUp(): void
    {
        $this->preparerVoyage('bordeaux-1880');
    }

    public function testLeChaiDuNegociant(): void
    {
        $this->jouer(1, 'chai-du-negociant', [
            ['2', '1', 'phylloxéra'],
            ['bordeaux/quai-du-merrain', 'bordeaux/devant-la-tonnellerie', 'elle roule'],
            ['3', '2', '900 litres'],
        ]);
    }

    public function testLaClocheDeLaVille(): void
    {
        $this->jouer(5, 'cloche-de-la-ville', [
            ['2', '1', 'beffroi'],
            ['bordeaux/quai-du-merrain', 'bordeaux/etal-de-louise', 'fondé en 1601'],
            ['2', '3', 'Le sol est marécageux'],
        ]);
    }

    public function testLePremierTramway(): void
    {
        $this->jouer(0, 'premier-tramway-decouverte', [
            ['bordeaux/devant-la-tonnellerie', 'bordeaux/arret-de-la-bourse', 'plus vite que l\'omnibus'],
            ['2', '3', 'la richesse de Bordeaux'],
        ]);
    }

    public function testLeverDeRideau(): void
    {
        $this->jouer(2, 'lever-de-rideau', [
            ['1', '2', 'Junon, Vénus et Minerve'],
            [false, true, 'les cintres'],
        ]);
    }

    /** Mini-jeu (#850) : passé, la mission finit quand même ; ni réponse devinée, ni réussite sans jouer. */
    public function testLeverDeRideauPasse(): void
    {
        $chemin = $this->demarrer(2, 'lever-de-rideau');
        $this->assertSame('VERROUILLE', $this->appel('POST', "$chemin/verifier", 'J2', ['reponse' => true, 'element' => 1])['code'], 'la question d\'abord');
        $this->appel('POST', "$chemin/verifier", 'J2', ['reponse' => '2', 'element' => 0]);
        $this->assertSame('ELEMENT_NON_COMMENCE', $this->appel('POST', "$chemin/verifier", 'J2', ['reponse' => true, 'element' => 1])['code']);
        $this->assertFalse($this->appel('POST', "$chemin/verifier", 'J2', ['reponse' => 'mini-jeu', 'element' => 1])['juste'], 'la solution écrite dans la configuration ne vaut rien');
        $passe = $this->appel('POST', "$chemin/passer", 'J2', ['elements' => [1]]);
        $this->assertSame([1], $passe['passes']);
        $this->assertStringContainsString('les cintres', $passe['revele'][1]['explication']);
        $this->assertNotNull($passe['session']['epreuve']['fin']);
        $this->assertSame(1, $passe['session']['players'][0]['score'], 'une étape passée n\'est pas réussie');
    }

    public function testLeGabarrierEtLaMaree(): void
    {
        $this->jouer(3, 'gabarrier-decouverte', [
            ['bordeaux/arret-de-la-bourse', 'bordeaux/quai-de-la-douane', 'port d\'Agen'],
            ['3', '1', 'une centaine de kilomètres'],
        ]);
    }

    /** Mission du sonneur (#852) : deux questions, puis la tour à grimper. */
    public function testLesJambesDuSonneur(): void
    {
        $this->jouer(4, 'jambes-du-sonneur', [
            ['1', '2', 'Notre-Dame d\'Aquitaine'],
            ['2', '3', 'une tour à plomb'],
            [false, true, 'séparé de sa cathédrale'],
        ]);
    }

    public function testLesJambesDuSonneurTourPassee(): void
    {
        $chemin = $this->demarrer(4, 'jambes-du-sonneur');
        foreach (['2', '3'] as $k => $reponse) {
            $this->assertTrue($this->appel('POST', "$chemin/verifier", 'J4', ['reponse' => $reponse, 'element' => $k])['juste']);
        }
        $passe = $this->appel('POST', "$chemin/passer", 'J4', ['elements' => [2]]);
        $this->assertSame([2], $passe['passes']);
        $this->assertNotNull($passe['session']['epreuve']['fin'], 'la mission finit quand même');
        $this->assertSame(2, $passe['session']['players'][0]['score'], 'une étape passée n\'est pas réussie');
    }

    public function testLeVoyageCorrespondALaScene(): void
    {
        [$destination] = $this->voyage['destinations'];
        $this->assertSame('bordeaux', $destination['scene']);
        $pnj = array_column($destination['pnj'], 'emplacement');
        $objets = array_column($destination['objets'], 'emplacement');
        $tous = [...$pnj, ...$objets];
        $this->assertSame([], array_diff($tous, array_keys($this->quartiers())), 'emplacements connus de la scène');
        $this->assertSame($tous, array_unique($tous), 'un seul élément par emplacement');
        $this->assertSame([...self::MISSIONS['decouverte'], ...self::MISSIONS['explorateur']], array_column($destination['missions'], 'id'),
            'dans l\'ordre du trajet ; l\'épreuve suit le rang');
        foreach ($destination['missions'] as $mission) {
            foreach ($mission['etapes'] as $k => $etape) {
                $ici = $mission['id'].', étape '.($k + 1);
                if ('collecte' === $etape['type']) {
                    // Une seule réaction pour tous les mauvais objets : aucun ne se distingue
                    $this->assertNotEmpty($etape['reaction'], $ici);
                    $this->assertArrayNotHasKey('reactions', $etape, $ici);
                    continue;
                }
                if ('mini-jeu' === $etape['type']) {
                    $jeu = ['lever-de-rideau' => 'lever-de-rideau', 'jambes-du-sonneur' => 'tour-du-sonneur'][$mission['id']] ?? null;
                    $this->assertSame([$jeu, ['mini-jeu']], [$etape['miniJeu']['jeu'], $etape['solution']], $ici);
                    $this->assertNotSame('', $mission['conclusionSiPasse'] ?? '', "$ici : pas de félicitations pour un jeu passé");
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
            $this->assertSame('decouverte' === $niveau ? [4, 4] : [8, 6], [\count($pnj), \count($objets)], $niveau);
            $noms = array_column($duNiveau('pnj', $niveau), 'nom');
            $this->assertSame($noms, array_unique($noms), "$niveau : Pierrot n'est qu'à un endroit");
            foreach ($missions as $mission) {
                foreach ($mission['etapes'] as $k => $etape) {
                    $ici = "$niveau, {$mission['id']}, étape ".($k + 1);
                    $devant = $etape['emplacement'] ?? $mission['pnj'];
                    $this->assertContains($devant, 'quiz' === $etape['type'] ? [...$pnj, ...$objets] : $pnj, $ici);
                    // Le gabarrier garde ses 3 indices du premier niveau (#745)
                    $this->assertCount('mini-jeu' === $etape['type'] ? 0 : ('cloche-de-la-ville' === $mission['id'] ? 2 : 3), $etape['indices'] ?? [], $ici);
                    $aRapporter = 'collecte' === $etape['type'] ? $etape['solution'] : [];
                    $this->assertSame([], array_diff($aRapporter, $objets), "$ici : un objet du niveau");
                    foreach ([$mission['pnj'], $devant, ...$aRapporter] as $emplacement) {
                        // Au second niveau, toute la ville est ouverte dès l'arrivée (#697)
                        if ('decouverte' === $niveau) {
                            $this->assertContains($quartiers[$emplacement], ['q1', 'q2'], "$ici : $emplacement hors du cœur du port et des Chartrons");
                        }
                    }
                }
                // Les personnages absents du niveau ne sont pas cités : le joueur les chercherait en vain
                if ('decouverte' === $niveau) {
                    $this->assertDoesNotMatchRegularExpression('/Pierrot|Louise|Baptiste|Barnabé/', (string) json_encode($mission, \JSON_UNESCAPED_UNICODE));
                }
            }
        }
    }

    public function testLeJeuDeDonneesEstValide(): void
    {
        $rapport = static::getContainer()->get(JeuxDeDonnees::class)->charger('worldtrip', simuler: true);
        $this->assertContains('parcours:bordeaux-1880', [...$rapport['crees'], ...$rapport['misAJour']]);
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
                    $trouves['bordeaux/'.$e['id']] = $q['id'];
                    break;
                }
            }
        }

        return $trouves;
    }
}
