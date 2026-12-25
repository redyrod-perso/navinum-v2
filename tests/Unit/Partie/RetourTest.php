<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Epreuve\Deroulement;
use App\Partie\Epreuve\Regles;
use App\Partie\Epreuve\Verdict;
use App\Partie\Retour;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Retour d'un joueur parti en pleine partie (#276) : délai réglé par l'interactif, vérifié à la demande (aucune tâche
 * de fond), hôte transmis, joueurs partis qui ne bloquent pas la fin d'une épreuve.
 */
final class RetourTest extends TestCase
{
    private static function partie(int $delai = 60): array
    {
        return ['status' => 'playing', 'leader' => 'A', 'retour' => ['delai' => $delai], 'players' => [
            ['name' => 'A', 'isLeader' => true], ['name' => 'B', 'isLeader' => false], ['name' => 'C', 'isLeader' => false],
        ]];
    }

    public function testDelaiDeclareParLInteractifEtBorne(): void
    {
        $this->assertSame(45, Retour::delaiDeclare(['x-navinum' => ['retour' => ['delai' => 45]]]));
        $this->assertSame(0, Retour::delaiDeclare(['x-navinum' => ['retour' => ['delai' => 0]]]), '0 : pas de retour');
        $this->assertNull(Retour::delaiDeclare(['x-navinum' => ['retour' => ['delai' => -1]]]));
        $this->assertNull(Retour::delaiDeclare(['x-navinum' => ['retour' => ['delai' => '60']]]));
        $this->assertNull(Retour::delaiDeclare(null));

        $this->assertSame(Retour::DELAI_DEFAUT, Retour::delai(null));
        $this->assertSame(0, Retour::delai(0));
        $this->assertSame(Retour::DELAI_MAX, Retour::delai(86400), 'jamais au-delà de l\'abandon d\'une partie');
        $this->assertSame(Retour::DELAI_DEFAUT, Retour::delaiPartie(['status' => 'playing']), 'partie ouverte avant #276');
    }

    public function testLeJoueurPartiPeutRevenirPendantLeDelai(): void
    {
        $session = Retour::partir(self::partie(), 1, 1000);
        $b = $session['players'][1];
        $this->assertTrue(Retour::parti($b));
        $this->assertTrue(Retour::peutRevenir($session, $b, 1060));
        $this->assertFalse(Retour::peutRevenir($session, $b, 1061));
        $this->assertTrue(Retour::peutRevenir($session, $session['players'][0], 99999), 'un joueur présent revient toujours');
        $this->assertSame([0, 2], Retour::presents($session));

        $session = Retour::revenir($session, 1);
        $this->assertFalse(Retour::parti($session['players'][1]));
        $this->assertSame('A', $session['leader'], 'l\'hôte présent le reste');
    }

    public function testLHoteQuiPartPasseLaMainEtLaPartieAttendLesRetours(): void
    {
        $session = Retour::partir(self::partie(), 0, 1000);
        $this->assertSame('B', $session['leader']);
        $this->assertSame([false, true, false], array_column($session['players'], 'isLeader'));

        $session = Retour::partir(Retour::partir($session, 1, 1010), 2, 1020);
        $this->assertSame('C', $session['leader'], 'le dernier parti reste hôte faute de présent');
        $this->assertTrue(Retour::occupee($session, 1080), 'C peut encore revenir');
        $this->assertFalse(Retour::occupee($session, 1081), 'plus personne ne peut revenir : partie abandonnée');

        $session = Retour::revenir($session, 0);
        $this->assertSame('A', $session['leader'], 'hôte parti : celui qui revient le devient');
        $this->assertSame([true, false, false], array_column($session['players'], 'isLeader'));
    }

