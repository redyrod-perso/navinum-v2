<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\Abandons;
use App\Partie\CanalPartie;
use App\Partie\LecturePartie;
use App\Partie\Parties;
use App\Partie\Retour;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * #842 : à plusieurs, la place d'un joueur parti est gardée plus longtemps (`x-navinum.retour.equipe`) tant qu'un coéquipier est
 * encore là. Rien d'autre ne s'allonge : partie vide, nom d'un groupe public, attente du dernier joueur d'une épreuve.
 */
class PartieRetourEquipeTest extends WebTestCase
{
    use JoueursTrait;

    private const RETOUR = ['delai' => 900, 'equipe' => 7200];

    private KernelBrowser $client;
    private string $interactif;
    private string $groupe;
    private string $code;
    /** @var list<string> joueurs abonnés au canal de la partie */
    private array $abonnes = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('http_client', new MockHttpClient(fn (string $methode, string $url): MockResponse => new MockResponse((string) json_encode([
            'subscriptions' => array_map(
                static fn (string $n): array => ['active' => true, 'payload' => ['joueur' => $n]],
                isset($this->groupe) && str_ends_with(rawurldecode($url), CanalPartie::sessionTopic($this->id())) ? $this->abonnes : [],
            ),
        ]))));
    }

    private function appel(string $methode, string $url, string $joueur, array $data = []): array
    {
        $this->client->jsonRequest($methode, $url.'?interactif='.$this->interactif, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    private function partie(string $action, string $joueur, array $data = []): array
    {
        return $this->appel('POST', '/api/session/'.rawurlencode($this->groupe).'/'.$action, $joueur, $data);
    }

    /** Partie publique de deux éléments (réponses 1 et 2, chacun répond de son côté) lancée par Alice avec Bob ; rend son état public. */
    private function lancer(array $retour = self::RETOUR, array $autres = ['Bob']): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->groupe = 'Equipe '.bin2hex(random_bytes(4));
        $em->persist($jeu = (new Interactif())->setLibelle($this->groupe)
            ->setVariable((string) json_encode(['type' => 'object', 'x-navinum' => ['retour' => $retour], 'properties' => [
                'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'code' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => false, 'essais' => 1]]],
                ]]],
            ]]))
            ->setConfiguration(['suite' => [['code' => 1], ['code' => 2]]]));
        $em->flush();
        $this->interactif = $jeu->getId()->toRfc4122();
        $this->code = $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe, 'interactif' => $this->interactif])['body']['session']['code'];
        foreach ($autres as $autre) {
            $this->assertSame(200, $this->partie('join', $autre, ['playerName' => $autre])['status']);
        }
        $r = $this->partie('start', 'Alice', ['epreuve' => '/suite']);
        $this->assertSame(200, $r['status']);

        return $r['body']['session'];
    }

    private function id(): string
    {
        return Parties::id($this->groupe, $this->interactif);
    }

    private function parties(): Parties
    {
        return static::getContainer()->get(Parties::class);
    }

    private function fermeSaPage(string $joueur): void
    {
        $this->assertSame(200, $this->partie('leave', $joueur, ['playerName' => $joueur, 'revenir' => true])['status']);
    }

    /** `$secondes` passent ; `$active` : un joueur resté là a joué (dernière activité récente). */
    private function attendre(int $secondes, bool $active = true): void
    {
        $session = $this->parties()->get($this->id());
        foreach ($session['players'] as $i => $joueur) {
            if (isset($joueur['parti'])) {
                $session['players'][$i]['parti'] -= $secondes;
            }
        }
        if (isset($session['personneDepuis'])) {
            $session['personneDepuis'] -= $secondes;
        }
        $session['lastUpdate'] = $active ? time() : $session['lastUpdate'] - $secondes;
        $this->parties()->annoter($this->id(), $session);
    }

    private function suivre(): void
    {
        static::getContainer()->get(Abandons::class)->suivre();
    }

    private function revient(string $joueur): array
    {
        $r = $this->appel('POST', '/api/session/code/'.$this->code.'/join', $joueur, ['playerName' => $joueur, 'reprendre' => true, 'interactif' => $this->interactif]);

        return [$r['status'], $r['body']['code'] ?? null];
    }

    public function testRetourApresUneHeureAvecUnCoequipierPresent(): void
    {
        $session = $this->lancer();
        $this->assertSame(self::RETOUR, $session['retour'], 'délais connus des joueurs');
        $this->fermeSaPage('Bob');
        $this->abonnes = ['Alice'];
        $this->attendre(3600);
        $this->suivre();
        $this->assertSame([200, null], $this->revient('Bob'));
        $joueurs = $this->parties()->get($this->id())['players'];
        $this->assertSame(['Alice', 'Bob'], array_column($joueurs, 'name'));
        $this->assertArrayNotHasKey('parti', $joueurs[1]);
    }

    /** Page cachée : plus abonné au hub (#441), mais pas parti. */
    public function testUnCoequipierALEcranEteintGardeLaPlace(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $this->attendre(3600);
        $this->suivre();
        $this->attendre(600, false);
        $this->suivre();
        $this->assertSame([200, null], $this->revient('Bob'));
    }

    public function testRefusApresDeuxHeures(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $this->attendre(7260);
        $this->assertSame([409, 'PARTIE_EN_COURS'], $this->revient('Bob'));
    }

    public function testRefusAuDelaDuDelaiHabituelSiPlusPersonneNEstLa(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $this->attendre(3600);
        $this->fermeSaPage('Alice');
        $this->attendre(960, false);
        $this->assertTrue(LecturePartie::estFinie($this->parties()->get($this->id())), 'le nom du groupe est rendu');
        $this->assertSame([404, 'SESSION_INTROUVABLE'], $this->revient('Bob'));
        $this->suivre();
        $this->assertNull($this->parties()->get($this->id()), 'partie vide fermée comme avant');
        $this->assertSame([404, 'SESSION_INTROUVABLE'], $this->revient('Bob'));
    }

    /** Alice recharge sa page au moment où Bob revient : sa place n'est pas perdue pour autant. */
    public function testUnCoequipierQuiRechargeSaPageCompteEncore(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $this->attendre(3600);
        $this->fermeSaPage('Alice');
        $this->assertSame([200, null], $this->revient('Bob'));
    }

    public function testUnCoequipierQuiQuitteNeGardePasLaPlace(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $this->attendre(3600);
        $this->partie('leave', 'Alice', ['playerName' => 'Alice']);
        $this->assertSame(404, $this->revient('Bob')[0]);
    }

    public function testSansLOptionRienNeChange(): void
    {
        $this->assertSame(['delai' => 900], $this->lancer(['delai' => 900])['retour']);
        $this->fermeSaPage('Bob');
        $this->attendre(960);
        $this->assertSame([409, 'PARTIE_EN_COURS'], $this->revient('Bob'));
    }

    /** Le code et le même visiteur suffisent, sans rien de gardé sur l'appareil ; un inconnu reste dehors. */
    public function testRetourDepuisUnAutreAppareilAvecLeCode(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $this->attendre(3600);
        $entrer = fn (string $joueur, string $nom): array => $this->appel('POST', '/api/session/code/'.strtolower($this->code).'/join', $joueur, ['playerName' => $nom, 'interactif' => $this->interactif]);
        $inconnu = $entrer('Intrus', 'Bob');
        $this->assertSame([409, 'PARTIE_EN_COURS'], [$inconnu['status'], $inconnu['body']['code']]);
        $retour = $entrer('Bob', 'Bob sur tablette');
        $this->assertSame(200, $retour['status']);
        $this->assertSame(['Alice', 'Bob'], array_column($retour['body']['session']['players'], 'name'), 'sa place, son nom');
    }

    /** Son état se lit sans y entrer, par ses seuls joueurs, même partis. */
    public function testLEtatSeLitSansRejoindreParSesSeulsJoueurs(): void
    {
        $this->lancer();
        $this->fermeSaPage('Bob');
        $url = '/api/session/'.rawurlencode($this->groupe);
        $lu = $this->appel('GET', $url, 'Bob');
        $this->assertSame([200, [null, true]], [$lu['status'], array_map(static fn (array $j): ?bool => $j['parti'] ?? null, $lu['body']['session']['players'])]);
        $this->assertTrue(Retour::parti($this->parties()->get($this->id())['players'][1]), 'lire n\'est pas revenir');
        $refus = $this->appel('GET', $url, 'Intrus');
        $this->assertSame([403, false], [$refus['status'], isset($refus['body']['session'])]);
    }

    /** Alice a fini sa part ; Bob, parti, n'est attendu que pendant le délai de retour. */
    public function testLEpreuveNAttendPasPlusLongtemps(): void
    {
        $this->lancer();
        foreach ([1, 9] as $rang => $reponse) { // une erreur : sans cela, elle gagne tout de suite
            $this->assertSame(200, $this->partie('verifier', 'Alice', ['reponse' => $reponse, 'element' => $rang])['status']);
        }
        $this->abonnes = ['Alice'];
        $this->fermeSaPage('Bob');
        $this->suivre();
        $this->assertSame('playing', $this->parties()->get($this->id())['status'], 'attendu pendant le délai de retour');
        $this->attendre(960);
        $this->suivre();
        $this->assertSame('finished', $this->parties()->get($this->id())['status']);
    }

    public function testLOptionEstBorneeEtJamaisPourUnJoueurSeulNiUnEcranDuMusee(): void
    {
        foreach ([[10 ** 7, Retour::DELAI_EQUIPE_MAX], [0, null], [-5, null], ['7200', null]] as [$declare, $attendu]) {
            $this->assertSame($attendu, Retour::delaiEquipeDeclare(['x-navinum' => ['retour' => ['equipe' => $declare]]]));
        }
        $this->assertSame(['delai' => 900], $this->lancer(self::RETOUR, [])['retour'], 'partie lancée seul');

        $maintenant = time();
        $bob = ['name' => 'Bob', 'visiteur' => 'b', 'parti' => $maintenant - 3600];
        $session = ['status' => 'playing', 'retour' => self::RETOUR, 'players' => [['name' => 'Alice', 'visiteur' => 'a'], $bob]];
        $this->assertTrue(Retour::peutRevenir($session, $bob, $maintenant));
        $this->assertFalse(Retour::peutRevenir($session, $bob + ['ecran' => 'x'], $maintenant));
        $this->assertFalse(Retour::peutRevenir(['status' => 'lobby'] + $session, $bob, $maintenant));
        $this->assertFalse(Retour::peutRevenir(['retour' => ['delai' => 0, 'equipe' => 7200]] + $session, $bob, $maintenant), 'pas de retour du tout');
    }
}
