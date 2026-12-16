<?php

namespace App\Tests\Unit\Service;

use App\Service\ConfigSchema;
use App\Service\EditeurInteractif;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Déclaration de l'éditeur dédié d'un interactif (#411, `x-navinum.editeur`), vérifiée à l'import du manifeste. */
final class EditeurInteractifTest extends TestCase
{
    private static function schema(mixed $editeur): array
    {
        return ['type' => 'object', 'properties' => ['a' => ['type' => 'string']], 'x-navinum' => ['editeur' => $editeur]];
    }

    public function testPageDeclareeOuNon(): void
    {
        $this->assertSame('editeur/index.html', EditeurInteractif::page(self::schema(['page' => 'editeur/index.html'])));
        $this->assertSame('zones.html', EditeurInteractif::page(self::schema(['page' => 'zones.html'])));
        $this->assertNull(EditeurInteractif::page(['type' => 'object', 'properties' => []]));
        $this->assertNull(EditeurInteractif::page(self::schema(['page' => '../admin.html'])), 'déclaration fautive : pas d\'onglet');
        $this->assertSame([], EditeurInteractif::erreurs(['type' => 'object', 'x-navinum' => ['joueurs' => ['max' => 2]]]));
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema(['page' => 'editeur/index.html'])));
    }

    /** @return iterable<string, array{0: mixed}> */
    public static function declarationsFautives(): iterable
    {
        yield 'texte au lieu d\'un objet' => ['editeur/index.html'];
        yield 'liste' => [['editeur/index.html']];
        yield 'sans page' => [[]];
        yield 'clé inconnue' => [['page' => 'editeur/index.html', 'largeur' => 800]];
        yield 'pas une page html' => [['page' => 'editeur/main.js']];
        yield 'adresse' => [['page' => 'https://ailleurs.example/editeur.html']];
        yield 'protocole javascript' => [['page' => 'javascript:alert(1).html']];
        yield 'chemin absolu' => [['page' => '/admin/editeur.html']];
        yield 'sort du dossier' => [['page' => 'editeur/../../autre/index.html']];
        yield 'double barre' => [['page' => 'editeur//index.html']];
        yield 'paramètres' => [['page' => 'editeur/index.html?admin=x']];
        yield 'secrets pas un booléen' => [['page' => 'editeur/index.html', 'secrets' => 'oui']];
    }

    #[DataProvider('declarationsFautives')]
    public function testDeclarationFautiveRefuseeALImport(mixed $editeur): void
    {
        $erreurs = ConfigSchema::erreursDuSchema(self::schema($editeur));
        $this->assertCount(1, $erreurs);
        $this->assertStringStartsWith('x-navinum.editeur', $erreurs[0]);
    }

    /** #412 : l'éditeur ne reçoit les secrets en clair que si sa déclaration le demande. */
    public function testSecretsEnClairSeulementSurDemande(): void
    {
        $this->assertFalse(EditeurInteractif::voitLesSecrets(self::schema(['page' => 'editeur/index.html'])));
        $this->assertFalse(EditeurInteractif::voitLesSecrets(self::schema(['page' => 'editeur/index.html', 'secrets' => false])));
        $this->assertTrue(EditeurInteractif::voitLesSecrets(self::schema(['page' => 'editeur/index.html', 'secrets' => true])));
        $this->assertFalse(EditeurInteractif::voitLesSecrets(self::schema(['page' => '../x.html', 'secrets' => true])), 'déclaration fautive : rien');
        $this->assertFalse(EditeurInteractif::voitLesSecrets(['type' => 'object']));
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema(['page' => 'editeur/index.html', 'secrets' => true])));
    }

    public function testOrigine(): void
    {
        $this->assertSame('https://jeux.example', EditeurInteractif::origine('https://jeux.example/'));
        $this->assertSame('http://interactif.localhost:8002', EditeurInteractif::origine('http://interactif.localhost:8002'));
    }
}
