<?php

namespace App\Tests\Functional;

use App\Controller\SessionController;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Service\QuizSessions;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #146 : une partie est retrouvée par interactif + nom du groupe. Un groupe « Classe 4B » du quiz et un groupe
 * « Classe 4B » des 7 différences sont deux parties indépendantes.
 */
class SessionParInteractifTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $groupe;
    private string $quiz;
    private string $sept;
    private LaunchToken $lancementQuiz;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->groupe = 'Classe 4B '.bin2hex(random_bytes(3));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $quiz = (new Interactif())->setLibelle('Quiz '.$this->groupe);
        $sept = (new Interactif())->setLibelle('7 différences '.$this->groupe);
        $this->lancementQuiz = new LaunchToken($quiz);
        $em->persist($quiz);
        $em->persist($sept);
        $em->persist($this->lancementQuiz);
        $em->flush();
        $this->quiz = $quiz->getId()->toRfc4122();
        $this->sept = $sept->getId()->toRfc4122();
    }

    private function appel(string $methode, string $url, string $joueur, array $data = []): array
    {
        $this->client->jsonRequest($methode, $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode($this->client->getResponse()->getContent(), true)];
    }

    private function chemin(string $suite = '', ?string $interactif = null): string
    {
        return '/api/session/'.rawurlencode($this->groupe).$suite.(null === $interactif ? '' : '?interactif='.$interactif);
    }

    public function testMemeNomDeGroupeDeuxInteractifsDeuxParties(): void
    {
        // Quiz lancé par Navinum (l'interactif vient du lancement), partie démarrée
        $quiz = $this->appel('POST', '/api/session/create', 'Léa', ['playerName' => 'Léa', 'sessionId' => $this->groupe, 'launchToken' => $this->lancementQuiz->getToken()]);
        $this->assertSame($this->quiz, $quiz['body']['session']['interactif']);
        $this->assertSame($this->groupe, $quiz['body']['session']['id'], 'le nom du groupe reste l\'identifiant affiché');
        $this->assertSame(200, $this->appel('POST', $this->chemin('/start', $this->quiz), 'Léa', ['theme' => 'histoire'])['status']);

        // Même nom de groupe dans les 7 différences (mode autonome) : nouvelle partie, pas PARTIE_EN_COURS
        $join = $this->appel('POST', $this->chemin('/join'), 'Tom', ['playerName' => 'Tom', 'interactif' => $this->sept]);
        $this->assertSame([404, 'SESSION_INTROUVABLE'], [$join['status'], $join['body']['code']]);
        $sept = $this->appel('POST', '/api/session/create', 'Tom', ['playerName' => 'Tom', 'sessionId' => $this->groupe, 'interactif' => $this->sept]);
        $this->assertSame(200, $sept['status']);
        $this->assertSame(['lobby', ['Tom'], $this->sept], [$sept['body']['session']['status'], array_column($sept['body']['session']['players'], 'name'), $sept['body']['session']['interactif']]);
        $this->assertNotSame($sept['body']['mercure']['topics']['partie'], $quiz['body']['mercure']['topics']['partie'], 'canaux distincts');

        // Chaque partie garde ses joueurs ; l'état d'une partie n'est pas lisible depuis l'autre
        $this->assertSame('playing', $this->appel('GET', $this->chemin('', $this->quiz), 'Léa')['body']['session']['status']);
        $this->assertSame(403, $this->appel('GET', $this->chemin('', $this->sept), 'Léa')['status']);
        $this->assertSame(['Tom'], array_column($this->appel('GET', $this->chemin('', $this->sept), 'Tom')['body']['session']['players'], 'name'));
        $this->assertSame(404, $this->appel('GET', $this->chemin(), 'Tom')['status'], 'sans interactif : une troisième partie (inexistante)');
    }

    public function testCleEtTopicDependentDeLInteractif(): void
    {
        $this->assertSame('Classe 4B', QuizSessions::id('Classe 4B', null));
        $this->assertNotSame(QuizSessions::cle(QuizSessions::id('Classe 4B', $this->quiz)), QuizSessions::cle(QuizSessions::id('Classe 4B', $this->sept)));
        $this->assertMatchesRegularExpression('#^/navinum/parties/[0-9a-f]{64}$#', SessionController::sessionTopic(QuizSessions::id('Classe 4B', $this->quiz)));
    }
}
