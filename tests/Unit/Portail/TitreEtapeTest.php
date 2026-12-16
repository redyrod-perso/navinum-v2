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
    private static function etape(array $schema, array $config, string $libelle = 'Chasse aux indices', ?string $titre = null): ParcoursInteractif
    {
        $interactif = (new Interactif())->setLibelle($libelle)->setVariable((string) json_encode($schema));

        return (new ParcoursInteractif(new Parcours(), $interactif))->setConfig($config)->setTitre($titre);
    }

    /** #464 : le champ de l'étape d'abord, puis l'élément unique, puis le libellé ; jamais la clé `titre` de la configuration. */
    public function testChampDeLEtapePuisElementUniquePuisLibelle(): void
    {
        $schema = ['type' => 'object', 'properties' => ['niveaux' => ['type' => 'array', 'x-navinum' => ['titre' => 'nom']]]];
        $this->assertSame('Mon titre', Portail::titre(self::etape($schema, ['niveaux' => [['nom' => 'Grenier']]], titre: ' Mon titre ')));
        $this->assertSame('Chasse : Grenier', Portail::titre(self::etape($schema, ['niveaux' => [['nom' => 'Grenier']]], titre: '  ')), 'titre vide');
        $this->assertSame('Chasse aux indices', Portail::titre(self::etape($schema, [])));
        $malle = ['type' => 'object', 'properties' => ['titre' => ['type' => 'string']]];
        $this->assertSame('Chasse aux indices', Portail::titre(self::etape($malle, ['titre' => 'Réglage du jeu'])), 'config.titre (réglage du jeu) ignoré');
    }

    public function testSeparerLAncienTitreDeLaConfiguration(): void
    {
        $schema = ['type' => 'object', 'properties' => ['mode' => ['type' => 'string']]];
        $this->assertSame(['Course', ['mode' => 'course']], Portail::separerTitre(['titre' => ' Course ', 'mode' => 'course'], $schema));
        $this->assertSame([null, null], Portail::separerTitre(['titre' => ''], $schema), 'titre vide retiré, configuration vide');
        $this->assertSame([null, ['mode' => 'x']], Portail::separerTitre(['mode' => 'x'], $schema), 'sans titre : inchangée');
        $this->assertSame([null, null], Portail::separerTitre(null, $schema));
        $malle = ['type' => 'object', 'properties' => ['titre' => ['type' => 'string']]];
        $this->assertSame([null, ['titre' => 'Ma malle']], Portail::separerTitre(['titre' => 'Ma malle'], $malle), 'réglage déclaré par le jeu : laissé');
    }

    public function testListeDeclareeAUnSeulElement(): void
    {
        $schema = ['type' => 'object', 'properties' => ['niveaux' => ['type' => 'array', 'x-navinum' => ['titre' => 'nom']]]];
        $this->assertSame('Chasse : Grenier', Portail::titre(self::etape($schema, ['niveaux' => [['nom' => 'Grenier']]])));
        $this->assertSame('Chasse aux indices', Portail::titre(self::etape($schema, ['niveaux' => [['nom' => 'A'], ['nom' => 'B']]])), 'plusieurs éléments');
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