    /** Suite d'éléments joués par chaque joueur (ex. quiz) : un joueur parti ne bloque pas la fin. */
    public function testUnJoueurPartiNeBloquePasLaFinDeLEpreuve(): void
    {
        $schema = ['type' => 'object', 'properties' => ['suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
            'bonne' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => false, 'essais' => 1]]],
        ]]]]];
        $elements = Regles::resoudre($schema, ['suite' => [['bonne' => 1], ['bonne' => 0]]], '/suite');
        $session = Deroulement::demarrer(['status' => 'playing', 'players' => [['name' => 'A'], ['name' => 'B']]], '/suite', $elements['regles'], 1000);
        $session = Retour::partir($session, 1, 2);

        $session = Verdict::jouer($session, 0, 0, 0, [], 2000)['session'];
        $session = Verdict::jouer($session, 0, 1, 1, [], 2100)['session'];
        $this->assertSame('finished', $session['status'], 'B, parti, n\'est pas attendu');
        $this->assertSame('A', $session['epreuve']['gagnant']);
    }

    public function testAbandonPlusPersonneDepuisPlusQueLeDelai(): void
    {
        $partie = self::partie();
        [$p, $d] = Retour::suivreAbandon($partie, ['B'], 1000);
        $this->assertSame([Retour::RIEN, false], [$d, isset($p['personneDepuis'])], 'un joueur abonné : rien');

        [$p, $d] = Retour::suivreAbandon($partie, [], 1000);
        $this->assertSame([Retour::NOTER, 1000], [$d, $p['personneDepuis']], 'plus personne : noté');
        $this->assertSame(Retour::RIEN, Retour::suivreAbandon($p, [], 1060)[1]);
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon($p, [], 1061)[1], 'délai de retour dépassé');

        [$p, $d] = Retour::suivreAbandon($p, ['C'], 1030);
        $this->assertSame([Retour::NOTER, false], [$d, isset($p['personneDepuis'])], 'un joueur revenu efface la note');
    }

    public function testAbandonAbonneMaisPartiOuHubMuet(): void
    {
        $partie = Retour::partir(Retour::partir(Retour::partir(self::partie(), 0, 900), 1, 950), 2, 980);
        $this->assertSame([], Retour::la($partie, ['A', 'B', 'C']), 'page fermée : parti même encore abonné');
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon($partie, null, 1041)[1], 'hub muet : depuis le dernier départ');
        $this->assertSame(Retour::NOTER, Retour::suivreAbandon($partie, null, 1040)[1]);
        $this->assertSame(Retour::RIEN, Retour::suivreAbandon(self::partie(), null, 99999)[1], 'hub muet : joueurs sans départ là');
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon(['players' => []], [], 0)[1]);
        $this->assertSame(Retour::RIEN, Retour::suivreAbandon(['status' => 'finished'] + $partie, [], 99999)[1], 'partie finie : pas suivie');
    }

    public function testRevenirEffaceLaNoteDAbandon(): void
    {
        $partie = Retour::suivreAbandon(self::partie(), [], 1000)[0];
        $this->assertArrayNotHasKey('personneDepuis', Retour::revenir($partie, 0));
    }

    /** #609 : un joueur sans temps réel (flux bloqué par son réseau) n'est pas abonné, mais ses réponses comptent. */
    public function testAbandonCompteDepuisLaDerniereActivite(): void
    {
        $partie = Retour::suivreAbandon(['lastUpdate' => 900] + self::partie(), [], 1000)[0];
        $this->assertSame(1000, $partie['personneDepuis']);
        $partie['lastUpdate'] = 1050; // il a joué
        [$partie, $decision] = Retour::suivreAbandon($partie, [], 1070);
        $this->assertSame([Retour::NOTER, 1050], [$decision, $partie['personneDepuis']]);
        $this->assertSame(Retour::RIEN, Retour::suivreAbandon($partie, [], 1110)[1]);
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon($partie, [], 1111)[1]);
    }

    /** #609 : salle d'attente : délai plus long si aucun départ n'est noté, délai de retour si tous sont partis. */
    public function testAbandonDUneSalleDAttente(): void
    {
        $lobby = ['status' => 'lobby'] + self::partie();
        $note = Retour::suivreAbandon($lobby, [], 1000)[0];
        $this->assertSame(Retour::RIEN, Retour::suivreAbandon($note, [], 1000 + Retour::DELAI_LOBBY)[1]);
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon($note, [], 1001 + Retour::DELAI_LOBBY)[1]);

        $partis = Retour::partir(Retour::partir(Retour::partir($lobby, 0, 1000), 1, 1000), 2, 1000);
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon($partis, [], 1061)[1]);
    }

    /** @return iterable<string, array{string, int}> jeu livré → minutes avant la fermeture d'une partie sans personne (#629) */
    public static function jeuxLivres(): iterable
    {
        foreach (['quiz' => 5, 'sept-differences' => 5, 'devoilement' => 5, 'archives-oubliees' => 5, 'rangement' => 5, 'worldtrip' => 15] as $jeu => $minutes) {
            yield $jeu => [$jeu, $minutes];
        }
    }

    #[DataProvider('jeuxLivres')]
    public function testUnePartieSansPersonneEstGardeeCinqMinutes(string $jeu, int $minutes): void
    {
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 3).'/interactifs/'.$jeu.'/public/navinum.json'), true);
        $livre = json_decode((string) file_get_contents(\dirname(__DIR__, 3).'/public/interactifs/'.$manifeste['id'].'/navinum.json'), true);
        $this->assertSame(60 * $minutes, Retour::delaiDeclare($livre['configSchema']));

        // Plus personne : close une fois ce délai passé, pas avant
        $partie = self::partie(Retour::delai(Retour::delaiDeclare($livre['configSchema'])));
        [$partie] = Retour::suivreAbandon($partie, [], 10_000);
        $this->assertSame(Retour::RIEN, Retour::suivreAbandon($partie, [], 10_000 + 60 * $minutes)[1]);
        $this->assertSame(Retour::CLORE, Retour::suivreAbandon($partie, [], 10_001 + 60 * $minutes)[1]);
    }
}
