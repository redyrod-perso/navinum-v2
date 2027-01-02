<?php

namespace App\Tests\Unit\JeuxDeDonnees;

use App\Portail\Cartes;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/** Expositions en carte livrées par les jeux de données (#879), sans base : chaque parcours a sa place, sa phrase et son repère. */
class CartesLivreesTest extends TestCase
{
    private const RACINE = __DIR__.'/../../..';

    /** @return iterable<string, array{array<string, mixed>, string}> */
    public static function expositions(): iterable
    {
        foreach (glob(self::RACINE.'/data/jeux/*/jeu.yaml') as $fichier) {
            $jeu = Yaml::parseFile($fichier);
            foreach ($jeu['exposition'] ?? [] as $cle => $exposition) {
                if ('carte' === ($exposition['affichage'] ?? null)) {
                    yield basename(\dirname($fichier)).", $cle" => [$jeu, $cle];
                }
            }
        }
    }

    /** @param array<string, mixed> $jeu */
    #[DataProvider('expositions')]
    public function testChaqueParcoursALaPlaceEtLeRepereQuIlFaut(array $jeu, string $cle): void
    {
        $parcours = self::parcours($jeu, $cle);
        $this->assertNotEmpty($parcours);
        foreach ($parcours as $nom => $p) {
            $this->assertPrete($p, $jeu['exposition'][$cle]['fondCarte'], $nom);
        }
        $this->assertSame(array_unique(array_column($parcours, 'ordre')), array_column($parcours, 'ordre'), 'un rang par lieu');
        $this->assertSame(array_unique(array_column($parcours, 'repere')), array_column($parcours, 'repere'), 'un repère par lieu');
    }

    public function testLeTourDesVillesEtLyonPreteMaisCachee(): void
    {
        $jeu = Yaml::parseFile(self::RACINE.'/data/jeux/worldtrip/jeu.yaml');
        $villes = self::parcours($jeu, 'villes-de-1880');
        uasort($villes, static fn (array $a, array $b): int => $a['ordre'] <=> $b['ordre']);
        $this->assertSame(['paris-1880', 'nantes-1880', 'la-rochelle-1880', 'bordeaux-1880', 'marseille-1880'], array_keys($villes));
        $this->assertArrayNotHasKey('bientot', $jeu['exposition']['villes-de-1880'], 'aucune ville annoncée');
        $lyon = $jeu['parcours']['lyon-1880'];
        $this->assertPrete($lyon, 'france', 'lyon-1880');
        $this->assertGreaterThan(max(array_column($villes, 'ordre')), $lyon['ordre'], 'au bout du tour');
        $this->assertNotContains('@exposition:villes-de-1880', $lyon['expositions']);
    }

    /** @param array<string, mixed> $parcours */
    private function assertPrete(array $parcours, string $fond, string $nom): void
    {
        $cartes = new Cartes(self::RACINE.'/public/cartes');
        $this->assertTrue($cartes->place($fond, $parcours['latitude'] ?? null, $parcours['longitude'] ?? null), "$nom : place");
        $this->assertNotEmpty($cartes->repere($parcours['repere'] ?? null), "$nom : repère");
        $this->assertNotSame('', $parcours['phrase'] ?? '', "$nom : phrase");
        $this->assertLessThanOrEqual(120, mb_strlen($parcours['phrase']), "$nom : phrase");
    }

    /**
     * @param array<string, mixed> $jeu
     *
     * @return array<string, array<string, mixed>>
     */
    private static function parcours(array $jeu, string $exposition): array
    {
        return array_filter($jeu['parcours'], static fn (array $p): bool => \in_array("@exposition:$exposition", $p['expositions'] ?? [], true));
    }
}
