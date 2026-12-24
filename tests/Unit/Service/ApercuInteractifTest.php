<?php

namespace App\Tests\Unit\Service;

use App\Service\ApercuInteractif;
use App\Service\ConfigSchema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Déclaration de l'aperçu d'un interactif dans l'admin (#580, `x-navinum.apercu`), vérifiée à l'import du manifeste. */
final class ApercuInteractifTest extends TestCase
{
    private static function schema(mixed $apercu, bool $onglets = true): array
    {
        return ['type' => 'object', 'properties' => ['a' => ['type' => 'string'], 'b' => ['type' => 'string']], 'x-navinum' => ['apercu' => $apercu] + ($onglets
            ? ['ui' => ['onglets' => [['id' => 'textes', 'titre' => 'Textes', 'champs' => ['a']], ['id' => 'reglages', 'titre' => 'Réglages', 'champs' => ['b']]]]] : [])];
    }

    public function testPageEtOngletsDeclares(): void
    {
        $this->assertSame(['page' => 'apercu.html', 'onglets' => ['reglages']], ApercuInteractif::declaration(self::schema(['page' => 'apercu.html', 'onglets' => ['reglages']])));
        $this->assertSame(['page' => 'apercu/index.html', 'onglets' => ['textes', 'reglages']], ApercuInteractif::declaration(self::schema(['page' => 'apercu/index.html'])), 'par défaut : tous les onglets du jeu');
        $this->assertSame(['page' => 'apercu.html', 'onglets' => ['jeu']], ApercuInteractif::declaration(self::schema(['page' => 'apercu.html'], false)));
        $this->assertNull(ApercuInteractif::declaration(['type' => 'object', 'properties' => []]));
        $this->assertNull(ApercuInteractif::declaration(self::schema(['page' => '../x.html'])), 'déclaration fautive : pas d\'aperçu');
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema(['page' => 'apercu.html', 'onglets' => ['textes']])));
    }

    /** @return iterable<string, array{0: mixed}> */
    public static function declarationsFautives(): iterable
    {
        yield 'texte au lieu d\'un objet' => ['apercu.html'];
        yield 'sans page' => [['onglets' => ['textes']]];
        yield 'clé inconnue' => [['page' => 'apercu.html', 'secrets' => true]];
        yield 'adresse' => [['page' => 'https://ailleurs.example/apercu.html']];
        yield 'sort du dossier' => [['page' => 'a/../../autre/index.html']];
        yield 'paramètres' => [['page' => 'apercu.html?admin=x']];
        yield 'onglets pas une liste' => [['page' => 'apercu.html', 'onglets' => 'textes']];
        yield 'aucun onglet' => [['page' => 'apercu.html', 'onglets' => []]];
        yield 'onglet pas un texte' => [['page' => 'apercu.html', 'onglets' => ['textes', 3]]];
        yield 'onglet inconnu' => [['page' => 'apercu.html', 'onglets' => ['ailleurs']]];
        yield 'réglages communs' => [['page' => 'apercu.html', 'onglets' => ['general']]];
    }

    #[DataProvider('declarationsFautives')]
    public function testDeclarationFautiveRefuseeALImport(mixed $apercu): void
    {
        $erreurs = ConfigSchema::erreursDuSchema(self::schema($apercu));
        $this->assertCount(1, $erreurs);
        $this->assertStringStartsWith('x-navinum.apercu', $erreurs[0]);
    }
}
