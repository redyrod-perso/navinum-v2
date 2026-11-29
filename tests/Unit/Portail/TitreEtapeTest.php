<?php

namespace App\Tests\Unit\Portail;

use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Portail;
use PHPUnit\Framework\TestCase;

/**
 * Titre d'une étape : le portail ne connaît aucun jeu ; c'est le `configSchema` de l'interactif qui déclare la liste
 * dont l'unique élément nomme l'étape (`x-navinum.titre`).
 */
final class TitreEtapeTest extends TestCase
{
    private static function etape(array $schema, array $config, string $libelle = 'Chasse aux indices'): ParcoursInteractif
    {
        $interactif = (new Interactif())->setLibelle($libelle)->setVariable((string) json_encode($schema));

        return (new ParcoursInteractif(new Parcours(), $interactif))->setConfig($config);
    }

    public function testListeDeclareeAUnSeulElement(): void
    {
        $schema = ['type' => 'object', 'properties' => ['niveaux' => ['type' => 'array', 'x-navinum' => ['titre' => 'nom']]]];
        $this->assertSame('Chasse : Grenier', Portail::titre(self::etape($schema, ['niveaux' => [['nom' => 'Grenier']]])));
        $this->assertSame('Chasse aux indices', Portail::titre(self::etape($schema, ['niveaux' => [['nom' => 'A'], ['nom' => 'B']]])), 'plusieurs éléments');
        $this->assertSame('Mon titre', Portail::titre(self::etape($schema, ['titre' => ' Mon titre ', 'niveaux' => [['nom' => 'Grenier']]])), '`titre` du placement d\'abord');
    }

    public function testDansUnObjetImbrique(): void
    {
        $schema = ['type' => 'object', 'properties' => ['jeu' => ['type' => 'object', 'properties' => ['salles' => ['type' => 'array', 'x-navinum' => ['titre' => 'libelle']]]]]];
        $this->assertSame('Chasse : Salle 1', Portail::titre(self::etape($schema, ['jeu' => ['salles' => [['libelle' => 'Salle 1']]]])));
    }

    public function testSansDeclarationAucunNomDeChampDevine(): void
    {
        $schema = ['type' => 'object', 'properties' => ['themes' => ['type' => 'array']]];
        $this->assertSame('Chasse aux indices', Portail::titre(self::etape($schema, ['themes' => [['libelle' => 'Histoire']]])));
    }
}
