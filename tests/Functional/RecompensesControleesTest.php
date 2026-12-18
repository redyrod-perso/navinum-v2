<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\Medaille;
use App\Service\LogVisiteService;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #477 : XP, médailles et classement ne se fondent que sur les valeurs contrôlées par le serveur. Les données
 * déclarées par le jeu sont gardées au journal (et dans l'historique du joueur) sans rien rapporter.
 */
class RecompensesControleesTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->s = bin2hex(random_bytes(3));
    }

    private function em(): EntityManagerInterface
    {
        return $this->client->getContainer()->get(EntityManagerInterface::class);
    }

    /** Interactif aux règles données, lancé et rattaché au joueur Léa ; rend le jeton de lancement. */
    private function lancer(array $regles): string
    {
        $em = $this->em();
        foreach ($regles['medailles'] ?? [] as $regle) {
            $em->persist((new Medaille())->setLibelle($regle['medaille'])->setIsUnique(false));
        }
        $question = ['question' => 'Q ?', 'reponses' => ['a', 'b', 'c', 'd'], 'correcte' => 0];
        $interactif = (new Interactif())->setLibelle('Récompenses '.$this->s)
            ->setVariable(json_encode(['type' => 'object', 'properties' => [
                'nbQuestions' => ['type' => 'integer', 'default' => 3],
                'themes' => ['type' => 'array', 'default' => [['id' => 'histoire', 'libelle' => 'Histoire', 'questions' => array_fill(0, 5, $question)]]],
            ]]))
            ->setGamification($regles + ['xp' => [], 'medailles' => [], 'attribuables' => [], 'scoreSession' => []]);
        $token = new LaunchToken($interactif);
        $em->persist($interactif);
        $em->persist($token);
        $em->flush();

        $this->client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Léa']);
        $this->jetonsJoueurs['Léa'] = json_decode($this->client->getResponse()->getContent(), true)['token'];
        $this->client->jsonRequest('POST', "/api/launch/{$token->getToken()}/visiteur", [], ['HTTP_AUTHORIZATION' => 'Bearer '.$this->jetonsJoueurs['Léa']]);

        return $token->getToken();
    }

    private function post(string $url, array $data): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, 'Léa'));

        return json_decode($this->client->getResponse()->getContent(), true);
    }

    private function journal(string $launch): LogVisite
    {
        $this->em()->clear();
        $token = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $launch]);

        return $token->getLogVisite();
    }

    /** Événement hors `scoreSession` : rien de ce qu'il déclare ne rapporte ; une règle fixe s'applique toujours. */
    public function testDonneesDeclareesHorsScoreSessionNeRapportentRien(): void
    {
        $launch = $this->lancer([
            'xp' => [
                ['evenement' => 'jeu.termine', 'points' => 'score * 10'],
                ['evenement' => 'jeu.termine', 'points' => '50', 'si' => 'victoire'],
                ['evenement' => 'jeu.termine', 'points' => '5'],
            ],
            'medailles' => [['medaille' => 'Record '.$this->s, 'evenement' => 'jeu.termine', 'si' => 'score >= 100']],
        ]);

        $reponse = $this->post("/api/launch/$launch/events", ['type' => 'jeu.termine', 'payload' => ['score' => 9999, 'victoire' => true]]);

        $this->assertSame([['typologie' => 'Général', 'points' => 5]], $reponse['gamification']['xp'], 'seule la règle fixe rapporte');
        $this->assertSame([], $reponse['gamification']['medailles']);
        $journal = $this->journal($launch);
        $this->assertSame(9999, $journal->getScore(), 'le score déclaré reste dans l\'historique du joueur');
        $this->assertFalse($journal->isScoreControle());
        $this->assertStringContainsString('"victoire":true', (string) $journal->getResultats(), 'données déclarées gardées au journal');
    }

    /** Événement de `scoreSession` : un champ déclaré que le serveur ne contrôle pas ne compte pas. */
    public function testChampsDeclaresNonControlesIgnoresDansScoreSession(): void
    {
        $launch = $this->lancer([
            'xp' => [['evenement' => 'quiz.completed', 'points' => 'score * 10 + bonus']],
            'medailles' => [['medaille' => 'Sans erreur '.$this->s, 'evenement' => 'quiz.completed', 'si' => 'termine and erreurs == 0']],
            'scoreSession' => ['quiz.completed'],
        ]);
        $groupe = 'Groupe '.$this->s;
        $l = ['playerName' => 'Léa', 'launchToken' => $launch];
        $this->post('/api/session/create', ['sessionId' => $groupe] + $l);
        $this->post("/api/session/$groupe/start", ['variante' => 'histoire'] + $l);
        $this->post("/api/session/$groupe/score", ['score' => 1] + $l);

        $reponse = $this->post("/api/launch/$launch/events", ['type' => 'quiz.completed', 'payload' => [
            'groupe' => $groupe, 'score' => 3, 'bonus' => 500, 'termine' => true, 'erreurs' => 0,
        ]]);

        $this->assertSame([], $reponse['gamification']['xp'], '« bonus » déclaré : variable absente, règle ignorée');
        $this->assertSame([], $reponse['gamification']['medailles'], '« termine » et « erreurs » déclarés ne comptent pas');
        $journal = $this->journal($launch);
        $this->assertSame(1, $journal->getScore(), 'score de la partie, contrôlé');
        $this->assertTrue($journal->isScoreControle());
    }

    /** Classement : seuls les scores contrôlés par le serveur y entrent. */
    public function testClassementSansScoreDeclare(): void
    {
        $launch = $this->lancer(['scoreSession' => ['quiz.completed']]);
        $groupe = 'Classement '.$this->s;
        $l = ['playerName' => 'Léa', 'launchToken' => $launch];
        $this->post('/api/session/create', ['sessionId' => $groupe] + $l);
        $this->post("/api/session/$groupe/start", ['variante' => 'histoire'] + $l);
        $this->post("/api/session/$groupe/score", ['score' => 1] + $l);
        $this->post("/api/launch/$launch/events", ['type' => 'quiz.completed', 'payload' => ['groupe' => $groupe]]);
        $interactif = $this->journal($launch)->getInteractif()->getId();

        // Un autre lancement du même interactif déclare un score énorme hors scoreSession
        $em = $this->em();
        $autre = new LaunchToken($em->getRepository(Interactif::class)->find($interactif));
        $em->persist($autre);
        $em->flush();
        $this->client->jsonRequest('POST', "/api/launch/{$autre->getToken()}/visiteur", [], ['HTTP_AUTHORIZATION' => 'Bearer '.$this->jetonsJoueurs['Léa']]);
        $this->post("/api/launch/{$autre->getToken()}/events", ['type' => 'jeu.fin', 'payload' => ['score' => 100000]]);

        $meilleur = static::getContainer()->get(LogVisiteService::class)->getHighScore($interactif);
        $this->assertNotNull($meilleur);
        $this->assertSame(1, $meilleur['highScore'], 'le score déclaré n\'entre pas au classement');
    }
}
