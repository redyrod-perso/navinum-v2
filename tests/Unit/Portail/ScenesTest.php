<?php

namespace App\Tests\Unit\Portail;

use App\Portail\Scenes;
use App\Service\ConfigSchema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** #597 : format d'une scène du portail, refusé champ par champ. */
final class ScenesTest extends TestCase
{
    private const OBJET = ['image' => '/medias/2026/12/objet.webp'];

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function acceptees(): iterable
    {
        yield 'un seul objet, tout par défaut' => [['objets' => [self::OBJET]]];
        yield 'complète' => [[
            'sol' => ['image' => '/medias/2026/12/sol.jpg', 'cadrage' => ['x' => 12.5, 'y' => 0, 'largeur' => 87.5, 'hauteur' => 100]],
            'forme' => 'globe', 'couleur' => '#5CC2b5',
            'objets' => array_map(static fn (string $a) => self::OBJET + ['taille' => 1.5, 'animation' => $a], \array_slice(Scenes::ANIMATIONS, 0, 5)),
        ]];
        yield 'dernière animation, tailles aux bornes' => [['objets' => [self::OBJET + ['taille' => 0.25, 'animation' => 'traverse'], self::OBJET + ['taille' => 2]]]];
        yield 'sans objet, avec un sol (#604)' => [['sol' => ['image' => '/medias/2026/12/sol.jpg'], 'objets' => []]];
        yield 'sol seul (#604)' => [['sol' => ['image' => '/medias/2026/12/sol.jpg']]];
        yield 'facultatifs à null' => [['sol' => null, 'forme' => null, 'couleur' => null, 'objets' => [self::OBJET + ['taille' => null, 'animation' => null]]]];
    }

    #[DataProvider('acceptees')]
    public function testFormatAccepte(array $scene): void
    {
        $this->assertSame([], Scenes::erreursDeFormat($scene));
    }

    /** @return iterable<string, array{mixed, list<string>}> scène, champs refusés */
    public static function refusees(): iterable
    {
        $avec = static fn (array $plus): array => $plus + ['objets' => [self::OBJET]];
        $objet = static fn (array $o): array => ['objets' => [self::OBJET, $o]];
        $cadrage = static fn (mixed $c): array => $avec(['sol' => ['image' => '/medias/a.jpg', 'cadrage' => $c]]);
        $bon = ['x' => 0, 'y' => 0, 'largeur' => 100, 'hauteur' => 100];

        yield 'pas un objet' => ['<b>scène</b>', ['']];
        yield 'liste' => [[self::OBJET], ['']];
        yield 'clé inconnue' => [$avec(['html' => '<script>']), ['html']];
        yield 'sans objet' => [['couleur' => '#ffffff'], ['objets']];
        yield 'liste d\'objets vide, sans sol' => [['sol' => null, 'objets' => []], ['objets']];
        yield 'sans objet, sol sans image' => [['sol' => ['image' => '']], ['sol.image']];
        yield 'objets en texte, avec un sol' => [['sol' => ['image' => '/medias/a.jpg'], 'objets' => 'aucun'], ['objets']];
        yield 'six objets' => [['objets' => array_fill(0, 6, self::OBJET)], ['objets']];
        yield 'objets nommés' => [['objets' => ['a' => self::OBJET]], ['objets']];
        yield 'objet en texte' => [['objets' => ['/medias/a.png']], ['objets[0]']];
        yield 'clé inconnue d\'un objet' => [$objet(self::OBJET + ['x' => 1]), ['objets[1].x']];
        yield 'objet sans image' => [$objet(['taille' => 1]), ['objets[1].image']];
        yield 'image d\'un autre site' => [$objet(['image' => 'https://exemple.org/a.png']), ['objets[1].image']];
        yield 'image hors médiathèque' => [$objet(['image' => '/theme/logo.svg']), ['objets[1].image']];
        yield 'taille trop petite' => [$objet(self::OBJET + ['taille' => 0.2]), ['objets[1].taille']];
        yield 'taille trop grande' => [$objet(self::OBJET + ['taille' => 2.1]), ['objets[1].taille']];
        yield 'taille en texte' => [$objet(self::OBJET + ['taille' => '1']), ['objets[1].taille']];
        yield 'animation hors liste' => [$objet(self::OBJET + ['animation' => 'explose']), ['objets[1].animation']];
        yield 'forme inconnue' => [$avec(['forme' => 'cube']), ['forme']];
        yield 'couleur nommée' => [$avec(['couleur' => 'red']), ['couleur']];
        yield 'couleur suivie d\'un retour à la ligne' => [$avec(['couleur' => "#ffffff\n"]), ['couleur']];
        yield 'sol en texte' => [$avec(['sol' => '/medias/a.jpg']), ['sol']];
        yield 'sol sans image' => [$avec(['sol' => ['couleur' => '#ffffff']]), ['sol.couleur', 'sol.image']];
        yield 'cadrage en liste' => [$cadrage([0, 0, 100, 100]), ['sol.cadrage']];
        yield 'cadrage incomplet' => [$cadrage(['x' => 0, 'y' => 0, 'largeur' => 100]), ['sol.cadrage.hauteur']];
        yield 'cadrage négatif' => [$cadrage(['x' => -1] + $bon), ['sol.cadrage.x']];
        yield 'cadrage sans largeur' => [$cadrage(['largeur' => 0] + $bon), ['sol.cadrage.largeur']];
        yield 'cadrage qui sort de l\'image' => [$cadrage(['y' => 60, 'hauteur' => 50] + $bon), ['sol.cadrage.hauteur']];
        yield 'plusieurs erreurs à la fois' => [['forme' => 'cube', 'couleur' => 5, 'objets' => [['image' => '', 'animation' => 'x']]], ['forme', 'couleur', 'objets[0].image', 'objets[0].animation']];
    }

