<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * Épreuve partagée, scénario d'un jeu de différences (#100, #98) : secrets jamais envoyés au navigateur, vérification par le serveur,
 * modes course et coopératif, échéance absolue, indices, score contrôlé pour la gamification.
 */
class PartieTrouvaillesTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;
    private Interactif $jeu;

    /** Trois zones secrètes dans une image de 1000 × 600. */
    private const ZONES = [
        ['x' => 100, 'y' => 100, 'r' => 30, 'libelle' => 'Globe', 'anecdote' => 'Les globes…'],
        ['x' => 500, 'y' => 300, 'r' => 40, 'libelle' => 'Pendule', 'anecdote' => 'Huygens…'],
        ['x' => 900, 'y' => 500, 'r' => 25, 'libelle' => 'Chouette', 'anecdote' => 'Athéna…'],
    ];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-11-28 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        $this->s = bin2hex(random_bytes(3));
        $em = $this->client->getContainer()->get(EntityManagerInterface::class);
        $em->persist((new Medaille())->setLibelle('Lynx '.$this->s)->setIsUnique(false));
        $this->jeu = (new Interactif())->setLibelle('Différences '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'mode' => ['type' => 'string', 'enum' => ['course', 'cooperatif'], 'default' => 'course'],
                'duree' => ['type' => 'integer', 'default' => 60],
                'medailles' => ['type' => 'object', 'properties' => ['lynxMin' => ['type' => 'integer', 'default' => 2]]],
                'scenes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
                    'id' => ['type' => 'string'],
                    'titre' => ['type' => 'string'],
                    'differences' => ['type' => 'array', 'x-navinum' => [
                        'secret' => true, 'verification' => ['type' => 'zone', 'tolerance' => 5], 'revele' => ['x', 'y', 'r', 'libelle', 'anecdote'],
                    ]],
                ]]],
            ]]))
            ->setConfiguration(['scenes' => [['id' => 'cabinet', 'titre' => 'Cabinet', 'differences' => self::ZONES]]])
            ->setGamification([
                'xp' => [['evenement' => 'differences.completed', 'points' => 'max(0, score * 10 - erreurs * 2 - indices * 5)']],
                'medailles' => [['medaille' => 'Lynx '.$this->s, 'evenement' => 'differences.completed', 'si' => 'termine and erreurs == 0 and score >= lynxMin']],
                'attribuables' => [],
                'scoreSession' => ['differences.completed'],
            ]);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function post(string $url, array $data = [], array $serveur = []): array
    {
        if (str_starts_with($url, '/api/session/') && '/api/session/create' !== $url) {
            $url .= '?interactif='.$this->jeu->getId()->toRfc4122(); // partie = interactif + groupe (#146), comme la librairie
        }
        $this->client->jsonRequest('POST', $url, $data, $serveur + $this->enTetesJoueur($this->client, $data['playerName'] ?? 'Alice'));

        return json_decode($this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Partie en lobby (Alice leader, Bob), configuration de l'interactif (mode autonome). */
    private function lobby(?string $jeton = null): string
    {
        $groupe = 'Salle '.$this->s;
        $source = null === $jeton ? ['interactif' => $this->jeu->getId()->toRfc4122()] : ['launchToken' => $jeton];
        $this->post('/api/session/create', ['playerName' => 'Alice', 'sessionId' => $groupe] + $source);
        $this->post('/api/session/'.rawurlencode($groupe).'/join', ['playerName' => 'Bob']);

        return rawurlencode($groupe);
    }

    private function demarrer(string $g): array
    {
        return $this->post("/api/session/$g/start", ['playerName' => 'Alice', 'variante' => 'cabinet', 'epreuve' => '/scenes/0/differences']);
    }

    public function testLesSecretsNeSontJamaisEnvoyesAuNavigateur(): void
    {
        $this->client->request('GET', '/api/interactifs/'.$this->jeu->getId().'/configuration');
        $config = json_decode($this->client->getResponse()->getContent(), true)['config'];
        $this->assertSame([['id' => 'cabinet', 'titre' => 'Cabinet']], $config['scenes'], 'positions retirées, le reste conservé');

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $token = new LaunchToken($this->jeu);
        $em->persist($token);
        $em->flush();
        $this->client->request('GET', '/api/launch/'.$token->getToken());
        $this->assertResponseIsSuccessful();
        $this->assertStringNotContainsString('Huygens', $this->client->getResponse()->getContent());
        $this->assertSame([['id' => 'cabinet', 'titre' => 'Cabinet']], json_decode($this->client->getResponse()->getContent(), true)['config']['scenes']);

        // La partie publique ne contient ni le jeton de lancement ni les secrets
        $g = $this->lobby($token->getToken());
        $this->demarrer($g);
        $this->client->request('GET', "/api/session/$g?interactif=".$this->jeu->getId()->toRfc4122(), server: $this->enTetesJoueur($this->client, 'Alice'));
        $public = $this->client->getResponse()->getContent();
        $this->assertStringNotContainsString($token->getToken(), $public);
        $this->assertStringNotContainsString('Huygens', $public, 'rien n\'est révélé avant d\'être trouvé');
    }

    public function testCourseLePremierQuiTrouveMarqueLeMeilleurGagne(): void
    {
        $g = $this->lobby();
        $depart = $this->demarrer($g);
        $this->assertSame(['cle' => '/scenes/0/differences', 'total' => 3, 'mode' => 'course', 'partage' => true, 'essais' => null, 'echeance' => 1795860060000, 'resolus' => [], 'fin' => null, 'resultat' => null, 'gagnant' => null], $depart['session']['epreuve']);
        $this->assertSame(1795860000000, $depart['session']['debut'], 'début absolu, horloge du serveur');

        $rate = $this->post("/api/session/$g/verifier", ['playerName' => 'Bob', 'reponse' => ['x' => 300, 'y' => 100]]);
        $this->assertFalse($rate['juste']);
        $this->assertNull($rate['revele']);

        $trouve = $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => ['x' => 532, 'y' => 312]]);
        $this->assertTrue($trouve['juste'], 'dans le rayon + tolérance');
        $this->assertFalse($trouve['deja']);
        $this->assertSame(1, $trouve['index']);
        $this->assertSame(['x' => 500, 'y' => 300, 'r' => 40, 'libelle' => 'Pendule', 'anecdote' => 'Huygens…'], $trouve['revele']);

        $deja = $this->post("/api/session/$g/verifier", ['playerName' => 'Bob', 'reponse' => ['x' => 505, 'y' => 300]]);
        $this->assertTrue($deja['deja'], 'déjà trouvée par Alice : rien pour Bob');

        $this->post("/api/session/$g/verifier", ['playerName' => 'Bob', 'reponse' => ['x' => 100, 'y' => 100]]);
        $fin = $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => ['x' => 900, 'y' => 500]]);
        $session = $fin['session'];
        $this->assertSame('finished', $session['status']);
        $this->assertSame('termine', $session['epreuve']['resultat']);
        $this->assertSame('Alice', $session['epreuve']['gagnant']);
        $this->assertSame([2, 1], array_column($session['players'], 'score'));
        $this->assertSame([0, 1], array_column($session['players'], 'erreurs'));
        $this->assertSame('Huygens…', $session['epreuve']['resolus']['1']['revele']['anecdote'], 'révélé à tout le groupe une fois trouvé');

        $apres = $this->post("/api/session/$g/verifier", ['playerName' => 'Bob', 'reponse' => ['x' => 1, 'y' => 1]]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('PARTIE_TERMINEE', $apres['code']);
    }

    public function testCooperatifPerduALEcheanceEtIndices(): void
    {
        $this->jeu->setConfiguration(['mode' => 'cooperatif', 'duree' => 30] + $this->jeu->getConfiguration());
        static::getContainer()->get(EntityManagerInterface::class)->flush();
        $g = $this->lobby();
        $this->assertSame('cooperatif', $this->demarrer($g)['session']['epreuve']['mode']);

        $indice = $this->post("/api/session/$g/indice", ['playerName' => 'Bob']);
        $this->assertSame(['x' => 100, 'y' => 100, 'r' => 90, 'index' => 0], $indice['indice'], 'zone élargie, premier non trouvé');
        $this->assertSame(1, $indice['session']['players'][1]['indices']);

        $this->post("/api/session/$g/fin");
        $this->assertNull($this->post("/api/session/$g/fin")['session']['epreuve']['fin'], 'avant l\'échéance : rien ne change');

        $this->horloge->sleep(31);
        $echu = $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => ['x' => 100, 'y' => 100]]);
        $this->assertSame('PARTIE_TERMINEE', $echu['code'], 'plus rien après l\'échéance');
        $this->client->request('GET', "/api/session/$g?interactif=".$this->jeu->getId()->toRfc4122(), server: $this->enTetesJoueur($this->client, 'Alice'));
        $jeu = json_decode($this->client->getResponse()->getContent(), true)['session']['epreuve'];
        $this->assertSame('perdu', $jeu['resultat']);
        $this->assertSame(1795860031000, $jeu['fin']);
    }

    public function testCooperatifGagneEnsemble(): void
    {
        $this->jeu->setConfiguration(['mode' => 'cooperatif'] + $this->jeu->getConfiguration());
        static::getContainer()->get(EntityManagerInterface::class)->flush();
        $g = $this->lobby();
        $this->demarrer($g);
        $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => ['x' => 100, 'y' => 100]]);
        $this->post("/api/session/$g/verifier", ['playerName' => 'Bob', 'reponse' => ['x' => 500, 'y' => 300]]);
        $jeu = $this->post("/api/session/$g/verifier", ['playerName' => 'Bob', 'reponse' => ['x' => 900, 'y' => 500]])['session']['epreuve'];
        $this->assertSame('gagne', $jeu['resultat']);
        $this->assertNull($jeu['gagnant']);
    }

    public function testControles(): void
    {
        $g = $this->lobby();
        $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => ['x' => 1, 'y' => 1]]);
        $this->assertSame('CONFLIT', json_decode($this->client->getResponse()->getContent(), true)['code'], 'partie pas démarrée');

        foreach (['/mode', '/scenes/0/titre', '/scenes/9/differences', 'scenes'] as $cle) {
            $r = $this->post("/api/session/$g/start", ['playerName' => 'Alice', 'variante' => 'x', 'epreuve' => $cle]);
            $this->assertSame('VALIDATION', $r['code'], "seul un secret vérifiable : $cle");
        }
        $this->demarrer($g);
        $this->assertSame('NON_AUTORISE', $this->post("/api/session/$g/verifier", ['playerName' => 'Intrus', 'reponse' => ['x' => 100, 'y' => 100]])['code']);
        $this->client->jsonRequest('POST', "/api/session/$g/indice", []);
        $this->assertSame('NON_IDENTIFIE', json_decode($this->client->getResponse()->getContent(), true)['code'], 'sans jeton visiteur');
        $r = $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => 'n\'importe quoi']);
        $this->assertFalse($r['juste'], 'réponse mal formée : simplement fausse');
    }

    public function testScoreEtMedaillesReprisDeLaPartie(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $token = new LaunchToken($this->jeu);
        $em->persist($token);
        $em->flush();
        $this->client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Alice']);
        $visiteur = json_decode($this->client->getResponse()->getContent(), true)['token'];
        $auth = ['HTTP_AUTHORIZATION' => 'Bearer '.$visiteur];
        $this->jetonsJoueurs['Alice'] = $visiteur; // la joueuse créditée est celle de la partie
        $this->post('/api/launch/'.$token->getToken().'/visiteur', [], $auth);

        $g = $this->lobby($token->getToken());
        $this->demarrer($g);
        $this->horloge->sleep(12);
        $this->post("/api/session/$g/indice", ['playerName' => 'Alice']);
        foreach ([[100, 100], [500, 300], [900, 500]] as [$x, $y]) {
            $this->post("/api/session/$g/verifier", ['playerName' => 'Alice', 'reponse' => ['x' => $x, 'y' => $y]]);
        }

        // Le navigateur prétend tout autre chose : le serveur reprend la partie
        $envoi = fn (): array => $this->post('/api/launch/'.$token->getToken().'/events', ['type' => 'differences.completed', 'payload' => [
            'score' => 99, 'erreurs' => 0, 'indices' => 0, 'victoire' => false, 'lynxMin' => 99, 'groupe' => rawurldecode($g), 'joueur' => 'Alice',
        ]], $auth);
        $gains = $envoi()['gamification'];
        $this->assertSame(25, $gains['xp'][0]['points'], '3 × 10 − 1 indice × 5');
        $this->assertSame(['Lynx '.$this->s], array_column($gains['medailles'], 'libelle'), 'seuil lynxMin pris dans la configuration, pas dans le navigateur');
        $this->assertSame($gains, $envoi()['gamification'], '#577 : même résultat, compté une fois (médaille non unique comprise)');
    }
}
