<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Entity\Xp;
use App\Partie\Parties;
use App\Tests\Traits\JoueursTrait;
use Doctrine\DBAL\DriverManager;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Yaml\Yaml;

/**
 * Épreuves successives dans une même partie (#467, `x-navinum.partie.enchainement`), brique générique du socle.
 *
 * Scénario 1 : un **quiz à manches** fictif (une manche = un thème, questions secrètes, un essai par question) : la
 * fin d'une manche ne termine pas la partie, le leader lance la suivante, l'état partagé et les joueurs restent, les
 * compteurs repartent de zéro, la gamification compte chaque manche à part, la reprise rend la manche en cours.
 * Scénario 2 : **WorldTrip** (vrai schéma du manifeste, vraies missions du jeu de données) : deux missions jouées à la
 * suite par le même groupe. Sans déclaration, rien ne change (fin d'épreuve = partie finie).
 */
class PartieEnchainementTest extends WebTestCase
{
    use JoueursTrait;

    private const MANCHE_1 = '/themes/0/questions';
    private const MANCHE_2 = '/themes/1/questions';

    private KernelBrowser $client;
    private string $s;
    private Interactif $quiz;
    /** @var list<Update> */
    private array $publications = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $u): string {
            $this->publications[] = $u;

            return 'id';
        }));
        $this->s = bin2hex(random_bytes(3));
        $this->quiz = $this->quizAManches(true);
    }

    /** Quiz fictif à manches : deux thèmes de deux questions, bonne réponse secrète (`correcte`). */
    private function quizAManches(bool $enchainement): Interactif
    {
        $question = fn (string $q, int $correcte) => ['question' => $q, 'reponses' => ['a', 'b', 'c'], 'correcte' => $correcte];
        $schema = ['type' => 'object', 'properties' => [
            'themes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
                'id' => ['type' => 'string'],
                'questions' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'question' => ['type' => 'string'],
                    'reponses' => ['type' => 'array'],
                    'correcte' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => false, 'essais' => 1]]],
                ]]],
            ]]],
        ]];
        if ($enchainement) {
            $schema['x-navinum'] = ['partie' => ['enchainement' => true]];
        }
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $quiz = (new Interactif())->setLibelle('Quiz à manches '.$this->s.($enchainement ? '' : ' simple'))
            ->setVariable((string) json_encode($schema))
            ->setConfiguration(['themes' => [
                ['id' => 'manche-1', 'questions' => [$question('M1 Q1', 0), $question('M1 Q2', 1)]],
                ['id' => 'manche-2', 'questions' => [$question('M2 Q1', 2), $question('M2 Q2', 0)]],
            ]])
            ->setGamification(['xp' => [['evenement' => 'manche.terminee', 'points' => 'score * 10']], 'medailles' => [], 'attribuables' => [], 'scoreSession' => ['manche.terminee']]);
        $em->persist($quiz);
        $em->flush();

        return $quiz;
    }

    private function post(string $url, array $data = [], string $joueur = 'Léa', ?Interactif $jeu = null): array
    {
        if ('/api/session/create' !== $url && str_starts_with($url, '/api/session/')) {
            $url .= '?interactif='.($jeu ?? $this->quiz)->getId()->toRfc4122();
        }
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    private function requete(string $methode, string $url, string $joueur, ?array $data = null): array
    {
        $url .= '?interactif='.$this->quiz->getId()->toRfc4122();
        null === $data ? $this->client->request($methode, $url, server: $this->enTetesJoueur($this->client, $joueur)) : $this->client->jsonRequest($methode, $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    /** Groupe Léa (leader) + Tom, première manche lancée. */
    private function partie(array $source = [], ?Interactif $jeu = null): string
    {
        $jeu ??= $this->quiz;
        $source = $source ?: ['interactif' => $jeu->getId()->toRfc4122()];
        $g = 'Manches '.$this->s.($jeu === $this->quiz ? '' : ' b');
        $this->post('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $g] + $source, 'Léa', $jeu);
        $this->post('/api/session/'.rawurlencode($g).'/join', ['playerName' => 'Tom'] + $source, 'Tom', $jeu);
        $depart = $this->post('/api/session/'.rawurlencode($g).'/start', ['variante' => 'manche-1', 'epreuve' => self::MANCHE_1], 'Léa', $jeu);
        $this->assertSame(200, $depart['status'], (string) json_encode($depart['body']));

        return rawurlencode($g);
    }

    /**
     * Tom puis Léa répondent aux deux questions de la manche (Tom juste à la première seulement, Léa juste partout :
     * sa dernière réponse termine la manche, course gagnée).
     */
    private function jouerManche(string $g, array $bonnes, ?Interactif $jeu = null): array
    {
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => $bonnes[0]], 'Tom', $jeu);
        $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => -1], 'Tom', $jeu);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => $bonnes[0]], 'Léa', $jeu);

        return $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => $bonnes[1]], 'Léa', $jeu);
    }

    public function testSansDeclarationLaFinDeLEpreuveTermineLaPartie(): void
    {
        $simple = $this->quizAManches(false);
        $g = $this->partie([], $simple);
        $fin = $this->jouerManche($g, [0, 1], $simple);
        $this->assertSame('finished', $fin['body']['session']['status'] ?? null, (string) json_encode($fin));
        $this->assertFalse($fin['body']['session']['enchainement']);
        $this->assertArrayNotHasKey('rang', $fin['body']['session']['epreuve'], 'état publié inchangé');

        foreach (['epreuve' => ['epreuve' => self::MANCHE_2], 'terminer' => []] as $action => $corps) {
            $r = $this->post("/api/session/$g/$action", $corps, 'Léa', $simple);
            $this->assertSame([409, 'ENCHAINEMENT_NON_DECLARE'], [$r['status'], $r['body']['code']], $action);
        }
    }

    public function testLaFinDUneMancheGardeLaPartieEtLeLeaderLanceLaSuivante(): void
    {
        $g = $this->partie();
        $etat = $this->requete('PUT', "/api/session/$g/etat", 'Tom', ['etat' => ['carte' => 'marche'], 'version' => 0]);
        $this->assertSame(200, $etat['status']);
        $session = $this->requete('GET', "/api/session/$g", 'Tom')['body']['session'];
        $this->assertTrue($session['enchainement'], 'connu des joueurs');
        $this->assertSame(1, $session['epreuve']['rang']);

        $fin = $this->jouerManche($g, [0, 1])['body']['session'];
        $this->assertSame('playing', $fin['status'], 'la partie continue');
        $this->assertNotNull($fin['epreuve']['fin'], 'la manche est figée');
        $this->assertSame('Léa', $fin['epreuve']['gagnant']);
        $this->assertSame(['Léa' => 2, 'Tom' => 1], array_column($fin['players'], 'score', 'name'));
        // Plus aucune réponse acceptée dans la manche finie, mais le groupe vit : signaux et état partagé
        $tard = $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 0], 'Tom');
        $this->assertSame([409, 'PARTIE_TERMINEE'], [$tard['status'], $tard['body']['code']]);
        $this->assertSame(202, $this->post("/api/session/$g/signal", ['type' => 'position', 'donnees' => ['x' => 1]], 'Tom')['status']);
        $this->assertSame(200, $this->requete('PUT', "/api/session/$g/etat", 'Léa', ['etat' => ['carte' => 'port'], 'version' => 1])['status']);

        // Seul le leader lance la suivante
        $tom = $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2], 'Tom');
        $this->assertSame([403, 'NON_LEADER'], [$tom['status'], $tom['body']['code']]);
        $this->publications = [];
        $suite = $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2, 'variante' => 'manche-2']);
        $this->assertSame(200, $suite['status'], (string) json_encode($suite['body']));
        $s = $suite['body']['session'];
        $this->assertSame(['playing', 2, self::MANCHE_2, 'manche-2'], [$s['status'], $s['epreuve']['rang'], $s['epreuve']['cle'], $s['variante']]);
        $this->assertNull($s['epreuve']['fin']);
        $this->assertSame(['Léa', 'Tom'], array_column($s['players'], 'name'), 'mêmes joueurs');
        foreach ($s['players'] as $joueur) {
            $this->assertSame([0, 0, 0, []], [$joueur['score'], $joueur['erreurs'], $joueur['indices'], $joueur['resolus']], 'compteurs remis à zéro');
        }
        $this->assertSame([['rang' => 1, 'cle' => self::MANCHE_1, 'resultat' => 'termine', 'gagnant' => 'Léa', 'scores' => ['Léa' => 2, 'Tom' => 1]]],
            array_map(static fn (array $e): array => array_diff_key($e, ['fin' => 1]), $s['epreuves']), 'historique court');
        $this->assertCount(1, $this->publications, 'nouvel état publié au groupe');
        $this->assertSame('partie.etat', json_decode($this->publications[0]->getData(), true)['type']);
        $this->assertSame(['etat' => ['carte' => 'port'], 'version' => 2], $this->requete('GET', "/api/session/$g/etat", 'Tom')['body'], 'état partagé gardé');

        // La manche 2 se joue avec SES réponses ; une réponse de la manche 1 n'y vaut rien
        $this->assertFalse($this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 0])['body']['juste']);
        $this->assertTrue($this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2], 'Tom')['body']['juste']);
    }

    public function testRefusEpreuveEnCoursPointeurInvalideEtFinDeLaPartieParLeLeader(): void
    {
        $g = $this->partie();
        $enCours = $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2]);
        $this->assertSame([409, 'EPREUVE_EN_COURS'], [$enCours['status'], $enCours['body']['code']]);
        $this->jouerManche($g, [0, 1]);
        foreach (['/themes/9/questions', '/themes/0', '', 42] as $cle) {
            $r = $this->post("/api/session/$g/epreuve", ['epreuve' => $cle]);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']], (string) json_encode($cle));
        }
        $this->assertSame(403, $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2], 'Intrus')['status']);
        $this->assertSame(1, $this->requete('GET', "/api/session/$g", 'Léa')['body']['session']['epreuve']['rang'], 'rien n\'a changé');

        // Fin de la partie : le leader seulement ; la manche en cours est terminée par le serveur
        $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2]);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2], 'Tom');
        $tom = $this->post("/api/session/$g/terminer", [], 'Tom');
        $this->assertSame([403, 'NON_LEADER'], [$tom['status'], $tom['body']['code']]);
        $fin = $this->post("/api/session/$g/terminer");
        $this->assertSame(200, $fin['status']);
        $this->assertSame(['finished', 2, 'Tom'], [$fin['body']['session']['status'], $fin['body']['session']['epreuve']['rang'], $fin['body']['session']['epreuve']['gagnant']]);
        $this->assertNotNull($fin['body']['session']['epreuve']['fin']);
        $apres = $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_1]);
        $this->assertSame([409, 'PARTIE_TERMINEE'], [$apres['status'], $apres['body']['code']]);
    }

    /** États numérotés (#624) : réponse, épreuve suivante, fin et publications portent le numéro de l'état enregistré. */
    public function testLesReponsesPortentLeNumeroDeLEtatPublie(): void
    {
        $base = '/api/session/'.$this->partie();
        $numeros = [];
        $controler = function (array $reponse, string $action) use (&$numeros): void {
            $this->assertSame(200, $reponse['status'], $action);
            $publie = json_decode(end($this->publications)->getData(), true)['donnees']['session']['revision'];
            $this->assertSame($publie, $reponse['body']['session']['revision'], $action);
            $this->assertGreaterThan(end($numeros) ?: 0, $publie, $action);
            $numeros[] = $publie;
        };
        foreach (['Léa', 'Tom'] as $joueur) {
            foreach ([0, 1] as $element) {
                $controler($this->post("$base/verifier", ['element' => $element, 'reponse' => 0], $joueur), "réponse $element de $joueur");
            }
        }
        $controler($this->post("$base/epreuve", ['epreuve' => self::MANCHE_2]), 'épreuve suivante');
        $controler($this->post("$base/terminer"), 'fin de la partie');
    }

    public function testLeLobbyNeLancePasDEpreuveSuivante(): void
    {
        $g = 'Lobby '.$this->s;
        $this->post('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $g, 'interactif' => $this->quiz->getId()->toRfc4122()]);
        $r = $this->post('/api/session/'.rawurlencode($g).'/epreuve', ['epreuve' => self::MANCHE_1]);
        $this->assertSame([409, 'PARTIE_TERMINEE'], [$r['status'], $r['body']['code']], 'on démarre une partie par start');
    }

    public function testChaqueMancheDonneSonScoreSansMelanger(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $token = new LaunchToken($this->quiz);
        $em->persist($token);
        $em->flush();
        $this->post('/api/launch/'.$token->getToken().'/visiteur');
        $g = $this->partie(['launchToken' => $token->getToken()]);
        $evenement = fn () => $this->post('/api/launch/'.$token->getToken().'/events', ['type' => 'manche.terminee', 'payload' => ['score' => 99, 'groupe' => rawurldecode($g)]]);

        $this->jouerManche($g, [0, 1]);
        $this->assertSame(20, $evenement()['body']['gamification']['xp'][0]['points'], 'manche 1 : 2 bonnes réponses');

        $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2]);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2]);
        $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 1]);
        $this->assertTrue($evenement()['body']['enAttente'], 'Tom joue encore : jugé à la fin de la manche (#609)');
        foreach ([0, 1] as $rang) {
            $this->post("/api/session/$g/verifier", ['element' => $rang, 'reponse' => null], 'Tom');
        }
        $this->assertSame(10, $evenement()['body']['gamification']['xp'][0]['points'], 'manche 2 : 1 seule, sans les points de la 1');
    }

    /**
     * #563 : le même résultat (même joueur, même partie, même manche) envoyé deux fois compte une fois : XP, journal,
     * fil en direct de l'admin et webhook ; le second envoi reçoit la réponse du premier. Même depuis un autre lancement
     * du même joueur, même sans nommer la manche, même après le lancement de la suivante.
     */
    public function testUnResultatEnvoyeDeuxFoisNeCompteQuUneFois(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->quiz->setGamification(['xp' => [['evenement' => 'manche.completed', 'points' => 'score * 10']], 'medailles' => [], 'attribuables' => [], 'scoreSession' => ['manche.completed']]);
        $em->createQuery('DELETE FROM '.Webhook::class)->execute();
        $em->persist(new Webhook('test', 'http://webhook.test/x', ['partie.terminee'], 'whsec_test'));
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->s);
        $em->persist($parcours);
        $em->persist($placement = new ParcoursInteractif($parcours, $this->quiz));
        $em->persist($token = new LaunchToken($this->quiz, $placement));
        $em->persist($autre = new LaunchToken($this->quiz, $placement));
        $em->flush();
        foreach ([$token, $autre] as $lancement) {
            $this->post('/api/launch/'.$lancement->getToken().'/visiteur');
            $this->assertResponseIsSuccessful();
        }
        $g = $this->partie(['launchToken' => $token->getToken()]);
        $envoi = fn (?int $rang = 1, ?LaunchToken $lancement = null) => $this->post('/api/launch/'.($lancement ?? $token)->getToken().'/events', ['type' => 'manche.completed', 'payload' => ['groupe' => rawurldecode($g)] + (null === $rang ? [] : ['epreuveRang' => $rang])]);
        $publies = fn (): array => array_values(array_filter(array_map(static fn (Update $u): string => json_decode($u->getData(), true)['type'], $this->publications), static fn (string $t): bool => 'interactif.evenement' === $t));
        $webhooks = fn (): int => $em->getRepository(WebhookEnvoi::class)->count(['evenement' => 'partie.terminee']);

        // Manche pas finie : chaque envoi est un événement ordinaire, rien n'est retenu
        $this->assertArrayNotHasKey('resultat', $envoi()['body']);
        $this->jouerManche($g, [0, 1]);
        $this->publications = [];
        $avant = $webhooks();

        $premier = $envoi();
        $this->assertSame([202, 20], [$premier['status'], $premier['body']['gamification']['xp'][0]['points']], (string) json_encode($premier));
        $this->assertNotEmpty($premier['body']['resultat']);
        $this->assertSame($premier, $envoi(), 'même réponse');
        $this->assertSame($premier, $envoi(null), 'manche en cours ou juste terminée, non nommée');
        $this->assertSame($premier, $envoi(1, $autre), 'autre lancement du même joueur');
        $etat = $this->requete('GET', "/api/session/$g", 'Tom')['body']['session'];
        $this->assertArrayNotHasKey('recus', $etat['epreuve'], 'interne au serveur');

        $this->assertSame(200, $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2])['status']);
        $this->assertSame($premier, $envoi(), 'renvoyé après le lancement de la manche 2');
        $this->assertCount(1, $publies(), 'un seul événement publié');
        $this->assertSame($avant + 1, $webhooks(), 'un seul webhook');

        // La manche 2 est un autre résultat
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2]);
        $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 1]);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 0], 'Tom');
        $this->post("/api/session/$g/verifier", ['element' => 1, 'reponse' => 1], 'Tom');
        $second = $envoi(2);
        $this->assertSame([10, 30], [$second['body']['gamification']['xp'][0]['points'], $second['body']['gamification']['totalXp']], (string) json_encode($second));
        $this->assertNotSame($premier['body']['resultat'], $second['body']['resultat']);
        $this->assertCount(2, $publies());

        $em->clear();
        $visiteur = $em->find(LaunchToken::class, $token->getId())->getVisiteur();
        $points = array_map(static fn (Xp $xp): int => $xp->getScore(), $em->getRepository(Xp::class)->findBy(['visiteur' => $visiteur]));
        sort($points);
        $this->assertSame([10, 20], $points, 'une ligne d\'XP par manche');
        $journal = $em->find(LogVisite::class, $premier['body']['logVisite']);
        $this->assertCount(3, json_decode((string) $journal->getResultats(), true), 'envoi trop tôt, manche 1, manche 2');
    }

    /**
     * #563 : deux envois simultanés. Un résultat se traite sous le verrou de la partie : tant qu'un autre traitement le
     * tient (seconde connexion), l'envoi attend et ne compte rien ; le verrou rendu, il est compté.
     */
    public function testUnResultatAttendLeVerrouDeLaPartie(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($token = new LaunchToken($this->quiz));
        $em->flush();
        $this->post('/api/launch/'.$token->getToken().'/visiteur');
        $g = $this->partie(['launchToken' => $token->getToken()]);
        $this->jouerManche($g, [0, 1]);
        $envoi = fn () => $this->post('/api/launch/'.$token->getToken().'/events', ['type' => 'manche.terminee', 'payload' => ['groupe' => rawurldecode($g), 'epreuveRang' => 1]]);

        $connexion = $em->getConnection();
        $autre = DriverManager::getConnection($connexion->getParams());
        $cle = 'partie:'.Parties::cle(Parties::id(rawurldecode($g), $this->quiz->getId()->toRfc4122()));
        $connexion->executeStatement("SET lock_timeout = '200ms'");
        try {
            $autre->executeStatement('SELECT pg_advisory_lock(hashtextextended(?, 0))', [$cle]);
            $this->assertSame(500, $envoi()['status'], 'verrou tenu : rien n\'est compté à côté');
        } finally {
            $autre->close();
            $connexion->executeStatement('SET lock_timeout = 0');
        }
        $this->assertSame([20, 20], [($r = $envoi()['body']['gamification'])['xp'][0]['points'], $r['totalXp']]);
        $this->assertSame(20, $envoi()['body']['gamification']['totalXp']);
    }

    public function testRepriseApresRechargementPendantLaDeuxiemeManche(): void
    {
        $g = $this->partie();
        $this->jouerManche($g, [0, 1]);
        $this->post("/api/session/$g/epreuve", ['epreuve' => self::MANCHE_2]);
        $this->post("/api/session/$g/verifier", ['element' => 0, 'reponse' => 2], 'Tom');

        $this->assertSame(200, $this->post("/api/session/$g/leave", ['revenir' => true], 'Tom')['status']);
        $retour = $this->post("/api/session/$g/join", ['playerName' => 'Tom', 'reprendre' => true], 'Tom');
        $this->assertSame(200, $retour['status']);
        $s = $retour['body']['session'];
        $this->assertSame(['playing', 2, self::MANCHE_2], [$s['status'], $s['epreuve']['rang'], $s['epreuve']['cle']]);
        $this->assertSame(['Léa' => 0, 'Tom' => 1], array_column($s['players'], 'score', 'name'), 'score de la manche en cours');
        $this->assertCount(1, $s['epreuves']);
    }

    /** WorldTrip (vrai schéma, vraie mission du jeu de données) : le groupe enchaîne deux missions sans se quitter. */
    public function testWorldTripDeuxMissionsALaSuite(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $manifeste = json_decode((string) file_get_contents("$racine/public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a/navinum.json"), true);
        $schema = $manifeste['configSchema'];
        $this->assertSame(['enchainement' => true], $schema['x-navinum']['partie'], 'déclarée par le manifeste du voyage (#406)');
        $voyage = Yaml::parseFile("$racine/data/jeux/voyages-test/jeu.yaml")['parcours']['marche-mediterraneen']['interactifs'][0]['config'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->quiz = (new Interactif())->setLibelle('WorldTrip '.$this->s)->setVariable((string) json_encode($schema))->setConfiguration($voyage);
        $em->persist($this->quiz);
        $em->flush();

        $g = 'Voyage '.$this->s;
        $source = ['interactif' => $this->quiz->getId()->toRfc4122()];
        $this->post('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $g] + $source);
        $this->post('/api/session/'.rawurlencode($g).'/join', ['playerName' => 'Tom'] + $source, 'Tom');
        $g = rawurlencode($g);
        $mission = '/destinations/0/missions/0/etapes';
        $this->assertSame(200, $this->post("/api/session/$g/start", ['variante' => 'etal-de-rosa', 'epreuve' => $mission])['status']);
        // Épreuve partagée (#406) : Tom règle deux étapes pour l'équipe, Léa la dernière, qui termine la mission
        $this->post("/api/session/$g/verifier", ['reponse' => '2', 'element' => 0], 'Tom');
        $this->post("/api/session/$g/verifier", ['reponse' => '3', 'element' => 1], 'Tom');
        $fin = $this->post("/api/session/$g/verifier", ['reponse' => 'marche/pres-fontaine', 'element' => 2]);
        $this->assertSame('playing', $fin['body']['session']['status'], 'mission finie, voyage en cours');
        $this->assertNotNull($fin['body']['session']['epreuve']['fin']);

        $suite = $this->post("/api/session/$g/epreuve", ['epreuve' => $mission, 'variante' => 'etal-de-rosa']);
        $this->assertSame(200, $suite['status']);
        $this->assertSame([2, ['Léa', 'Tom']], [$suite['body']['session']['epreuve']['rang'], array_column($suite['body']['session']['players'], 'name')]);
        $this->assertSame(['Léa' => 1, 'Tom' => 2], $suite['body']['session']['epreuves'][0]['scores'], 'chacun ses étapes réglées');
        $this->assertTrue($this->post("/api/session/$g/verifier", ['reponse' => '2', 'element' => 0], 'Tom')['body']['juste'], 'l\'étape se rejoue');
    }
}
