<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Service\ConfigSchema;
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
 * Bot qui joue avec un joueur seul (#332, `x-navinum.bot`) : ajouté au départ d'une partie d'un seul joueur, piloté
 * par son appareil seulement, jamais crédité. Scénario : un jeu de dévoilement à plusieurs mineurs dont le bot
 * « Pinceau » ou « Vernis » creuse avec le visiteur.
 */
class PartieBotTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;

    /** @var list<Update> */
    private array $publiees = [];

    private const BOT = ['mode' => 'navigateur', 'noms' => ['Pinceau', 'Vernis'], 'niveaux' => ['facile', 'moyen', 'difficile'], 'defaut' => 'facile'];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-05 22:00:00 UTC');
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

    /** Jeu de mineurs : niveau du bot réglé par placement (`niveauBot`), bot déclaré ou non. */
    private function interactif(?array $bot, array $gamification = []): Interactif
    {
        $schema = ['type' => 'object', 'properties' => [
            'niveauBot' => ['type' => 'string', 'title' => 'Niveau du bot', 'enum' => ['facile', 'moyen', 'difficile'], 'default' => 'moyen'],
        ]];
        if (null !== $bot) {
            $schema['x-navinum'] = ['bot' => $bot];
        }
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = (new Interactif())->setLibelle('Mineurs '.$this->s)->setVariable((string) json_encode($schema))->setGamification($gamification);
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    /** Groupe (Alice hôte, puis les autres) démarré par Alice ; renvoie [chemin, suffixe, état au départ]. */
    private function partie(Interactif $jeu, array $autres = [], array $source = []): array
    {
        $nom = 'Galerie '.$this->s;
        $source = $source ?: ['interactif' => $jeu->getId()->toRfc4122()];
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom] + $source);
        $chemin = '/api/session/'.rawurlencode($nom);
        $suffixe = isset($source['interactif']) ? '?interactif='.$source['interactif'] : '';
        foreach ($autres as $joueur) {
            $this->post("$chemin/join$suffixe", $joueur, ['playerName' => $joueur] + $source);
        }
        $session = $this->post("$chemin/start$suffixe", 'Alice', $source)['session'];

        return [$chemin, $suffixe, $session];
    }

    private function visiteurDe(string $joueur): string
    {
        return (string) static::getContainer()->get(VisiteurToken::class)->resolve($this->jetonJoueur($this->client, $joueur))?->getId()?->toRfc4122();
    }

    private function post(string $url, ?string $joueur, array $data): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    public function testUnJoueurSeulJoueAvecUnBotPiloteParSonAppareil(): void
    {
        [, , $session] = $this->partie($this->interactif(self::BOT));
        $this->assertResponseIsSuccessful();

        $this->assertCount(1, $session['players'], 'le bot n\'est pas un joueur humain (présence, hôte, places)');
        $this->assertCount(1, $session['bots']);
        $bot = $session['bots'][0];
        $this->assertContains($bot['name'], ['Pinceau', 'Vernis']);
        $this->assertSame(['id' => 'bot-1', 'name' => $bot['name'], 'bot' => true, 'niveau' => 'moyen', 'score' => 0, 'pilotePar' => 'Alice'], $bot, 'niveau du placement (défaut du champ niveauBot)');
        $this->assertStringNotContainsString($this->visiteurDe('Alice'), (string) $this->client->getResponse()->getContent(), 'jamais le visiteur qui pilote');

        // L'état relu et publié au groupe le garde
        $this->client->request('GET', '/api/session/'.rawurlencode('Galerie '.$this->s).'?interactif='.$session['source']['interactif'], [], [], $this->enTetesJoueur($this->client, 'Alice'));
        $relu = json_decode((string) $this->client->getResponse()->getContent(), true)['session'];
        $this->assertSame($session['bots'], $relu['bots']);
        $this->assertStringNotContainsString('pilote"', end($this->publiees)->getData());
    }

    public function testLeNomDuBotEviteCeluiDuJoueur(): void
    {
        $nom = 'Galerie '.$this->s;
        $jeu = $this->interactif(['noms' => ['Pinceau', 'vernis']] + self::BOT);
        $source = ['interactif' => $jeu->getId()->toRfc4122()];
        $this->post('/api/session/create', 'Vernis', ['playerName' => 'Vernis', 'sessionId' => $nom] + $source);
        $r = $this->post('/api/session/'.rawurlencode($nom).'/start?interactif='.$source['interactif'], 'Vernis', $source);
        $this->assertArrayHasKey('session', $r, json_encode($r));
        $session = $r['session'];

        $this->assertSame('Pinceau', $session['bots'][0]['name'], 'libellé du joueur jamais repris (casse ignorée)');
    }

    public function testDeuxJoueursAuDepartPasDeBot(): void
    {
        [, , $session] = $this->partie($this->interactif(self::BOT), ['Bob']);

        $this->assertCount(2, $session['players']);
        $this->assertArrayNotHasKey('bots', $session);
    }

    public function testSansDeclarationPasDeBot(): void
    {
        [, , $session] = $this->partie($this->interactif(null));

        $this->assertArrayNotHasKey('bots', $session);
    }

    public function testSeulLAppareilQuiPiloteLeBotMarqueEnSonNom(): void
    {
        [$chemin, $suffixe, $session] = $this->partie($this->interactif(self::BOT));
        $nomBot = $session['bots'][0]['name'];

        $r = $this->post("$chemin/score$suffixe", 'Alice', ['score' => 1, 'bot' => 'bot-1']);
        $this->assertResponseIsSuccessful();
        $this->assertSame(1, $r['session']['bots'][0]['score']);
        $this->assertSame(0, $r['session']['players'][0]['score'], 'le score d\'Alice ne bouge pas');

        // +1 au plus par appel, comme un joueur
        $this->assertSame('SCORE_REFUSE', $this->post("$chemin/score$suffixe", 'Alice', ['score' => 3, 'bot' => 'bot-1'])['code']);

        // Un autre appareil (pas joueur) ou un bot inconnu : refusé
        $this->assertSame('NON_AUTORISE', $this->post("$chemin/score$suffixe", 'Intrus', ['score' => 2, 'bot' => 'bot-1'])['code']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_AUTORISE', $this->post("$chemin/score$suffixe", 'Alice', ['score' => 2, 'bot' => 'bot-2'])['code']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_AUTORISE', $this->post("$chemin/score$suffixe", 'Alice', ['score' => 2, 'bot' => ['bot-1']])['code']);

        // Signal au nom du bot : publié avec son libellé ; débit compté à part de celui d'Alice
        $this->post("$chemin/signal$suffixe", 'Alice', ['type' => 'position', 'donnees' => ['x' => 1]]);
        $this->assertResponseStatusCodeSame(202);
        $this->post("$chemin/signal$suffixe", 'Alice', ['type' => 'position', 'donnees' => ['x' => 2], 'bot' => 'bot-1']);
        $this->assertResponseStatusCodeSame(202);
        $signal = json_decode(end($this->publiees)->getData(), true);
        $this->assertSame(['joueur' => $nomBot, 'type' => 'position', 'donnees' => ['x' => 2], 'bot' => 'bot-1'], $signal['donnees']);

        $this->assertSame('NON_AUTORISE', $this->post("$chemin/signal$suffixe", 'Intrus', ['type' => 'position', 'bot' => 'bot-1'])['code']);
        $this->assertSame('NON_AUTORISE', $this->post("$chemin/signal$suffixe", 'Alice', ['type' => 'position', 'bot' => 'bot-9'])['code']);
        $this->assertResponseStatusCodeSame(403);
    }

    /** Un joueur rejoint avant le départ : pas de bot ; s'il part avant le départ, le bot revient. */
    public function testLeBotDependDesJoueursPresentsAuDepart(): void
    {
        $jeu = $this->interactif(self::BOT);
        $nom = 'Galerie '.$this->s;
        $source = ['interactif' => $jeu->getId()->toRfc4122()];
        $chemin = '/api/session/'.rawurlencode($nom);
        $suffixe = '?interactif='.$source['interactif'];
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom] + $source);
        $this->post("$chemin/join$suffixe", 'Bob', ['playerName' => 'Bob'] + $source);
        $this->post("$chemin/leave$suffixe", 'Bob', $source);
        $session = $this->post("$chemin/start$suffixe", 'Alice', $source)['session'];

        $this->assertSame(['Alice'], array_column($session['players'], 'name'));
        $this->assertSame('Alice', $session['bots'][0]['pilotePar']);
    }

    /** Le bot n'a pas de visiteur : ni XP ni médaille pour lui, et il ne compte pas parmi les joueurs. */
    public function testLeBotNEstJamaisCredite(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist((new Medaille())->setLibelle('En équipe '.$this->s)->setIsUnique(false));
        $jeu = $this->interactif(self::BOT, [
            'xp' => [['evenement' => 'mine.terminee', 'points' => 'score * 10']],
            'medailles' => [['medaille' => 'En équipe '.$this->s, 'evenement' => 'mine.terminee', 'si' => 'joueurs >= 2']],
            'attribuables' => [],
            'scoreSession' => ['mine.terminee'],
        ]);
        $token = new LaunchToken($jeu);
        $em->persist($token);
        $em->flush();
        $l = ['launchToken' => $token->getToken()];
        $this->client->jsonRequest('POST', "/api/launch/{$token->getToken()}/visiteur", [], $this->enTetesJoueur($this->client, 'Alice'));

        [$chemin, , $session] = $this->partie($jeu, [], $l);
        $nomBot = $session['bots'][0]['name'];
        $this->post("$chemin/score", 'Alice', ['score' => 1] + $l);
        for ($i = 1; $i <= 3; ++$i) {
            $this->post("$chemin/score", 'Alice', ['score' => $i, 'bot' => 'bot-1'] + $l);
        }

        // Le navigateur annonce le score du bot sous son nom : seul celui du visiteur crédité (Alice) compte
        $gains = $this->post("/api/launch/{$token->getToken()}/events", 'Alice', ['type' => 'mine.terminee', 'payload' => [
            'score' => 3, 'groupe' => 'Galerie '.$this->s, 'joueur' => $nomBot, 'joueurs' => 2,
        ]])['gamification'];
        $this->assertSame(10, $gains['xp'][0]['points'], 'score d\'Alice (1), jamais celui du bot (3)');
        $this->assertSame([], $gains['medailles'], 'le bot ne compte pas parmi les joueurs (joueurs = 1)');
    }

    /** Déclaration refusée à l'import et dans l'admin : mode serveur pas encore disponible, listes et niveau par défaut. */
    public function testDeclarationDuBotValidee(): void
    {
        $schema = fn (array $bot, array $proprietes = []): array => ['type' => 'object', 'properties' => $proprietes, 'x-navinum' => ['bot' => $bot]];

        $this->assertSame([], ConfigSchema::erreursDuSchema($schema(self::BOT)));
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema(['mode' => 'navigateur', 'noms' => ['Fusain'], 'niveaux' => ['seul']])));

        $serveur = ConfigSchema::erreursDuSchema($schema(['mode' => 'serveur'] + self::BOT));
        $this->assertCount(1, $serveur);
        $this->assertStringContainsString('« serveur »', $serveur[0]);
        $this->assertStringContainsString('pas encore disponible', $serveur[0]);

        $this->assertCount(1, ConfigSchema::erreursDuSchema($schema(['noms' => ['A'], 'niveaux' => ['x']])), 'mode obligatoire');
        $this->assertCount(1, ConfigSchema::erreursDuSchema($schema(['mode' => 'navigateur', 'noms' => [], 'niveaux' => ['x']])));
        $this->assertCount(1, ConfigSchema::erreursDuSchema($schema(['mode' => 'navigateur', 'noms' => ['A', 'a'], 'niveaux' => ['x']])), 'libellés distincts');
        $this->assertCount(1, ConfigSchema::erreursDuSchema($schema(['mode' => 'navigateur', 'noms' => ['A'], 'niveaux' => ['x'], 'defaut' => 'y'])));
        $this->assertCount(1, ConfigSchema::erreursDuSchema($schema(self::BOT, ['niveauBot' => ['type' => 'string', 'enum' => ['facile', 'expert']]])), 'champ du placement : niveaux déclarés');
        $this->assertCount(1, ConfigSchema::erreursDuSchema(['type' => 'object', 'x-navinum' => ['bot' => ['navigateur']]]));
    }
}
