<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\Parties;
use App\Partie\Vocaux;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\AbstractLogger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Messages vocaux courts entre les joueurs d'une partie (#265, partie serveur) : joueurs d'une partie en cours
 * seulement, type reconnu au contenu, taille et durée bornées, débit par joueur, publication `partie.vocal`, lecture
 * réservée aux joueurs, effacement en fin de partie et par la purge, désactivation par le jeu et par le musée,
 * signalement journalisé.
 */
class PartieVocalTest extends WebTestCase
{
    use JoueursTrait;

    /** Début d'un fichier WebM (signature EBML), puis du contenu quelconque. */
    private const WEBM = "\x1A\x45\xDF\xA3\x9F\x42\x86\x81\x01";

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;
    private Interactif $jeu;
    private string $nom;
    private string $chemin;
    private string $suffixe;

    /** @var list<Update> */
    private array $publiees = [];
    /** @var list<array{string, string, array}> */
    private array $journal = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-02 10:00:00 UTC');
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

    protected function tearDown(): void
    {
        if (isset($this->jeu)) {
            static::getContainer()->get(Vocaux::class)->effacer(Parties::id($this->nom, $this->jeu->getId()->toRfc4122()));
        }
        parent::tearDown();
    }

    /**
     * Interactif avec une épreuve d'un seul élément (zone secrète), mode coopératif : le trouver termine la partie.
     *
     * @param array|false|null $vocal `x-navinum.vocal` du schéma (null : non déclaré)
     */
    private function interactif(array|false|null $vocal = null, array $config = []): void
    {
        $schema = ['type' => 'object', 'properties' => [
            'mode' => ['type' => 'string', 'default' => 'cooperatif'],
            'duree' => ['type' => 'integer', 'default' => 600],
            'vocal' => ['type' => 'boolean', 'default' => true],
            'modeBorne' => ['type' => 'boolean', 'default' => false],
            'zones' => ['type' => 'array', 'default' => [], 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'zone', 'tolerance' => 0]]],
        ]];
        if (null !== $vocal) {
            $schema['x-navinum'] = ['vocal' => $vocal];
        }
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Vocal '.$this->s)->setVariable((string) json_encode($schema))
            ->setConfiguration(['zones' => [['x' => 10, 'y' => 10, 'r' => 5]]] + $config);
        $em->persist($this->jeu);
        $em->flush();
        $this->nom = 'Equipe '.$this->s;
        $this->chemin = '/api/session/'.rawurlencode($this->nom);
        $this->suffixe = '?interactif='.$this->jeu->getId()->toRfc4122();
    }

    private function post(string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Groupe Alice (hôte) et Bob ; partie démarrée si `$demarrer`. */
    private function partie(bool $demarrer = true): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->post("$this->chemin/join$this->suffixe", 'Bob', ['playerName' => 'Bob']);
        if ($demarrer) {
            $this->post("$this->chemin/start$this->suffixe", 'Alice', ['playerName' => 'Alice', 'variante' => 'x', 'epreuve' => '/zones']);
            $this->assertResponseIsSuccessful();
        }
    }

    /** Envoie un message vocal (multipart, comme la librairie) ; rend la réponse décodée. */
    private function envoyer(?string $joueur, string $contenu = self::WEBM.'voix', ?int $duree = 2000, string $nomFichier = 'message.webm'): array
    {
        $tmp = tempnam(sys_get_temp_dir(), 'vocal');
        file_put_contents($tmp, $contenu);
        $fichiers = ['fichier' => new UploadedFile($tmp, $nomFichier, 'audio/webm', null, true)];
        $this->client->request('POST', "$this->chemin/vocal", ['duree' => null === $duree ? '' : (string) $duree, 'interactif' => $this->jeu->getId()->toRfc4122()],
            $fichiers, $this->enTetesJoueur($this->client, $joueur));
        @unlink($tmp);

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function lire(string $url, ?string $joueur): void
    {
        $this->client->request('GET', $url, server: $this->enTetesJoueur($this->client, $joueur));
    }

    /** Messages publiés `partie.vocal`. */
    private function vocaux(): array
    {
        $enveloppes = array_map(fn (Update $u) => json_decode($u->getData(), true), $this->publiees);

        return array_values(array_filter($enveloppes, fn (array $e) => 'partie.vocal' === $e['type']));
    }

    private function fichiers(): array
    {
        return static::getContainer()->get(Vocaux::class)->liste(Parties::id($this->nom, $this->jeu->getId()->toRfc4122()));
    }

    public function testUnMessageEstPublieAuGroupeEtLuParSesJoueursSeulement(): void
    {
        $this->interactif();
        $this->partie();

        $reponse = $this->envoyer('Bob', self::WEBM.str_repeat('a', 2000), 1800);
        $this->assertResponseStatusCodeSame(201);
        $this->assertSame(1800, $reponse['duree']);
        $this->assertMatchesRegularExpression('#^/api/session/Equipe%20[0-9a-f]+/vocal/[0-9a-f-]{36}\.webm\?interactif=[0-9a-f-]{36}$#', $reponse['url']);
        $publie = $this->vocaux();
        $this->assertCount(1, $publie);
        $this->assertSame(['joueur' => 'Bob', 'url' => $reponse['url'], 'duree' => 1800], $publie[0]['donnees']);
        $this->assertStringStartsWith('/navinum/parties/', $this->publiees[array_key_last($this->publiees)]->getTopics()[0], 'topic privé de la partie');

        $this->lire($reponse['url'], 'Alice');
        $this->assertResponseIsSuccessful();
        $this->assertSame('audio/webm', $this->client->getResponse()->headers->get('Content-Type'));
        $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
        $this->assertSame('nosniff', $this->client->getResponse()->headers->get('X-Content-Type-Options'));

        $this->lire($reponse['url'], 'Intrus');
        $this->assertResponseStatusCodeSame(403);
        $this->lire($reponse['url'], null);
        $this->assertResponseStatusCodeSame(401);
        $this->lire(str_replace('.webm', '.ogg', $reponse['url']), 'Alice');
        $this->assertResponseStatusCodeSame(404);
        $this->lire("$this->chemin/vocal/..%2F..%2Fsecret.webm$this->suffixe", 'Alice');
        $this->assertResponseStatusCodeSame(404, 'nom de fichier contrôlé : aucun accès hors du dossier de la partie');
    }

    public function testSeulsLesJoueursDUnePartieEnCoursEnvoient(): void
    {
        $this->interactif();
        $this->partie(demarrer: false);
        $this->assertSame('PARTIE_TERMINEE', $this->envoyer('Alice')['code'] ?? null, 'lobby : pas encore en cours');
        $this->assertResponseStatusCodeSame(409);
        $this->post("$this->chemin/start$this->suffixe", 'Alice', ['playerName' => 'Alice', 'variante' => 'x', 'epreuve' => '/zones']);

        $this->assertSame('NON_AUTORISE', $this->envoyer('Intrus')['code'] ?? null);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_IDENTIFIE', $this->envoyer(null)['code'] ?? null);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame([], $this->vocaux());
        $this->assertSame([], $this->fichiers());
    }

    public function testTypeTailleEtDureeControles(): void
    {
        $this->interactif(['duree' => 10]);
        $this->partie();

        $this->assertSame('VALIDATION', $this->envoyer('Alice', 'ID3 pas un enregistrement', 1000, 'faux.webm')['code'] ?? null, 'type reconnu au contenu, pas au nom');
        $this->assertSame('VALIDATION', $this->envoyer('Alice', '<?php echo 1;', 1000)['code'] ?? null);
        $this->assertSame('VALIDATION', $this->envoyer('Alice', self::WEBM, null)['code'] ?? null, 'durée obligatoire');
        $this->assertSame('VALIDATION', $this->envoyer('Alice', self::WEBM, 11_500)['code'] ?? null, 'au-delà de la durée du jeu (10 s)');
        $this->assertSame('VALIDATION', $this->envoyer('Alice', self::WEBM.str_repeat('a', Vocaux::ENTETE + Vocaux::DEBIT_MAX), 1000)['code'] ?? null, 'trop lourd pour 1 s');
        $this->assertSame('VALIDATION', $this->envoyer('Alice', self::WEBM.str_repeat('a', Vocaux::TAILLE_MAX), 10_000)['code'] ?? null, 'au-delà de la taille maximale');
        $this->assertSame([], $this->fichiers(), 'rien d\'enregistré');

        $this->envoyer('Alice', self::WEBM, 10_900);
        $this->assertResponseStatusCodeSame(201, 'tolérance d\'une seconde sur l\'arrêt automatique');
        $this->horloge->sleep(5);
        $this->envoyer('Alice', 'OggS'.str_repeat("\0", 20), 1000, 'm.ogg');
        $this->assertResponseStatusCodeSame(201, 'Ogg accepté');
        $this->horloge->sleep(5);
        $mp4 = $this->envoyer('Alice', "\0\0\0\x18ftypM4A ".str_repeat("\0", 20), 1000, 'm.m4a');
        $this->assertResponseStatusCodeSame(201, 'MP4 (Safari) accepté');
        $this->lire($mp4['url'], 'Bob');
        $this->assertSame('audio/mp4', $this->client->getResponse()->headers->get('Content-Type'));
    }

    public function testDebitLimiteParJoueur(): void
    {
        $this->interactif();
        $this->partie();
        for ($i = 0; $i < 3; ++$i) {
            $this->envoyer('Alice');
            $this->assertResponseStatusCodeSame(201, 'petite rafale tolérée');
        }
        $this->assertSame('TROP_DE_REQUETES', $this->envoyer('Alice')['code'] ?? null);
        $this->assertResponseStatusCodeSame(429);
        $this->envoyer('Bob');
        $this->assertResponseStatusCodeSame(201, 'chaque joueur a son débit');
        $this->horloge->sleep(Vocaux::INTERVALLE / 1000);
        $this->envoyer('Alice');
        $this->assertResponseStatusCodeSame(201, 'un message de plus par intervalle');
        $this->assertCount(5, $this->fichiers());
    }

    public function testAuMoinsDeuxJoueurs(): void
    {
        $this->interactif();
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->post("$this->chemin/start$this->suffixe", 'Alice', ['playerName' => 'Alice', 'variante' => 'x', 'epreuve' => '/zones']);
        $this->assertResponseIsSuccessful('entraînement seul');

        $reponse = $this->envoyer('Alice');
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_AUTORISE', $reponse['code'] ?? null);
        $this->assertSame('Les messages vocaux demandent au moins deux joueurs.', $reponse['error'] ?? null);
        $this->assertSame([], $this->fichiers());
    }

    public function testDebitParVisiteurToutesPartiesConfondues(): void
    {
        $this->interactif();
        $this->partie();
        for ($i = 0; $i < 3; ++$i) {
            $this->envoyer('Alice');
            $this->assertResponseStatusCodeSame(201);
        }
        $premiere = Parties::id($this->nom, $this->jeu->getId()->toRfc4122());

        // Alice ouvre une seconde partie (autre groupe) : son débit la suit
        $this->nom = 'Autre '.$this->s;
        $this->chemin = '/api/session/'.rawurlencode($this->nom);
        $this->partie();
        $this->assertSame('TROP_DE_REQUETES', $this->envoyer('Alice')['code'] ?? null, 'même visiteur, autre partie : refusé');
        $this->assertResponseStatusCodeSame(429);
        $this->envoyer('Bob');
        $this->assertResponseStatusCodeSame(201, 'les autres visiteurs ne sont pas touchés');
        $this->horloge->sleep(Vocaux::INTERVALLE / 1000);
        $this->envoyer('Alice');
        $this->assertResponseStatusCodeSame(201, 'un message de plus par intervalle');
        static::getContainer()->get(Vocaux::class)->effacer($premiere);
    }

    public function testPlaceDuServeurBornee(): void
    {
        $dossier = static::getContainer()->getParameter('kernel.project_dir').'/var/vocaux/test';
        static::getContainer()->set(Vocaux::class, new Vocaux($dossier, $this->horloge, 200)); // VOCAUX_DISQUE_MAX minuscule
        $this->interactif();
        $this->partie();

        $this->envoyer('Alice', self::WEBM.'voix');
        $this->assertResponseStatusCodeSame(201, 'message et métadonnées : moins de 200 octets');
        $reponse = $this->envoyer('Bob', self::WEBM.str_repeat('a', 100));
        $this->assertResponseStatusCodeSame(429, 'plus de place, rien à purger');
        $this->assertSame('TROP_DE_REQUETES', $reponse['code'] ?? null);
        $this->assertCount(1, $this->fichiers());

        foreach (glob("$dossier/*/*") ?: [] as $f) {
            touch($f, $this->horloge->now()->getTimestamp() - 7 * 3600);
        }
        $this->horloge->sleep(Vocaux::INTERVALLE / 1000);
        $this->envoyer('Bob', self::WEBM.str_repeat('a', 100));
        $this->assertResponseStatusCodeSame(201, 'place libérée par la purge des messages oubliés');
        $this->assertCount(1, $this->fichiers());
    }

    public function testMessagesEffacesALaFinDeLaPartie(): void
    {
        $this->interactif();
        $this->partie();
        $url = $this->envoyer('Bob')['url'];
        $this->assertCount(1, $this->fichiers());

        // L'équipe trouve l'unique élément : partie terminée (coopératif, tout trouvé)
        $fin = $this->post("$this->chemin/verifier$this->suffixe", 'Alice', ['reponse' => ['x' => 10, 'y' => 10]]);
        $this->assertSame('finished', $fin['session']['status']);
        $this->assertSame([], $this->fichiers(), 'effacés dès la fin');
        $this->lire($url, 'Alice');
        $this->assertResponseStatusCodeSame(404);
        $this->assertSame('PARTIE_TERMINEE', $this->envoyer('Alice')['code'] ?? null);
    }

    public function testRienNEstAccepteApresLEcheance(): void
    {
        $this->interactif();
        $this->partie();
        $this->envoyer('Bob');
        $this->horloge->sleep(601); // durée de la partie : 600 s, personne n'a rien appelé depuis

        $this->assertSame('PARTIE_TERMINEE', $this->envoyer('Alice')['code'] ?? null, 'temps écoulé : refusé');
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame([], $this->fichiers(), 'la partie échue est terminée, ses messages effacés');
        $this->client->request('GET', "$this->chemin$this->suffixe", server: $this->enTetesJoueur($this->client, 'Alice'));
        $this->assertSame('finished', json_decode((string) $this->client->getResponse()->getContent(), true)['session']['status'] ?? null);
    }

    public function testMessagesEffacesQuandLeGroupeSeDisperse(): void
    {
        $this->interactif();
        $this->partie();
        $this->envoyer('Bob');
        $this->post("$this->chemin/leave$this->suffixe", 'Alice', ['playerName' => 'Alice']);
        $this->post("$this->chemin/leave$this->suffixe", 'Bob', ['playerName' => 'Bob']);
        $this->assertSame([], $this->fichiers(), 'partie supprimée : messages effacés');
    }

    public function testPurgeDesMessagesOublies(): void
    {
        $this->interactif();
        $this->partie();
        $this->envoyer('Bob');
        $vocaux = static::getContainer()->get(Vocaux::class);
        $this->assertSame(0, $vocaux->purger(), 'récent : gardé');
        foreach (glob(static::getContainer()->getParameter('kernel.project_dir').'/var/vocaux/test/'.Parties::cle(Parties::id($this->nom, $this->jeu->getId()->toRfc4122())).'/*') as $f) {
            touch($f, $this->horloge->now()->getTimestamp() - 7 * 3600); // la purge compte avec l'horloge du serveur
        }
        $this->assertSame(1, $vocaux->purger(), 'plus de 6 h : effacé, même partie en cours');
        $this->assertSame([], $this->fichiers());

        // La purge RGPD planifiée sert aussi de filet de sécurité
        $this->envoyer('Bob');
        $this->horloge->sleep(10);
        foreach (glob(static::getContainer()->getParameter('kernel.project_dir').'/var/vocaux/test/*/*') as $f) {
            touch($f, $this->horloge->now()->getTimestamp() - 7 * 3600); // la purge compte avec l'horloge du serveur
        }
        $commande = new \Symfony\Component\Console\Tester\CommandTester((new \Symfony\Bundle\FrameworkBundle\Console\Application(static::$kernel))->find('app:rgpd:purger'));
        $commande->execute([]);
        $commande->assertCommandIsSuccessful();
        $this->assertStringContainsString('message(s) vocal(aux)', $commande->getDisplay());
        $this->assertSame([], $this->fichiers());
    }

    /** @return iterable<string, array{array|false|null, array}> */
    public static function desactivations(): iterable
    {
        yield 'le jeu n\'en veut pas (manifeste)' => [false, []];
        yield 'le musée les coupe (configuration)' => [null, ['vocal' => false]];
        yield 'mode borne' => [null, ['modeBorne' => true]];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('desactivations')]
    public function testMessagesDesactivables(array|false|null $vocal, array $config): void
    {
        $this->interactif($vocal, $config);
        $this->partie();
        $this->assertSame('NON_AUTORISE', $this->envoyer('Alice')['code'] ?? null);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame([], $this->fichiers());
    }

    /** Les joueurs connaissent les réglages (bouton affiché ou non, durée maximale) dès l'entrée dans le groupe. */
    public function testReglagesConnusDesJoueurs(): void
    {
        $this->interactif(['duree' => 15]);
        $cree = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->assertSame(['actif' => true, 'duree' => 15], $cree['session']['vocal'] ?? null);
        $rejoint = $this->post("$this->chemin/join$this->suffixe", 'Bob', ['playerName' => 'Bob']);
        $this->assertSame(['actif' => true, 'duree' => 15], $rejoint['session']['vocal'] ?? null);
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('desactivations')]
    public function testReglagesDesactivesConnusDesJoueurs(array|false|null $vocal, array $config): void
    {
        $this->interactif($vocal, $config);
        $cree = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->assertSame(['actif' => false, 'duree' => Vocaux::DUREE_DEFAUT], $cree['session']['vocal'] ?? null);
    }

    public function testSignalementJournalisePourLOrganisateur(): void
    {
        $this->interactif();
        $journal = new class extends AbstractLogger {
            /** @var list<array{mixed, string, array}> */
            public array $lignes = [];

            public function log($level, \Stringable|string $message, array $context = []): void
            {
                $this->lignes[] = [$level, (string) $message, $context];
            }
        };
        static::getContainer()->set('monolog.logger.moderation', $journal); // avant toute requête (contrôleur créé une fois)
        $this->partie();
        $url = $this->envoyer('Bob')['url'];
        [$base, $requete] = explode('?', $url);

        $this->post("$base/signaler?$requete", 'Intrus');
        $this->assertResponseStatusCodeSame(403);
        $this->post("$base/signaler?$requete", 'Alice');
        $this->assertResponseStatusCodeSame(202);
        $signalement = array_values(array_filter($journal->lignes, fn (array $l) => 'Message vocal signalé par un joueur' === $l[1]));
        $this->assertCount(1, $signalement);
        $this->assertSame('warning', $signalement[0][0]);
        $this->assertSame('Bob', $signalement[0][2]['emetteur']);
        $this->assertSame($this->nom, $signalement[0][2]['groupe']);
        $this->assertNotSame($signalement[0][2]['emetteurVisiteur'], $signalement[0][2]['signalePar']);
        $this->lire($url, 'Alice');
        $this->assertResponseIsSuccessful('le message reste lisible jusqu\'à la fin de la partie');
    }

    /** Refus de chaque route, dans l'ordre : pas de jeton, partie inconnue, pas joueur, message inconnu (#633). */
    public function testRefusDeChaqueRoute(): void
    {
        $this->interactif();
        $this->partie();
        $inconnue = '/api/session/Inconnue-'.$this->s;
        $message = '/vocal/01234567-89ab-cdef-0123-456789abcdef.webm';
        $ecoute = 'Seuls les joueurs du groupe peuvent écouter ses messages vocaux.';
        $cas = [
            // [chemin de la partie, joueur, statut, code, message d'erreur]
            [$this->chemin, null, 401, 'NON_IDENTIFIE', 'Identifie-toi pour jouer en groupe.'],
            [$inconnue, 'Alice', 404, 'SESSION_INTROUVABLE', 'Session non trouvée'],
            [$this->chemin, 'Intrus', 403, 'NON_AUTORISE', $ecoute],
            [$this->chemin, 'Alice', 404, 'INTROUVABLE', 'Message vocal introuvable (effacé à la fin de la partie).'],
        ];
        foreach ($cas as [$partie, $joueur, $statut, $code, $erreur]) {
            $this->lire($partie.$message.$this->suffixe, $joueur);
            $this->assertRefus($statut, $code, $erreur);
            $this->post("$partie$message/signaler$this->suffixe", $joueur);
            $this->assertRefus($statut, $code, $erreur);
        }

        $chemin = $this->chemin;
        $this->envoyer('Intrus');
        $this->assertRefus(403, 'NON_AUTORISE', 'Seuls les joueurs du groupe peuvent envoyer un message vocal.');
        $this->chemin = $inconnue;
        $this->envoyer('Alice');
        $this->assertRefus(404, 'SESSION_INTROUVABLE', 'Session non trouvée');
        $this->chemin = $chemin;
        $this->assertSame([], $this->vocaux());
    }

    private function assertRefus(int $statut, string $code, string $erreur): void
    {
        $this->assertResponseStatusCodeSame($statut);
        $this->assertSame(['error' => $erreur, 'code' => $code], json_decode((string) $this->client->getResponse()->getContent(), true));
    }
}