    #[DataProvider('refusees')]
    public function testFormatRefuseChampParChamp(mixed $scene, array $champs): void
    {
        $erreurs = Scenes::erreursDeFormat($scene);
        $this->assertSame($champs, array_keys($erreurs));
        $this->assertNotContains('', $erreurs, 'un message par champ');
    }

    /** Scène d'un manifeste : images du dossier de l'interactif, pas de la médiathèque. */
    public function testImagesDUneSceneLivree(): void
    {
        $this->assertSame([], Scenes::erreursDeFormat(['sol' => ['image' => 'images/sol.jpg'], 'objets' => [['image' => 'images/objet.webp']]], true));
        foreach (['/medias/a.png', '../autre/a.png', 'https://exemple.org/a.png', 'images/objet.jpg'] as $image) {
            $this->assertSame(['objets[0].image'], array_keys(Scenes::erreursDeFormat(['objets' => [['image' => $image]]], true)), $image);
        }
    }

    /** Scène d'un manifeste (`x-navinum.scene`) : même contrôle à l'import et dans le champ « Configuration » de l'admin. */
    public function testSceneDuSchemaDUnInteractif(): void
    {
        $schema = static fn (mixed $scene): array => ['type' => 'object', 'x-navinum' => ['scene' => $scene]];
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema(['objets' => [['image' => 'images/objet.webp']]])));
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema(null)));

        $erreurs = ConfigSchema::erreursDuSchema($schema(['forme' => 'cube', 'objets' => [['image' => '/medias/a.png', 'animation' => 'explose']]]));
        $this->assertSame(['x-navinum.scene.forme', 'x-navinum.scene.objets[0].image', 'x-navinum.scene.objets[0].animation'], array_map(static fn (string $e) => strstr($e, ' : ', true), $erreurs));
        $this->assertSame(['x-navinum.scene : Une scène est un objet { sol, forme, couleur, objets }.'], ConfigSchema::erreursDuSchema($schema('images/scene.png')));
    }

    /** Une scène mal formée (écrite hors de l'admin) ne fait pas échouer la recherche de ses images. */
    public function testImagesDUneScene(): void
    {
        $this->assertSame([], Scenes::images(null));
        $this->assertSame(['sol.image' => '/medias/a.jpg', 'objets[1].image' => '/medias/b.png'],
            Scenes::images(['sol' => ['image' => '/medias/a.jpg'], 'objets' => ['texte', ['image' => '/medias/b.png'], ['image' => 5], []]]));
        $this->assertSame([], Scenes::images(['sol' => 'texte', 'objets' => 'texte']));
    }
}
