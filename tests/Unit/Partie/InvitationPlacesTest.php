<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Invitation;
use App\Partie\Places;
use PHPUnit\Framework\TestCase;

/**
 * #426 : codes de partie à 4 caractères sans ambiguïté, uniques ; places déclarées par l'interactif.
 */
class InvitationPlacesTest extends TestCase
{
    public function testAlphabetSansCaracteresAmbigus(): void
    {
        foreach (['0', 'O', '1', 'I'] as $ambigu) {
            $this->assertStringNotContainsString($ambigu, Invitation::ALPHABET);
        }
        $this->assertSame(32, \strlen(Invitation::ALPHABET));
        $this->assertSame(32, \count(array_unique(str_split(Invitation::ALPHABET))));
    }

    public function testCodeDeQuatreCaracteresDeLAlphabet(): void
    {
        $this->assertSame(4, Invitation::LONGUEUR);
        for ($i = 0; $i < 300; ++$i) {
            $this->assertMatchesRegularExpression('/^['.Invitation::ALPHABET.']{4}$/', Invitation::code());
        }
    }

    public function testCodeLibreEviteLesCodesPris(): void
    {
        $tirages = ['K7QM', 'AB23', 'ZZ99'];
        $pris = ['K7QM' => true, 'AB23' => true];
        $code = Invitation::codeLibre(static fn (string $c) => isset($pris[$c]), static function () use (&$tirages) {
            return array_shift($tirages);
        });
        $this->assertSame('ZZ99', $code, 'collision : un autre code est tiré');
    }

    public function testAucunCodeLibre(): void
    {
        $this->expectException(\RuntimeException::class);
        Invitation::codeLibre(static fn () => true, static fn () => 'K7QM');
    }

    public function testNormaliser(): void
    {
        $this->assertSame('K7QM', Invitation::normaliser(' k7-qm '));
        $this->assertSame('K7QM', Invitation::normaliser('#K7QM'));
        $this->assertNull(Invitation::normaliser('K7Q'), 'trop court');
        $this->assertNull(Invitation::normaliser('K7QMAB'), 'ancien code à 6 caractères');
        $this->assertNull(Invitation::normaliser('K0QM'), 'zéro');
        $this->assertNull(Invitation::normaliser('KIQM'), 'I');
    }

    public function testPlacesDeclarees(): void
    {
        $this->assertSame(['min' => null, 'max' => null, 'seul' => false], Places::declarees(null));
        $this->assertSame(['min' => 2, 'max' => 6, 'seul' => true], Places::declarees(['x-navinum' => ['joueurs' => ['min' => 2, 'max' => 6, 'seul' => true]]]));
        $this->assertSame(['min' => null, 'max' => null, 'seul' => false], Places::declarees(['x-navinum' => ['joueurs' => ['min' => 0, 'max' => '6', 'seul' => 'oui']]]), 'valeurs invalides ignorées');
    }

    public function testPlacesReglees(): void
    {
        $declarees = ['min' => 2, 'max' => 6, 'seul' => false];
        $this->assertSame(['min' => 2, 'max' => 6, 'seul' => false], Places::reglees($declarees, null));
        $this->assertSame(4, Places::reglees($declarees, 4)['max'], 'la configuration réduit le maximum');
        $this->assertSame(6, Places::reglees($declarees, 20)['max'], 'mais ne l\'augmente pas');
        $this->assertSame(['min' => 1, 'max' => 1, 'seul' => false], Places::reglees($declarees, 1), 'minimum jamais au-dessus du maximum');

        $rien = ['min' => null, 'max' => null, 'seul' => false];
        $this->assertSame(['min' => 1, 'max' => Places::DEFAUT, 'seul' => false], Places::reglees($rien, null), 'sans déclaration : comme avant');
        $this->assertSame(12, Places::reglees($rien, '12')['max'], 'sans déclaration, joueursMax fait foi');
        $this->assertSame(Places::LIMITE, Places::reglees($rien, 500)['max']);
        $this->assertSame(Places::LIMITE, Places::reglees(['min' => 80, 'max' => 90, 'seul' => false], null)['min']);
    }

    public function testLancable(): void
    {
        $this->assertFalse(Places::lancable(['minPlayers' => 2, 'seul' => false], 1));
        $this->assertTrue(Places::lancable(['minPlayers' => 2, 'seul' => false], 2));
        $this->assertTrue(Places::lancable(['minPlayers' => 2, 'seul' => true], 1), 'seul si le jeu le permet');
        $this->assertFalse(Places::lancable(['minPlayers' => 3, 'seul' => true], 2), 'à deux, le minimum s\'applique');
        $this->assertTrue(Places::lancable([], 1), 'partie d\'avant #426');
    }
}
