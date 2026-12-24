<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Bots;
use PHPUnit\Framework\TestCase;

/** Bot d'un joueur seul (#332) : déclaration normalisée, niveau, libellé, départ. */
class BotsTest extends TestCase
{
    private const SCHEMA = ['type' => 'object', 'x-navinum' => ['bot' => ['mode' => 'navigateur', 'noms' => ['Fusain'], 'niveaux' => ['facile', 'difficile']]]];

    public function testDeclarationNormaliseeAvecSesDefauts(): void
    {
        $this->assertSame(['mode' => 'navigateur', 'noms' => ['Fusain'], 'niveaux' => ['facile', 'difficile'], 'defaut' => 'facile', 'champ' => 'niveauBot'], Bots::declaration(self::SCHEMA));
        $this->assertNull(Bots::declaration(['type' => 'object']));
        $this->assertNull(Bots::declaration(null));
        $this->assertNull(Bots::declaration(['type' => 'object', 'x-navinum' => ['bot' => ['mode' => 'serveur', 'noms' => ['A'], 'niveaux' => ['x']]]]), 'déclaration refusée : pas de bot');
    }

    public function testNiveauReglePlacementOuParDefaut(): void
    {
        $declaration = Bots::declaration(self::SCHEMA);
        $this->assertSame('difficile', Bots::niveau($declaration, ['niveauBot' => 'difficile']));
        $this->assertSame('facile', Bots::niveau($declaration, ['niveauBot' => 'expert']));
        $this->assertSame('facile', Bots::niveau($declaration, []));
    }

    public function testLibelleDejaPrisEtNouveauDepart(): void
    {
        $session = ['players' => [['name' => 'fusain', 'visiteur' => 'v1']], 'bots' => [['id' => 'ancien']]];
        $avecBot = Bots::demarrer($session, Bots::declaration(self::SCHEMA), []);
        $this->assertSame('Fusain (robot)', $avecBot['bots'][0]['name'], 'tous les libellés pris : jamais celui d\'un joueur');
        $this->assertSame('v1', $avecBot['bots'][0]['pilote']);
        $this->assertCount(1, $avecBot['bots'], 'un nouveau départ remplace le bot de la partie précédente');

        $session['players'][] = ['name' => 'Bob', 'visiteur' => 'v2', 'parti' => 1_700_000_000];
        $this->assertCount(1, Bots::demarrer($session, Bots::declaration(self::SCHEMA), [])['bots'], 'un joueur parti ne compte pas');
        $session['players'][1]['parti'] = null;
        $this->assertArrayNotHasKey('bots', Bots::demarrer($session, Bots::declaration(self::SCHEMA), []));

        $this->assertSame(0, Bots::index($avecBot, 'bot-1'));
        $this->assertNull(Bots::index($avecBot, 'bot-2'));
        $this->assertTrue(Bots::pilote($avecBot, 0, 'v1'));
        $this->assertFalse(Bots::pilote($avecBot, 0, 'v2'));
        $this->assertSame([['id' => 'bot-1', 'name' => 'Fusain (robot)', 'bot' => true, 'niveau' => 'facile', 'score' => 0, 'pilotePar' => 'fusain']], Bots::publics($avecBot));
    }
}
