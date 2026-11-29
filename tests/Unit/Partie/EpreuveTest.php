<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Epreuve;
use PHPUnit\Framework\TestCase;

/**
 * Moteur générique des épreuves : les mêmes règles servent à des jeux différents, selon la déclaration du secret.
 * Chaque scénario ci-dessous reprend un jeu réel (zones à trouver ensemble, suite de questions individuelles).
 */
final class EpreuveTest extends TestCase
{
    /** Zones secrètes partagées par le groupe (ex. 7 différences). */
    private const ZONES = [
        'type' => 'object',
        'properties' => [
            'mode' => ['type' => 'string'],
            'duree' => ['type' => 'integer'],
            'zones' => ['type' => 'array', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'zone'], 'revele' => ['x', 'y']]],
        ],
    ];

    /** Suite d'éléments à champ secret, joués par chaque joueur, un essai chacun (ex. quiz). */
    private const SUITE = [
        'type' => 'object',
        'properties' => [
            'nb' => ['type' => 'integer'],
            'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'texte' => ['type' => 'string'],
                'bonne' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['bonne'], 'epreuve' => ['partage' => false, 'essais' => 1, 'nombre' => '/nb']]],
            ]]],
        ],
    ];

    private static function partie(): array
    {
        return ['status' => 'playing', 'players' => [['name' => 'A'], ['name' => 'B']]];
    }

    public function testResoudreLitLesReglesDeLaDeclaration(): void
    {
        $zones = Epreuve::resoudre(self::ZONES, ['mode' => 'cooperatif', 'duree' => 60, 'zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 50, 'y' => 0, 'r' => 5]]], '/zones');
        $this->assertSame(['partage' => true, 'essais' => null, 'nombre' => 2, 'mode' => 'cooperatif', 'duree' => 60], $zones['regles']);

        $suite = Epreuve::resoudre(self::SUITE, ['nb' => 2, 'suite' => [['texte' => 'a', 'bonne' => 1], ['texte' => 'b', 'bonne' => 0], ['texte' => 'c', 'bonne' => 2]]], '/suite');
        $this->assertSame(['partage' => false, 'essais' => 1, 'nombre' => 2, 'mode' => 'course', 'duree' => 0], $suite['regles']);
        $this->assertSame([1, 0], array_column($suite['elements'], 'valeur'), 'les `nombre` premiers éléments');

        $this->assertNull(Epreuve::resoudre(self::SUITE, ['suite' => []], '/suite'), 'rien à trouver');
        $this->assertNull(Epreuve::resoudre(self::ZONES, ['mode' => 'course'], '/mode'), 'pas un secret');
        $this->assertNull(Epreuve::resoudre(self::ZONES, [], '/inconnu'));
    }

    public function testElementsPartagesLePremierMarqueEtLeMeilleurGagne(): void
    {
        $elements = Epreuve::resoudre(self::ZONES, ['zones' => [['x' => 0, 'y' => 0, 'r' => 50], ['x' => 30, 'y' => 0, 'r' => 50], ['x' => 500, 'y' => 0, 'r' => 5]]], '/zones');
        $session = Epreuve::demarrer(self::partie(), '/zones', $elements['regles'], 1000);
        $this->assertNull($session['epreuve']['echeance'], 'durée 0 : pas de chrono');

        $trouve = Epreuve::chercher($elements['elements'], ['x' => 25, 'y' => 0], null);
        $this->assertSame(1, $trouve, 'la zone la plus proche');
        $r = Epreuve::jouer($session, 0, null, $trouve, ['x' => 30], 2000);
        $this->assertTrue($r['resolu']);
        $this->assertEquals(['joueur' => 'A', 'a' => 2000, 'revele' => (object) ['x' => 30]], $r['session']['epreuve']['resolus'][1] ?? null);
        $this->assertTrue(Epreuve::jouer($r['session'], 1, null, 1, [], 2100)['deja'], 'déjà trouvée par le groupe');

        $r = Epreuve::jouer($r['session'], 1, null, null, [], 2200);
        $this->assertSame(1, $r['session']['players'][1]['erreurs']);
        $r = Epreuve::jouer($r['session'], 0, null, 0, [], 2300);
        $r = Epreuve::jouer($r['session'], 1, null, 2, [], 2400);
        $this->assertSame('finished', $r['session']['status'], 'tout trouvé');
        $this->assertSame('A', $r['session']['epreuve']['gagnant']);
        $this->assertTrue(Epreuve::victoire($r['session'], 'A'));
    }

    public function testCourseEgaliteSansGagnant(): void
    {
        $elements = Epreuve::resoudre(self::ZONES, ['mode' => 'inconnu', 'zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 50, 'y' => 0, 'r' => 5]]], '/zones');
        $this->assertSame('course', $elements['regles']['mode']);
        $session = Epreuve::demarrer(self::partie(), '/zones', $elements['regles'], 1000);
        $session = Epreuve::jouer($session, 0, null, 0, [], 2000)['session'];
        $session = Epreuve::jouer($session, 1, null, 1, [], 3000)['session'];
        $this->assertNull($session['epreuve']['gagnant'], 'égalité');
        $this->assertFalse(Epreuve::victoire($session, 'A'));
    }

    public function testElementsIndividuelsUnEssaiChacun(): void
    {
        $elements = Epreuve::resoudre(self::SUITE, ['nb' => 2, 'suite' => [['bonne' => 1], ['bonne' => 0]]], '/suite');
        $session = Epreuve::demarrer(self::partie(), '/suite', $elements['regles'], 1000);

        $this->assertNull(Epreuve::chercher($elements['elements'], 0, 0), 'faux pour l\'élément visé');
        $this->assertSame(1, Epreuve::chercher($elements['elements'], 0, 1));
        $r = Epreuve::jouer($session, 0, 0, null, ['bonne' => 1], 2000);
        $this->assertTrue($r['resolu'], 'un seul essai : réglé, sans point');
        $this->assertSame([0, 1], [$r['session']['players'][0]['score'], $r['session']['players'][0]['erreurs']]);
        $this->assertEquals(new \stdClass(), $r['session']['epreuve']['resolus'], 'rien n\'est révélé aux autres joueurs');
        $this->assertTrue(Epreuve::jouer($r['session'], 0, 0, 0, [], 2100)['deja']);
        $this->assertFalse(Epreuve::resolu($r['session'], 1, 0), 'l\'autre joueur a encore l\'élément à jouer');

        $session = Epreuve::jouer($r['session'], 0, 1, 1, [], 2200)['session'];
        $this->assertSame('playing', $session['status'], 'B n\'a pas fini');
        $session = Epreuve::jouer($session, 1, 0, 0, [], 2300)['session'];
        $session = Epreuve::jouer($session, 1, 1, 1, [], 2400)['session'];
        $this->assertSame('finished', $session['status'], 'B a tout trouvé le premier : sans-faute');
        $this->assertSame('B', $session['epreuve']['gagnant']);
    }

    public function testCooperatifEcheance(): void
    {
        $elements = Epreuve::resoudre(self::ZONES, ['mode' => 'cooperatif', 'duree' => 10, 'zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 50, 'y' => 0, 'r' => 5]]], '/zones');
        $session = Epreuve::demarrer(self::partie(), '/zones', $elements['regles'], 1000);
        $this->assertSame(11000, $session['epreuve']['echeance']);
        $this->assertFalse(Epreuve::echue($session, 10999));
        $this->assertTrue(Epreuve::echue($session, 11000));
        $session = Epreuve::terminer(Epreuve::jouer($session, 0, null, 0, [], 5000)['session'], 11000);
        $this->assertSame('perdu', $session['epreuve']['resultat']);
        $this->assertFalse(Epreuve::victoire($session, 'A'));
    }
}
