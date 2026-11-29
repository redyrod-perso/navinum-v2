<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #149 : le quiz garde ses bonnes réponses côté serveur (champ secret `correcte`, comparateur `egalite`) ; le serveur
 * vérifie chaque réponse et tient le score de la partie.
 */
class QuizVerifieTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;
    private Interactif $quiz;

    protected function setUp(): void
    {
        $this->client = static::createClient();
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
                        'correcte' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite']]],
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

    public function testLeServeurVerifieEtCompteLesReponses(): void
    {
        $g = $this->partie(['interactif' => $this->id()]);
        $depart = $this->post("/api/session/$g/start", ['theme' => 'histoire', 'questions' => '/themes/0/questions']);
        $this->assertSame(200, $depart['status']);
        $this->assertSame(['cle' => '/themes/0/questions', 'champ' => 'correcte', 'limite' => 2], $depart['body']['session']['questions'], 'nbQuestions = 2');

        $faux = $this->post("/api/session/$g/verifier", ['question' => 0, 'reponse' => 1]);
        $this->assertSame([false, false, 2], [$faux['body']['juste'], $faux['body']['deja'], $faux['body']['attendu']], 'bonne réponse révélée une fois répondu');
        $deja = $this->post("/api/session/$g/verifier", ['question' => 0, 'reponse' => 2]);
        $this->assertSame([false, true], [$deja['body']['juste'], $deja['body']['deja']], 'une seule réponse par question');

        $juste = $this->post("/api/session/$g/verifier", ['question' => 1, 'reponse' => 0]);
        $this->assertTrue($juste['body']['juste']);
        $this->assertSame(['Léa' => 1, 'Tom' => 0], array_column($juste['body']['session']['players'], 'score', 'name'));
        $this->assertTrue($this->post("/api/session/$g/verifier", ['question' => 0, 'reponse' => 2], 'Tom')['body']['juste'], 'chaque joueur répond pour lui');
        $this->assertFalse($this->post("/api/session/$g/verifier", ['question' => 1, 'reponse' => null], 'Tom')['body']['juste'], 'temps écoulé : faux');

        $hors = $this->post("/api/session/$g/verifier", ['question' => 2, 'reponse' => 1]);
        $this->assertSame([400, 'VALIDATION'], [$hors['status'], $hors['body']['code']], 'au-delà de nbQuestions');
        $score = $this->post("/api/session/$g/score", ['score' => 2]);
        $this->assertSame([409, 'SCORE_REFUSE'], [$score['status'], $score['body']['code']], 'plus de score déclaré par le navigateur');
        $this->assertSame(403, $this->post("/api/session/$g/verifier", ['question' => 0, 'reponse' => 2], 'Intrus')['status']);
    }

    public function testDemarrageRefuseSansListeVerifiable(): void
    {
        $g = $this->partie(['interactif' => $this->id()]);
        foreach (['/themes/0/questions/0/correcte', '/themes/0', '/themes/9/questions', '/nbQuestions', 'themes'] as $cle) {
            $r = $this->post("/api/session/$g/start", ['theme' => 'histoire', 'questions' => $cle]);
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
        $this->post("/api/session/$g/start", ['theme' => 'histoire', 'questions' => '/themes/0/questions']);
        $this->post("/api/session/$g/verifier", ['question' => 0, 'reponse' => 2]);
        $this->post("/api/session/$g/verifier", ['question' => 1, 'reponse' => 0]);

        $gains = $this->post('/api/launch/'.$token->getToken().'/events', ['type' => 'quiz.completed', 'payload' => ['score' => 0, 'total' => 9, 'groupe' => rawurldecode($g)]])['body']['gamification'];
        $this->assertSame(20, $gains['xp'][0]['points']);
        $this->assertSame(['Sans faute '.$this->s], array_column($gains['medailles'], 'libelle'));
    }
}
