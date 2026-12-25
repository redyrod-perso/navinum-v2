<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * #149, scénario d'un quiz sur le moteur générique des épreuves : bonnes réponses gardées côté serveur (champ secret
 * `correcte`, comparateur `egalite`), épreuve individuelle à un essai par question (`x-navinum.epreuve`) ; le serveur
 * vérifie chaque réponse, tient le score et décide de la fin.
 */
class QuizVerifieTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;
    private Interactif $quiz;
    private MockClock $horloge;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->horloge = new MockClock();
        static::getContainer()->set('clock', $this->horloge);
        $this->s = bin2hex(random_bytes(3));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist((new Medaille())->setLibelle('Sans faute '.$this->s)->setIsUnique(false));
        $question = fn (string $q, int $correcte) => ['question' => $q, 'reponses' => ['a', 'b', 'c', 'd'], 'correcte' => $correcte];
        $this->quiz = (new Interactif())->setLibelle('Quiz vérifié '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'nbQuestions' => ['type' => 'integer', 'default' => 2],
                'themes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
                    'id' => ['type' => 'string'],
                    'questions' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                        'question' => ['type' => 'string'],
                        'reponses' => ['type' => 'array'],
                        'correcte' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['correcte'], 'epreuve' => ['partage' => false, 'essais' => 1, 'nombre' => '/nbQuestions']]],
                    ]]],
                ]]],
            ]]))
            ->setConfiguration(['themes' => [['id' => 'histoire', 'questions' => [$question('Q1 Huygens ?', 2), $question('Q2', 0), $question('Q3', 1)]]]])
            ->setGamification([
                'xp' => [['evenement' => 'quiz.completed', 'points' => 'score * 10']],
                'medailles' => [['medaille' => 'Sans faute '.$this->s, 'evenement' => 'quiz.completed', 'si' => 'total > 0 and score == total']],
                'attribuables' => [],
                'scoreSession' => ['quiz.completed'],
            ]);
        $em->persist($this->quiz);
        $em->flush();
    }

    private function id(): string
    {
        return $this->quiz->getId()->toRfc4122();
    }

    private function post(string $url, array $data = [], string $joueur = 'Léa'): array
    {
        if ('/api/session/create' !== $url && str_starts_with($url, '/api/session/')) {
            $url .= '?interactif='.$this->id();
        }
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode($this->client->getResponse()->getContent(), true)];
    }

    private function partie(array $source): string
    {
        $g = 'Classe '.$this->s;
        $this->post('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $g] + $source);
        $this->post('/api/session/'.rawurlencode($g).'/join', ['playerName' => 'Tom'] + $source, 'Tom');

        return rawurlencode($g);
    }

    public function testLesBonnesReponsesNeSontPasEnvoyeesAuNavigateur(): void
    {
        $this->client->request('GET', '/api/interactifs/'.$this->id().'/configuration');
        $this->assertResponseIsSuccessful();
        $contenu = $this->client->getResponse()->getContent();
        $this->assertStringContainsString('Q1 Huygens ?', $contenu);
        $this->assertStringNotContainsString('correcte', $contenu);
    }

    /**
     * Anecdote du cartel (#234, partie 2/2), avec le schéma réel du manifeste du quiz : secrète comme la bonne réponse
     * (elle pourrait la trahir), elle n'arrive au joueur qu'avec le verdict ; une question sans anecdote n'en révèle pas.
     */
    public function testLAnecdoteDuManifesteNArriveQuAvecLeVerdict(): void
    {
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/quiz/public/navinum.json'), true);
        $question = fn (string $q, int $correcte, array $plus = []) => ['question' => $q, 'reponses' => ['a', 'b', 'c', 'd'], 'correcte' => $correcte] + $plus;
        $this->quiz->setVariable((string) json_encode($manifeste['configSchema']))->setConfiguration(['themes' => [['id' => 'art', 'libelle' => 'Art', 'questions' => [
            $question('Q1 Monet ?', 1, ['anecdote' => 'Secret '.$this->s.' : le mot est resté.', 'oeuvre' => 'Impression, soleil levant', 'lieu' => 'Salle 2']),
            $question('Q2', 0),
        ]]]]);
        static::getContainer()->get(EntityManagerInterface::class)->flush();

        $this->client->request('GET', '/api/interactifs/'.$this->id().'/configuration');
        $this->assertResponseIsSuccessful();
        $contenu = $this->client->getResponse()->getContent();
        $this->assertStringContainsString('Impression, soleil levant', $contenu, 'le cartel est public');
        $this->assertStringNotContainsString('Secret '.$this->s, $contenu, 'l\'anecdote est secrète');
        $this->assertStringNotContainsString('anecdote', $contenu);

        $g = $this->partie(['interactif' => $this->id()]);
        $this->assertSame(200, $this->post("/api/session/$g/start", ['variante' => 'art', 'epreuve' => '/themes/0/questions'])['status']);
        foreach ([0, 1] as $rang) {
            $this->post("/api/session/$g/commencer", ['element' => $rang]); // temps limité par question (#586)
        }
        $faux = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 3]);
        $this->assertSame(['correcte' => 1, 'anecdote' => 'Secret '.$this->s.' : le mot est resté.'], $faux['body']['revele'], 'révélée une fois la question répondue');
        $this->assertSame([], $faux['body']['session']['epreuve']['resolus'], 'rien pour les autres joueurs');
        $this->assertSame(['correcte' => 0], $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 0])['body']['revele'], 'sans anecdote');
    }

    /**
     * Temps par question (#586), avec le schéma réel du manifeste : la durée réglée (`tempsParQuestion`) vaut pour le jeu et
     * le serveur, avec la tolérance réglée (`toleranceReponse`, 3 s par défaut). Seul, puis à deux.
     */
    public function testLeTempsParQuestionVautAussiPourLeServeur(): void
    {
        $this->client->disableReboot();
        $horloge = $this->horloge;
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/quiz/public/navinum.json'), true);
        $question = fn (string $q, int $correcte) => ['question' => $q, 'reponses' => ['a', 'b', 'c', 'd'], 'correcte' => $correcte, 'anecdote' => 'Anecdote '.$q];
        $this->quiz->setVariable((string) json_encode($manifeste['configSchema']))->setConfiguration(['tempsParQuestion' => 15, 'themes' => [['id' => 'art', 'libelle' => 'Art', 'questions' => [
            $question('Q1', 1), $question('Q2', 0),
        ]]]]);
        static::getContainer()->get(EntityManagerInterface::class)->flush();

        $g = $this->partie(['interactif' => $this->id()]);
        $depart = $this->post("/api/session/$g/start", ['variante' => 'art', 'epreuve' => '/themes/0/questions']);
        $this->assertSame(15, $depart['body']['session']['epreuve']['limite']);

        // Léa répond à temps, Tom trop tard : même résultat qu'un temps écoulé, avec la bonne réponse et l'anecdote
        $this->post("/api/session/$g/commencer", ['element' => 0]);
        $this->post("/api/session/$g/commencer", ['element' => 0], 'Tom');
        $horloge->sleep(17);
        $this->assertTrue($this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 1])['body']['juste'], 'dans la tolérance de 3 s');
        $horloge->sleep(2);
        $tard = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 1], 'Tom');
        $this->assertSame([409, 'TEMPS_ECOULE', ['correcte' => 1, 'anecdote' => 'Anecdote Q1']], [$tard['status'], $tard['body']['code'], $tard['body']['revele']]);

        // Dernière question : la partie se termine pour les deux
        $this->post("/api/session/$g/commencer", ['element' => 1]);
        $this->post("/api/session/$g/commencer", ['element' => 1], 'Tom');
        $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 3]);
        $horloge->sleep(60);
        $fin = $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 0], 'Tom');
        $this->assertSame(['TEMPS_ECOULE', 'finished', 'Léa'], [$fin['body']['code'], $fin['body']['session']['status'], $fin['body']['session']['epreuve']['gagnant']]);
        $this->assertSame(['Léa' => 1, 'Tom' => 0], array_column($fin['body']['session']['players'], 'score', 'name'));
    }

    public function testLeServeurVerifieEtCompteLesReponses(): void
    {
        $g = $this->partie(['interactif' => $this->id()]);
        $depart = $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions']);
        $this->assertSame(200, $depart['status']);
        $epreuve = $depart['body']['session']['epreuve'];
        $this->assertSame(['/themes/0/questions', 2, false, 1], [$epreuve['cle'], $epreuve['total'], $epreuve['partage'], $epreuve['essais']], 'nbQuestions = 2');

        $faux = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 1]);
        $this->assertSame([false, false, ['correcte' => 2]], [$faux['body']['juste'], $faux['body']['deja'], $faux['body']['revele']], 'bonne réponse révélée une fois répondu');
        $this->assertSame([], $faux['body']['session']['epreuve']['resolus'], 'rien n\'est révélé aux autres joueurs');
        $deja = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2]);
        $this->assertTrue($deja['body']['deja'], 'une seule réponse par question');
        $this->assertSame(0, $deja['body']['session']['players'][0]['score'], 'rien ne change');

        $juste = $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 0]);
        $this->assertTrue($juste['body']['juste']);
        $this->assertSame(['correcte' => 0], $juste['body']['revele']);
        $this->assertSame(['Léa' => 1, 'Tom' => 0], array_column($juste['body']['session']['players'], 'score', 'name'));
        $this->assertTrue($this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2], 'Tom')['body']['juste'], 'chaque joueur répond pour lui');
        $hors = $this->post("/api/session/$g/verifier", ['element' => 2, 'reponse' => 1]);
        $this->assertSame([400, 'VALIDATION'], [$hors['status'], $hors['body']['code']], 'au-delà de nbQuestions');
        $score = $this->post("/api/session/$g/score", ['score' => 2]);
        $this->assertSame([409, 'SCORE_REFUSE'], [$score['status'], $score['body']['code']], 'plus de score déclaré par le navigateur');
        $this->assertSame(403, $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2], 'Intrus')['status']);

        $fin = $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => null], 'Tom');
        $this->assertFalse($fin['body']['juste'], 'temps écoulé : faux');
        $this->assertSame('finished', $fin['body']['session']['status'], 'chaque joueur a répondu à tout : fin décidée par le serveur');
        $this->assertNull($fin['body']['session']['epreuve']['gagnant'], '1 partout : pas de gagnant');
    }

    /** Sans temps par question (#590, schéma réel du manifeste) : chaque réponse indique sa question, sinon elle ne compte pas. */
    public function testSansTempsParQuestionChaqueReponseIndiqueSaQuestion(): void
    {
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/quiz/public/navinum.json'), true);
        $question = fn (string $q, int $correcte) => ['question' => $q, 'reponses' => ['a', 'b', 'c', 'd'], 'correcte' => $correcte];
        $this->quiz->setVariable((string) json_encode($manifeste['configSchema']))->setConfiguration(['tempsParQuestion' => 0, 'themes' => [['id' => 'art', 'libelle' => 'Art', 'questions' => [
            $question('Q1', 1), $question('Q2', 0),
        ]]]]);
        static::getContainer()->get(EntityManagerInterface::class)->flush();

        $g = $this->partie(['interactif' => $this->id()]);
        $depart = $this->post("/api/session/$g/start", ['variante' => 'art', 'epreuve' => '/themes/0/questions']);
        $this->assertArrayNotHasKey('limite', $depart['body']['session']['epreuve']);
        $sans = $this->post("/api/session/$g/verifier", ['reponse' => 3]);
        $this->assertSame([400, 'VALIDATION'], [$sans['status'], $sans['body']['code']]);

        $juste = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 1]);
        $lea = array_column($juste['body']['session']['players'], null, 'name')['Léa'];
        $this->assertSame([true, 1, 0], [$juste['body']['juste'], $lea['score'], $lea['erreurs']]);
    }

    /** #105 : groupe privé créé par l'hôte, l'invité entre par le code ; l'épreuve est vérifiée comme d'habitude. */
    public function testGroupePriveRejointParCode(): void
    {
        $session = $this->post('/api/session/create', ['playerName' => 'Léa', 'prive' => true, 'interactif' => $this->id()])['body']['session'];
        $this->assertSame($this->id(), $session['interactif']);
        $entree = $this->post('/api/session/code/'.$session['code'].'/join', ['playerName' => 'Tom'], 'Tom');
        $this->assertSame([200, $session['id']], [$entree['status'], $entree['body']['sessionId']], 'l\'invité n\'a besoin que du code');

        $g = rawurlencode($session['id']);
        $this->assertSame(200, $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions'])['status']);
        $juste = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2], 'Tom');
        $this->assertTrue($juste['body']['juste']);
        $this->assertSame(['Léa' => 0, 'Tom' => 1], array_column($juste['body']['session']['players'], 'score', 'name'));
    }

    public function testDemarrageRefuseSansListeVerifiable(): void
    {
        $g = $this->partie(['interactif' => $this->id()]);
        foreach (['/themes/0/questions/0', '/themes/0', '/themes/9/questions', '/nbQuestions', 'themes'] as $cle) {
            $r = $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => $cle]);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']], $cle);
        }
    }

    public function testScoreDeFinDePartieRepriDuServeur(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $token = new LaunchToken($this->quiz);
        $em->persist($token);
        $em->flush();
        $this->post('/api/launch/'.$token->getToken().'/visiteur');

        $g = $this->partie(['launchToken' => $token->getToken()]);
        $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions']);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2]);
        $fin = $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 0]);
        $this->assertSame(['finished', 'Léa'], [$fin['body']['session']['status'], $fin['body']['session']['epreuve']['gagnant']], 'sans-faute : premier à tout trouver');

        $gains = $this->post('/api/launch/'.$token->getToken().'/events', ['type' => 'quiz.completed', 'payload' => ['score' => 0, 'total' => 9, 'groupe' => rawurldecode($g)]])['body']['gamification'];
        $this->assertSame(20, $gains['xp'][0]['points']);
        $this->assertSame(['Sans faute '.$this->s], array_column($gains['medailles'], 'libelle'));
    }

    /**
     * #577 : épreuve unique (partie sans enchaînement). Un envoi trop tôt, sans gain, n'est pas retenu ; le résultat
     * final compte une fois (même depuis un autre lancement du joueur) ; rejouer, dans le même groupe, compte de nouveau.
     */
    public function testUnResultatNeCompteQuUneFoisEtRejouerCompte(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($token = new LaunchToken($this->quiz));
        $em->persist($autre = new LaunchToken($this->quiz));
        $em->flush();
        foreach ([$token, $autre] as $lancement) {
            $this->post('/api/launch/'.$lancement->getToken().'/visiteur');
        }
        $envoi = fn (?LaunchToken $lancement = null): array => $this->post('/api/launch/'.($lancement ?? $token)->getToken().'/events', ['type' => 'quiz.completed', 'payload' => ['groupe' => 'Classe '.$this->s]])['body'];
        $jouer = function () use ($token, $envoi): array {
            $g = $this->partie(['launchToken' => $token->getToken()]);
            $this->assertSame(200, $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions'])['status']);
            $this->assertArrayNotHasKey('resultat', $envoi(), 'aucune bonne réponse encore : rien à retenir');
            $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2]);
            $this->assertSame('finished', $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 0])['body']['session']['status']);

            return $envoi();
        };

        $premier = $jouer();
        $this->assertSame([20, 20], [$premier['gamification']['xp'][0]['points'], $premier['gamification']['totalXp']]);
        $this->assertNotEmpty($premier['resultat']);
        $this->assertSame($premier, $envoi(), 'même réponse');
        $this->assertSame($premier, $envoi($autre), 'autre lancement du même joueur');
        $this->client->request('GET', '/api/session/'.rawurlencode('Classe '.$this->s).'?interactif='.$this->id(), server: $this->enTetesJoueur($this->client, 'Tom'));
        $this->assertArrayNotHasKey('recus', json_decode((string) $this->client->getResponse()->getContent(), true)['session']['epreuve'], 'interne au serveur');

        $second = $jouer();
        $this->assertSame([20, 40], [$second['gamification']['xp'][0]['points'], $second['gamification']['totalXp']], 'nouvelle partie : nouveau résultat');
        $this->assertNotSame($premier['resultat'], $second['resultat']);
        $this->assertSame($second, $envoi());
    }

    /** #577 : avant la fin de l'épreuve, le premier envoi qui rapporte est définitif ; les suivants n'ajoutent rien. */
    public function testUnResultatEnvoyeAvantLaFinNeCompteQuUneFois(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($token = new LaunchToken($this->quiz));
        $em->flush();
        $this->post('/api/launch/'.$token->getToken().'/visiteur');
        $envoi = fn (): array => $this->post('/api/launch/'.$token->getToken().'/events', ['type' => 'quiz.completed', 'payload' => ['groupe' => 'Classe '.$this->s]])['body'];
        $g = $this->partie(['launchToken' => $token->getToken()]);
        $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions']);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2]);

        $premier = $envoi();
        $this->assertSame([10, 10], [$premier['gamification']['xp'][0]['points'], $premier['gamification']['totalXp']]);
        $this->assertSame($premier, $envoi(), 'épreuve en cours');
        $fin = $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 0])['body']['session'];
        $this->assertSame(['finished', 2], [$fin['status'], $fin['players'][0]['score']], 'la partie continue normalement');
        $this->assertArrayNotHasKey('recus', $fin['epreuve']);
        $this->assertSame($premier, $envoi(), 'épreuve finie');
    }

    /**
     * #502, avec les règles réelles du manifeste : partie terminée à deux, chacun reçoit le bonus « En équipe », même le
     * perdant ; la médaille une fois par visiteur. Seule, ou avant la fin de la partie : ni l'un ni l'autre.
     */
    public function testBonusEtMedailleEnEquipe(): void
    {
        $regles = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/quiz/public/navinum.json'), true)['gamification']['regles'];
        $medaille = 'En équipe '.$this->s;
        $regles['medailles'] = array_map(static fn (array $r): array => ['medaille' => $r['medaille'].('En équipe' === $r['medaille'] ? substr($medaille, \strlen('En équipe')) : ' (test)')] + $r, $regles['medailles']);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist((new Medaille())->setLibelle($medaille));
        $this->quiz->setGamification($regles);
        $lancements = [];
        foreach (['Léa', 'Tom'] as $joueur) {
            $em->persist($token = new LaunchToken($this->quiz));
            $lancements[$joueur] = $token->getToken();
        }
        $em->flush();
        foreach ($lancements as $joueur => $jeton) {
            $this->post("/api/launch/$jeton/visiteur", [], $joueur);
        }
        $fin = fn (string $joueur, string $groupe): array => $this->post("/api/launch/{$lancements[$joueur]}/events", ['type' => 'quiz.completed', 'payload' => ['groupe' => $groupe, 'joueurs' => 2]], $joueur)['body']['gamification'];
        $xp = static fn (array $gains): array => array_map(static fn (array $x): array => [$x['typologie'], $x['points']], $gains['xp']);

        // Seule : « joueurs: 2 » déclaré par le navigateur ne compte pas
        $seule = 'Seule '.$this->s;
        $this->post('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $seule, 'launchToken' => $lancements['Léa']]);
        $this->post('/api/session/'.rawurlencode($seule).'/start', ['variante' => 'histoire', 'epreuve' => '/themes/0/questions']);
        foreach ([2, 0] as $rang => $reponse) {
            $this->post('/api/session/'.rawurlencode($seule).'/verifier', ['element' => $rang, 'reponse' => $reponse]);
        }
        $gains = $fin('Léa', $seule);
        $this->assertSame([['Joueur', 20], ['Joueur', 20]], $xp($gains));
        $this->assertSame([], $gains['medailles']);

        foreach ([[$medaille], []] as $partie => $medailles) {
            $g = $this->partie(['launchToken' => $lancements['Léa']]);
            $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions']);
            $this->assertSame([[], []], [($tot = $fin('Tom', rawurldecode($g)))['xp'], $tot['medailles']], 'partie en cours');
            foreach (['Léa' => [2, 0], 'Tom' => [1, 1]] as $joueur => $reponses) {
                foreach ($reponses as $rang => $reponse) {
                    $r = $this->post("/api/session/$g/verifier", ['element' => $rang, 'reponse' => $reponse], $joueur);
                }
            }
            $this->assertContains($r['body']['session']['status'] ?? 'finished', ['finished']);
            $lea = $fin('Léa', rawurldecode($g));
            $this->assertSame([['Joueur', 20], ['Joueur', 20], ['En équipe', 20]], $xp($lea));
            $this->assertSame($medailles, array_column($lea['medailles'], 'libelle'), 'partie '.($partie + 1));
            $tom = $fin('Tom', rawurldecode($g));
            $this->assertSame([['En équipe', 20]], $xp($tom), 'aucune bonne réponse, mais une partie jouée en équipe');
            $this->assertSame($medailles, array_column($tom['medailles'], 'libelle'));
        }
    }

    /**
     * #609, avec les règles réelles du manifeste : Léa finit la première et gagne. Elle reçoit la victoire et le bonus « En
     * équipe » à la fin de Tom, qu'elle reste sur l'écran de fin, le quitte ou ferme la page.
     *
     * @param array<string, bool>|null $depart corps du départ de Léa, null : elle reste
     */
    #[DataProvider('departsDuPremier')]
    public function testLePremierQuiFinitRecoitTousSesGains(?array $depart): void
    {
        $regles = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/quiz/public/navinum.json'), true)['gamification']['regles'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        foreach ($regles['medailles'] as $i => $regle) {
            $regles['medailles'][$i]['medaille'] .= ' '.$this->s;
            if ('Sans faute' !== $regle['medaille']) {
                $em->persist((new Medaille())->setLibelle($regles['medailles'][$i]['medaille']));
            }
        }
        $this->quiz->setGamification($regles);
        $lancements = [];
        foreach (['Léa', 'Tom'] as $joueur) {
            $em->persist($token = new LaunchToken($this->quiz));
            $lancements[$joueur] = $token->getToken();
        }
        $em->flush();
        foreach ($lancements as $joueur => $jeton) {
            $this->post("/api/launch/$jeton/visiteur", [], $joueur);
        }
        $g = $this->partie(['launchToken' => $lancements['Léa']]);
        $this->post("/api/session/$g/start", ['variante' => 'histoire', 'epreuve' => '/themes/0/questions']);
        $repondre = fn (string $joueur, array $reponses): array => array_map(fn (int $rang): array => $this->post("/api/session/$g/verifier", ['element' => $rang, 'reponse' => $reponses[$rang]], $joueur), array_keys($reponses));
        $fin = fn (string $joueur): array => $this->post("/api/launch/{$lancements[$joueur]}/events", ['type' => 'quiz.completed', 'payload' => ['groupe' => rawurldecode($g)]], $joueur)['body'];
        $gains = static fn (array $r): array => [array_column($r['gamification']['xp'], 'points'), array_column($r['gamification']['medailles'], 'libelle')];

        $repondre('Léa', [2, 3]);
        $this->assertTrue($fin('Léa')['enAttente'], 'Tom joue encore');
        if (null !== $depart) {
            $this->post("/api/session/$g/leave", ['playerName' => 'Léa'] + $depart);
        }
        $repondre('Tom', [1, 1]);

        $attendus = [[10, 20, 20], ['Champion du quiz '.$this->s, 'En équipe '.$this->s]];
        $this->assertSame($attendus, $gains($lea = $fin('Léa')));
        $this->assertSame($lea, $fin('Léa'), 'jamais deux fois');
        $this->assertSame(50, $lea['gamification']['totalXp']);
        $this->assertSame([[20], ['En équipe '.$this->s]], $gains($fin('Tom')), 'le perdant a le bonus d\'équipe');
    }

    /** @return iterable<string, array{array<string, bool>|null}> */
    public static function departsDuPremier(): iterable
    {
        yield 'reste sur l\'écran de fin' => [null];
        yield 'quitte l\'écran de fin' => [[]];
        yield 'ferme la page' => [['revenir' => true]];
    }
}
