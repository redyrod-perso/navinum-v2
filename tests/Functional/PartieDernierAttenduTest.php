<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\Medaille;
use App\Entity\Visiteur;
use App\Entity\VisiteurMedaille;
use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Entity\Xp;
use App\Gamification\SessionScoreVerifier;
use App\Partie\Abandons;
use App\Partie\Epreuve\Enchainement;
use App\Partie\Parties;
use App\Partie\Retour;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Event\PostPersistEventArgs;
use Doctrine\ORM\Events;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/**
 * Épreuve où chacun répond de son côté (`partage: false`) et dont les joueurs ne finissent pas ensemble (#609) :
 * - le dernier joueur attendu s'en va : la fin et le vainqueur sont calculés (tout de suite s'il quitte la partie, à la fin
 *   du délai de retour s'il a fermé sa page) ;
 * - le résultat d'un joueur qui a fini sa part est jugé à la fin de l'épreuve, même s'il n'est plus là ;
 * - un résultat dont l'enregistrement échoue est retenté, sans le joueur, et compté une seule fois (#629).
 */
class PartieDernierAttenduTest extends WebTestCase
{
    use ClockSensitiveTrait;
    use JoueursTrait;

    /** Bonnes réponses des trois éléments. */
    private const JUSTES = [2, 0, 1];

