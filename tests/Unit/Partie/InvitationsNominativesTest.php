<?php

namespace App\Tests\Unit\Partie;

use App\Partie\InvitationsNominatives;
use PHPUnit\Framework\TestCase;

/**
 * #426 : règles des invitations nominatives. Clé propre à celui qui regarde, expiration à 10 minutes, place réservée
 * tant que l'invitation attend, annulation au lancement, état publié sans le visiteur invité.
 */
class InvitationsNominativesTest extends TestCase
{
    public function testClePropreAuDemandeurSansReveleLIdentifiant(): void
    {
        $cle = InvitationsNominatives::cle('secret', 'moi', 'lea');
        $this->assertMatchesRegularExpression('/^[0-9a-f]{32}$/', $cle);
        $this->assertSame($cle, InvitationsNominatives::cle('secret', 'moi', 'lea'), 'stable pour un même demandeur');
        $this->assertNotSame($cle, InvitationsNominatives::cle('secret', 'autre', 'lea'), 'inutilisable par un autre visiteur');
        $this->assertNotSame($cle, InvitationsNominatives::cle('autre-secret', 'moi', 'lea'));
        $this->assertStringNotContainsString('lea', $cle);
    }

    public function testInvitationValableDixMinutesEtQuiReserveUnePlace(): void
    {
        $session = ['players' => [['name' => 'Hôte', 'visiteur' => 'h']]];
        [$session, $invitation] = InvitationsNominatives::ajouter($session, 'lea', 'Léa', 1000);
        $this->assertSame(600, InvitationsNominatives::DUREE);
        $this->assertSame(1600, $invitation['expire']);
        $this->assertMatchesRegularExpression('/^[0-9a-f]{32}$/', $invitation['id']);
        $this->assertSame(2, InvitationsNominatives::placesPrises($session, 1599), 'la place est réservée');
        $this->assertSame($invitation, InvitationsNominatives::de($session, 'lea', 1599));
        $this->assertSame($invitation, InvitationsNominatives::parId($session, $invitation['id'], 1599));

        $this->assertSame(1, InvitationsNominatives::placesPrises($session, 1600), 'expirée : place libérée');
        $this->assertNull(InvitationsNominatives::de($session, 'lea', 1600));
        $this->assertNull(InvitationsNominatives::parId($session, $invitation['id'], 1600));
        $this->assertSame([], InvitationsNominatives::purger($session, 1600)['invitations']);
    }

    public function testRetirerEtAnnulerAuLancement(): void
    {
        [$session, $lea] = InvitationsNominatives::ajouter([], 'lea', 'Léa', 1000);
        [$session, $ines] = InvitationsNominatives::ajouter($session, 'ines', 'Inès', 1100);
        $this->assertSame([$ines], InvitationsNominatives::enAttente(InvitationsNominatives::retirer($session, $lea['id']), 1200));

        [$lancee, $annulees] = InvitationsNominatives::annuler($session, 1650);
        $this->assertArrayNotHasKey('invitations', $lancee);
        $this->assertSame([$ines], $annulees, 'seules les invitations encore valables sont annoncées');
    }

    public function testEtatPublieSansVisiteurNiIdentifiant(): void
    {
        [$session] = InvitationsNominatives::ajouter([], 'lea', 'Léa', 1000);
        $this->assertSame([['pseudo' => 'Léa', 'expireDans' => 590]], InvitationsNominatives::publiques($session, 1010));
    }

    public function testTopicSansIdentifiantDuVisiteur(): void
    {
        $topic = InvitationsNominatives::topic('0194-visiteur');
        $this->assertMatchesRegularExpression('#^/navinum/invitations/[0-9a-f]{64}$#', $topic);
        $this->assertNotSame($topic, InvitationsNominatives::topic('autre'));
    }
}
