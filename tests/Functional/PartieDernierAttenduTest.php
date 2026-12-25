<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Entity\Visiteur;
use App\Entity\Xp;
use App\Partie\Abandons;
use App\Partie\Parties;
use App\Partie\Retour;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Épreuve où chacun répond de son côté (`partage: false`) et dont les joueurs ne finissent pas ensemble (#609) :
 * - le dernier joueur attendu s'en va : la fin et le vainqueur sont calculés (tout de suite s'il quitte la partie, à la fin
 *   du délai de retour s'il a fermé sa page) ;
 * - le résultat d'un joueur qui a fini sa part est jugé à la fin de l'épreuve, même s'il n'est plus là.
 */
class PartieDernierAttenduTest extends WebTestCase
{
    use JoueursTrait;

    /** Bonnes réponses des trois éléments. */
    private const JUSTES = [2, 0, 1];

    private KernelBrowser $client;
    private string $s;
    private string $groupe;
    private Interactif $jeu;
    /** @var array<string, string> joueur → jeton de lancement */
    private array $lancements = [];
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
}
