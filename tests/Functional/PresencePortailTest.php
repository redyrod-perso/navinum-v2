<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\EnCeMoment;
use App\Schedule;
use App\Tests\Traits\JoueursTrait;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Scheduler\Generator\MessageContext;
use Symfony\Component\Uid\Uuid;

/**
 * #400 : présence du portail. Jeton d'abonnement qui porte le visiteur et le lieu, nombres publics sans donnée
 * personnelle, liste des seuls comptes qui se montrent (aux visiteurs connectés), case du profil, publication des
 * nombres quand ils changent, tâche planifiée.
 */
class PresencePortailTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    /** @var list<array<string, mixed>>|null abonnés du canal de présence (null : hub injoignable) */
    private ?array $abonnes = [];
    /** @var list<Update> */
    private array $publiees = [];
    private int $lectures = 0;
    private string $expo;
    private string $jeu;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
        static::getContainer()->set('http_client', new MockHttpClient(function (string $methode, string $url): MockResponse {
            ++$this->lectures;
            $this->assertSame('http://hub.test/.well-known/mercure/subscriptions/%2Fnavinum%2Fpresence', $url);

            return null === $this->abonnes ? new MockResponse('', ['http_code' => 503])
                : new MockResponse((string) json_encode(['subscriptions' => array_map(static fn (array $p) => ['active' => true, 'payload' => $p], $this->abonnes)]));
        }));
        $cache = static::getContainer()->get('cache.app');
        $cache->delete(EnCeMoment::CACHE);
        $cache->delete(EnCeMoment::CACHE_PUBLIE);
        $cache->delete(EnCeMoment::CACHE_PARTIES);
        $this->expo = Uuid::v7()->toRfc4122();
        $this->jeu = Uuid::v7()->toRfc4122();
    }

    private function appel(string $methode, string $url, ?string $jeton = null, ?array $corps = null): array
    {
        $this->client->request($methode, $url, server: array_filter(['HTTP_AUTHORIZATION' => $jeton ? 'Bearer '.$jeton : null, 'CONTENT_TYPE' => 'application/json']), content: null === $corps ? '' : (string) json_encode($corps));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true), 'brut' => (string) $this->client->getResponse()->getContent()];
    }

    /** Compte (pseudo donné) qui coche ou non la case ; renvoie [jeton, identifiant]. */
    private function compte(string $pseudo, bool $montrer): array
    {
        $r = $this->appel('POST', '/api/visiteur/inscription', null, ['email' => 'presence-'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => $pseudo, 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['status'], $r['brut']);
        $jeton = $r['body']['token'];
        $profil = $this->appel('PATCH', '/api/visiteur/moi/profil', $jeton, ['montrerAuxAutres' => $montrer]);
        $this->assertSame(200, $profil['status'], $profil['brut']);
        $this->assertSame($montrer, $profil['body']['montrerAuxAutres']);

        return [$jeton, $profil['body']['id']];
    }

    private static function payloadJwt(string $jwt): array
    {
        return json_decode((string) base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')), true)['mercure']['payload'] ?? [];
    }

    /** Exposition et interactif enregistrés (l'exposition finie hier si `$finie`) ; renvoie [exposition, interactif]. */
    private function lieux(bool $finie = false): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $s = bin2hex(random_bytes(3));
        $expo = (new Exposition())->setLibelle("Expo présence $s")->setEndAt($finie ? new \DateTimeImmutable('yesterday') : null);
        $jeu = (new Interactif())->setLibelle("Jeu présence $s");
        $em->persist($expo);
        $em->persist($jeu);
        $em->flush();

        return [$expo->getId()->toRfc4122(), $jeu->getId()->toRfc4122()];
    }

    public function testAbonnementPorteLeVisiteurEtLeLieu(): void
    {
        [$jeton, $id] = $this->compte('Malo', false);
        [$expo, $jeu] = $this->lieux();
        $r = $this->appel('POST', '/api/portail/presence/abonnement', $jeton, ['exposition' => $expo, 'interactif' => strtoupper($jeu)]);
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->assertSame(EnCeMoment::TOPIC, $r['body']['mercure']['topic']);
        $this->assertSame(['visiteur' => $id, 'exposition' => $expo, 'interactif' => $jeu], self::payloadJwt($r['body']['mercure']['jeton']));

        $anonyme = $this->appel('POST', '/api/portail/presence/abonnement', null, ['exposition' => 'pas-un-uuid']);
        $this->assertSame(200, $anonyme['status']);
        $payload = self::payloadJwt($anonyme['body']['mercure']['jeton']);
        $this->assertSame(['visiteur' => null, 'exposition' => null, 'interactif' => null], array_diff_key($payload, ['source' => 0]), 'non connecté : compte dans les nombres');
        $this->assertSame(200, $this->appel('POST', '/api/portail/presence/abonnement')['status'], 'corps facultatif');
        $this->client->request('POST', '/api/portail/presence/abonnement', content: '[pas du json');
        $this->assertSame(400, $this->client->getResponse()->getStatusCode());
    }

    /** #497 : le jeton ne porte que des lieux du musée (exposition enregistrée et pas finie, interactif enregistré). */
    public function testAbonnementNeRetientQueDesLieuxDuMusee(): void
    {
        [$jeton] = $this->compte('Nina', false);
        [$finie, $jeu] = $this->lieux(true);
        foreach ([[$this->expo, $this->jeu], [$finie, null]] as [$exposition, $interactif]) {
            $r = $this->appel('POST', '/api/portail/presence/abonnement', $jeton, ['exposition' => $exposition, 'interactif' => $interactif]);
            $this->assertSame(200, $r['status'], $r['brut']);
            $payload = self::payloadJwt($r['body']['mercure']['jeton']);
            $this->assertSame([null, null], [$payload['exposition'], $payload['interactif']], 'lieu inconnu ou exposition finie : au musée seulement');
        }
        $r = $this->appel('POST', '/api/portail/presence/abonnement', $jeton, ['exposition' => $finie, 'interactif' => $jeu]);
        $this->assertSame([null, $jeu], [self::payloadJwt($r['body']['mercure']['jeton'])['exposition'], self::payloadJwt($r['body']['mercure']['jeton'])['interactif']]);
    }

    /** Adresse de la plage de documentation (construite : le script de vérification signale les adresses écrites). */
    private static function ipv4(int $fin): string
    {
        return implode('.', [192, 0, 2, $fin]);
    }

    /** #497 : sans connexion, le jeton porte une empreinte de l'adresse (jamais l'adresse), commune à un même réseau. */
    public function testAbonnementSansConnexionPorteUneEmpreinteDeLAdresse(): void
    {
        $source = function (string $adresse): ?string {
            $this->client->request('POST', '/api/portail/presence/abonnement', server: ['REMOTE_ADDR' => $adresse, 'CONTENT_TYPE' => 'application/json'], content: '{}');
            $this->assertSame(200, $this->client->getResponse()->getStatusCode());
            $jwt = json_decode((string) $this->client->getResponse()->getContent(), true)['mercure']['jeton'];
            $this->assertStringNotContainsString($adresse, (string) base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')));

            return self::payloadJwt($jwt)['source'] ?? null;
        };
        $a = $source(self::ipv4(10));
        $this->assertNotNull($a);
        $this->assertSame($a, $source(self::ipv4(10)));
        $this->assertNotSame($a, $source(self::ipv4(11)));
        $this->assertSame($source('2001:db8:1:2::1'), $source('2001:db8:1:2:ffff::9'), 'même réseau /64');
        $this->assertNotSame($source('2001:db8:1:2::1'), $source('2001:db8:1:3::1'));

        [$jeton] = $this->compte('Iris', false);
        $r = $this->appel('POST', '/api/portail/presence/abonnement', $jeton);
        $this->assertArrayNotHasKey('source', self::payloadJwt($r['body']['mercure']['jeton']), 'visiteur connecté : compté une fois, sans empreinte');
    }

    public function testNombresPublicsSansDonneePersonnelle(): void
    {
        $a = Uuid::v7()->toRfc4122();
        $b = Uuid::v7()->toRfc4122();
        $this->abonnes = [
            ['visiteur' => $a, 'exposition' => $this->expo, 'interactif' => null],          // Léa sur la page de l'exposition…
            ['visiteur' => $a, 'exposition' => $this->expo, 'interactif' => $this->jeu],    // … et dans un jeu : une seule fois
            ['visiteur' => $b, 'exposition' => $this->expo, 'interactif' => $this->jeu],
            ['visiteur' => null, 'exposition' => $this->expo, 'interactif' => null],        // non connecté
            ['visiteur' => null, 'exposition' => null, 'interactif' => null],               // accueil du musée
        ];
        $r = $this->appel('GET', '/api/portail/presence');
        $this->assertSame(200, $r['status']);
        $this->assertSame(['disponible' => true, 'musee' => 4, 'expositions' => [$this->expo => 3], 'interactifs' => [$this->jeu => 2], 'etapes' => [], 'parties' => 0, 'partiesParEtape' => []], $r['body']);
        $this->assertStringNotContainsString($a, $r['brut'], 'aucun identifiant de visiteur');

        $this->appel('GET', '/api/portail/presence');
        $this->assertSame(1, $this->lectures, 'relu au hub au plus toutes les '.EnCeMoment::RAFRAICHISSEMENT.' s');

        $this->abonnes = null;
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE);
        $vide = $this->appel('GET', '/api/portail/presence');
        $this->assertSame(['disponible' => false, 'musee' => 0, 'expositions' => [], 'interactifs' => [], 'etapes' => [], 'parties' => 0, 'partiesParEtape' => []], $vide['body'], 'hub injoignable');
        // Personne : des objets JSON vides, jamais des tableaux (l'identifiant sert de clé)
        $this->assertStringContainsString('"expositions":{}', $vide['brut']);
        $this->assertStringContainsString('"interactifs":{}', $vide['brut']);
        $this->assertStringContainsString('"etapes":{}', $vide['brut']);
    }

    public function testSeulsLesComptesQuiSeMontrentSontVisiblesDesVisiteursConnectes(): void
    {
        [, $lea] = $this->compte('Léa Martin', true);
        [, $cache] = $this->compte('Caché', false);
        [$jetonMoi, $moi] = $this->compte('Moi', true);
        [, $ailleurs] = $this->compte('Inès', true);
        $invite = $this->jetonJoueur($this->client, 'Invité');
        $inviteId = $this->appel('GET', '/api/visiteur/moi/profil', $invite)['body']['id'];
        // Un invité ne peut pas se montrer
        $refus = $this->appel('PATCH', '/api/visiteur/moi/profil', $invite, ['montrerAuxAutres' => true]);
        $this->assertSame([400, 'VALIDATION'], [$refus['status'], $refus['body']['code']]);
        $this->assertSame(400, $this->appel('PATCH', '/api/visiteur/moi/profil', $jetonMoi, ['montrerAuxAutres' => 'oui'])['status']);

        $this->abonnes = [
            ['visiteur' => $lea, 'exposition' => $this->expo, 'interactif' => $this->jeu],
            ['visiteur' => $cache, 'exposition' => $this->expo, 'interactif' => null],
            ['visiteur' => $moi, 'exposition' => $this->expo, 'interactif' => null],
            ['visiteur' => $inviteId, 'exposition' => $this->expo, 'interactif' => null],
            ['visiteur' => $ailleurs, 'exposition' => null, 'interactif' => null],
        ];
        // Genre (#669) : renseigné, il ne doit apparaître nulle part ci-dessous
        static::getContainer()->get(Connection::class)->update('visiteur', ['genre' => 'femme'], ['id' => $lea]);
        // Léa joue une partie commencée
        static::getContainer()->get(Connection::class)->insert('partie', [
            'cle' => 'presence-'.bin2hex(random_bytes(4)), 'groupe' => 'g', 'maj_le' => (new \DateTimeImmutable())->format('Y-m-d H:i:s'),
            'donnees' => json_encode(['status' => 'playing', 'interactif' => $this->jeu, 'players' => [['name' => 'Léa', 'visiteur' => $lea]]]),
        ]);

        $sansJeton = $this->appel('GET', '/api/portail/presence/visibles');
        $this->assertSame([401, 'NON_IDENTIFIE'], [$sansJeton['status'], $sansJeton['body']['code']], 'pseudos réservés aux visiteurs connectés');
        $parInvite = $this->appel('GET', '/api/portail/presence/visibles', $invite);
        $this->assertSame([401, 'NON_IDENTIFIE'], [$parInvite['status'], $parInvite['body']['code']], 'un invité ne voit que les nombres');
        $r = $this->appel('GET', '/api/portail/presence/visibles', $jetonMoi);
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->assertSame(['Inès', 'Léa Martin'], array_column($r['body']['joueurs'], 'pseudo'), 'ni le compte qui ne se montre pas, ni l\'invité, ni moi');
        $this->assertSame(2, $r['body']['total']);
        $leaVue = $r['body']['joueurs'][1];
        $this->assertSame(['cle', 'pseudo', 'avatar', 'avatarReglages', 'expositions', 'interactifs', 'etapes', 'enPartie', 'partie'], array_keys($leaVue), 'jamais le nom, l\'e-mail ni l\'identifiant');
        $this->assertNotSame($lea, $leaVue['cle'], 'une clé d\'invitation (#426), pas l\'identifiant');
        $this->assertSame([[$this->expo], [$this->jeu], true, $this->jeu], [$leaVue['expositions'], $leaVue['interactifs'], $leaVue['enPartie'], $leaVue['partie']]);
        $this->assertFalse($r['body']['joueurs'][0]['enPartie'], 'Inès : disponible');
        $this->assertStringNotContainsString('femme', $r['brut'], 'genre jamais montré');

        $parExpo = $this->appel('GET', '/api/portail/presence/visibles?exposition='.$this->expo, $jetonMoi);
        $this->assertSame(['Léa Martin'], array_column($parExpo['body']['joueurs'], 'pseudo'), 'filtre par exposition');
        $parJeu = $this->appel('GET', '/api/portail/presence/visibles?interactif='.$this->jeu, $jetonMoi);
        $this->assertSame(['Léa Martin'], array_column($parJeu['body']['joueurs'], 'pseudo'), 'filtre par interactif (#426)');
        $recherche = $this->appel('GET', '/api/portail/presence/visibles?q=mar', $jetonMoi);
        $this->assertSame(['Léa Martin'], array_column($recherche['body']['joueurs'], 'pseudo'), 'recherche au début d\'un mot du pseudo');
        $this->assertSame([], $this->appel('GET', '/api/portail/presence/visibles?q=artin', $jetonMoi)['body']['joueurs']);

        // Case décochée : plus visible au prochain appel
        static::getContainer()->get(Connection::class)->executeStatement('UPDATE visiteur SET montrer_aux_autres = false WHERE id = ?', [$lea]);
        $this->assertSame(['Inès'], array_column($this->appel('GET', '/api/portail/presence/visibles', $jetonMoi)['body']['joueurs'], 'pseudo'));
    }

    /** @return array{string, list<string>, list<string>} interactif, ses deux étapes, un jeton de lancement par étape */
    private function deuxEtapes(): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $s = bin2hex(random_bytes(3));
        $em->persist($jeu = (new Interactif())->setLibelle("Jeu étapes $s"));
        $em->persist($parcours = (new Parcours())->setLibelle("Parcours étapes $s"));
        $etapes = $jetons = [];
        foreach ([0, 1] as $ordre) {
            $em->persist($etape = (new ParcoursInteractif($parcours, $jeu))->setSlug("etape-$ordre")->setOrdre($ordre));
            $em->persist($lancement = new LaunchToken($jeu, $etape));
            $em->flush();
            $etapes[] = $etape->getId()->toRfc4122();
            $jetons[] = $lancement->getToken();
        }

        return [$jeu->getId()->toRfc4122(), $etapes, $jetons];
    }

    /** #703 : l'étape vient du lancement, lu par le serveur ; sans lancement valable, la page compte pour l'interactif. */
    public function testAbonnementPorteLEtapeDuLancement(): void
    {
        [$jeu, $etapes, $jetons] = $this->deuxEtapes();
        [, $autreJeu] = $this->lieux();
        $payload = function (array $corps): array {
            $r = $this->appel('POST', '/api/portail/presence/abonnement', null, $corps);
            $this->assertSame(200, $r['status'], $r['brut']);
            $this->assertStringNotContainsString($corps['lancement'] ?? 'absent', (string) base64_decode(strtr(explode('.', $r['body']['mercure']['jeton'])[1], '-_', '+/')), 'jamais le jeton de lancement');

            return self::payloadJwt($r['body']['mercure']['jeton']);
        };
        $p = $payload(['interactif' => $jeu, 'lancement' => $jetons[1]]);
        $this->assertSame([$jeu, $etapes[1], substr($jetons[1], 0, EnCeMoment::REPERE)], [$p['interactif'], $p['etape'], $p['lancement']]);

        static::getContainer()->get(Connection::class)->executeStatement("UPDATE launch_token SET expires_at = '2020-01-01' WHERE token = ?", [$jetons[0]]);
        foreach ([
            'librairie plus ancienne' => ['interactif' => $jeu],
            'étape donnée par la page : ignorée' => ['interactif' => $jeu, 'etape' => $etapes[0]],
            'lancement expiré' => ['interactif' => $jeu, 'lancement' => $jetons[0]],
            'lancement inconnu' => ['interactif' => $jeu, 'lancement' => str_repeat('a', 48)],
            'pas un jeton' => ['interactif' => $jeu, 'lancement' => ['x']],
        ] as $cas => $corps) {
            if (\is_array($corps['lancement'] ?? null)) {
                $p = self::payloadJwt($this->appel('POST', '/api/portail/presence/abonnement', null, $corps)['body']['mercure']['jeton']);
            } else {
                $p = $payload($corps);
            }
            $this->assertSame($jeu, $p['interactif'], $cas);
            $this->assertArrayNotHasKey('etape', $p, $cas);
        }
        $p = $payload(['interactif' => $autreJeu, 'lancement' => $jetons[1]]);
        $this->assertArrayNotHasKey('etape', $p, 'lancement d\'un autre interactif');
    }

    /** #703 : compté à son étape, pas aux autres étapes du même interactif ; jamais soi-même, avec ou sans joueur. */
    public function testNombresParEtapeSansSoiMeme(): void
    {
        [$jetonLea, $lea] = $this->compte('Léa', true);
        [$jetonMalo] = $this->compte('Malo', false);
        $invite = $this->jetonJoueur($this->client, 'Invité');
        $inviteId = $this->appel('GET', '/api/visiteur/moi/profil', $invite)['body']['id'];
        [$ici, $ailleurs, $deserte] = [Uuid::v7()->toRfc4122(), Uuid::v7()->toRfc4122(), Uuid::v7()->toRfc4122()];
        $page = fn (?string $visiteur, string $etape, string $repere): array => ['visiteur' => $visiteur, 'exposition' => null, 'interactif' => $this->jeu, 'etape' => $etape, 'lancement' => $repere];
        [$r1, $r2, $r3, $r4] = array_map(static fn (string $c) => str_repeat($c, EnCeMoment::REPERE), ['a', 'b', 'c', 'd']);
        $this->abonnes = [
            $page($lea, $ici, $r1), $page($lea, $ici, $r2), // deux pages : une fois
            $page($inviteId, $ici, $r3),
            $page(null, $ailleurs, $r4),
        ];
        $etapes = fn (?string $jeton = null, string $requete = ''): array => $this->appel('GET', '/api/portail/presence'.$requete, $jeton)['body']['etapes'];

        $this->assertEquals([$ici => 2, $ailleurs => 1], $tous = $etapes(), 'tout le monde');
        $this->assertArrayNotHasKey($deserte, $tous, 'une autre étape du même interactif : personne');
        $this->assertEquals([$ici => 2, $ailleurs => 1], $etapes($jetonMalo));
        $this->assertEquals([$ici => 1, $ailleurs => 1], $etapes($jetonLea), 'un compte');
        $this->assertEquals([$ici => 1, $ailleurs => 1], $etapes($invite), 'un invité');
        $this->assertEquals([$ici => 2], $etapes(null, '?lancements='.$r4), 'une page sans joueur, reconnue à son lancement');
        $this->assertEquals([$ici => 1, $ailleurs => 1], $etapes(null, "?lancements=$r3,faux"), 'joueur connu du jeu seulement');
        $this->assertEquals([$ici => 2, $ailleurs => 1], $etapes(null, '?lancements[]=x'), 'liste invalide ignorée');
        $this->assertSame(1, $this->lectures, 'le hub n\'est pas relu pour chacun');
        $brut = $this->appel('GET', '/api/portail/presence')['brut'];
        $this->assertStringNotContainsString($r4, $brut);

        $visibles = $this->appel('GET', '/api/portail/presence/visibles', $jetonMalo)['body']['joueurs'];
        $this->assertSame([[$ici]], array_column($visibles, 'etapes'), 'Léa, à son étape');

        static::getContainer()->get(EnCeMoment::class)->publier();
        $publie = $this->publiees[0]->getData();
        $this->assertEquals([$ici => 2, $ailleurs => 1], json_decode($publie, true)['donnees']['etapes'], 'publiés : les mêmes pour tous');
        foreach ([$lea, $inviteId, $r1, $r4] as $secret) {
            $this->assertStringNotContainsString($secret, $publie, 'aucun identifiant sur le canal');
        }
    }

    public function testListeLimiteeEnDebit(): void
    {
        [$jeton] = $this->compte('Pressé', false);
        for ($i = 0; $i < 30; ++$i) {
            $this->assertSame(200, $this->appel('GET', '/api/portail/presence/visibles', $jeton)['status']);
        }
        $r = $this->appel('GET', '/api/portail/presence/visibles', $jeton);
        $this->assertSame([429, 'TROP_DE_REQUETES'], [$r['status'], $r['body']['code']]);
    }

    /** Tout un musée sort par la même adresse : les jetons sont comptés par visiteur connecté, pas par adresse. */
    public function testJetonsLimitesParVisiteurPasParAdresse(): void
    {
        [$jetonA] = $this->compte('Avide', false);
        [$jetonB] = $this->compte('Bienvenu', false);
        for ($i = 0; $i < 120; ++$i) {
            $this->assertSame(200, $this->appel('POST', '/api/portail/presence/abonnement', $jetonA)['status']);
        }
        $refus = $this->appel('POST', '/api/portail/presence/abonnement', $jetonA);
        $this->assertSame([429, 'TROP_DE_REQUETES'], [$refus['status'], $refus['body']['code']], '120 par minute et par visiteur');
        $this->assertSame(200, $this->appel('POST', '/api/portail/presence/abonnement', $jetonB)['status'], 'un autre visiteur, même adresse : servi');
        $this->assertSame(200, $this->appel('POST', '/api/portail/presence/abonnement')['status'], 'sans connexion : limite par adresse, plus large');
    }

    public function testNombresPubliesQuandIlsChangentEtTachePlanifiee(): void
    {
        $presence = static::getContainer()->get(EnCeMoment::class);
        $this->abonnes = [['visiteur' => Uuid::v7()->toRfc4122(), 'exposition' => $this->expo, 'interactif' => null]];
        $this->assertTrue($presence->publier());
        $this->assertCount(1, $this->publiees);
        $this->assertSame([EnCeMoment::TOPIC], $this->publiees[0]->getTopics());
        $this->assertTrue($this->publiees[0]->isPrivate());
        $enveloppe = json_decode($this->publiees[0]->getData(), true);
        $this->assertSame('presence.nombres', $enveloppe['type']);
        $this->assertSame(['musee' => 1, 'expositions' => [$this->expo => 1], 'interactifs' => [], 'etapes' => [], 'parties' => 0, 'partiesParEtape' => []], $enveloppe['donnees']);

        $this->assertFalse($presence->publier(), 'rien de nouveau : pas de publication');
        $this->assertSame(2, $this->lectures, 'relu à chaque tâche');
        $this->abonnes[] = ['visiteur' => null, 'exposition' => null, 'interactif' => null];
        $this->assertTrue($presence->publier());
        $this->assertSame(2, json_decode($this->publiees[1]->getData(), true)['donnees']['musee']);
        $this->abonnes = null;
        $this->assertFalse($presence->publier(), 'hub injoignable : rien');

        $taches = array_filter(static::getContainer()->get(Schedule::class)->getSchedule()->getRecurringMessages(), static function ($r): bool {
            $m = iterator_to_array($r->getProvider()->getMessages(new MessageContext('default', $r->getId(), $r->getTrigger(), new \DateTimeImmutable())), false)[0] ?? null;

            return $m instanceof RunCommandMessage && str_starts_with($m->input, 'app:portail:presence');
        });
        $this->assertCount(1, $taches, 'relue et publiée par une tâche planifiée');
        $suivante = array_values($taches)[0]->getTrigger()->getNextRunDate($debut = new \DateTimeImmutable());
        $this->assertLessThanOrEqual(EnCeMoment::RAFRAICHISSEMENT, $suivante->getTimestamp() - $debut->getTimestamp());
    }
}