    private KernelBrowser $client;
    private string $s;
    private string $groupe;
    private Interactif $jeu;
    /** @var array<string, string> joueur → jeton de lancement */
    private array $lancements = [];
    /** L'enregistrement des XP échoue (#629). */
    private bool $panne = false;
    /** @var list<string> joueurs abonnés au canal de la partie */
    private array $abonnes = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (Update $u): string => 'id'));
        static::getContainer()->set('http_client', new MockHttpClient(fn (string $methode, string $url): MockResponse => new MockResponse((string) json_encode([
            'subscriptions' => array_map(
                static fn (string $n): array => ['active' => true, 'payload' => ['joueur' => $n]],
                str_ends_with(rawurldecode($url), SessionController::sessionTopic($this->id())) ? $this->abonnes : [],
            ),
        ]))));
        $this->s = bin2hex(random_bytes(4));
        $this->groupe = 'Attendu '.$this->s;
        $this->jeu = $this->interactif();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function interactif(string $mode = 'course', int $duree = 0, array $racine = []): Interactif
    {
        $em = $this->em();
        $medaille = $em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Équipe '.$this->s]);
        if (null === $medaille) {
            $em->persist((new Medaille())->setLibelle('Équipe '.$this->s));
        }
        $schema = ['type' => 'object', 'properties' => [
            'mode' => ['type' => 'string'],
            'duree' => ['type' => 'integer'],
            'elements' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'bonne' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'],
                    'epreuve' => ['partage' => false, 'essais' => 1, 'mode' => '/mode', 'duree' => '/duree']]],
            ]]],
        ], 'x-navinum' => $racine];
        $jeu = (new Interactif())->setLibelle('Attendu '.bin2hex(random_bytes(6)))
            ->setVariable((string) json_encode($schema))
            ->setConfiguration(['mode' => $mode, 'duree' => $duree, 'elements' => array_map(static fn (int $b): array => ['bonne' => $b], self::JUSTES)])
            ->setGamification([
                'xp' => [
                    ['evenement' => 'jeu.fini', 'points' => 'score * 10', 'typologie' => 'Joueur'],
                    ['evenement' => 'jeu.fini', 'points' => '100', 'typologie' => 'Joueur', 'si' => 'victoire'],
                    ['evenement' => 'jeu.fini', 'points' => '1000', 'typologie' => 'Joueur', 'si' => 'termine and joueurs > 1'],
                ],
                'medailles' => [['medaille' => 'Équipe '.$this->s, 'evenement' => 'jeu.fini', 'si' => 'termine and joueurs > 1']],
                'attribuables' => [],
                'scoreSession' => ['jeu.fini'],
            ]);
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    private function id(): string
    {
        return Parties::id($this->groupe, $this->jeu->getId()->toRfc4122());
    }

    private function appel(string $url, string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    private function partie(string $action, string $joueur, array $data = []): array
    {
        return $this->appel('/api/session/'.rawurlencode($this->groupe).'/'.$action.'?interactif='.$this->jeu->getId()->toRfc4122(), $joueur, $data);
    }

    /** Partie en cours entre ces joueurs (le premier est l'hôte), chacun avec son propre lancement. */
    private function lancer(string ...$joueurs): void
    {
        foreach ($joueurs as $joueur) {
            $this->em()->persist($token = new LaunchToken($this->em()->find(Interactif::class, $this->jeu->getId())));
            $this->em()->flush();
            $this->lancements[$joueur] = $token->getToken();
            $this->appel('/api/launch/'.$token->getToken().'/visiteur', $joueur);
        }
        $this->appel('/api/session/create', $joueurs[0], ['playerName' => $joueurs[0], 'sessionId' => $this->groupe, 'launchToken' => $this->lancements[$joueurs[0]]]);
        foreach (\array_slice($joueurs, 1) as $joueur) {
            $this->assertSame(200, $this->partie('join', $joueur, ['playerName' => $joueur])['status']);
        }
        $this->assertSame(200, $this->partie('start', $joueurs[0], ['epreuve' => '/elements'])['status']);
    }

    /** Répond aux trois éléments, dont les `$justes` premiers juste (jamais les trois : une course s'arrêterait là). */
    private function finirSaPart(string $joueur, int $justes): array
    {
        foreach (self::JUSTES as $rang => $bonne) {
            $r = $this->partie('verifier', $joueur, ['element' => $rang, 'reponse' => $rang < $justes ? $bonne : 9]);
            $this->assertSame(200, $r['status']);
        }

        return $r['body']['session'];
    }

    private function etat(): ?array
    {
        return static::getContainer()->get(Parties::class)->get($this->id());
    }

    /** Recule la date de départ du joueur parti, comme si `$secondes` avaient passé. */
    private function vieillirDepart(string $joueur, int $secondes): void
    {
        $session = $this->etat();
        foreach ($session['players'] as $i => $j) {
            if ($joueur === $j['name']) {
                $session['players'][$i]['parti'] -= $secondes;
            }
        }
        static::getContainer()->get(Parties::class)->annoter($this->id(), $session);
    }

    private function suivre(?int $maintenant = null): void
    {
        static::getContainer()->get(Abandons::class)->suivre($maintenant);
    }

    private function assertFinie(?string $gagnant): void
    {
        $etat = $this->etat();
        $this->assertSame(['finished', $gagnant], [$etat['status'], $etat['epreuve']['gagnant']]);
        $this->assertIsInt($etat['epreuve']['fin']);
    }

    // --- Fin et vainqueur quand le dernier joueur attendu s'en va ---

    public function testDepartDefinitifDuDernierAttenduADeux(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->assertSame('playing', $this->finirSaPart('Léa', 2)['status']);
        $this->partie('verifier', 'Tom', ['element' => 0, 'reponse' => 2]);

        $this->assertSame(200, $this->partie('leave', 'Tom')['status']);
        $this->assertFinie('Léa');
    }

    public function testDepartDefinitifATrois(): void
    {
        $this->lancer('Léa', 'Tom', 'Zoé');
        $this->finirSaPart('Léa', 1);
        $this->partie('leave', 'Tom');
        $this->assertSame('playing', $this->etat()['status'], 'Zoé joue encore');
        $this->finirSaPart('Zoé', 2);
        $this->assertFinie('Zoé');
    }

    public function testDernierDepartATrois(): void
    {
        $this->lancer('Léa', 'Tom', 'Zoé');
        $this->finirSaPart('Léa', 1);
        $this->finirSaPart('Tom', 2);
        $this->partie('leave', 'Zoé');
        $this->assertFinie('Tom');
    }

    public function testPageFermeeLaFinAttendLeDelaiDeRetour(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->abonnes = ['Léa'];
        $this->partie('leave', 'Tom', ['revenir' => true]);
        $this->suivre();
        $this->assertSame('playing', $this->etat()['status'], 'Tom recharge peut-être sa page');

        $this->vieillirDepart('Tom', Retour::DELAI_DEFAUT + 1);
        $this->suivre();
        $this->assertFinie('Léa');
    }

    public function testRetourAvantLaFinDuDelaiLaPartieContinue(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 1);
        $this->abonnes = ['Léa', 'Tom'];
        $this->partie('leave', 'Tom', ['revenir' => true]);
        $this->assertSame(200, $this->partie('join', 'Tom', ['playerName' => 'Tom'])['status']);
        $this->suivre(time() + Retour::DELAI_DEFAUT + 1);
        $this->assertSame('playing', $this->etat()['status']);

        $this->finirSaPart('Tom', 2);
        $this->assertFinie('Tom');
    }

    public function testPersonneNAFiniLaPartieContinuePourCeuxQuiRestent(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->partie('verifier', 'Léa', ['element' => 0, 'reponse' => 2]);
        $this->partie('leave', 'Tom');
        $this->assertSame('playing', $this->etat()['status']);
    }

    public function testCooperatifLeJoueurRestantAToutTrouve(): void
    {
        $this->jeu = $this->interactif('cooperatif');
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 3);
        $this->partie('leave', 'Tom');
        $etat = $this->etat();
        $this->assertSame(['finished', 'gagne'], [$etat['status'], $etat['epreuve']['resultat']]);
    }

    public function testPartieAvecRobotLeRobotNEstPasAttendu(): void
    {
        $this->jeu = $this->interactif('course', 0, ['bot' => ['mode' => 'navigateur', 'noms' => ['Pinceau'], 'niveaux' => ['facile']]]);
        $this->lancer('Léa');
        $this->assertCount(1, $this->etat()['bots']);
        $this->finirSaPart('Léa', 2);
        $this->assertFinie('Léa');
    }

    public function testLimiteDeTempsLeDepartNeDonnePasDeTempsEnPlus(): void
    {
        $this->jeu = $this->interactif('course', 60);
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->abonnes = ['Léa'];
        $this->partie('leave', 'Tom', ['revenir' => true]);
        $session = $this->etat();
        $session['epreuve']['echeance'] = (int) (microtime(true) * 1000) - 1;
        static::getContainer()->get(Parties::class)->annoter($this->id(), $session);
        $this->assertSame('finished', $this->partie('fin', 'Léa')['body']['session']['status'], 'temps écoulé pendant l\'absence');
        $this->assertFinie('Léa');
    }

    public function testLimiteDeTempsLeDernierAttenduPartAvantLEcheance(): void
    {
        $this->jeu = $this->interactif('course', 600);
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->partie('leave', 'Tom');
        $this->assertFinie('Léa');
        $this->assertLessThan($this->etat()['epreuve']['echeance'], $this->etat()['epreuve']['fin']);
    }

    // --- Résultat d'un joueur qui finit avant les autres ---

    /** @param array<string, mixed> $donnees */
    private function resultat(string $joueur, array $donnees = [], string $type = 'jeu.fini'): array
    {
        $r = $this->appel('/api/launch/'.$this->lancements[$joueur].'/events', $joueur, ['type' => $type, 'payload' => ['groupe' => $this->groupe] + $donnees]);
        $this->assertSame(202, $r['status']);

        return $r['body'];
    }

    /** @return list<int> points gagnés par le joueur dans ce jeu, du plus petit au plus grand */
    private function points(string $joueur): array
    {
        $visiteur = $this->visiteurDe($joueur);
        $points = array_map(static fn (Xp $x): int => (int) $x->getScore(), $this->em()->getRepository(Xp::class)->findBy(['visiteur' => $visiteur]));
        sort($points);

        return $points;
    }

    private function visiteurDe(string $joueur): Visiteur
    {
        $this->em()->clear();
        $token = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $this->lancements[$joueur]]);

        return $token->getVisiteur();
    }

    private function medailles(string $joueur): int
    {
        return $this->em()->getRepository(VisiteurMedaille::class)->count(['visiteur' => $this->visiteurDe($joueur)]);
    }

    public function testLePremierQuiFinitRecoitSesGainsALaFin(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $attente = $this->resultat('Léa');
        $this->assertTrue($attente['enAttente']);
        $this->assertSame([[], [], 0], [$attente['gamification']['xp'], $attente['gamification']['medailles'], $attente['gamification']['totalXp']]);
        $this->assertArrayNotHasKey('resultat', $attente);
        $this->assertTrue($this->resultat('Léa')['enAttente'], 'renvoyé avant la fin : toujours en attente');
        $this->assertSame([], $this->points('Léa'));

        $fin = $this->finirSaPart('Tom', 1);
        $this->assertArrayNotHasKey('aCrediter', $fin['epreuve']);
        $this->assertFinie('Léa');
        $this->assertSame([20, 100, 1000], $this->points('Léa'), 'sans rien renvoyer');
        $this->assertSame(1, $this->medailles('Léa'));

        $reponse = $this->resultat('Léa');
        $this->assertSame([[20, 100, 1000], 1120], [array_column($reponse['gamification']['xp'], 'points'), $reponse['gamification']['totalXp']], 'le jeu lit ses gains');
        $this->assertNotEmpty($reponse['resultat']);
        $this->assertSame($reponse, $this->resultat('Léa'));
        $tom = $this->resultat('Tom');
        $this->assertSame([10, 1000], array_column($tom['gamification']['xp'], 'points'));
        $this->assertSame([[20, 100, 1000], [10, 1000]], [$this->points('Léa'), $this->points('Tom')], 'jamais deux fois');
        $this->assertSame([1, 1], [$this->medailles('Léa'), $this->medailles('Tom')]);
    }

    /** Premier arrivé (#629) : il ne connaît pas encore le gagnant ; le journal et le webhook de fin ont celui du serveur. */
    public function testLeGagnantEstCeluiDeLaFin(): void
    {
        $regles = $this->jeu->getGamification();
        $regles['scoreSession'][] = 'jeu.completed';
        $this->jeu->setGamification($regles);
        $this->em()->persist($webhook = new Webhook('Fin '.$this->s, 'https://exemple.test/fin', ['partie.terminee'], 'secret'));
        $this->em()->flush();

        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->assertTrue($this->resultat('Léa', ['gagnant' => null, 'theme' => 'art'], 'jeu.completed')['enAttente']);
        $this->finirSaPart('Tom', 1);
        $this->resultat('Tom', ['gagnant' => 'Tom'], 'jeu.completed');

        $this->assertSame(['Léa', 'art'], [$this->journal('Léa')[0]['gagnant'], $this->journal('Léa')[0]['theme']]);
        $this->assertSame(['Léa'], array_column($this->journal('Tom'), 'gagnant'), 'jamais celui déclaré par le navigateur');
        $envois = $this->em()->getRepository(WebhookEnvoi::class)->findBy(['webhook' => $webhook->getId()]);
        $this->assertSame(['Léa', 'Léa'], array_map(static fn (WebhookEnvoi $e): ?string => $e->getDonnees()['donnees']['gagnant'], $envois));
        $this->em()->find(Webhook::class, $webhook->getId())->setActif(false); // rien pour les autres tests
        $this->em()->flush();
    }

    public function testUnJeuSansGagnantNEnRecoitPas(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->finirSaPart('Tom', 1);
        $this->resultat('Léa');
        $this->assertArrayNotHasKey('gagnant', $this->journal('Léa')[0]);
    }

    public function testRienDesResultatsGardesNEstPublie(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $this->partie('leave', 'Léa');
        $etat = (string) json_encode($this->partie('verifier', 'Tom', ['element' => 0, 'reponse' => 2])['body']);
        $this->assertStringNotContainsString('aCrediter', $etat);
        $this->assertStringNotContainsString('sorti', $etat);
        $this->assertStringContainsString('"parti":true', $etat);
    }

    /** @return iterable<string, array{array<string, bool>}> corps du départ */
    public static function departs(): iterable
    {
        yield 'quitte l\'écran de fin' => [[]];
        yield 'ferme la page' => [['revenir' => true]];
    }

    /** @param array<string, bool> $corps */
    #[DataProvider('departs')]
    public function testLePremierPartAvantLaFin(array $corps): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $this->partie('leave', 'Léa', $corps);
        $this->assertSame(['Léa', 'Tom'], array_column($this->etat()['players'], 'name'), 'Léa reste au classement');

        $this->finirSaPart('Tom', 1);
        $this->assertFinie('Léa');
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
        $this->assertSame([10, 1000], array_column($this->resultat('Tom')['gamification']['xp'], 'points'));
    }

    public function testLeDepartArriveAvantLeResultat(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->partie('leave', 'Léa');
        $this->assertTrue($this->resultat('Léa')['enAttente']);
        $this->finirSaPart('Tom', 1);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
    }

    public function testQuitterApresAvoirFiniNePermetPasDeRevenir(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->partie('leave', 'Léa');
        $this->assertSame('PARTIE_EN_COURS', $this->partie('join', 'Léa', ['playerName' => 'Léa'])['body']['code']);
        $this->assertSame('Tom', $this->etat()['leader'], 'l\'hôte passe à celui qui joue encore');
    }

    /** Bugs 3 et 7 ensemble : le dernier attendu s'en va, celui qui attend sur son écran de fin est crédité. */
    public function testLeDernierAttenduSEnVa(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $this->partie('leave', 'Tom');
        $this->assertSame([20, 100], $this->points('Léa'), 'victoire, sans le bonus d\'équipe : Tom a quitté la partie sans finir');
    }

    public function testATroisChacunRecoitSesGains(): void
    {
        $this->lancer('Léa', 'Tom', 'Zoé');
        $this->finirSaPart('Léa', 1);
        $this->resultat('Léa');
        $this->partie('leave', 'Léa', ['revenir' => true]);
        $this->finirSaPart('Tom', 2);
        $this->resultat('Tom');
        $this->assertSame([[], []], [$this->points('Léa'), $this->points('Tom')]);
        $this->finirSaPart('Zoé', 1);
        $this->resultat('Zoé');
        $this->assertSame([[10, 1000], [20, 100, 1000], [10, 1000]], [$this->points('Léa'), $this->points('Tom'), $this->points('Zoé')]);
    }

    public function testToutLeMondeFermeSaPage(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $this->partie('leave', 'Léa', ['revenir' => true]);
        $this->partie('leave', 'Tom', ['revenir' => true]);
        $this->vieillirDepart('Tom', Retour::DELAI_DEFAUT + 1);
        $this->suivre();
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
    }

    /** Téléphones éteints : aucun départ noté, la partie est close faute de joueurs. */
    public function testPartieCloseFauteDeJoueurs(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $this->suivre();
        $this->suivre(time() + Retour::DELAI_DEFAUT + 2);
        $this->assertNull($this->etat());
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
    }

    /** Le groupe public est repris par un autre après une longue inactivité, avant le passage de la tâche planifiée. */
    public function testGroupeRepartiSansPerdreLeResultat(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $this->partie('leave', 'Léa');
        $this->partie('leave', 'Tom', ['revenir' => true]);
        $this->vieillirDepart('Tom', Retour::DELAI_DEFAUT + 1);
        $this->assertSame('lobby', $this->partie('join', 'Max', ['playerName' => 'Max'])['body']['session']['status']);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
    }

    public function testCooperatifLePremierParti(): void
    {
        $this->jeu = $this->interactif('cooperatif');
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 3);
        $this->resultat('Léa');
        $this->partie('leave', 'Léa');
        $this->partie('leave', 'Tom', ['revenir' => true]);
        $this->vieillirDepart('Tom', Retour::DELAI_DEFAUT + 1);
        $this->suivre();
        $this->assertSame('gagne', $this->etat()['epreuve']['resultat'], 'celui qui est parti sans finir ne fait pas perdre l\'autre');
        $this->assertSame([30, 100, 1000], $this->points('Léa'));
    }

    public function testEpreuvesEnchaineesChaqueEpreuveComptee(): void
    {
        $this->jeu = $this->interactif('course', 0, ['partie' => ['enchainement' => true]]);
        $this->lancer('Léa', 'Tom');
        foreach ([1, 2] as $rang) {
            $this->finirSaPart('Léa', 2);
            $this->assertTrue($this->resultat('Léa')['enAttente'], 'épreuve '.$rang);
            $this->finirSaPart('Tom', 1);
            $this->assertCount(3 * $rang, $this->points('Léa'));
            $this->assertSame(200, $this->partie('epreuve', 'Léa', ['epreuve' => '/elements'])['status']);
        }
        $this->assertSame([20, 20, 100, 100, 1000, 1000], $this->points('Léa'));
    }

    /** Un joueur sorti pour de bon reste au classement de son épreuve, pas dans la suivante : ni place, ni bonus d'équipe. */
    public function testEpreuvesEnchaineesLeJoueurSortiNestPlusDansLaSuivante(): void
    {
        $this->jeu = $this->interactif('course', 0, ['partie' => ['enchainement' => true]]);
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->assertTrue($this->resultat('Léa')['enAttente']);
        $this->assertSame(200, $this->partie('leave', 'Léa')['status']);
        $this->finirSaPart('Tom', 1);
        $this->assertCount(2, $this->etat()['players'], 'encore au classement de la première épreuve');
        $this->assertCount(3, $this->points('Léa'), 'ses gains à la fin de sa part');

        $suite = $this->partie('epreuve', 'Tom', ['epreuve' => '/elements']);
        $this->assertSame(200, $suite['status']);
        $this->assertCount(1, $suite['body']['session']['players']);
        $this->finirSaPart('Tom', 2);
        $this->resultat('Tom');
        $this->assertNotContains(1000, $this->points('Tom'), 'seul dans la seconde épreuve : pas de bonus d\'équipe');
    }

    /** Borne : le lancement passe au joueur suivant avant la fin ; les gains vont à celle qui a joué. */
    public function testLancementPasseAuJoueurSuivant(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->resultat('Léa');
        $lea = $this->visiteurDe('Léa')->getId();
        $max = $this->visiteurNeuf('Max');
        $token = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $this->lancements['Léa']]);
        $token->setVisiteur($this->em()->getReference(Visiteur::class, $max));
        $this->em()->flush();

        $this->finirSaPart('Tom', 1);
        $this->em()->clear();
        $this->assertCount(3, $this->em()->getRepository(Xp::class)->findBy(['visiteur' => $lea]));
        $this->assertSame([], $this->points('Léa'), 'rien pour le joueur suivant, à qui est maintenant ce lancement');
    }

    private function visiteurNeuf(string $nom): Uuid
    {
        $this->em()->persist($token = new LaunchToken($this->em()->find(Interactif::class, $this->jeu->getId())));
        $this->em()->flush();
        $this->appel('/api/launch/'.$token->getToken().'/visiteur', $nom);
        $this->em()->clear();

        return $this->em()->find(LaunchToken::class, $token->getId())->getVisiteur()->getId();
    }

    /** L'épreuve finit entre la lecture et l'enregistrement d'un résultat : les valeurs sont relues sous le verrou. */
    public function testResultatArriveJusteAlaFin(): void
    {
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $visiteur = $this->visiteurDe('Léa')->getId()->toRfc4122();
        $token = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $this->lancements['Léa']]);
        $scores = static::getContainer()->get(SessionScoreVerifier::class);
        ['payload' => $payload, 'controle' => $perime] = $scores->controler($token, 'jeu.fini', ['groupe' => $this->groupe], $visiteur);
        $this->finirSaPart('Tom', 1);

        $recu = $scores->uneFois($token, 'jeu.fini', $payload, $perime, $visiteur, static fn (bool $compte, array $p, array $controle): array => ['termine' => $controle['termine'], 'victoire' => $controle['victoire']]);
        $this->assertSame([true, true], [$recu['termine'], $recu['victoire']]);
    }

    // --- Gain dont l'enregistrement échoue (#629) ---

    /** Léa a fini avant Tom et envoyé son résultat ; tant que la panne dure, aucun XP ne s'enregistre. */
    private function lancerAvecPanne(): void
    {
        $this->em()->getEventManager()->addEventListener(Events::postPersist, new class(fn (): bool => $this->panne) {
            public function __construct(private \Closure $panne)
            {
            }

            public function postPersist(PostPersistEventArgs $e): void
            {
                if ($e->getObject() instanceof Xp && ($this->panne)()) {
                    throw new \RuntimeException('Base indisponible (test).');
                }
            }
        });
        $this->lancer('Léa', 'Tom');
        $this->finirSaPart('Léa', 2);
        $this->assertTrue($this->resultat('Léa')['enAttente']);
        $this->panne = true;
    }

    /** Passage de la tâche planifiée, dans `$secondes`. */
    private function passage(int $secondes): void
    {
        self::mockTime(new \DateTimeImmutable('+'.$secondes.' seconds'));
        $this->suivre();
    }

    /** @return list<array<string, mixed>> données des résultats au journal de ce joueur */
    private function journal(string $joueur): array
    {
        $donnees = [];
        foreach ($this->em()->getRepository(LogVisite::class)->findBy(['visiteur' => $this->visiteurDe($joueur)]) as $log) {
            array_push($donnees, ...array_column(json_decode((string) $log->getResultats(), true), 'payload'));
        }

        return $donnees;
    }

    public function testGainEnErreurRetenteSansLeJoueur(): void
    {
        $this->lancerAvecPanne();
        $this->partie('leave', 'Léa');
        $this->finirSaPart('Tom', 1);
        $this->assertFinie('Léa');
        $this->assertSame([[], [], 0], [$this->points('Léa'), $this->journal('Léa'), $this->medailles('Léa')], 'rien de l\'essai manqué ne reste');

        $this->panne = false;
        $this->assertSame([10, 1000], array_column($this->resultat('Tom')['gamification']['xp'], 'points'));
        $tom = $this->partie('leave', 'Tom');
        $this->assertStringNotContainsString('aCrediter', (string) json_encode($tom['body']));
        $this->passage(0);
        $this->assertSame([], $this->points('Léa'), 'pas avant l\'heure du nouvel essai');
        $this->passage(61);
        $this->assertSame([20, 100, 1000], $this->points('Léa'), 'jugée avec Tom, même s\'il est parti depuis');
        $this->assertSame([1, 1], [\count($this->journal('Léa')), $this->medailles('Léa')]);
        $this->passage(600);
        $this->assertSame(1120, $this->resultat('Léa')['gamification']['totalXp']);
        $this->assertSame([[20, 100, 1000], [10, 1000]], [$this->points('Léa'), $this->points('Tom')], 'jamais deux fois');
        $this->assertNotContains($this->id(), static::getContainer()->get(Parties::class)->aSuivre(), 'partie finie et comptée : plus relue');
    }

    public function testGainEnErreurRenvoyeParLeJoueurCompteUneFois(): void
    {
        $this->lancerAvecPanne();
        $this->finirSaPart('Tom', 1);
        $this->panne = false;
        $this->assertSame(1120, $this->resultat('Léa')['gamification']['totalXp'], 'encore là, elle n\'attend pas le nouvel essai');
        $this->passage(61);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
        $this->assertCount(1, $this->journal('Léa'));
        $this->assertArrayNotHasKey('aCrediter', $this->etat()['epreuve']);
    }

    /** Un gain qui échoue toujours n'encombre pas le journal des erreurs : l'attente double à chaque essai. */
    public function testEssaisDePlusEnPlusEspaces(): void
    {
        $this->lancerAvecPanne();
        $this->finirSaPart('Tom', 1);
        $essais = fn (): int => Enchainement::resultatsGardes($this->etat())[0][3]['essais'];
        $this->assertSame(1, $essais());
        foreach ([61 => 2, 120 => 2, 190 => 3, 400 => 3, 440 => 4] as $secondes => $attendus) {
            $this->passage($secondes);
            $this->assertSame($attendus, $essais(), 'après '.$secondes.' s');
        }
        $this->panne = false;
        $this->passage(1000);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
    }

    /** Le groupe rejoue aussitôt, pendant la panne : le résultat reste jugé sur la partie qui vient de finir. */
    public function testGainEnErreurQuandLeGroupeRejoue(): void
    {
        $this->lancerAvecPanne();
        $this->finirSaPart('Tom', 1);
        $this->assertSame('lobby', $this->partie('join', 'Tom', ['playerName' => 'Tom'])['body']['session']['status']);
        $this->partie('join', 'Léa', ['playerName' => 'Léa']);
        $this->panne = false;
        $this->passage(600);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
        $this->assertSame([$this->groupe], array_column($this->journal('Léa'), 'groupe'));
        $this->assertSame('lobby', $this->etat()['status'], 'la nouvelle partie n\'est pas touchée');
        $this->passage(3600);
        $this->assertCount(3, $this->points('Léa'));
    }

    /** Partie close faute de joueurs pendant la panne : elle disparaît, pas le résultat. */
    public function testGainEnErreurDansUnePartieClose(): void
    {
        $this->lancerAvecPanne();
        $this->suivre();
        $this->suivre(time() + Retour::DELAI_DEFAUT + 2);
        $this->assertNull($this->etat());
        $this->assertSame([], $this->points('Léa'));
        $this->panne = false;
        $this->passage(600);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
    }

    /** Épreuves enchaînées : jugé sur la sienne, même longtemps après, alors que la suivante est en cours. */
    public function testGainEnErreurDUneEpreuvePrecedente(): void
    {
        $this->jeu = $this->interactif('course', 0, ['partie' => ['enchainement' => true]]);
        $this->lancerAvecPanne();
        $this->finirSaPart('Tom', 1);
        $this->assertSame(200, $this->partie('epreuve', 'Léa', ['epreuve' => '/elements'])['status']);
        $this->panne = false;
        $this->abonnes = ['Léa', 'Tom'];
        $this->passage(intdiv(Enchainement::RETARD_MAX, 1000) + 60);
        $this->assertSame([20, 100, 1000], $this->points('Léa'));
        $this->assertSame([1], array_column($this->journal('Léa'), 'epreuveRang'));
    }
}
