<?php

namespace App\Tests\Unit\Partie;

use App\Partie\PartiesOuvertes;
use PHPUnit\Framework\TestCase;

/**
 * #498 : règles pures des parties ouvertes (ouverture, liste, annonces temps réel), sans base ni hub.
 */
class PartiesOuvertesTest extends TestCase
{
    private const MAINTENANT = 1_800_000_000;

    private static function lobby(array $autres = []): array
    {
        return $autres + [
            'id' => '#K7P2',
            'interactif' => 'jeu-1',
            'exposition' => 'expo-1',
            'status' => 'lobby',
            'leader' => 'Léa',
            'maxPlayers' => 3,
            'players' => [['name' => 'Léa', 'visiteur' => 'v-lea'], ['name' => 'Tom', 'visiteur' => 'v-tom']],
            'lastUpdate' => self::MAINTENANT,
        ];
    }

    public function testOuvrirGardeLeMemeIdentifiantEtFermerLeRetire(): void
    {
        $ouverte = PartiesOuvertes::ouvrir(self::lobby(), self::MAINTENANT);
        $this->assertMatchesRegularExpression('/^[0-9a-f]{24}$/', $ouverte['ouverte']['id'], 'identifiant opaque');
        $this->assertSame(self::MAINTENANT, $ouverte['ouverte']['depuis']);
        $this->assertSame($ouverte['ouverte'], PartiesOuvertes::ouvrir($ouverte, self::MAINTENANT + 60)['ouverte'], 'déjà ouverte : inchangée');
        $this->assertNotSame($ouverte['ouverte']['id'], PartiesOuvertes::ouvrir(self::lobby(), self::MAINTENANT)['ouverte']['id'], 'tiré au hasard');
        $this->assertNull(PartiesOuvertes::fermer($ouverte)['ouverte']);
    }

    public function testListableSeulementEnLobbyOuverteAvecUnePlaceEtSonHote(): void
    {
        $ouverte = PartiesOuvertes::ouvrir(self::lobby(), self::MAINTENANT);
        $this->assertTrue(PartiesOuvertes::listable($ouverte, self::MAINTENANT));
        $this->assertFalse(PartiesOuvertes::listable(self::lobby(), self::MAINTENANT), 'interrupteur éteint');
        $this->assertFalse(PartiesOuvertes::listable(['status' => 'playing'] + $ouverte, self::MAINTENANT), 'démarrée');
        $this->assertFalse(PartiesOuvertes::listable(['maxPlayers' => 2] + $ouverte, self::MAINTENANT), 'pleine');
        $invitee = ['invitations' => [['id' => 'i1', 'visiteur' => 'v-ines', 'pseudo' => 'Inès', 'expire' => self::MAINTENANT + 300]]] + $ouverte;
        $this->assertFalse(PartiesOuvertes::listable($invitee, self::MAINTENANT), 'la dernière place est réservée par une invitation');
        $this->assertFalse(PartiesOuvertes::listable($ouverte, self::MAINTENANT + PartiesOuvertes::ACTIVITE + 1), 'sans activité depuis 30 min');
        $this->assertFalse(PartiesOuvertes::listable(['leader' => 'Zoé'] + $ouverte, self::MAINTENANT), 'hôte absent');
        $partie = $ouverte;
        $partie['players'][0]['parti'] = self::MAINTENANT;
        $this->assertFalse(PartiesOuvertes::listable($partie, self::MAINTENANT), 'hôte parti');
    }

    public function testAnnoncesAuPassageDansLaListeEtHorsDElle(): void
    {
        [$session, $evenement] = PartiesOuvertes::suivre(self::lobby(), self::MAINTENANT);
        $this->assertNull($evenement, 'fermée et jamais annoncée : rien');

        [$session, $evenement] = PartiesOuvertes::suivre(PartiesOuvertes::ouvrir($session, self::MAINTENANT), self::MAINTENANT);
        $this->assertSame('partie.ouverte', $evenement);
        $this->assertTrue($session['ouverteAnnoncee']);

        [$session, $evenement] = PartiesOuvertes::suivre($session, self::MAINTENANT + 5);
        $this->assertNull($evenement, 'toujours listée : pas de nouvelle annonce');

        [$session, $evenement] = PartiesOuvertes::suivre(['status' => 'playing'] + $session, self::MAINTENANT + 10);
        $this->assertSame('partie.fermee', $evenement, 'démarrage');
        $this->assertFalse($session['ouverteAnnoncee']);
        [, $evenement] = PartiesOuvertes::suivre($session, self::MAINTENANT + 20);
        $this->assertNull($evenement);
    }

    public function testLEvenementDitOuJamaisQui(): void
    {
        $donnees = PartiesOuvertes::evenement(PartiesOuvertes::ouvrir(self::lobby(), self::MAINTENANT));
        $this->assertSame(['interactif' => 'jeu-1', 'exposition' => 'expo-1'], $donnees);
        $this->assertSame(['interactif' => null, 'exposition' => null], PartiesOuvertes::evenement(['id' => 'x']));
    }
}
