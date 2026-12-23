<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Epreuve\Limite;
use App\Partie\Epreuve\Regles;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Temps limité par élément (#586) : lecture de la règle `x-navinum.epreuve.limite`. */
class LimiteTest extends TestCase
{
    /** @return iterable<string, array{0: mixed, 1: array, 2: ?array, 3?: bool}> */
    public static function regles(): iterable
    {
        $defaut = Limite::TOLERANCE_DEFAUT;
        yield 'absente' => [null, [], null];
        yield 'pointeurs' => [['duree' => '/temps', 'tolerance' => '/marge'], ['temps' => 20, 'marge' => 5], ['duree' => 20, 'tolerance' => 5]];
        yield 'nombres' => [['duree' => 10, 'tolerance' => 0], [], ['duree' => 10, 'tolerance' => 0]];
        yield 'tolérance par défaut' => [['duree' => '/temps'], ['temps' => 20], ['duree' => 20, 'tolerance' => $defaut]];
        yield 'tolérance absente de la configuration' => [['duree' => '/temps', 'tolerance' => '/marge'], ['temps' => 20], ['duree' => 20, 'tolerance' => $defaut]];
        yield 'tolérance bornée' => [['duree' => 10, 'tolerance' => 900], [], ['duree' => 10, 'tolerance' => Limite::TOLERANCE_MAX]];
        yield 'durée 0 : pas de limite' => [['duree' => '/temps'], ['temps' => 0], null];
        yield 'durée absente de la configuration' => [['duree' => '/temps'], [], null];
        yield 'mal formée' => [['duree' => ['x']], [], null];
        yield 'épreuve partagée : ignorée' => [['duree' => 10], [], null, true];
    }

    #[DataProvider('regles')]
    public function testRegle(mixed $limite, array $config, ?array $attendu, bool $partage = false): void
    {
        $schema = ['type' => 'object', 'properties' => [
            'temps' => ['type' => 'integer'],
            'marge' => ['type' => 'integer'],
            'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'code' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => $partage, 'limite' => $limite]]],
            ]]],
        ]];
        $epreuve = Regles::resoudre($schema, $config + ['suite' => [['code' => 1]]], '/suite');
        $this->assertSame($attendu, $epreuve['regles']['limite']);
    }
}
