<?php

namespace App\Tests\Unit\JeuxDeDonnees;

use App\Portail\Scenes;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * Scènes du portail livrées par les jeux de données (#605), sans base : format accepté, objets vraiment détourés et légers,
 * auteur et licence de chaque image. Un jeu réservé à la démonstration (« dev », « prod ») n'est chargé par aucun autre test.
 */
class ScenesLivreesTest extends TestCase
{
    private const DOSSIER = __DIR__.'/../../../data/jeux';
    /** Poids maximal d'un objet détouré, en octets. */
    private const POIDS_MAX = 150_000;

    /** @return iterable<string, array{string, array<string, mixed>}> les jeux qui livrent au moins une scène */
    public static function jeux(): iterable
    {
        foreach (glob(self::DOSSIER.'/*/jeu.yaml') as $fichier) {
            if (1 !== preg_match('/\bscene: *(\{|$)/m', file_get_contents($fichier))) {
                continue;
            }
            yield basename(\dirname($fichier)) => [\dirname($fichier), Yaml::parseFile($fichier)];
        }
    }

    /** @param array<string, mixed> $jeu */
    #[DataProvider('jeux')]
    public function testScenesValidesEtImagesDetourees(string $dossier, array $jeu): void
    {
        $images = $jeu['image'] ?? [];
        $scenes = array_filter(array_map(static fn (array $e) => $e['scene'] ?? null, $jeu['exposition'] ?? []));
        foreach ($jeu['parcours'] ?? [] as $cle => $parcours) {
            foreach ($parcours['interactifs'] ?? [] as $i => $etape) {
                $scenes += isset($etape['scene']) ? ["$cle, étape ".($i + 1) => $etape['scene']] : [];
            }
        }
        foreach ($jeu['scene'] ?? [] as $cle => $posee) { // sur un contenu créé dans l'admin (#870)
            $scenes["scene:$cle"] = $posee['scene'];
        }
        $citees = [];
        foreach ($scenes as $ou => $scene) {
            array_walk_recursive($scene, function (mixed &$valeur, string|int $champ) use ($images, $ou, &$citees): void {
                if ('image' !== $champ) {
                    return;
                }
                $cle = substr((string) $valeur, \strlen('@image:'));
                $this->assertArrayHasKey($cle, $images, "$ou : image « $valeur » non déclarée");
                $citees[$cle] = true;
                $valeur = '/medias/2026/12/'.basename($images[$cle]['fichier']);
            });
            $this->assertSame([], Scenes::erreursDeFormat($scene), $ou);
            foreach ($scene['objets'] as $objet) {
                $cle = array_find_key($images, static fn (array $i): bool => basename($i['fichier']) === basename($objet['image']));
                $this->assertObjetDetoure($dossier.'/'.$images[$cle]['fichier']);
            }
        }
        foreach (array_intersect_key($images, $citees) as $cle => $image) {
            foreach (['titre', 'texteAlternatif', 'auteur', 'licence'] as $champ) {
                $this->assertNotEmpty($image[$champ] ?? null, "$cle : $champ");
            }
            if ('Création Navinum' !== $image['licence']) {
                $this->assertMatchesRegularExpression('#^https://#', $image['source'] ?? '', "$cle : source");
            }
        }
        // Une image de scène oubliée dans le dossier alourdit le dépôt pour rien
        $declarees = array_column($images, 'fichier');
        foreach (glob($dossier.'/images/scene/*') as $fichier) {
            $this->assertContains('images/scene/'.basename($fichier), $declarees);
        }
    }

    /** Chaque exposition montrée aux visiteurs a sa scène (#605). */
    public function testExpositionsAvecScene(): void
    {
        foreach (['demo-musee' => ['impressionnistes', 'monde-marin'], 'sept-differences' => ['curiosites'], 'worldtrip' => ['villes-de-1880'], 'rangement-voyage' => ['entrepots-du-monde'], 'devoilement' => ['monuments'], 'passion-cuisine' => ['cuisine'], 'passion-faune-marine' => ['faune-marine'], 'passion-peintres' => ['peintres'], 'mini-jeux' => ['petits-jeux']] as $jeu => $expositions) {
            $def = Yaml::parseFile(self::DOSSIER."/$jeu/jeu.yaml");
            foreach ($expositions as $cle) {
                $this->assertNotEmpty($def['exposition'][$cle]['scene']['objets'] ?? null, "$jeu, $cle");
            }
        }
    }

    /**
     * Chaque étape des jeux montrés aux visiteurs a sa scène (#605) : la sienne, ou celle du manifeste de son interactif quand
     * le jeu n'a qu'un thème. Les images d'un manifeste sont livrées dans le dossier du jeu, détourées et légères.
     */
    public function testChaqueEtapeASaScene(): void
    {
        $racine = \dirname(self::DOSSIER, 2);
        $etapes = 0;
        foreach (['demo-musee', 'sept-differences', 'worldtrip', 'rangement-voyage', 'devoilement', 'archives-oubliees', 'passion-cuisine', 'passion-faune-marine', 'passion-peintres', 'mini-jeux'] as $jeu) {
            $def = Yaml::parseFile(self::DOSSIER."/$jeu/jeu.yaml");
            foreach ($def['parcours'] as $cle => $parcours) {
                foreach ($parcours['interactifs'] as $etape) {
                    ++$etapes;
                    if (isset($etape['scene'])) {
                        continue; // contrôlée par testScenesValidesEtImagesDetourees
                    }
                    $manifeste = $racine.'/'.$def['interactif'][substr($etape['interactif'], \strlen('@interactif:'))]['manifeste'];
                    $scene = json_decode((string) file_get_contents($manifeste), true)['configSchema']['x-navinum']['scene'] ?? null;
                    $this->assertNotNull($scene, "$jeu, $cle : ni scène d'étape, ni scène du manifeste");
                    $this->assertSame([], Scenes::erreursDeFormat($scene, true), "$jeu, $cle");
                    $this->assertFileExists(\dirname($manifeste).'/'.$scene['sol']['image']);
                    foreach ($scene['objets'] as $objet) {
                        $this->assertObjetDetoure(\dirname($manifeste).'/'.$objet['image']);
                    }
                }
            }
        }
        $this->assertSame(30, $etapes);
    }

    private function assertObjetDetoure(string $fichier): void
    {
        $this->assertSame('image/webp', getimagesize($fichier)['mime'] ?? null, $fichier);
        $this->assertLessThanOrEqual(self::POIDS_MAX, filesize($fichier), $fichier);
        $image = imagecreatefromwebp($fichier);
        $transparents = 0;
        for ($x = 0, $l = imagesx($image); $x < $l; ++$x) {
            $transparents += (int) (127 === (imagecolorat($image, $x, 0) >> 24 & 127));
        }
        $this->assertGreaterThan(0, $transparents, "$fichier : fond opaque, l'objet n'est pas détouré");
    }
}
