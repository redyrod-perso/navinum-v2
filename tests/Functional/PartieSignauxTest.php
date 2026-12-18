<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\Entity\Interactif;
use App\Partie\Parties;
use App\Partie\Signaux;
use App\Service\VisiteurToken;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Signaux éphémères entre les joueurs d'une partie (#255) : publiés au groupe par Mercure, jamais écrits en base,
 * joueurs seulement, taille et débit bornés (intervalle réglé par l'interactif, borné par le serveur).
 */
class PartieSignauxTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;
    private Interactif $jeu;

    /** @var list<Update> */
    private array $publiees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-01 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        $this->s = bin2hex(random_bytes(4));
    }

    /** Interactif dont le `configSchema` déclare (ou non) l'intervalle des signaux. */
    private function interactif(?int $intervalle): Interactif
    {
        $schema = ['type' => 'object', 'properties' => ['niveau' => ['type' => 'string', 'default' => 'salle-1']]];
        if (null !== $intervalle) {
            $schema['x-navinum'] = ['signaux' => ['intervalle' => $intervalle]];
        }
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = (new Interactif())->setLibelle('Signaux '.$this->s)->setVariable((string) json_encode($schema));
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    /** Groupe en lobby (Alice hôte, puis les autres) ; renvoie le chemin de la partie et l'état. */
    private function groupe(?Interactif $jeu, string ...$autres): array
    {
        $nom = 'Salle '.$this->s;
        $source = null === $jeu ? [] : ['interactif' => $jeu->getId()->toRfc4122()];
        $session = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom] + $source)['session'];
        $chemin = '/api/session/'.rawurlencode($nom);
        $suffixe = null === $jeu ? '' : '?interactif='.$jeu->getId()->toRfc4122();
        foreach ($autres as $joueur) {
            $session = $this->post("$chemin/join$suffixe", $joueur, ['playerName' => $joueur])['session'];
        }

        return [$chemin, $suffixe, $session];
    }

    private function post(string $url, ?string $joueur, array $data): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function signaler(string $chemin, string $suffixe, ?string $joueur, string $type, mixed $donnees = null): array
    {
        return $this->post("$chemin/signal$suffixe", $joueur, ['type' => $type, 'donnees' => $donnees]);
    }

    /** Signaux publiés (enveloppes `partie.signal`). */
    private function signaux(): array
    {
        $enveloppes = array_map(fn (Update $u) => json_decode($u->getData(), true), $this->publiees);

        return array_values(array_filter($enveloppes, fn (array $e) => 'partie.signal' === $e['type']));
    }

    public function testUnSignalEstPublieAuGroupeAvecLeLibelleDuJoueur(): void
    {
        $this->jeu = $this->interactif(200);
        [$chemin, $suffixe, $session] = $this->groupe($this->jeu, 'Bob');
        $this->assertSame(['intervalle' => 200], $session['signaux'], 'intervalle connu des joueurs (la librairie s\'y règle)');

        $reponse = $this->signaler($chemin, $suffixe, 'Bob', 'repere.pose', ['x' => 12.5, 'y' => -3, 'note' => 'Ici !', 'vide' => new \stdClass()]);
        $this->assertResponseStatusCodeSame(202);
        $this->assertSame(['status' => 'ok'], $reponse);

        $publie = end($this->publiees);
        $this->assertSame([SessionController::sessionTopic(Parties::id('Salle '.$this->s, $this->jeu->getId()->toRfc4122()))], $publie->getTopics(), 'topic de la partie');
        $this->assertTrue($publie->isPrivate(), 'canal privé de la partie');
        $this->assertStringContainsString('"vide":{}', $publie->getData(), 'un objet vide reste un objet');
        $signal = $this->signaux()[0];
        $this->assertSame(['joueur' => 'Bob', 'type' => 'repere.pose', 'donnees' => ['x' => 12.5, 'y' => -3, 'note' => 'Ici !', 'vide' => []]], $signal['donnees']);
        $this->assertStringNotContainsString($this->visiteurDe('Bob'), $publie->getData(), 'jamais l\'identifiant du visiteur');

        // Sans données : null
        $this->horloge->sleep(1);
        $this->signaler($chemin, $suffixe, 'Alice', 'ping');
        $this->assertResponseStatusCodeSame(202);
        $this->assertSame(['joueur' => 'Alice', 'type' => 'ping', 'donnees' => null], $this->signaux()[1]['donnees']);
    }

    public function testSeulsLesJoueursDuGroupeEnvoientDesSignaux(): void
    {
        [$chemin, $suffixe] = $this->groupe(null, 'Bob');
        $avant = \count($this->publiees);

        $this->assertSame('NON_AUTORISE', $this->signaler($chemin, $suffixe, 'Intrus', 'ping')['code']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_IDENTIFIE', $this->signaler($chemin, $suffixe, null, 'ping')['code']);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame('SESSION_INTROUVABLE', $this->signaler('/api/session/inconnu-'.$this->s, '', 'Alice', 'ping')['code']);
        $this->assertResponseStatusCodeSame(404);

        // Exclu par l'hôte : plus joueur, plus de signal
        $this->post("$chemin/exclure", 'Alice', ['joueur' => 'Bob']);
        $this->assertResponseIsSuccessful();
        $avant = \count($this->publiees);
        $this->assertSame('NON_AUTORISE', $this->signaler($chemin, $suffixe, 'Bob', 'ping')['code']);
        $this->assertCount($avant, $this->publiees, 'rien de publié');
    }

    public function testTypeEtTailleSontBornes(): void
    {
        [$chemin, $suffixe] = $this->groupe(null, 'Bob');
        $avant = \count($this->publiees);

        foreach (['', 'Position', '1er', 'a b', str_repeat('a', 33), 'é'] as $type) {
            $this->assertSame('VALIDATION', $this->signaler($chemin, $suffixe, 'Bob', $type)['code'], "type « $type »");
            $this->assertResponseStatusCodeSame(400);
        }
        $this->post("$chemin/signal$suffixe", 'Bob', ['donnees' => 1]);
        $this->assertResponseStatusCodeSame(400, 'type obligatoire');

        // 512 octets de données encodées : accepté ; un de plus : refusé
        $juste = str_repeat('a', Signaux::TAILLE_MAX - 2); // "aaa…" = 512 octets en JSON
        $this->signaler($chemin, $suffixe, 'Bob', 'note', $juste);
        $this->assertResponseStatusCodeSame(202);
        $this->horloge->sleep(1);
        $this->assertSame('VALIDATION', $this->signaler($chemin, $suffixe, 'Bob', 'note', $juste.'a')['code']);
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame('VALIDATION', $this->signaler($chemin, $suffixe, 'Bob', 'note', str_repeat('é', 300))['code'], 'octets, pas caractères');
        $this->assertSame('VALIDATION', $this->signaler($chemin, $suffixe, 'Bob', 'note', str_repeat('a', 5000))['code'], 'corps énorme refusé d\'emblée');
        $this->assertCount($avant + 1, $this->publiees, 'seul le signal valide est publié');
    }

    public function testLeDebitEstBorneParJoueurSansToucherAuxAutresRoutes(): void
    {
        [$chemin, $suffixe, $session] = $this->groupe(null, 'Bob');
        $this->assertSame(['intervalle' => Signaux::INTERVALLE_DEFAUT], $session['signaux'], 'défaut : 250 ms');

        // Petite rafale tolérée (gigue du réseau), puis refus
        for ($i = 0; $i < Signaux::RAFALE; ++$i) {
            $this->signaler($chemin, $suffixe, 'Alice', 'position', ['x' => $i]);
            $this->assertResponseStatusCodeSame(202, "signal $i de la rafale");
        }
        $refus = $this->signaler($chemin, $suffixe, 'Alice', 'position', ['x' => 99]);
        $this->assertResponseStatusCodeSame(429);
        $this->assertSame('TROP_DE_REQUETES', $refus['code']);
        $this->assertArrayHasKey('error', $refus);
        $this->assertCount(Signaux::RAFALE, $this->signaux(), 'le signal refusé n\'est pas publié');

        // Les autres joueurs et les autres routes ne sont pas touchés
        $this->signaler($chemin, $suffixe, 'Bob', 'position', ['x' => 1]);
        $this->assertResponseStatusCodeSame(202);
        $this->client->request('GET', $chemin.$suffixe, server: $this->enTetesJoueur($this->client, 'Alice'));
        $this->assertResponseIsSuccessful();
        $this->post("$chemin/abonnement$suffixe", 'Alice', []);
        $this->assertResponseIsSuccessful();
        $this->post("$chemin/start$suffixe", 'Alice', ['variante' => 'salle-1']);
        $this->assertResponseIsSuccessful();

        // Un intervalle plus tard, un signal repasse ; pas deux
        $this->horloge->sleep(Signaux::INTERVALLE_DEFAUT / 1000);
        $this->signaler($chemin, $suffixe, 'Alice', 'position', ['x' => 4]);
        $this->assertResponseStatusCodeSame(202);
        $this->signaler($chemin, $suffixe, 'Alice', 'position', ['x' => 5]);
        $this->assertResponseStatusCodeSame(429);
    }

    public function testLIntervalleDeLInteractifEstBorneParLaLimiteDuServeur(): void
    {
        [, , $session] = $this->groupe($this->interactif(10));
        $this->assertSame(['intervalle' => 100], $session['signaux'], 'PARTIE_SIGNAL_INTERVALLE_MIN (.env) : 100 ms au moins');

        $signaux = static::getContainer()->get(Signaux::class);
        $this->assertSame(100, $signaux->intervalle(1));
        $this->assertSame(Signaux::INTERVALLE_DEFAUT, $signaux->intervalle(null));
        $this->assertSame(Signaux::INTERVALLE_DEFAUT, $signaux->intervalle('250'));
        $this->assertSame(1000, $signaux->intervalle(1000));
        $this->assertSame(Signaux::INTERVALLE_MAX, $signaux->intervalle(10_000_000));
        $this->assertNull(Signaux::intervalleDeclare(['x-navinum' => ['signaux' => ['intervalle' => -5]]]));
    }

    public function testUnSignalNEcritRienEnBase(): void
    {
        [$chemin, $suffixe] = $this->groupe($this->interactif(100), 'Bob');
        $connexion = static::getContainer()->get(EntityManagerInterface::class)->getConnection();
        $avant = $connexion->fetchAssociative('SELECT donnees, maj_le FROM partie WHERE groupe = ?', ['Salle '.$this->s]);

        $this->client->enableProfiler();
        $this->signaler($chemin, $suffixe, 'Bob', 'position', ['x' => 1, 'y' => 2]);
        $this->assertResponseStatusCodeSame(202);
        $requetes = [];
        foreach ($this->client->getProfile()->getCollector('db')->getQueries() as $connexionRequetes) {
            foreach ($connexionRequetes as $requete) {
                $requetes[] = $requete['sql'];
            }
        }
        $this->assertNotSame([], $requetes, 'les requêtes sont bien observées');
        foreach ($requetes as $sql) {
            $this->assertMatchesRegularExpression('/^\s*SELECT\b/i', $sql, 'lecture seulement');
        }
        $this->assertSame($avant, $connexion->fetchAssociative('SELECT donnees, maj_le FROM partie WHERE groupe = ?', ['Salle '.$this->s]), 'partie inchangée');
    }

    /**
     * Scénario « Les Archives oubliées » (#254) : 4 joueurs se déplacent dans les salles ; chacun envoie sa position au
     * rythme du jeu (4 par seconde), les autres la reçoivent dans l'ordre pour l'interpoler.
     */
    public function testScenarioArchivesOublieesPositionsDesJoueurs(): void
    {
        [$chemin, $suffixe] = $this->groupe($this->interactif(250), 'Bob', 'Chloé', 'Dina');
        $this->post("$chemin/start$suffixe", 'Alice', ['variante' => 'salle-1']);
        $this->assertResponseIsSuccessful();
        $joueurs = ['Alice', 'Bob', 'Chloé', 'Dina'];

        for ($tic = 0; $tic < 8; ++$tic) { // 2 secondes à 4 positions par seconde
            foreach ($joueurs as $n => $joueur) {
                $this->signaler($chemin, $suffixe, $joueur, 'position', ['x' => 10 * $n + $tic, 'y' => $tic, 'dir' => 'est']);
                $this->assertResponseStatusCodeSame(202, "$joueur, tic $tic");
            }
            $this->horloge->sleep(0.25);
        }
        // Un repère posé et une réaction, prédéfinis par le jeu
        $this->signaler($chemin, $suffixe, 'Chloé', 'viens-ici', ['x' => 40, 'y' => 12]);
        $this->assertResponseStatusCodeSame(202);

        $signaux = array_column($this->signaux(), 'donnees');
        $this->assertCount(8 * 4 + 1, $signaux);
        $positionsDeBob = array_values(array_filter($signaux, fn ($s) => 'Bob' === $s['joueur'] && 'position' === $s['type']));
        $this->assertSame(range(10, 17), array_column(array_column($positionsDeBob, 'donnees'), 'x'), 'reçues dans l\'ordre');
        $this->assertSame(['joueur' => 'Chloé', 'type' => 'viens-ici', 'donnees' => ['x' => 40, 'y' => 12]], end($signaux));

        // L'état de la partie n'a pas bougé : les positions ne sont jamais gardées (la clé `exposition`, lieu du
        // lancement #498, n'en est pas une)
        $this->client->request('GET', $chemin.$suffixe, server: $this->enTetesJoueur($this->client, 'Dina'));
        $this->assertStringNotContainsString('"position"', (string) $this->client->getResponse()->getContent());
        $this->assertStringNotContainsString('"x":10', (string) $this->client->getResponse()->getContent());
    }

    /**
     * Scénario « Dévoilement » en réseau (#335) : deux joueurs simulés par l'API. Bob trace et Alice touche son tracé
     * (demande `t`) ; Bob allume sa mèche (`c`), puis referme son tracé (capture `k` avec les rôdeurs qu'il a vus) ;
     * chacun joint ses totaux (`s`). Tout passe par le canal du groupe, dans l'ordre, et rien n'est gardé.
     */
    public function testScenarioDevoilementCaptureEtContactVusDesDeuxCotes(): void
    {
        [$chemin, $suffixe] = $this->groupe($this->interactif(250), 'Bob');
        $this->post("$chemin/start$suffixe", 'Alice', ['variante' => 'salle-1']);
        $this->assertResponseIsSuccessful();
        $envois = [
            ['Bob', ['m' => 0, 'n' => 31, 'p' => [[79, 93], [60, 93]], 's' => [0, 0, 0]]],
            ['Alice', ['m' => 0, 'n' => 33, 'p' => [[60, 91]], 't' => [[1, 79, 99]], 's' => [0, 0, 0], 'e' => ['r' => [[512, 403, 157]], 'g' => [], 'o' => [], 'z' => 0]]],
            ['Bob', ['m' => 0, 'n' => 32, 'p' => [[55, 93]], 'c' => [0, 0], 's' => [0, 0, 0]]],
            ['Bob', ['m' => 0, 'n' => 33, 'p' => [[50, 93], [50, 99]], 'c' => [0, 35], 'k' => [[50, 99, [[51, 40]]]], 's' => [192, 1240, 1240]]],
            ['Alice', ['m' => 0, 'n' => 34, 'p' => [], 's' => [0, 0, 0], 'f' => 1]],
            ['Bob', ['m' => 0, 'n' => 34, 'p' => [], 's' => [192, 1240, 1240], 'f' => 1]],
        ];
        foreach ($envois as [$joueur, $donnees]) {
            $this->signaler($chemin, $suffixe, $joueur, 'mineur', $donnees);
            $this->assertResponseStatusCodeSame(202, "$joueur : ".json_encode($donnees));
            $this->horloge->sleep(0.25);
        }

        $signaux = array_column($this->signaux(), 'donnees');
        $this->assertSame(array_map(fn ($e) => ['joueur' => $e[0], 'type' => 'mineur', 'donnees' => $e[1]], $envois), $signaux, 'tous publiés au groupe, dans l\'ordre, intacts');
        $topics = array_unique(array_merge(...array_map(fn (Update $u) => $u->getTopics(), $this->publiees)));
        $this->assertCount(1, $topics, 'un seul canal : les deux joueurs voient la capture et le contact');
        $contact = array_values(array_filter($signaux, fn ($s) => isset($s['donnees']['t'])))[0];
        $this->assertSame(['Alice', [[1, 79, 99]]], [$contact['joueur'], $contact['donnees']['t']]);
        $capture = array_values(array_filter($signaux, fn ($s) => isset($s['donnees']['k'])))[0];
        $this->assertSame(['Bob', [192, 1240, 1240]], [$capture['joueur'], $capture['donnees']['s']]);

        $this->client->request('GET', $chemin.$suffixe, server: $this->enTetesJoueur($this->client, 'Alice'));
        $this->assertStringNotContainsString('"mineur"', (string) $this->client->getResponse()->getContent(), 'rien n\'est gardé');
    }

    /** Identifiant du visiteur derrière le jeton d'un joueur. */
    private function visiteurDe(string $joueur): string
    {
        return (string) static::getContainer()->get(VisiteurToken::class)->resolve($this->jetonJoueur($this->client, $joueur))?->getId()?->toRfc4122();
    }
}
