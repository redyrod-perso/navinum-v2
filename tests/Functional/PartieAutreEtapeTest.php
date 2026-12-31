<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\ReglagesPortail;
use App\Entity\Visiteur;
use App\Partie\EtapePartie;
use App\Partie\InvitationsNominatives;
use App\Partie\Parties;
use App\Portail\QrCodes;
use App\Service\LaunchService;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/**
 * #591 : un joueur qui entre dans une partie joue avec la configuration de cette partie. L'interactif du test est placé
 * dans deux étapes réglées différemment ; l'hôte joue dans « Ville A », le joueur arrive d'ailleurs (autre étape, ou
 * aucun lancement). Par tous les chemins, le serveur ne le fait pas entrer : il lui donne un lancement pour l'étape de
 * la partie (409 `AUTRE_ETAPE`), avec lequel il entre. Même étape : rien ne change. Générique : aucun jeu.
 */
class PartieAutreEtapeTest extends WebTestCase
{
    private KernelBrowser $client;
    /** @var list<Update> */
    private array $publiees = [];
    private Interactif $jeu;
    private Exposition $expo;
    private ParcoursInteractif $villeA;
    private ParcoursInteractif $villeB;
    private string $groupe;
    /** @var list<string> parties créées, supprimées à la fin (une partie restée ouverte serait comptée ailleurs) */
    private array $parties = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
        static::getContainer()->set('http_client', new MockHttpClient(static fn (): MockResponse => new MockResponse((string) json_encode(['subscriptions' => []]))));
        $s = bin2hex(random_bytes(3));
        $this->groupe = "Groupe $s";
        $this->jeu = (new Interactif())->setLibelle("Jeu placé $s")->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => ['ville' => ['type' => 'string', 'default' => 'aucune']]]));
        $this->expo = (new Exposition())->setLibelle("Expo $s");
        $parcours = (new Parcours())->setLibelle("Parcours $s")->addExposition($this->expo);
        $this->villeA = $parcours->addInteractif($this->jeu, ['ville' => 'A'])->setTitre('Ville A');
        $this->villeB = $parcours->addInteractif($this->jeu, ['ville' => 'B'])->setTitre('Ville B');
        $em = $this->em();
        array_map($em->persist(...), [$this->jeu, $this->expo, $parcours]);
        $em->flush();
    }

    protected function tearDown(): void
    {
        try {
            array_map(static::getContainer()->get(Parties::class)->delete(...), $this->parties);
            // Une exposition oubliée ici s'afficherait dans les pages que testent les autres classes
            $restes = ['%'.substr($this->groupe, \strlen('Groupe'))];
            $base = $this->em()->getConnection();
            $base->executeStatement('DELETE FROM exposition_parcours WHERE exposition_id IN (SELECT id FROM exposition WHERE libelle LIKE ?)', $restes);
            $base->executeStatement('DELETE FROM exposition WHERE libelle LIKE ?', $restes);
        } finally {
            parent::tearDown();
        }
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    /** Entités relues : le gestionnaire d'entités est vidé après chaque appel. */
    private function relire(): void
    {
        foreach (['jeu', 'expo', 'villeA', 'villeB'] as $nom) {
            $this->$nom = $this->em()->find($this->$nom::class, $this->$nom->getId());
        }
    }

    private function appel(string $methode, string $url, ?string $jeton = null, ?array $corps = null): array
    {
        $this->client->request($methode, $url, server: array_filter(['HTTP_AUTHORIZATION' => $jeton ? 'Bearer '.$jeton : null, 'CONTENT_TYPE' => 'application/json']), content: null === $corps ? '' : (string) json_encode($corps));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true), 'brut' => (string) $this->client->getResponse()->getContent()];
    }

    /** Compte qui se montre aux autres ; renvoie [jeton, identifiant]. */
    private function compte(string $pseudo): array
    {
        $r = $this->appel('POST', '/api/visiteur/inscription', null, ['email' => 'etape-'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => $pseudo, 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['status'], $r['brut']);
        $profil = $this->appel('PATCH', '/api/visiteur/moi/profil', $r['body']['token'], ['montrerAuxAutres' => true]);
        $this->assertSame(200, $profil['status'], $profil['brut']);

        return [$r['body']['token'], $profil['body']['id']];
    }

    /** Invité sans compte ; renvoie [jeton, identifiant]. */
    private function invite(string $pseudo): array
    {
        $r = $this->appel('POST', '/api/visiteur/invite', null, ['pseudo' => $pseudo]);

        return [$r['body']['token'], $r['body']['visiteur']['id']];
    }

    /** Ce que la librairie joint à une entrée : lancement de l'étape (null : page ouverte sans lancement). */
    private function depuis(?ParcoursInteractif $etape, string $visiteur, string $nom): array
    {
        $etape = null === $etape ? null : $this->em()->find(ParcoursInteractif::class, $etape->getId());
        $jeton = null === $etape ? null : static::getContainer()->get(LaunchService::class)
            ->createToken($etape->getInteractif(), $etape, $this->em()->find(Visiteur::class, Uuid::fromString($visiteur)))->getToken();

        return array_filter(['playerName' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122(), 'launchToken' => $jeton]);
    }

    /** Partie de l'hôte ; renvoie [réponse de création, jeton de l'hôte]. */
    private function partie(?ParcoursInteractif $etape, array $options = ['prive' => true]): array
    {
        [$hote, $hoteId] = $this->compte('Hôte');
        $r = $this->appel('POST', '/api/session/create', $hote, $options + $this->depuis($etape, $hoteId, 'Hôte'));
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->parties[] = $this->cle($r['body']);

        return [$r['body'], $hote];
    }

    private function cle(array $creee): string
    {
        return Parties::id($creee['sessionId'], $creee['session']['interactif']);
    }

    /** @return list<string> joueurs enregistrés dans la partie */
    private function joueurs(array $creee): array
    {
        return array_column(static::getContainer()->get(Parties::class)->get($this->cle($creee))['players'] ?? [], 'name');
    }

    private function modifier(array $creee, callable $modif): void
    {
        $parties = static::getContainer()->get(Parties::class);
        $parties->save($this->cle($creee), $modif($parties->get($this->cle($creee))));
    }

    /** Prépare une partie de « Ville A » rejoignable par `$chemin` ; renvoie [partie, adresse de l'entrée, corps en plus]. */
    private function rejoignable(string $chemin, string $visiteur, ?ParcoursInteractif $etape): array
    {
        [$creee, $hote] = $this->partie($etape, match ($chemin) {
            'nom', 'création' => ['prive' => false, 'sessionId' => $this->groupe],
            'ouverte' => ['prive' => true, 'ouverte' => true],
            default => ['prive' => true],
        });
        $url = '/api/session/code/'.$creee['session']['code'].'/join';
        $corps = [];
        switch ($chemin) {
            case 'invitation':
                $id = null;
                $this->modifier($creee, static function (array $s) use ($visiteur, &$id): array {
                    [$s, $invitation] = InvitationsNominatives::ajouter($s, $visiteur, 'Léa', time());
                    $id = $invitation['id'];

                    return $s;
                });
                $url = "/api/invitations/$id/accepter";
                break;
            case 'nom':
                $url = '/api/session/'.rawurlencode($this->groupe).'/join';
                break;
            case 'création':
                $url = '/api/session/create';
                $corps = ['prive' => false, 'sessionId' => $this->groupe];
                break;
            case 'ouverte':
                $url = '/api/session/ouverte/'.$creee['session']['ouverte']['id'].'/join';
                break;
            case 'retour':
                $this->modifier($creee, static function (array $s) use ($visiteur): array {
                    $s['players'][] = ['name' => 'Léa', 'visiteur' => $visiteur, 'score' => 3, 'joinedAt' => time(), 'isLeader' => false, 'parti' => time()];

                    return ['status' => 'playing', 'debut' => (int) (microtime(true) * 1000)] + $s;
                });
                $corps = ['reprendre' => true];
                break;
        }

        return [$creee, $url, $corps, $hote];
    }

    /** @return iterable<string, array{0: string, 1: ?string}> chemin d'entrée, étape d'où vient le joueur */
    public static function chemins(): iterable
    {
        foreach (['code', 'nom', 'création', 'invitation', 'ouverte', 'retour'] as $chemin) {
            yield "$chemin, lancé depuis une autre étape" => [$chemin, 'villeB'];
            yield "$chemin, sans lancement" => [$chemin, null];
        }
    }

    #[DataProvider('chemins')]
    public function testLeJoueurVenuDAilleursEstConduitDansLEtapeDeLaPartie(string $chemin, ?string $venu): void
    {
        [$lea, $leaId] = $this->compte('Léa');
        [$creee, $url, $corps] = $this->rejoignable($chemin, $leaId, $this->villeA);
        $avant = $this->joueurs($creee);
        $this->publiees = [];

        $r = $this->appel('POST', $url, $lea, $corps + $this->depuis(null === $venu ? null : $this->$venu, $leaId, 'Léa'));
        $this->assertSame(409, $r['status'], $r['brut']);
        $this->assertSame(['AUTRE_ETAPE', 'Ville A'], [$r['body']['code'], $r['body']['etape']]);
        $this->assertStringContainsString('Ville A', $r['body']['error']);
        $this->assertSame($avant, $this->joueurs($creee), 'pas encore entré : aucune place prise en double');
        $this->assertSame([], $this->publiees, 'les autres joueurs ne voient rien, et surtout pas le lancement');

        // Le lancement reçu porte la configuration de la partie, et ce joueur
        $this->assertSame(1, preg_match('/[?&]nv=([a-f0-9]{48})$/', $r['body']['lancement']['url'], $m));
        $contexte = $this->appel('GET', '/api/launch/'.$m[1]);
        $this->assertSame(['A', $leaId, $this->expo->getId()->toRfc4122()], [$contexte['body']['config']['ville'], $contexte['body']['visiteur']['id'], $contexte['body']['exposition']['id']]);

        // Avec lui, la même entrée aboutit, une seule fois
        $entree = $this->appel('POST', $url, $lea, ['launchToken' => $m[1]] + $corps + ['playerName' => 'Léa', 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->assertSame(200, $entree['status'], $entree['brut']);
        $this->assertSame(['Hôte', 'Léa'], $this->joueurs($creee));
        $this->assertStringNotContainsString($m[1], $entree['brut']);
        $this->assertStringNotContainsString($m[1], implode('', array_map(static fn (Update $u): string => $u->getData(), $this->publiees)), 'jeton jamais publié');
    }

    #[DataProvider('chemins')]
    public function testMemeEtapeRienNeChange(string $chemin, ?string $venu): void
    {
        $etape = null === $venu ? null : $this->$venu;
        [$lea, $leaId] = $this->compte('Léa');
        [$creee, $url, $corps] = $this->rejoignable($chemin, $leaId, $etape);
        $r = $this->appel('POST', $url, $lea, $corps + $this->depuis($etape, $leaId, 'Léa'));
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->assertSame(['Hôte', 'Léa'], $this->joueurs($creee));
    }

    /** #824 : essai de réglages non enregistrés ; seules les pages ouvertes avec son lien y jouent, personne n'y est invité. */
    public function testPartieDEssaiReserveeASonLien(): void
    {
        $essai = static::getContainer()->get(LaunchService::class)
            ->creerEssai($this->em()->find(ParcoursInteractif::class, $this->villeA->getId()), ['ville' => 'essayée'])->getToken();
        $corps = fn (string $nom): array => ['playerName' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122(), 'launchToken' => $essai];
        [$hote] = $this->compte('Hôte');
        $r = $this->appel('POST', '/api/session/create', $hote, ['prive' => false, 'ouverte' => true, 'sessionId' => $this->groupe] + $corps('Hôte'));
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->parties[] = $this->cle($r['body']);
        $url = '/api/session/code/'.$r['body']['session']['code'].'/join';
        $this->assertNull(static::getContainer()->get(EtapePartie::class)->lienInvitation(static::getContainer()->get(Parties::class)->get($this->cle($r['body']))));

        // Jamais dans la liste publique, ni à la création, ni par les réglages de l'hôte
        [$curieux] = $this->compte('Curieux');
        $ouvertes = fn (): array => array_column($this->appel('GET', '/api/portail/parties-ouvertes?interactif='.$this->jeu->getId()->toRfc4122(), $curieux)['body']['parties'], 'hote');
        $this->assertSame([], $ouvertes());
        $reglee = $this->appel('POST', '/api/session/'.rawurlencode($r['body']['sessionId']).'/reglages', $hote, ['ouverte' => true, 'interactif' => $this->jeu->getId()->toRfc4122(), 'launchToken' => $essai]);
        $this->assertSame(200, $reglee['status'], $reglee['brut']);
        $this->assertSame([], $ouvertes());
        $this->assertNull(static::getContainer()->get(Parties::class)->get($this->cle($r['body']))['ouverte'] ?? null);

        // Se connecter pendant l'essai ne donne pas un lancement ordinaire, qui compterait
        $relance = $this->appel('POST', '/api/portail/interactifs/'.$this->jeu->getId()->toRfc4122().'/lancer', $curieux, ['lancement' => $essai]);
        $this->assertSame([404, 'INTROUVABLE'], [$relance['status'], $relance['body']['code']], $relance['brut']);

        [$lea, $leaId] = $this->invite('Léa');
        $refus = $this->appel('POST', $url, $lea, $this->depuis($this->villeA, $leaId, 'Léa'));
        $this->assertSame([409, 'ETAPE_INACCESSIBLE'], [$refus['status'], $refus['body']['code']], $refus['brut']);
        $this->assertSame(['Hôte'], $this->joueurs($r['body']));

        $entree = $this->appel('POST', $url, $lea, $corps('Léa'));
        $this->assertSame(200, $entree['status'], $entree['brut']);
        $this->assertSame(['Hôte', 'Léa'], $this->joueurs($r['body']));
    }

    public function testPartieLanceeHorsDUneEtape(): void
    {
        [$creee] = $this->partie(null);
        [$lea, $leaId] = $this->invite('Léa');
        $r = $this->appel('POST', '/api/session/code/'.$creee['session']['code'].'/join', $lea, $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame([409, 'AUTRE_ETAPE', $this->jeu->getLibelle()], [$r['status'], $r['body']['code'], $r['body']['etape']], $r['brut']);
        parse_str((string) parse_url($r['body']['lancement']['url'], \PHP_URL_QUERY), $q);
        $contexte = $this->appel('GET', '/api/launch/'.$q['nv']);
        $this->assertSame(['aucune', null, $leaId], [$contexte['body']['config']['ville'], $contexte['body']['parcours'], $contexte['body']['visiteur']['id']]);
    }

    /** Joueur d'un écran du musée (#128) : le lancement qu'il reçoit pour l'étape de la partie garde son poste. */
    public function testLePosteSuitLeJoueur(): void
    {
        [$creee] = $this->partie(null);
        [$lea, $leaId] = $this->invite('Léa');
        $corps = $this->depuis($this->villeB, $leaId, 'Léa');
        $page = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $corps['launchToken']]);
        $poste = (new Poste())->setNom('Écran')->setExposition($page->getExposition());
        $this->em()->persist($poste);
        $page->setPoste($poste);
        $this->em()->flush();
        $r = $this->appel('POST', '/api/session/code/'.$creee['session']['code'].'/join', $lea, $corps);
        $this->assertSame([409, 'AUTRE_ETAPE'], [$r['status'], $r['body']['code']], $r['brut']);
        parse_str((string) parse_url($r['body']['lancement']['url'], \PHP_URL_QUERY), $q);
        $this->assertSame((string) $poste->getId(), $this->appel('GET', '/api/launch/'.$q['nv'])['body']['poste']['id']);
    }

    public function testCodeDUnAutreInteractif(): void
    {
        $autre = (new Interactif())->setLibelle('Autre jeu '.bin2hex(random_bytes(3)))->setEmplacement(Interactif::EMPLACEMENT_NAVINUM);
        $this->em()->persist($autre);
        $this->em()->flush();
        [$creee] = $this->partie($this->villeA);
        [$lea] = $this->invite('Léa');
        $r = $this->appel('POST', '/api/session/code/'.$creee['session']['code'].'/join', $lea, ['playerName' => 'Léa', 'interactif' => $autre->getId()->toRfc4122()]);
        $this->assertSame([409, 'AUTRE_ETAPE'], [$r['status'], $r['body']['code']], $r['brut']);
        $this->assertStringContainsString($this->jeu->getId()->toRfc4122(), $r['body']['lancement']['url'], 'le jeu de la partie');
    }

    public function testRefusDEntreeAvantLeLancement(): void
    {
        [$creee] = $this->partie($this->villeA);
        [$lea, $leaId] = $this->invite('Léa');
        $url = '/api/session/code/'.$creee['session']['code'].'/join';
        $lancements = fn (): int => $this->em()->getRepository(LaunchToken::class)->count(['parcoursInteractif' => $this->villeA]);
        $avant = $lancements();
        $r = $this->appel('POST', $url, $lea, $this->depuis($this->villeB, $leaId, 'Hôte'));
        $this->assertSame('NOM_DEJA_PRIS', $r['body']['code']);
        $this->modifier($creee, static fn (array $s): array => ['maxPlayers' => 1] + $s);
        $r = $this->appel('POST', $url, $lea, $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame('GROUPE_COMPLET', $r['body']['code']);
        $this->modifier($creee, static fn (array $s): array => ['maxPlayers' => 4, 'exclus' => [$leaId]] + $s);
        $r = $this->appel('POST', $url, $lea, $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame('EXCLU', $r['body']['code']);
        $this->modifier($creee, static fn (array $s): array => ['status' => 'playing', 'exclus' => []] + $s);
        $r = $this->appel('POST', $url, $lea, $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame('PARTIE_EN_COURS', $r['body']['code']);
        $this->assertSame($avant, $lancements(), 'aucun lancement créé pour un joueur qui ne peut pas entrer');
    }

    /** Une autre exposition du même parcours (#313), placée avant : c'est elle que prennent les lancements suivants. */
    private function autreExposition(string $mode): void
    {
        $autre = (new Exposition())->setLibelle('Autre '.$this->groupe)->setMode($mode)->setOrdre(0);
        $this->em()->persist($autre);
        $this->villeA->getParcours()->addExposition($autre);
    }

    /** @return iterable<string, array{0: callable(self): void}> */
    public static function inaccessibles(): iterable
    {
        yield 'exposition terminée' => [static function (self $t): void { $t->expo->setEndAt(new \DateTime('-2 days')); }];
        yield 'étape hors de toute exposition' => [static function (self $t): void { $t->villeA->getParcours()->removeExposition($t->expo); }];
        yield 'interactif sans adresse' => [static function (self $t): void { $t->jeu->setEmplacement(Interactif::EMPLACEMENT_EXTERNE); }];
        yield 'partie sur une borne' => [static function (self $t): void { $t->autreExposition(ReglagesPortail::EN_LIGNE); $t->expo->setMode(ReglagesPortail::SUR_PLACE); }];
        yield 'joueur sur une borne' => [static function (self $t): void { $t->autreExposition(ReglagesPortail::SUR_PLACE); }];
    }

    #[DataProvider('inaccessibles')]
    public function testEtapeInaccessibleMessageClairSansEntrer(callable $regler): void
    {
        [$creee] = $this->partie($this->villeA);
        [$lea, $leaId] = $this->invite('Léa');
        $this->relire();
        $regler($this);
        $this->em()->flush();
        $url = '/api/session/code/'.$creee['session']['code'].'/join';
        $r = $this->appel('POST', $url, $lea, $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame([409, 'ETAPE_INACCESSIBLE'], [$r['status'], $r['body']['code']], $r['brut']);
        $this->assertStringContainsString('Ville A', $r['body']['error']);
        $this->assertArrayNotHasKey('lancement', $r['body']);
        $this->assertSame(['Hôte'], $this->joueurs($creee));

        // Déjà dans la bonne étape (page ouverte avant) : l'entrée reste possible
        $r = $this->appel('POST', $url, $lea, $this->depuis($this->villeA, $leaId, 'Léa'));
        $this->assertSame(200, $r['status'], $r['brut']);
    }

    /** Page ouverte depuis plus longtemps que la durée d'un lancement (une borne du musée) : elle est toujours dans son étape. */
    public function testLancementExpireLaPageResteDansSonEtape(): void
    {
        $this->expo->setMode(ReglagesPortail::SUR_PLACE);
        $this->em()->flush();
        [$creee] = $this->partie($this->villeA);
        [$horsEtape] = $this->partie(null);
        [$lea, $leaId] = $this->invite('Léa');
        $depuis = function (ParcoursInteractif $etape) use ($leaId): array {
            $corps = $this->depuis($etape, $leaId, 'Léa');
            $this->em()->getConnection()->executeStatement("UPDATE launch_token SET expires_at = '2020-01-01' WHERE token = ?", [$corps['launchToken']]);
            $this->em()->clear();

            // La librairie n'envoie pas l'interactif quand la page a un lancement
            return array_diff_key($corps, ['interactif' => true]);
        };

        $r = $this->appel('POST', '/api/session/code/'.$creee['session']['code'].'/join', $lea, $depuis($this->villeA));
        $this->assertSame(200, $r['status'], 'même étape : '.$r['brut']);

        // Une borne ne quitte jamais son étape
        $r = $this->appel('POST', '/api/session/code/'.$horsEtape['session']['code'].'/join', $lea, $depuis($this->villeB));
        $this->assertSame([409, 'ETAPE_INACCESSIBLE'], [$r['status'], $r['body']['code']], $r['brut']);
    }

    public function testEtapeSupprimeePendantLaPartie(): void
    {
        [$creee] = $this->partie($this->villeA);
        [$lea, $leaId] = $this->invite('Léa');
        $this->relire();
        $this->villeA->getParcours()->removeParcoursInteractif($this->villeA);
        $this->em()->flush();
        $r = $this->appel('POST', '/api/session/code/'.$creee['session']['code'].'/join', $lea, $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame([409, 'ETAPE_INACCESSIBLE'], [$r['status'], $r['body']['code']], $r['brut']);
    }

    public function testLInvitationDitDeQuelleEtapeIlSAgit(): void
    {
        [$lea, $leaId] = $this->compte('Léa');
        $this->rejoignable('invitation', $leaId, $this->villeA);
        $r = $this->appel('GET', '/api/invitations', $lea);
        $this->assertSame(['Ville A'], array_column($r['body']['invitations'], 'etape'), $r['brut']);
    }

    public function testUneEtapeSansTitrePorteLeNomDeSonParcours(): void
    {
        $this->villeA->setTitre(null);
        $this->em()->flush();
        [$lea, $leaId] = $this->compte('Léa');
        $this->rejoignable('invitation', $leaId, $this->villeA);
        $r = $this->appel('GET', '/api/invitations', $lea);
        $this->assertSame([$this->villeA->getParcours()->getLibelle()], array_column($r['body']['invitations'], 'etape'), $r['brut']);
    }

    public function testLeJoueurQuittePourDeBonUnePartieDUneAutreEtape(): void
    {
        [$lea, $leaId] = $this->compte('Léa');
        [$creee, $url, $corps] = $this->rejoignable('retour', $leaId, $this->villeA);
        $r = $this->appel('POST', $url, $lea, $corps + $this->depuis($this->villeB, $leaId, 'Léa'));
        $this->assertSame($creee['sessionId'], $r['body']['sessionId'], 'déjà joueur : il sait quelle partie quitter');
        $r = $this->appel('POST', '/api/session/'.rawurlencode($r['body']['sessionId']).'/leave?interactif='.$this->jeu->getId()->toRfc4122(), $lea, []);
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->assertSame(['Hôte'], $this->joueurs($creee));
    }

    private function qr(array $creee, ?string $jeton): array
    {
        return $this->appel('GET', '/api/session/'.rawurlencode($creee['session']['id']).'/invitation-qr?interactif='.$this->jeu->getId()->toRfc4122().'&lien=https://ailleurs.test/&adresse=https://ailleurs.test/', $jeton);
    }

    /** #649 : le QR code mène au jeu de la partie avec son code ; rien de ce que l'appelant ajoute n'y entre. */
    public function testQrCodeDuLienDInvitation(): void
    {
        [$creee, $hote] = $this->partie($this->villeA);
        $r = $this->qr($creee, $hote);
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->relire();
        $attendu = rtrim((string) $_ENV['INTERACTIFS_URL'], '/').$this->jeu->getAdresseLancement().'?nvgroupe='.$creee['session']['code'];
        $this->assertSame($attendu, $r['body']['lien']);
        $this->assertSame('data:image/svg+xml;base64,'.base64_encode(QrCodes::svg($attendu)), $r['body']['image']);
    }

    public function testQrCodeReserveAuCreateurDansLaSalleDAttente(): void
    {
        [$creee, $hote] = $this->partie($this->villeA);
        [$lea, $leaId] = $this->invite('Léa');
        $refus = fn (?string $jeton): array => [($r = $this->qr($creee, $jeton))['status'], $r['body']['code'] ?? null];
        $this->assertSame([401, 'NON_IDENTIFIE'], $refus(null));
        $this->assertSame([403, 'NON_AUTORISE'], $refus($lea), 'pas dans la partie');
        $r = $this->appel('POST', '/api/session/code/'.$creee['session']['code'].'/join', $lea, $this->depuis($this->villeA, $leaId, 'Léa'));
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->assertSame([403, 'NON_LEADER'], $refus($lea), 'invitée');

        $parties = static::getContainer()->get(Parties::class);
        $cle = Parties::id($creee['session']['id'], $this->jeu->getId()->toRfc4122());
        $parties->save($cle, ['status' => 'playing'] + $parties->get($cle));
        $this->assertSame([409, 'PARTIE_DEMARREE'], $refus($hote));
        $parties->delete($cle);
        $this->assertSame([404, 'SESSION_INTROUVABLE'], $refus($hote), 'partie inconnue');
    }

    public function testQrCodeLimiteEnDebit(): void
    {
        [$creee, $hote] = $this->partie($this->villeA);
        for ($i = 0; $i < 20; ++$i) {
            $this->assertSame(200, $this->qr($creee, $hote)['status']);
        }
        $r = $this->qr($creee, $hote);
        $this->assertSame([429, 'TROP_DE_REQUETES'], [$r['status'], $r['body']['code']]);
    }

    /** @return array<string, array{0: callable(self): void}> « Joueur sur une borne » ne dépend que de l'appareil de l'invité. */
    public static function injoignables(): array
    {
        return array_diff_key(iterator_to_array(self::inaccessibles()), ['joueur sur une borne' => true]);
    }

    /** Un téléphone n'entrerait pas : pas de QR code qui mène à un refus. */
    #[DataProvider('injoignables')]
    public function testPasDeQrCodeVersUneEtapeInaccessible(callable $regler): void
    {
        [$creee, $hote] = $this->partie($this->villeA);
        $this->relire();
        $regler($this);
        $this->em()->flush();
        $r = $this->qr($creee, $hote);
        $this->assertSame([409, 'ETAPE_INACCESSIBLE'], [$r['status'], $r['body']['code'] ?? null], $r['brut']);
    }
}
