<?php

namespace App\Tests\Unit\Partie;

use App\Partie\FinDePartie;
use App\Service\ConfigSchema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Déclaration `x-navinum.finDePartie` (#855) ; l'effet sur le portail est testé dans JeuxSuccessifsTest. */
final class FinDePartieTest extends TestCase
{
    /** @return iterable<string, array{0: mixed, 1: bool}> */
    public static function declarations(): iterable
    {
        yield 'liste' => [['epreuve.reussie'], true];
        yield 'vide' => [[], true];
        yield 'texte' => ['epreuve.reussie', false];
        yield 'objet' => [['fin' => 'epreuve.reussie'], false];
        yield 'joker' => [['epreuve.*'], false];
        yield 'pas un texte' => [[3], false];
        yield 'nul' => [null, false];
    }

    #[DataProvider('declarations')]
    public function testDeclaration(mixed $declaration, bool $valide): void
    {
        $schema = ['type' => 'object', 'x-navinum' => ['finDePartie' => $declaration]];
        $this->assertCount($valide ? 0 : 1, FinDePartie::erreurs($schema));
        $this->assertSame($valide, [] === ConfigSchema::erreursDuSchema($schema));
    }

    /** Un type mal écrit laisserait le jeu « En cours » sans rien dire : chaque type déclaré est un événement du manifeste. */
    public function testLesInteractifsDuDepotDeclarentDesEvenementsConnus(): void
    {
        $declarations = 0;
        foreach (glob(\dirname(__DIR__, 3).'/public/interactifs/*/navinum.json') ?: [] as $fichier) {
            $manifeste = json_decode((string) file_get_contents($fichier), true, flags: \JSON_THROW_ON_ERROR);
            $types = $manifeste['configSchema']['x-navinum']['finDePartie'] ?? [];
            $this->assertSame([], array_values(array_diff($types, array_column($manifeste['events'] ?? [], 'type'))), $manifeste['libelle'] ?? $fichier);
            $declarations += \count($types);
        }
        $this->assertGreaterThan(0, $declarations);
    }

    public function testSansDeclaration(): void
    {
        $this->assertSame([], FinDePartie::erreurs([]));
        $this->assertTrue(FinDePartie::est('jeu.completed', null));
        $this->assertFalse(FinDePartie::est('mission.terminee', null));
        $this->assertFalse(FinDePartie::est('mission.terminee', ['x-navinum' => ['finDePartie' => 'mission.terminee']]), 'déclaration invalide ignorée');
    }
}
