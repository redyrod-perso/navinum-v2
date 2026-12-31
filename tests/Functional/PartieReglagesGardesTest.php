<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Gamification\ResultatsEnAttente;
use App\Partie\Parties;
use App\Tests\Traits\JoueursTrait;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Une partie garde jusqu'à sa fin les réglages de son départ (#821) : ce qu'un organisateur enregistre ensuite ne change ni ses
 * réponses, ni ses gains, ni la page d'un joueur qui revient ; la partie suivante prend les nouveaux réglages.
 */
class PartieReglagesGardesTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private Interactif $jeu;
    private string $etape;
    private string $jeton;
    private string $groupe;
    /** @var list<string> données publiées */
    private array $publiees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $u): string {
            $this->publiees[] = $u->getData();

            return 'id';
        }));
        $this->groupe = 'Gardes '.bin2hex(random_bytes(4));
        $em = $this->em();
        $this->jeu = (new Interactif())->setLibelle($this->groupe)->setVariable((string) json_encode(self::schema(), \JSON_PRESERVE_ZERO_FRACTION))->setGamification([
            'xp' => [['evenement' => 'lieu.vu', 'points' => '10'], ['evenement' => 'jeu.termine', 'points' => 'score >= seuil ? 50 : 1']],
            'medailles' => [], 'attribuables' => [], 'scoreSession' => ['jeu.termine'],
        ]);
        $em->persist($this->jeu);
        $em->persist($parcours = (new Parcours())->setLibelle($this->groupe));
        $em->persist($etape = (new ParcoursInteractif($parcours, $this->jeu))->setConfig(self::reglages(['A', 'B'])));
        $em->flush();
        $this->etape = $etape->getId()->toRfc4122();
        $this->jeton = $this->lancer();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private static function schema(string $secret = 'code'): array
    {
        return ['type' => 'object',
            'x-navinum' => [
                'decouvertes' => ['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/enigmes/*/id']],
                'difficultes' => ['niveaux' => [['id' => 'doux', 'nom' => 'Doux'], ['id' => 'corse', 'nom' => 'Corsé']], 'defaut' => 'doux'],
            ],
            'properties' => [
                'modeBorne' => ['type' => 'boolean', 'default' => false],
                'vocal' => ['type' => 'boolean', 'default' => true],
                'titre' => ['type' => 'string', 'default' => ''],
                'vitesse' => ['type' => 'number', 'default' => 1.0],
                'medailles' => ['type' => 'object', 'properties' => ['seuil' => ['type' => 'integer', 'default' => 1]]],
                'enigmes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
                    'id' => ['type' => 'string'],
                    $secret => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => true]]],
                ]]],
            ],
        ];
    }

    /** @param list<string> $codes réponses, dans l'ordre */
    private static function reglages(array $codes, array $autres = []): array
    {
        return $autres + ['titre' => 'Avant', 'enigmes' => array_map(static fn (string $c): array => ['id' => "lieu-$c", 'code' => "SECRET-$c"], $codes)];
    }

    /** L'organisateur enregistre d'autres réglages pour l'étape. */
    private function enregistrer(array $config): void
    {
        $em = $this->em();
        $em->clear();
        $em->find(ParcoursInteractif::class, $this->etape)->setConfig($config);
        $em->flush();
        $em->clear();
    }

    private function lancer(?string $etape = null): string
    {
        $em = $this->em();
        $etape = $em->find(ParcoursInteractif::class, $etape ?? $this->etape);
        $em->persist($jeton = new LaunchToken($etape->getInteractif(), $etape));
        $em->flush();

        return $jeton->getToken();
    }

    private function appel(string $methode, string $url, array $data = [], string $joueur = 'Alice'): array
    {
        $this->client->jsonRequest($methode, $url, $data + ['launchToken' => $this->jeton], $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function partie(string $action, array $data = [], string $joueur = 'Alice'): array
    {
        return $this->appel('POST', '/api/session/'.rawurlencode($this->groupe).'/'.$action, $data, $joueur);
    }

    /** @return string clé des réglages de la partie lancée par Alice, avec Bob */
    private function demarrer(): string
    {
        $lobby = $this->appel('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->assertArrayNotHasKey('reglages', $lobby['session'], 'le lobby suit les réglages du moment');
        $this->partie('join', ['playerName' => 'Bob'], 'Bob');
        $depart = $this->partie('start', ['epreuve' => '/enigmes']);
        $this->assertResponseIsSuccessful();

        return $depart['session']['reglages'];
    }

    private function contexte(string $reglages, ?string $jeton = null): array
    {
        $this->client->request('GET', '/api/launch/'.($jeton ?? $this->jeton).'?'.http_build_query(['reglages' => $reglages]));
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    private function sessionId(): string
    {
        return Parties::id($this->groupe, $this->jeu->getId()->toRfc4122());
    }

    public function testLesReponsesSontJugeesAvecLesReglagesDuDepartPuisLaPartieSuivantePrendLesNouveaux(): void
    {
        $this->demarrer();
        $this->enregistrer(self::reglages(['B', 'C', 'A'])); // question déplacée, une autre ajoutée

        $this->assertTrue($this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-A'])['juste'], 'l\'élément 0 est toujours A');
        $this->assertFalse($this->partie('verifier', ['element' => 1, 'reponse' => 'SECRET-C'])['juste']);
        $fin = $this->partie('verifier', ['element' => 1, 'reponse' => 'SECRET-B'], 'Bob');
        $this->assertSame(['finished', 2], [$fin['session']['status'], $fin['session']['epreuve']['total']]);

        $cle = $fin['session']['reglages'];
        $nouvelle = $this->demarrer();
        $this->assertNotSame($cle, $nouvelle);
        $this->assertTrue($this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-B'])['juste'], 'nouvelle partie, nouveaux réglages');
        $this->assertNull(static::getContainer()->get(Parties::class)->reglages($cle), 'ceux d\'avant sont effacés');
    }

    public function testLeLobbySuitLesReglagesDuMoment(): void
    {
        $this->appel('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->enregistrer(self::reglages(['Z']));
        $depart = $this->partie('start', ['epreuve' => '/enigmes']);
        $this->assertSame(1, $depart['session']['epreuve']['total']);
        $this->assertTrue($this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-Z'])['juste']);
    }

    public function testLaPageRechargeeRecoitLesReglagesDeSaPartieSansSecretPuisCeuxDuMoment(): void
    {
        $cle = $this->demarrer();
        $this->enregistrer(['titre' => 'Après'] + self::reglages(['C']));

        $ctx = $this->contexte($cle, $this->lancer()); // revenu par le portail : autre lancement, même étape
        $this->assertSame([$cle, 'Avant', ['lieu-A', 'lieu-B']], [$ctx['reglages'], $ctx['config']['titre'], array_column($ctx['config']['enigmes'], 'id')]);
        $this->assertStringNotContainsString('SECRET-', (string) json_encode($ctx));

        // Sans clé, avec une clé inconnue ou mal formée : les réglages du moment, sans erreur
        foreach (['', str_repeat('0', 32), "' OR 1=1", strtoupper($cle)] as $autre) {
            $ctx = $this->contexte($autre);
            $this->assertSame([null, 'Après'], [$ctx['reglages'], $ctx['config']['titre']], $autre);
        }
        $this->client->request('GET', "/api/launch/{$this->jeton}?reglages[]=$cle");
        $this->assertResponseIsSuccessful();
        $this->client->request('GET', '/api/interactifs/'.$this->jeu->getId()->toRfc4122()."/configuration?reglages=$cle");
        $this->assertNull(json_decode((string) $this->client->getResponse()->getContent(), true)['reglages'], 'hors de l\'étape de la partie');

        $this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-A']);
        $this->partie('verifier', ['element' => 1, 'reponse' => 'SECRET-B']);
        $this->assertSame([null, 'Après'], [($ctx = $this->contexte($cle))['reglages'], $ctx['config']['titre']], 'partie finie');
    }

    public function testUneAutreEtapeNeRecoitPasLesReglagesDeLaPartie(): void
    {
        $cle = $this->demarrer();
        $em = $this->em();
        $em->clear();
        $etape = $em->find(ParcoursInteractif::class, $this->etape);
        $em->persist($autre = (new ParcoursInteractif($etape->getParcours(), $etape->getInteractif()))->setConfig(['titre' => 'Autre étape']));
        $em->flush();
        $this->assertSame('Autre étape', $this->contexte($cle, $this->lancer($autre->getId()->toRfc4122()))['config']['titre']);
    }

    public function testModeAutonome(): void
    {
        $em = $this->em();
        $id = $this->jeu->getId()->toRfc4122();
        $regler = static function (array $config) use ($em, $id): void {
            $em->clear();
            $em->find(Interactif::class, $id)->setConfiguration($config);
            $em->flush();
            $em->clear();
        };
        $regler(self::reglages(['A']));
        $data = ['launchToken' => null, 'interactif' => $id];
        $this->appel('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $this->groupe] + $data);
        $cle = $this->partie('start', ['epreuve' => '/enigmes'] + $data)['session']['reglages'];
        $regler(['titre' => 'Après'] + self::reglages(['B']));

        $lire = function (string $suite) use ($id): array {
            $this->client->request('GET', "/api/interactifs/$id/configuration$suite");

            return json_decode((string) $this->client->getResponse()->getContent(), true);
        };
        $this->assertSame([$cle, 'Avant'], [($r = $lire("?reglages=$cle"))['reglages'], $r['config']['titre']]);
        $this->assertStringNotContainsString('SECRET-', (string) json_encode($r));
        $this->assertSame([null, 'Après'], [($r = $lire(''))['reglages'], $r['config']['titre']]);
        $this->assertTrue($this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-A'] + $data)['juste']);
    }

    /** Jeu mis à jour pendant la partie : son nouveau schéma ne connaît plus l'ancien champ secret. */
    public function testUnSecretResteSecretQuandLeSchemaChangePendantLaPartie(): void
    {
        $cle = $this->demarrer();
        $em = $this->em();
        $em->clear();
        $em->find(Interactif::class, $this->jeu->getId())->setVariable((string) json_encode(self::schema('solution')));
        $em->flush();
        $em->clear();

        $ctx = $this->contexte($cle);
        $this->assertSame([$cle, ['id' => 'lieu-A']], [$ctx['reglages'], $ctx['config']['enigmes'][0]]);
        $this->assertTrue($this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-A'])['juste'], 'la partie se finit avec ses règles');
    }

    public function testNiLesReglagesNiLesSecretsNeSontPublies(): void
    {
        $this->demarrer();
        $etat = $this->appel('GET', '/api/session/'.rawurlencode($this->groupe).'?interactif='.$this->jeu->getId()->toRfc4122());
        $this->assertSame('playing', $etat['session']['status']);
        $sorti = json_encode($etat).implode('', $this->publiees);
        $this->assertStringNotContainsString('SECRET-', $sorti);
        $this->assertStringNotContainsString('lieu-A', $sorti, 'la partie ne porte que la clé');
    }

    public function testLeModeBorneResteCeluiDeLAppareil(): void
    {
        $em = $this->em();
        $em->clear();
        $em->find(Interactif::class, $this->jeu->getId())->setConfiguration(['modeBorne' => false]);
        $em->flush();
        $cle = $this->demarrer();
        $em->clear();
        $em->find(Interactif::class, $this->jeu->getId())->setConfiguration(['modeBorne' => true]);
        $em->flush();
        $em->clear();
        $ctx = $this->contexte($cle);
        $this->assertSame(['Avant', true], [$ctx['config']['titre'], $ctx['config']['modeBorne']]);
    }

    public function testLesReglagesSontEffacesAvecLaPartie(): void
    {
        $cle = $this->demarrer();
        $parties = static::getContainer()->get(Parties::class);
        $this->assertSame(1.0, $parties->reglages($cle)['config']['vitesse'], 'nombre à virgule gardé tel quel');
        $this->partie('leave');
        $this->partie('leave', [], 'Bob');
        $this->assertNull($parties->get($this->sessionId()));
        $this->assertNull($parties->reglages($cle));

        $cle = $this->demarrer();
        $connexion = static::getContainer()->get(Connection::class);
        $connexion->executeStatement('UPDATE partie SET maj_le = ? WHERE cle = ?', ['2020-01-01 00:00:00', Parties::cle($this->sessionId())]);
        $parties->nettoyer();
        $this->assertNull($parties->reglages($cle));
    }

    public function testLesGainsSuiventLesReglagesDuDepart(): void
    {
        $this->appel('POST', "/api/launch/{$this->jeton}/visiteur");
        $this->demarrer();
        $this->enregistrer(['medailles' => ['seuil' => 99]] + self::reglages(['C']));
        $envoyer = fn (string $type, array $payload): array => $this->appel('POST', "/api/launch/{$this->jeton}/events", ['type' => $type, 'payload' => $payload + ['groupe' => $this->groupe]]);

        $this->assertSame('nouvelle', $envoyer('lieu.vu', ['lieu' => 'lieu-A'])['decouverte'], 'lieu de la partie');
        $this->assertSame('inconnue', $envoyer('lieu.vu', ['lieu' => 'lieu-C'])['decouverte'], 'lieu ajouté depuis');
        $this->assertSame('nouvelle', $this->appel('POST', "/api/launch/{$this->jeton}/events", ['type' => 'lieu.vu', 'payload' => ['lieu' => 'lieu-C']])['decouverte'], 'hors partie : réglages du moment');

        $this->partie('verifier', ['element' => 0, 'reponse' => 'SECRET-A']);
        $this->partie('verifier', ['element' => 1, 'reponse' => 'SECRET-B']);
        $this->assertSame([50], array_column($envoyer('jeu.termine', [])['gamification']['xp'], 'points'), 'seuil du départ (1), pas celui d\'après (99)');
    }

    public function testLesNiveauxDeDifficulteSontCeuxDuDepart(): void
    {
        $this->appel('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->partie('start'); // sans épreuve : le niveau n'est pas encore figé
        $this->enregistrer(['niveauxProposes' => ['doux']] + self::reglages(['A']));
        $this->assertSame('corse', $this->partie('reglages', ['difficulte' => 'corse'])['session']['difficulte']['id'] ?? null);
    }

    public function testCouperLesMessagesVocauxVautToutDeSuite(): void
    {
        $this->demarrer();
        $this->assertSame('VALIDATION', $this->partie('vocal')['code'], 'permis : il manque seulement le fichier');
        $this->enregistrer(['vocal' => false] + self::reglages(['A', 'B']));
        $refus = $this->partie('vocal');
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_AUTORISE', $refus['code']);
    }

    /** Résultat en erreur, mis de côté quand le groupe repart (#629) : jugé plus tard, toujours avec les réglages de sa partie. */
    public function testUnePartieMiseDeCoteEmporteSesReglages(): void
    {
        $cle = $this->demarrer();
        $parties = static::getContainer()->get(Parties::class);
        $session = $parties->get($this->sessionId());
        $session['epreuve']['aCrediter'] = ['v' => ['jeu.termine' => ['lancement' => 'l', 'donnees' => ['groupe' => $this->groupe]]]];
        $service = static::getContainer()->get(ResultatsEnAttente::class);
        (new \ReflectionMethod($service, 'mettreDeCote'))->invoke($service, $session);
        $parties->delete($this->sessionId());
        $this->assertSame('Avant', $parties->reglages($cle)['config']['titre'] ?? null);
    }
}
