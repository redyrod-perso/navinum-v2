<?php

namespace App\Tests\Unit\Gamification;

use App\Gamification\GamificationEngine;
use App\Gamification\RulesSchema;
use App\Partie\Difficultes;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class GamificationEngineTest extends TestCase
{
    private const REGLES = [
        'xp' => [
            ['evenement' => 'quiz.completed', 'points' => 'score * 10', 'typologie' => 'Joueur'],
            ['evenement' => 'quiz.completed', 'points' => '50', 'si' => 'victoire'],
            ['evenement' => 'quiz.*', 'points' => 1],
        ],
        'medailles' => [
            ['medaille' => 'Sans faute', 'evenement' => 'quiz.completed', 'si' => 'score == total'],
            ['medaille' => 'Participant', 'evenement' => 'quiz.started'],
        ],
    ];

    private GamificationEngine $engine;

    protected function setUp(): void
    {
        $this->engine = new GamificationEngine();
    }

    public function testPointsEtMedaillesSurPartieParfaite(): void
    {
        $result = $this->engine->evaluate(self::REGLES, 'quiz.completed', ['score' => 3, 'total' => 3, 'victoire' => true]);

        $this->assertSame([
            ['typologie' => 'Joueur', 'points' => 30],
            ['typologie' => 'Général', 'points' => 50],
            ['typologie' => 'Général', 'points' => 1],
        ], $result['xp']);
        $this->assertSame(['Sans faute'], $result['medailles']);
    }

    public function testConditionsFausses(): void
    {
        $result = $this->engine->evaluate(self::REGLES, 'quiz.completed', ['score' => 2, 'total' => 3, 'victoire' => false]);

        $this->assertSame([['typologie' => 'Joueur', 'points' => 20], ['typologie' => 'Général', 'points' => 1]], $result['xp']);
        $this->assertSame([], $result['medailles']);
    }

    public function testCorrespondanceDesEvenements(): void
    {
        $this->assertTrue(GamificationEngine::matches('quiz.completed', 'quiz.completed'));
        $this->assertTrue(GamificationEngine::matches('quiz.*', 'quiz.answered'));
        $this->assertFalse(GamificationEngine::matches('quiz.*', 'jeu.completed'));
        $this->assertFalse(GamificationEngine::matches('quiz.completed', 'quiz.completed.bis'));

        $result = $this->engine->evaluate(self::REGLES, 'quiz.started', []);
        $this->assertSame(['Participant'], $result['medailles']);
        $this->assertSame([['typologie' => 'Général', 'points' => 1]], $result['xp']);
    }

    public function testRegleIgnoreeSiVariableAbsenteOuExpressionInvalide(): void
    {
        $regles = ['xp' => [
            ['evenement' => 'e', 'points' => 'inconnu * 2'],
            ['evenement' => 'e', 'points' => 'score +'],
            ['evenement' => 'e', 'points' => 'score * 2'],
        ]];
        $this->assertSame([['typologie' => 'Général', 'points' => 8]], $this->engine->evaluate($regles, 'e', ['score' => 4])['xp']);
    }

    public function testPointsBornesEtArrondis(): void
    {
        $regles = ['xp' => [
            ['evenement' => 'e', 'points' => 'score * 1000000'],
            ['evenement' => 'e', 'points' => 'score - 10'],
            ['evenement' => 'e', 'points' => 'score / 3'],
        ]];
        $this->assertSame([
            ['typologie' => 'Général', 'points' => GamificationEngine::POINTS_MAX],
            ['typologie' => 'Général', 'points' => 2],
        ], $this->engine->evaluate($regles, 'e', ['score' => 7])['xp']);
    }

    public function testAucuneFonctionPhpNiConstanteAccessible(): void
    {
        $regles = ['xp' => [
            ['evenement' => 'e', 'points' => "constant('PHP_INT_MAX')"],
            ['evenement' => 'e', 'points' => "system('id')"],
            ['evenement' => 'e', 'points' => 'max(5, score)'],
        ]];
        $this->assertSame([['typologie' => 'Général', 'points' => 5]], $this->engine->evaluate($regles, 'e', ['score' => 1])['xp']);
    }

    public function testSansReglesRienNEstAttribue(): void
    {
        $this->assertSame(['xp' => [], 'medailles' => []], $this->engine->evaluate(null, 'quiz.completed', ['score' => 3]));
    }

    public function testValidationDesRegles(): void
    {
        $this->assertSame([], RulesSchema::validate(self::REGLES));
        $this->assertSame(['Les règles doivent être un objet JSON'], RulesSchema::validate('pas un objet'));

        $errors = RulesSchema::validate(['xp' => [['evenement' => 'e', 'points' => 'score *']], 'medailles' => [['evenement' => 'e']]]);
        $this->assertContains('medailles[0].medaille : obligatoire', $errors);

        $errors = RulesSchema::validate(['xp' => [['evenement' => 'e', 'points' => 'score * (2']]]);
        $this->assertCount(1, $errors);
        $this->assertStringStartsWith('xp[0].points : expression invalide', $errors[0]);
    }

    /** #641 : une médaille n'est gagnable que si une règle peut la donner avec les valeurs que le serveur connaît. */
    #[DataProvider('reglesDeMedaille')]
    public function testMedaillesPossibles(bool $attendu, array $regle, array $scoreSession = [], bool $niveaux = false): void
    {
        $regles = ['medailles' => [['medaille' => 'M'] + $regle], 'scoreSession' => $scoreSession];

        $this->assertSame($attendu ? ['M'] : [], $this->engine->medaillesPossibles($regles, $niveaux));
    }

    public static function reglesDeMedaille(): iterable
    {
        $si = static fn (string $condition, string $evenement = 'jeu.fini'): array => ['evenement' => $evenement, 'si' => $condition];

        yield 'sans condition' => [true, ['evenement' => 'jeu.fini']];
        yield 'condition vide' => [true, $si(' ')];
        yield 'valeur déclarée par le jeu' => [false, $si('victoire')];
        yield 'valeur déclarée, en partie' => [false, $si("evenement == 'jeu.fini' and rang == 1")];
        yield 'evenement seul' => [true, $si("evenement == 'jeu.fini'", 'jeu.*')];
        yield 'niveau, jeu avec niveaux' => [true, $si("difficulte == 'facile'"), [], true];
        yield 'niveau, jeu sans niveaux' => [false, $si("difficulte == 'facile'")];
        yield 'niveau et valeur déclarée' => [false, $si("difficulte == 'facile' and victoire"), [], true];
        yield 'événement contrôlé' => [true, $si('victoire'), ['jeu.fini']];
        yield 'autre événement contrôlé' => [false, $si('victoire'), ['jeu.fini.bis', 'quiz.*']];
        yield 'motif du côté contrôlé' => [true, $si('victoire'), ['jeu.*']];
        yield 'motif du côté de la règle' => [true, $si('victoire', 'jeu.*'), ['jeu.fini']];
        yield 'motifs des deux côtés' => [true, $si('victoire', 'jeu.*'), ['jeu.fin.*']];
        yield 'motifs des deux côtés, dans l\'autre sens' => [true, $si('victoire', 'jeu.fin.*'), ['jeu.*']];
        yield 'motifs sans événement commun' => [false, $si('victoire', 'jeu.*'), ['quiz.*']];
        yield 'condition invalide' => [false, $si('victoire and'), ['jeu.fini']];
        yield 'condition trop longue' => [false, $si('victoire'.str_repeat(' or victoire', 20)), ['jeu.fini']];
        yield 'sans événement' => [false, []];
    }

    public function testMedaillesPossiblesAttribuablesEtReglesMalFormees(): void
    {
        $this->assertSame([], $this->engine->medaillesPossibles(null, true));
        $this->assertSame(['A', 'B'], $this->engine->medaillesPossibles([
            'attribuables' => ['A', 3, ''],
            'medailles' => ['texte', ['evenement' => 'jeu.fini'], ['medaille' => 'A', 'evenement' => 'jeu.fini', 'si' => 'victoire'], ['medaille' => ' B ', 'evenement' => 'jeu.fini']],
        ], false));
    }

    /** Manifestes livrés : seul le jeu qui calcule ses résultats dans le navigateur a des médailles impossibles (#477). */
    public function testMedaillesPossiblesDesManifestesLivres(): void
    {
        $impossibles = [];
        foreach (glob(\dirname(__DIR__, 3).'/public/interactifs/*/navinum.json') as $fichier) {
            $manifeste = json_decode((string) file_get_contents($fichier), true, flags: \JSON_THROW_ON_ERROR);
            $regles = $manifeste['gamification']['regles'] ?? null;
            $possibles = $this->engine->medaillesPossibles($regles, null !== Difficultes::declaration($manifeste['configSchema'] ?? null));
            array_push($impossibles, ...array_diff(array_column($regles['medailles'] ?? [], 'medaille'), $possibles));
        }

        $this->assertEqualsCanonicalizing(['Premier coup de pinceau', 'Sans une égratignure', 'Grand dévoilement', 'Petit voyageur', 'Globe-trotteur'], $impossibles);
    }
}
