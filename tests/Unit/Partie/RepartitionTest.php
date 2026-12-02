<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Repartition;
use PHPUnit\Framework\TestCase;

/**
 * Informations réparties (#257) : tourniquet de 1 à 8 joueurs, part de chacun, partage, redistribution des partis et des
 * absents. Scénarios : indices d'un escape game coopératif, quiz « chacun sa question ».
 */
final class RepartitionTest extends TestCase
{
    /** Indices répartis dans chaque étape d'une mission (liste secrète imbriquée). */
    private const SCHEMA = ['type' => 'object', 'properties' => [
        'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
            'titre' => ['type' => 'string'],
            'indicesRepartis' => ['type' => 'array', 'x-navinum' => ['secret' => true, 'repartition' => ['absence' => 20]]],
            'publics' => ['type' => 'array', 'x-navinum' => ['repartition' => true]], // non secrète : jamais répartie
        ]]],
    ]];

    public function testElementsDesListesSecretesDansLOrdreDeLaConfiguration(): void
    {
        $config = ['etapes' => [
            ['titre' => 'a', 'indicesRepartis' => ['A1', 'A2'], 'publics' => ['x']],
            ['titre' => 'b', 'indicesRepartis' => ['B1']],
        ]];
        $this->assertSame(['elements' => ['/etapes/0/indicesRepartis/0' => 'A1', '/etapes/0/indicesRepartis/1' => 'A2', '/etapes/1/indicesRepartis/0' => 'B1'], 'absence' => 20], Repartition::elements(self::SCHEMA, $config));
        $this->assertNull(Repartition::elements(self::SCHEMA, ['etapes' => [['publics' => ['x']]]]), 'liste publique : rien à répartir');
        $schema = ['type' => 'object', 'properties' => ['questions' => ['type' => 'array', 'x-navinum' => ['secret' => true, 'repartition' => true]]]];
        $this->assertSame(Repartition::ABSENCE, Repartition::elements($schema, ['questions' => [1]])['absence']);
    }

    public function testTourniquetDeUnAHuitJoueursChacunNeVoitQueSaPart(): void
    {
        $pointeurs = array_map(static fn (int $i): string => '/indices/'.$i, range(0, 11));
        foreach (range(1, 8) as $n) {
            $joueurs = array_map(static fn (int $i): string => 'v'.$i, range(1, $n));
            $r = Repartition::demarrer($pointeurs, $joueurs, 30);
            $parts = array_map(static fn (string $v): array => Repartition::pointeurs($r, $v), $joueurs);
            $this->assertSame($pointeurs, self::trier(array_merge(...$parts)), "$n joueurs : tout est attribué");
            $this->assertCount(12, array_unique(array_merge(...$parts)), "$n joueurs : chaque élément à un seul joueur");
            $tailles = array_map('count', $parts);
            $this->assertLessThanOrEqual(1, max($tailles) - min($tailles), "$n joueurs : parts équilibrées");
        }
        $seul = Repartition::demarrer($pointeurs, ['v1'], 30);
        $this->assertSame($pointeurs, Repartition::pointeurs($seul, 'v1'), 'un seul joueur reçoit tout');
        $this->assertSame([], Repartition::pointeurs($seul, 'intrus'));
    }

    private static function trier(array $p): array
    {
        usort($p, static fn (string $a, string $b): int => (int) substr($a, 9) <=> (int) substr($b, 9));

        return $p;
    }

    public function testPartagePublicSansAttribution(): void
    {
        $r = Repartition::demarrer(['/q/0', '/q/1'], ['v1', 'v2'], 30);
        $r = Repartition::partager($r, '/q/1', 'Bob', 'La constellation…', 5);
        $r = Repartition::partager($r, '/q/1', 'Bob', 'autre', 9); // déjà partagé : inchangé
        $this->assertSame(['total' => 2, 'absence' => 30, 'partages' => [['element' => '/q/1', 'joueur' => 'Bob', 'valeur' => 'La constellation…', 'a' => 5]]], Repartition::publique($r));
        $this->assertStringNotContainsString('v1', json_encode(Repartition::publique($r)), 'jamais qui détient quoi');
    }

    public function testRedistributionDesPartisEtDesAbsents(): void
    {
        $r = Repartition::demarrer(['/i/0', '/i/1', '/i/2', '/i/3'], ['v1', 'v2', 'v3'], 10);
        // v3 part : son élément va au présent qui en détient le moins
        $x = Repartition::redistribuer($r, ['v1', 'v2'], null, 0);
        $this->assertSame(['v2'], $x['changes']);
        $this->assertSame(['/i/1', '/i/2'], Repartition::pointeurs($x['repartition'], 'v2'));
        $this->assertSame([], Repartition::pointeurs($x['repartition'], 'v3'));

        // v2 absent : rien avant le délai, puis sa part est copiée chez v1 ; il la garde s'il revient
        $y = Repartition::redistribuer($x['repartition'], ['v1', 'v2'], ['v1'], 1000);
        $this->assertSame([], $y['changes']);
        $y = Repartition::redistribuer($y['repartition'], ['v1', 'v2'], ['v1'], 10_999);
        $this->assertSame([], $y['changes'], 'délai pas encore écoulé');
        $y = Repartition::redistribuer($y['repartition'], ['v1', 'v2'], ['v1'], 11_000);
        $this->assertSame(['v1'], $y['changes']);
        $this->assertSame(['/i/0', '/i/1', '/i/2', '/i/3'], Repartition::pointeurs($y['repartition'], 'v1'));
        $this->assertSame(['/i/1', '/i/2'], Repartition::pointeurs($y['repartition'], 'v2'), 'un absent qui revient garde sa part');
        $z = Repartition::redistribuer($y['repartition'], ['v1', 'v2'], ['v1', 'v2'], 12_000);
        $this->assertEquals(new \stdClass(), $z['repartition']['absents'], 'revenu : plus absent');

        // Tout le monde absent : rien ne bouge
        $this->assertSame([], Repartition::redistribuer($r, ['v1', 'v2', 'v3'], [], 99_000)['changes']);
    }
}
