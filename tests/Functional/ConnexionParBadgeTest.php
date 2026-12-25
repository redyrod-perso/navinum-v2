<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\Poste;
use App\Entity\ReglagesPortail;
use App\Entity\Rfid;
use App\Entity\RfidGroupe;
use App\Entity\User;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use App\Service\Badges;
use App\Service\DonneesPersonnelles;
use App\Service\PosteCourant;
use App\Service\Postes;
use App\Service\SessionsDePoste;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/** Connexion par badge sur les écrans du musée (#5) : un joueur à la fois, session tenue par le serveur, sans droit sur le compte. */
final class ConnexionParBadgeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const MEME_ORIGINE = ['HTTP_SEC_FETCH_SITE' => 'same-origin'];

    private KernelBrowser $client;
    private string $s;
    /** @var list<array{string, string}> canal, motif */
    private array $fermees = [];
    /** @var list<string> toutes les réponses reçues */
    private array $reponses = [];

    protected function setUp(): void
    {
        $this->client = static::createClient([], ['HTTPS' => 'on']); // cookie Secure
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $u): string {
            $corps = json_decode($u->getData(), true);
            if ('session.fermee' === $corps['type']) {
                $this->assertTrue($u->isPrivate());
                $this->assertSame(['motif'], array_keys($corps['donnees']), 'sans identité');
                $this->fermees[] = [$u->getTopics()[0], $corps['donnees']['motif']];
            }

            return 'id';
        }));
    }

    protected function tearDown(): void
    {
        try {
            $base = $this->em()->getConnection();
            $base->executeStatement('DELETE FROM exposition_parcours WHERE exposition_id IN (SELECT id FROM exposition WHERE libelle LIKE ?)', ['%'.$this->s]);
            $base->executeStatement('DELETE FROM exposition WHERE libelle LIKE ?', ['%'.$this->s]);
        } finally {
            parent::tearDown();
        }
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    /** Un poste et le secret de son écran. @return array{Poste, string} */
    private function poste(string $nom = 'A', string $mode = ReglagesPortail::SUR_PLACE, ?Organisateur $organisateur = null): array
    {
        $jeu = (new Interactif())->setLibelle("Jeu $nom {$this->s}")->setUrlFichierInteractif('https://jeu.test/');
        $expo = (new Exposition())->setLibelle("Expo $nom {$this->s}")->setMode($mode)->setOrganisateurEditeur($organisateur);
        $parcours = (new Parcours())->setLibelle("Parcours $nom {$this->s}")->addExposition($expo);
        $parcours->addInteractif($jeu);
        $secret = Postes::PREFIX.bin2hex(random_bytes(32));
        $poste = (new Poste())->setNom("Écran $nom {$this->s}")->setExposition($expo)->setSecretHash(hash('sha256', $secret));
        array_map($this->em()->persist(...), array_filter([$organisateur, $jeu, $expo, $parcours, $poste]));
        $this->em()->flush();

        return [$poste, $secret];
    }

    /** Appel depuis l'écran qui a ce secret ; null : un appareil ordinaire. */
    private function appel(?string $ecran, string $url, array $corps = [], ?string $jeton = null, array $entetes = self::MEME_ORIGINE, string $methode = 'POST'): array
    {
        $this->em()->clear();
        $this->client->getCookieJar()->clear();
        if (null !== $ecran) {
            $this->client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $ecran, secure: true));
        }
        $this->client->jsonRequest($methode, $url, $corps, $entetes + (null === $jeton ? [] : ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton]));
        $r = $this->client->getResponse();
        $this->reponses[] = $texte = (string) $r->getContent();

        return ['statut' => $r->getStatusCode(), 'cache' => (string) $r->headers->get('Cache-Control')] + (json_decode($texte, true) ?? []);
    }

    private function passer(string $ecran, string $numero, bool $remplacer = false): array
    {
        return $this->appel($ecran, '/api/poste/badge', ['numero' => $numero] + ($remplacer ? ['remplacer' => true] : []));
    }

    private function etat(string $ecran): array
    {
        return $this->appel($ecran, '/api/poste/session');
    }

    private function refus(array $r, int $statut, string $code, string $cas = ''): void
    {
        $this->assertSame([$statut, $code], [$r['statut'], $r['code'] ?? null], $cas);
    }

    private function badge(?Visiteur $joueur = null, string $type = Rfid::TYPE_VISITEUR, bool $actif = true, ?RfidGroupe $groupe = null): string
    {
        $numero = strtoupper(bin2hex(random_bytes(7)));
        $badges = static::getContainer()->get(Badges::class);
        $this->em()->persist((new Rfid())->setEmpreinte($badges->empreinte($numero))->setType($type)->setIsActive($actif)->setGroupe($groupe));
        $this->em()->flush();
        if (null !== $joueur) {
            $badges->attribuer($this->em()->find(Visiteur::class, $joueur->getId()), $numero, accueil: true);
        }

        return $numero;
    }

    private function rfid(string $numero): Rfid
    {
        $this->em()->clear();

        return $this->em()->getRepository(Rfid::class)->findOneBy(['empreinte' => static::getContainer()->get(Badges::class)->empreinte($numero)]);
    }

    /** @return array{jeton: string, joueur: Visiteur, email: string} compte ouvert sur un téléphone */
    private function compte(string $pseudo = 'Zoé'): array
    {
        $email = 'poste.'.bin2hex(random_bytes(5)).'@exemple.test';
        $r = $this->appel(null, '/api/visiteur/inscription', ['email' => $email, 'motDePasse' => 'secret-123', 'pseudo' => $pseudo, 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['statut']);

        return ['jeton' => $r['token'], 'joueur' => $this->em()->find(Visiteur::class, Uuid::fromString($r['visiteur']['id'])), 'email' => $email];
    }

    private function vaut(string $jeton): bool
    {
        return 200 === $this->appel(null, '/api/visiteur/moi', jeton: $jeton, methode: 'GET')['statut'];
    }

    private function lancer(?string $ecran, Poste $poste, ?string $jeton = null): string
    {
        $this->em()->clear();
        $etape = $this->em()->find(Poste::class, $poste->getId())->getExposition()->getParcours()->first()->getParcoursInteractifs()->first();
        $r = $this->appel($ecran, "/api/portail/etapes/{$etape->getId()}/lancer", jeton: $jeton);
        $this->assertSame(201, $r['statut']);
        parse_str((string) parse_url($r['url'], \PHP_URL_QUERY), $requete);

        return $requete['nv'];
    }

    private function sql(string $sql, array $valeurs): void
    {
        $this->em()->getConnection()->executeStatement($sql, $valeurs);
    }

    public function testBadgeDUnCompte(): void
    {
        [$poste, $ecran] = $this->poste();
        ['joueur' => $zoe, 'jeton' => $telephone, 'email' => $email] = $this->compte();
        $numero = $this->badge($zoe);
        $libre = $this->etat($ecran);
        $this->assertSame([200, 'libre'], [$libre['statut'], $libre['etat']]);
        $this->assertSame([45, 15, true, '/navinum/poste/'.$poste->getId()], [$libre['poste']['delaiPresence'], $libre['poste']['delaiFermeture'], $libre['poste']['lecteurBadge'], $libre['poste']['mercure']['topic']]);

        $r = $this->passer($ecran, strtolower(implode(':', str_split($numero, 2))));
        $this->assertSame([200, 'connecte', (string) $zoe->getId(), 'Zoé'], [$r['statut'], $r['etat'], $r['visiteur']['id'], $r['visiteur']['pseudo']]);
        $this->assertStringContainsString('no-store', $r['cache']);
        $this->assertSame(['id', 'pseudo', 'anonyme', 'avatarReglages'], array_keys($r['visiteur']));
        $this->assertSame('jeu', $r['portee']);
        $this->assertArrayNotHasKey('appareil', $r, 'aucun secret d\'appareil');
        $this->assertStringNotContainsString($email, end($this->reponses));
        $this->assertTrue($this->vaut($r['token']));

        // Une autre page de l'écran retrouve le joueur ; repasser son badge ne change rien
        $this->assertSame((string) $zoe->getId(), $this->etat($ecran)['visiteur']['id']);
        $this->assertSame('connecte', $this->passer($ecran, $numero)['etat']);
        $this->assertTrue($this->vaut($r['token']));

        $this->assertSame(204, $this->appel($ecran, '/api/poste/fin')['statut']);
        $this->assertSame('libre', $this->etat($ecran)['etat']);
        $this->assertFalse($this->vaut($r['token']), 'jeton révoqué au serveur');
        $this->assertTrue($this->vaut($telephone), 'son téléphone reste connecté');
        $this->assertSame([], $this->fermees, 'l\'écran a fermé lui-même : rien à lui apprendre');
        $this->assertSame(204, $this->appel($ecran, '/api/poste/fin')['statut'], 'déjà libre');
    }

    /** Sans poste prouvé par le serveur, aucun badge n'ouvre de session. */
    public function testPosteRequis(): void
    {
        [$poste, $ecran] = $this->poste();
        $numero = $this->badge($this->compte()['joueur']);
        $id = (string) $poste->getId();
        foreach (['aucun' => null, 'inconnu' => 'nvp1.'.str_repeat('0', 64), 'mal formé' => 'x'] as $cas => $cookie) {
            foreach (['session', 'badge', 'pseudo'] as $route) {
                $this->refus($this->appel($cookie, "/api/poste/$route?poste=$id", ['numero' => $numero, 'pseudo' => 'Léo', 'poste' => $id], entetes: self::MEME_ORIGINE + ['HTTP_X_NAVINUM_POSTE' => $ecran]), 403, 'POSTE_REQUIS', "$cas, $route");
            }
            $this->assertSame(204, $this->appel($cookie, '/api/poste/fin')['statut']);
        }

        // Une autre origine (un jeu, sur son sous-domaine, enverrait le cookie) ou un formulaire
        foreach ([['HTTP_SEC_FETCH_SITE' => 'same-site'], ['HTTP_SEC_FETCH_SITE' => 'cross-site', 'HTTP_ORIGIN' => 'https://localhost'], ['HTTP_ORIGIN' => 'https://jeu.localhost'], []] as $entetes) {
            foreach (['session', 'badge', 'pseudo', 'fin'] as $route) {
                $this->refus($this->appel($ecran, "/api/poste/$route", ['numero' => $numero], entetes: $entetes), 403, 'NON_AUTORISE', $route.json_encode($entetes));
            }
        }
        $this->assertSame('libre', $this->appel($ecran, '/api/poste/session', entetes: ['HTTP_ORIGIN' => 'https://localhost'])['etat'], 'ancien navigateur');
        $this->client->request('POST', '/api/poste/badge', ['numero' => $numero], server: self::MEME_ORIGINE);
        $this->assertResponseStatusCodeSame(400);

        static::getContainer()->get(Postes::class)->revoquer($this->em()->find(Poste::class, $poste->getId()));
        $this->refus($this->passer($ecran, $numero), 403, 'POSTE_REQUIS', 'révoqué');
    }

    /** Inconnu, désactivé, réservé : la même réponse, la raison au journal, le joueur en place jamais dérangé. */
    public function testBadgesNonReconnus(): void
    {
        [, $ecran] = $this->poste();
        $journal = $this->journal();
        $desactive = $this->compte('Désactivée')['joueur'];
        $sonBadge = $this->badge($desactive);
        $this->sql('UPDATE visiteur SET is_active = false WHERE id = ?', [(string) $desactive->getId()]);
        $enPlace = $this->passer($ecran, $this->badge($this->compte()['joueur']));

        $corps = [];
        $numeros = ['inconnu' => 'A1B2C3', 'désactivé' => $this->badge(actif: false), 'réservé au personnel' => $this->badge(type: Rfid::TYPE_ANIMATEUR), 'joueur désactivé' => $sonBadge];
        foreach ($numeros as $raison => $numero) {
            $this->refus($this->passer($ecran, $numero, remplacer: true), 404, 'BADGE_INCONNU', $raison);
            $corps[] = end($this->reponses);
            $this->assertTrue($journal->hasInfoThatPasses(static fn ($l): bool => $raison === ($l->context['raison'] ?? null)), $raison);
        }
        $this->assertCount(1, array_unique($corps));
        $this->assertTrue($this->vaut($enPlace['token']));
        $this->assertNull($this->em()->getRepository(Rfid::class)->findOneBy(['empreinte' => static::getContainer()->get(Badges::class)->empreinte('A1B2C3')]), 'pas créé en passant');

        foreach ([[], ['numero' => 12], ['numero' => 'A1B2'], ['numero' => 'pas un badge']] as $faux) {
            $this->refus($this->appel($ecran, '/api/poste/badge', $faux), 400, 'VALIDATION');
        }
        $this->numerosNullePart($journal, $numeros);
    }

    private function journal(): TestHandler
    {
        $journal = new TestHandler();
        $logger = static::getContainer()->get('logger');
        $this->assertInstanceOf(Logger::class, $logger);
        $logger->pushHandler($journal);

        return $journal;
    }

    /** @param array<string> $numeros */
    private function numerosNullePart(TestHandler $journal, array $numeros): void
    {
        $tout = implode("\n", $this->reponses).json_encode(array_map(static fn ($l) => $l->toArray(), $journal->getRecords()), \JSON_PARTIAL_OUTPUT_ON_ERROR);
        foreach ($numeros as $numero) {
            $this->assertStringNotContainsStringIgnoringCase($numero, $tout);
        }
    }

    public function testPremierPassage(): void
    {
        [$poste, $ecran] = $this->poste();
        [, $autre] = $this->poste('B');
        $numero = $this->badge();
        $this->refus($this->appel($ecran, '/api/poste/pseudo', ['pseudo' => 'Léo']), 409, 'BADGE_A_REPASSER', 'aucun badge passé');
        $r = $this->passer($ecran, $numero);
        $this->assertSame(['pseudo'], [$r['etat']]);
        $this->assertArrayNotHasKey('token', $r);
        $this->assertSame('pseudo', $this->etat($ecran)['etat'], 'page rechargée');
        $this->assertSame('pseudo', $this->passer($autre, $numero)['etat'], 'le même badge libre sur deux écrans');

        foreach (['', ' L ', str_repeat('é', 21)] as $pseudo) {
            $this->refus($this->appel($ecran, '/api/poste/pseudo', ['pseudo' => $pseudo]), 400, 'VALIDATION');
        }
        $r = $this->appel($ecran, '/api/poste/pseudo', ['pseudo' => '  '.str_repeat('é', 20)]);
        $this->assertSame([200, 'connecte', str_repeat('é', 20), true], [$r['statut'], $r['etat'], $r['visiteur']['pseudo'], $r['visiteur']['anonyme']]);
        $this->assertArrayNotHasKey('appareil', $r);
        $this->assertSame($r['visiteur']['id'], (string) $this->rfid($numero)->getVisiteur()->getId());
        $this->refus($this->appel($autre, '/api/poste/pseudo', ['pseudo' => 'Trop tard']), 409, 'BADGE_A_REPASSER', 'attribué entre-temps');
        $this->assertSame('libre', $this->etat($autre)['etat']);

        // Le badge retrouve son joueur ; il n'a aucun droit de plus
        $this->appel($ecran, '/api/poste/fin');
        $this->assertSame($r['visiteur']['id'], $this->passer($ecran, $numero)['visiteur']['id']);

        // Abandon, puis échéance passée : rien n'est créé, le badge reste libre
        $abandon = $this->badge();
        $visiteurs = fn (): int => $this->em()->getRepository(Visiteur::class)->count([]);
        $avant = $visiteurs();
        $this->assertSame('pseudo', $this->passer($ecran, $abandon, remplacer: true)['etat']);
        $this->appel($ecran, '/api/poste/fin');
        $this->refus($this->appel($ecran, '/api/poste/pseudo', ['pseudo' => 'Léo']), 409, 'BADGE_A_REPASSER', 'abandon');
        $this->passer($ecran, $abandon);
        $reste = $this->em()->getConnection()->fetchOne('SELECT attente_expire_at FROM poste WHERE id = ?', [(string) $poste->getId()]);
        $this->assertEqualsWithDelta(120, (new \DateTimeImmutable($reste))->getTimestamp() - time(), 5);
        $this->sql('UPDATE poste SET attente_expire_at = ? WHERE id = ?', [date('Y-m-d H:i:s', time() - 1), (string) $poste->getId()]);
        $this->assertSame('libre', $this->etat($ecran)['etat']);
        $this->refus($this->appel($ecran, '/api/poste/pseudo', ['pseudo' => 'Léo']), 409, 'BADGE_A_REPASSER', 'échéance passée');
        $this->assertSame([$avant, null], [$visiteurs(), $this->rfid($abandon)->getVisiteur()]);
    }

    public function testChangementDeJoueur(): void
    {
        [, $ecran] = $this->poste();
        $a = $this->passer($ecran, $this->badge($this->compte('Ana')['joueur']));
        $bob = $this->badge($this->compte('Bob')['joueur']);

        $r = $this->passer($ecran, $bob);
        $this->assertSame(['occupe'], [$r['etat']]);
        $this->assertSame(['etat' => 'occupe'], json_decode(end($this->reponses), true), 'rien sur les joueurs');
        $this->assertSame(['etat' => 'occupe'], [$this->passer($ecran, $this->badge()), json_decode(end($this->reponses), true)][1], 'badge sans joueur');
        $this->assertTrue($this->vaut($a['token']));

        $this->assertSame('Bob', $this->passer($ecran, $bob, remplacer: true)['visiteur']['pseudo']);
        $this->assertFalse($this->vaut($a['token']));

        // Un badge sans joueur prend aussi la place : l'écran demande un pseudo, plus personne n'est connecté
        $b = $this->etat($ecran);
        $this->assertSame('pseudo', $this->passer($ecran, $this->badge(), remplacer: true)['etat']);
        $this->assertFalse($this->vaut($b['token']));

        // « Jouer sans badge » : invité de l'écran, sans secret d'appareil ; le premier passage est oublié
        $invite = $this->appel($ecran, '/api/visiteur/invite', ['pseudo' => 'Sans badge']);
        $this->assertSame(201, $invite['statut']);
        $this->assertArrayNotHasKey('appareil', $invite);
        $this->assertSame('Sans badge', $this->etat($ecran)['visiteur']['pseudo']);
        $this->appel($ecran, '/api/poste/fin');
        $this->assertFalse($this->vaut($invite['token']));
        $this->assertSame('libre', $this->etat($ecran)['etat']);
        $this->assertSame([], $this->fermees);
    }

    /** Une connexion par e-mail suit les mêmes règles de fin ; ailleurs, rien ne change. */
    public function testCompteSurUnPoste(): void
    {
        [, $ecran] = $this->poste();
        ['email' => $email] = $this->compte();
        $connexion = ['email' => $email, 'motDePasse' => 'secret-123'];
        $chezSoi = $this->appel(null, '/api/visiteur/connexion', $connexion);
        $this->assertArrayHasKey('appareil', $chezSoi);

        $r = $this->appel($ecran, '/api/visiteur/connexion', $connexion);
        $this->assertArrayNotHasKey('appareil', $r);
        $this->assertSame(200, $this->appel($ecran, '/api/visiteur/moi/profil', jeton: $this->etat($ecran)['token'], methode: 'GET')['statut'], 'tous ses droits : elle sert à activer son badge');
        $this->appel($ecran, '/api/visiteur/invite', ['pseudo' => 'Suivant']);
        $this->assertFalse($this->vaut($r['token']));
        $this->assertTrue($this->vaut($chezSoi['token']));
    }

    public function testRepriseSurUnAutreEcran(): void
    {
        [$a, $ecranA] = $this->poste();
        [, $ecranB] = $this->poste('B');
        ['joueur' => $zoe, 'jeton' => $telephone] = $this->compte();
        $numero = $this->badge($zoe);
        $ancien = $this->passer($ecranA, $numero);
        $nouveau = $this->passer($ecranB, $numero);
        $this->assertSame([[SessionsDePoste::topic($a), 'autre_ecran']], $this->fermees);
        $this->assertSame(['libre', 'connecte'], [$this->etat($ecranA)['etat'], $this->etat($ecranB)['etat']]);
        $this->assertSame([false, true, true], [$this->vaut($ancien['token']), $this->vaut($nouveau['token']), $this->vaut($telephone)]);
    }

    /** Un joueur n'est que sur un écran à la fois, aussi quand il s'y est connecté par e-mail ; son téléphone reste connecté. */
    public function testCompteReprisSurUnAutreEcran(): void
    {
        [$a, $ecranA] = $this->poste();
        [, $ecranB] = $this->poste('B');
        ['joueur' => $zoe, 'jeton' => $telephone, 'email' => $email] = $this->compte();
        $numero = $this->badge($zoe);
        $parEmail = fn (string $ecran): array => $this->appel($ecran, '/api/visiteur/connexion', ['email' => $email, 'motDePasse' => 'secret-123']);
        foreach (['par e-mail' => $parEmail, 'par badge' => fn (string $ecran): array => $this->passer($ecran, $numero)] as $cas => $connexion) {
            $ancien = $parEmail($ecranA)['token'];
            $this->fermees = [];
            $nouveau = $connexion($ecranB)['token'];
            $this->assertSame([[SessionsDePoste::topic($a), 'autre_ecran']], $this->fermees, $cas);
            $this->assertSame(['libre', 'connecte'], [$this->etat($ecranA)['etat'], $this->etat($ecranB)['etat']], $cas);
            $this->assertSame([false, true, true], [$this->vaut($ancien), $this->vaut($nouveau), $this->vaut($telephone)], $cas);
        }
    }

    /** Partie à plusieurs : joueur parti sur un autre écran, son jeton ne vaut plus ici ; le lancement de l'écran rend sa place. */
    public function testPlaceRendueApresRepriseSurUnAutreEcran(): void
    {
        [$poste, $ecranA] = $this->poste();
        [, $ecranB] = $this->poste('B');
        $numero = $this->badge($this->compte()['joueur']);
        $jeton = $this->passer($ecranA, $numero)['token'];
        $jeu = $this->lancer($ecranA, $poste, $jeton);
        $groupe = $this->appel(null, '/api/session/create', ['playerName' => 'Zoé', 'launchToken' => $jeu, 'prive' => true], $jeton);
        $ami = $this->compte('Ami')['jeton'];
        $telephone = $this->lancer(null, $poste, $ami); // même jeu, sur un téléphone
        $this->assertSame(200, $this->appel(null, "/api/session/code/{$groupe['session']['code']}/join", ['playerName' => 'Ami', 'launchToken' => $telephone], $ami)['statut']);
        $noms = fn (): array => array_column($this->appel(null, '/api/session/'.rawurlencode($groupe['sessionId']).'?interactif='.$groupe['session']['interactif'], jeton: $ami, methode: 'GET')['session']['players'], 'name');
        $quitter = fn (string $lancement): array => $this->appel(null, '/api/session/'.rawurlencode($groupe['sessionId']).'/leave', ['launchToken' => $lancement], $jeton);

        $this->passer($ecranB, $numero);
        $this->refus($quitter($telephone), 401, 'NON_IDENTIFIE', 'lancement d\'un appareil ordinaire');
        $this->assertSame(['Zoé', 'Ami'], $noms());
        $this->assertSame(200, $quitter($jeu)['statut']);
        $this->assertSame(['Ami'], $noms());
    }

    /** Le lancement d'un écran ne rend que la place prise depuis cet écran : ni celle reprise ailleurs, ni une autre partie. */
    public function testPlacePriseAilleursGardee(): void
    {
        [$poste, $ecranA] = $this->poste();
        [, $ecranB] = $this->poste('B');
        ['joueur' => $zoe, 'jeton' => $telephone] = $this->compte();
        $numero = $this->badge($zoe);
        $jeton = $this->passer($ecranA, $numero)['token'];
        $jeu = $this->lancer($ecranA, $poste, $jeton);
        $creer = fn (string $lancement, string $jeton): array => $this->appel(null, '/api/session/create', ['playerName' => 'Zoé', 'launchToken' => $lancement, 'prive' => true], $jeton);
        $premiere = $creer($jeu, $jeton);
        $this->assertArrayNotHasKey('ecran', $premiere['session']['players'][0], 'interne au serveur');
        $autre = $creer($this->lancer(null, $poste, $telephone), $telephone);

        $suite = $this->passer($ecranB, $numero)['token'];
        $jeuB = $this->lancer($ecranB, $poste, $suite);
        $this->assertSame(200, $this->appel(null, "/api/session/code/{$premiere['session']['code']}/join", ['playerName' => 'Zoé', 'launchToken' => $jeuB], $suite)['statut']);
        foreach (['reprise sur l\'autre écran' => $premiere, 'jouée sur son téléphone' => $autre] as $cas => $groupe) {
            $this->refus($this->appel(null, '/api/session/'.rawurlencode($groupe['sessionId']).'/leave', ['launchToken' => $jeu], $jeton), 401, 'NON_IDENTIFIE', $cas);
        }
        $this->assertSame(200, $this->appel(null, '/api/session/'.rawurlencode($premiere['sessionId']).'/leave', ['launchToken' => $jeuB], $suite)['statut']);
    }

    /** Tout ce qui retire le badge ou le poste ferme la session au serveur, et prévient l'écran. */
    public function testFinDecideeParLeMusee(): void
    {
        $service = static fn (string $classe): object => static::getContainer()->get($classe);
        $groupe = (new RfidGroupe())->setNom('Classe '.$this->s);
        $this->em()->persist($groupe);
        $this->em()->flush();
        $relu = fn (object $e): object => $this->em()->find($e::class, $e->getId());
        $admin = function (string $page, string $formulaire, array $valeurs = []): void {
            $this->em()->clear();
            $this->client->getCookieJar()->clear();
            $this->login($this->client);
            $this->client->submit($this->client->request('GET', $page)->filter($formulaire)->form($valeurs));
            $this->assertResponseRedirects();
        };
        $cas = [
            'remis à zéro' => fn (Poste $p, Visiteur $v, Rfid $b) => $service(Badges::class)->remettreAZero($b),
            'groupe remis à zéro' => fn () => $service(Badges::class)->remettreAZeroGroupe($relu($groupe)),
            'retiré' => fn (Poste $p, Visiteur $v) => $service(Badges::class)->retirer($v),
            'remplacé' => fn (Poste $p, Visiteur $v) => $service(Badges::class)->attribuer($v, $this->badge(), remplacer: true, accueil: true),
            'désactivé' => fn (Poste $p, Visiteur $v, Rfid $b) => $admin('/admin/rfid/'.$b->getId().'/edit', 'form[name="rfid"]', ['rfid[isActive]' => false]),
            'badge supprimé' => fn (Poste $p, Visiteur $v, Rfid $b) => $admin('/admin/rfid?groupe='.$groupe->getId(), 'form[action$="'.$b->getId().'/delete"]'),
            'poste révoqué' => fn (Poste $p) => $service(Postes::class)->revoquer($p),
            'poste réenregistré' => fn (Poste $p) => $service(Postes::class)->enregistrer($service(Postes::class)->donnerLien($p)),
            'poste supprimé' => fn (Poste $p) => $admin('/admin/postes?q='.rawurlencode($p->getNom()), 'form[action$="/delete"]'),
            'fermée dans l\'admin' => fn (Poste $p) => $admin('/admin/postes?q='.rawurlencode($p->getNom()), 'form[action$="/fermer-session"]'),
            'déconnecté partout' => fn (Poste $p, Visiteur $v) => $service(SessionsDePoste::class)->fermerDuVisiteur($v),
            'compte supprimé' => fn (Poste $p, Visiteur $v) => $service(DonneesPersonnelles::class)->supprimer($v),
        ];
        $n = 0;
        foreach ($cas as $nom => $action) {
            [$poste, $ecran] = $this->poste('N'.++$n);
            $joueur = $this->compte()['joueur'];
            $numero = $this->badge($joueur, groupe: $relu($groupe));
            $r = $this->passer($ecran, $numero);
            $this->assertSame('connecte', $r['etat'], $nom);
            $lancement = $this->lancer($ecran, $poste, $r['token']);
            $this->fermees = [];
            $badge = $this->rfid($numero);
            $action($relu($poste), $relu($joueur), $badge);
            $this->assertSame([[SessionsDePoste::topic($poste), 'terminee']], $this->fermees, $nom);
            $this->assertFalse($this->vaut($r['token']), $nom);
            $this->refus($this->appel(null, "/api/launch/$lancement/joueur"), 'poste réenregistré' === $nom ? 410 : 401, 'poste réenregistré' === $nom ? 'LIEN_EXPIRE' : 'NON_IDENTIFIE', $nom);
        }
    }

    /** Poste effacé avec son exposition : le jeu qui y était ouvert continue, sans remettre de joueur. */
    public function testJeuOuvertSurUnPosteEfface(): void
    {
        [$poste, $ecran] = $this->poste(mode: ReglagesPortail::EN_LIGNE);
        $jeton = $this->passer($ecran, $this->badge($this->compte()['joueur']))['token'];
        $jeu = $this->lancer($ecran, $poste, $jeton);
        $this->sql('DELETE FROM poste WHERE id = ?', [$poste->getId()->toRfc4122()]);
        $this->assertSame(200, $this->appel(null, "/api/launch/$jeu", methode: 'GET')['statut']);
        $this->refus($this->appel(null, "/api/launch/$jeu/joueur"), 401, 'NON_IDENTIFIE');
        $this->assertFalse($this->vaut($jeton));
    }

    /** Badge effacé ou désactivé sans passer par le service : la session ne vaut plus, et ne revit pas si on le lui redonne. */
    public function testSessionLieeAuPretDuBadge(): void
    {
        [$poste, $ecran] = $this->poste();
        $joueur = $this->compte()['joueur'];
        $numero = $this->badge($joueur);
        $r = $this->passer($ecran, $numero);
        $id = (string) $this->rfid($numero)->getId();
        $this->sql('UPDATE rfid SET is_active = false WHERE id = ?', [$id]);
        $this->assertSame([false, 'libre'], [$this->vaut($r['token']), $this->etat($ecran)['etat']]);
        $this->sql("UPDATE rfid SET is_active = true, attribue_at = attribue_at + interval '1 minute' WHERE id = ?", [$id]);
        $this->assertFalse($this->vaut($r['token']), 'prêté de nouveau');

        // Poste effacé sans passer par l'admin (exposition supprimée)
        $this->sql("UPDATE rfid SET attribue_at = attribue_at - interval '1 hour' WHERE id = ?", [$id]);
        $this->assertTrue($this->vaut($r['token']));
        $this->sql('DELETE FROM poste WHERE id = ?', [(string) $poste->getId()]);
        $this->assertFalse($this->vaut($r['token']), 'poste supprimé');
    }

    public function testDureeDUneSession(): void
    {
        [$poste, $ecran] = $this->poste();
        $numero = $this->badge($this->compte()['joueur']);
        $debut = time() - 11 * 3600 - 50 * 60;
        $this->passer($ecran, $numero);
        $dater = fn (string $colonne, int $date) => $this->sql("UPDATE visiteur_appareil SET $colonne = ? WHERE poste_id = ?", [date('Y-m-d H:i:s', $date), (string) $poste->getId()]);
        $this->sql("UPDATE rfid SET attribue_at = attribue_at - interval '1 day' WHERE id = ?", [(string) $this->rfid($numero)->getId()]);

        $dater('poste_depuis', $debut);
        $r = $this->etat($ecran);
        $this->assertEqualsWithDelta($debut + 12 * 3600, strtotime($r['expiresAt']), 2, '12 h depuis le badge, quel que soit le nombre de pages ouvertes');
        $dater('poste_depuis', $debut - 3600);
        $this->assertSame('libre', $this->etat($ecran)['etat'], 'plus de 12 h');
        $dater('poste_depuis', time() - 60);
        $dater('last_seen_at', time() - 31 * 60);
        $this->assertSame('libre', $this->etat($ecran)['etat'], 'plus de 30 min sans activité');
    }

    public function testNombreDEssaisLimite(): void
    {
        [, $ecran] = $this->poste();
        $bon = $this->badge($this->compte()['joueur']);
        $journal = $this->journal();
        for ($i = 0; $i < 20; ++$i) {
            $this->refus($this->passer($ecran, strtoupper(bin2hex(random_bytes(4)))), 404, 'BADGE_INCONNU');
        }
        $this->refus($this->passer($ecran, $bon), 429, 'TROP_DE_TENTATIVES', 'même avec un bon badge');
        $this->assertCount(1, array_filter($journal->getRecords(), static fn ($l): bool => str_contains($l->message, 'non reconnus')), 'une alerte');
        $this->assertSame(201, $this->appel($ecran, '/api/visiteur/invite', ['pseudo' => 'Sans badge'])['statut'], 'jouer sans badge reste possible');

        // Autre écran : son propre compte, 30 passages de toute sorte par minute
        [, $autre] = $this->poste('B');
        for ($i = 0; $i < 30; ++$i) {
            $this->assertSame(200, $this->passer($autre, $bon)['statut']);
        }
        $this->refus($this->passer($autre, $bon), 429, 'TROP_DE_TENTATIVES', 'badge laissé sur le lecteur');
    }

    /** Un jeu passe par son lancement : le dernier ouvert sur un poste, et rien d'autre. */
    public function testDepuisUnJeu(): void
    {
        [$poste, $ecran] = $this->poste();
        $ana = $this->passer($ecran, $this->badge($this->compte('Ana')['joueur']));
        $bob = $this->badge($this->compte('Bob')['joueur']);
        $premier = $this->lancer($ecran, $poste, $ana['token']);
        $jeu = $this->lancer($ecran, $poste, $ana['token']);

        $this->refus($this->appel(null, "/api/launch/$premier/badge", ['numero' => $bob], entetes: []), 403, 'POSTE_REQUIS', 'ancien lancement');
        $this->refus($this->appel(null, '/api/launch/'.$this->lancer(null, $poste).'/badge', ['numero' => $bob]), 403, 'POSTE_REQUIS', 'lancé d\'ailleurs');
        $this->refus($this->appel(null, "/api/launch/$jeu/badge", []), 400, 'VALIDATION');
        $this->refus($this->appel(null, "/api/launch/$jeu/badge", ['numero' => 'A1B2C3']), 404, 'BADGE_INCONNU');
        $this->assertSame('occupe', $this->appel(null, "/api/launch/$jeu/badge", ['numero' => $bob], entetes: [])['etat']);
        $this->assertSame(204, $this->appel(null, "/api/launch/$premier/fin")['statut']);
        $this->assertTrue($this->vaut($ana['token']), 'fin d\'un ancien jeu : sans effet');

        $this->appel(null, "/api/launch/$jeu/badge", ['numero' => $bob, 'remplacer' => true]);
        $this->assertSame(['etat' => 'connecte'], json_decode(end($this->reponses), true), 'ni joueur ni jeton');
        $this->assertSame('Bob', $this->etat($ecran)['visiteur']['pseudo']);
        $this->assertSame(204, $this->appel(null, "/api/launch/$jeu/fin")['statut']);
        $this->assertSame('Bob', $this->etat($ecran)['visiteur']['pseudo'], 'le joueur du lancement a changé : Bob reste');

        $jeu = $this->lancer($ecran, $poste, $this->etat($ecran)['token']);
        $this->sql('UPDATE launch_token SET expires_at = ? WHERE token = ?', ['2020-01-01 00:00:00', $jeu]);
        $this->refus($this->appel(null, "/api/launch/$jeu/badge", ['numero' => $bob]), 410, 'LIEN_EXPIRE');
        $jeu = $this->lancer($ecran, $poste, $this->etat($ecran)['token']);
        $this->appel(null, "/api/launch/$jeu/fin");
        $this->assertSame('libre', $this->etat($ecran)['etat']);
    }

    /** Le joueur de l'écran est remis au jeu une fois, dans les 2 minutes, avec un jeton qui ne sert qu'à jouer. */
    public function testJoueurRemisAuJeu(): void
    {
        foreach ([ReglagesPortail::SUR_PLACE, ReglagesPortail::EN_LIGNE] as $n => $mode) {
            [$poste, $ecran] = $this->poste('M'.$n, $mode);
            ['email' => $email] = $this->compte();
            $page = $this->appel($ecran, '/api/visiteur/connexion', ['email' => $email, 'motDePasse' => 'secret-123']);
            $jeu = $this->lancer($ecran, $poste, $page['token']);
            $r = $this->appel(null, "/api/launch/$jeu/joueur");
            $this->assertSame([200, 'Zoé'], [$r['statut'], $r['visiteur']['pseudo'] ?? null], $mode);
            $this->assertArrayNotHasKey('appareil', $r);
            $this->assertSame([200, 403], [$this->appel(null, '/api/visiteur/moi', jeton: $r['token'], methode: 'GET')['statut'], $this->appel(null, '/api/visiteur/moi/profil', jeton: $r['token'], methode: 'GET')['statut']]);
            $renouvele = $this->appel(null, '/api/visiteur/renouveler', jeton: $r['token'])['token'];
            $this->refus($this->appel(null, '/api/visiteur/moi/profil', jeton: $renouvele, methode: 'GET'), 403, 'NON_AUTORISE', 'renouvelé, toujours limité');
            $this->assertSame(200, $this->appel(null, "/api/launch/$jeu/visiteur", jeton: $r['token'])['statut']);
            $this->refus($this->appel(null, "/api/launch/$jeu/joueur"), 401, 'NON_IDENTIFIE', 'une seule fois');

            $jeu = $this->lancer($ecran, $poste, $page['token']);
            $this->sql('UPDATE launch_token SET remise_joueur_avant = ? WHERE token = ?', [date('Y-m-d H:i:s', time() - 1), $jeu]);
            $this->refus($this->appel(null, "/api/launch/$jeu/joueur"), 401, 'NON_IDENTIFIE', 'délai passé');
            $jeu = $this->lancer($ecran, $poste, $page['token']);
            $this->appel($ecran, '/api/visiteur/invite', ['pseudo' => 'Suivant']);
            $this->refus($this->appel(null, "/api/launch/$jeu/joueur"), 401, 'NON_IDENTIFIE', 'le joueur de l\'écran a changé');
        }
    }

    /** Jeu ouvert sans joueur, qui envoie se connecter au portail de l'écran : au retour, le joueur lui est remis, et à lui seul. */
    public function testJoueurConnecteAuPortailPendantLeLancement(): void
    {
        [$poste, $ecran] = $this->poste(mode: ReglagesPortail::EN_LIGNE);
        [, $autreEcran] = $this->poste('B');
        $jeu = $this->lancer($ecran, $poste);
        $numero = $this->badge($this->compte()['joueur']);
        $jeton = $this->passer($ecran, $numero)['token'];
        foreach ([null, $autreEcran] as $ailleurs) {
            $this->appel($ailleurs, "/api/launch/$jeu/visiteur", jeton: $jeton);
            $this->refus($this->appel(null, "/api/launch/$jeu/joueur"), 401, 'NON_IDENTIFIE', 'pas depuis cet écran');
        }
        $this->assertSame(200, $this->appel($ecran, "/api/launch/$jeu/visiteur", jeton: $jeton)['statut']);
        $this->assertSame('Zoé', $this->appel(null, "/api/launch/$jeu/joueur")['visiteur']['pseudo'] ?? null);
        $this->refus($this->appel(null, "/api/launch/$jeu/joueur"), 401, 'NON_IDENTIFIE', 'une seule fois');
    }

    /** Badge passé sur un écran qui ouvre une étape : le jeu se lance, avec le joueur ; écran libre : la page de l'étape. */
    public function testBadgePuisJeuDirectement(): void
    {
        [$poste, $ecran] = $this->poste();
        $this->em()->clear();
        $poste = $this->em()->find(Poste::class, $poste->getId());
        $poste->setDestination(Poste::ETAPE)->setEtape($poste->getExposition()->getParcours()->first()->getParcoursInteractifs()->first());
        $this->em()->flush();
        $ouvre = function () use ($ecran): string {
            $this->appel($ecran, '/poste', methode: 'GET');
            $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));

            return (string) $this->client->getResponse()->headers->get('Location');
        };
        $this->assertStringStartsWith('/expositions/', $ouvre());
        $this->passer($ecran, $this->badge($this->compte()['joueur']));
        $this->assertStringStartsWith('https://jeu.test/?nv=', $jeu = $ouvre());
        parse_str((string) parse_url($jeu, \PHP_URL_QUERY), $requete);
        $this->assertSame('Zoé', $this->appel(null, "/api/launch/{$requete['nv']}/joueur")['visiteur']['pseudo'] ?? null);
    }

    /** Un nom donné dans le jeu prend l'écran, comme sur le portail ; la session d'un téléphone, jamais. */
    public function testInviteIdentifieDansLeJeu(): void
    {
        [$poste, $ecran] = $this->poste();
        $telephone = $this->compte()['jeton'];
        $this->sql("UPDATE visiteur_appareil SET created_at = created_at - interval '1 hour' WHERE poste_id IS NULL AND created_at > now() - interval '1 minute'", []);
        $jeu = $this->lancer($ecran, $poste);
        $this->assertSame(200, $this->appel(null, "/api/launch/$jeu/visiteur", jeton: $telephone)['statut']);
        $this->assertSame('libre', $this->etat($ecran)['etat'], 'lien ouvert sur un téléphone');
        $this->assertTrue($this->vaut($telephone));

        $invite = $this->appel(null, '/api/visiteur/invite', ['pseudo' => 'Nina'])['token'];
        $this->assertSame(200, $this->appel(null, "/api/launch/$jeu/visiteur", jeton: $invite)['statut']);
        $this->assertSame('Nina', $this->etat($ecran)['visiteur']['pseudo']);
        $this->appel(null, "/api/launch/$jeu/fin");
        $this->assertFalse($this->vaut($invite));
    }

    /** Jeu d'une exposition en ligne ouvert sur un écran du musée : appareil partagé, donc mode borne. */
    public function testModeBorneDUnPosteSurPlace(): void
    {
        [, $musee] = $this->poste();
        [$enLigne, $ecranEnLigne] = $this->poste('B', ReglagesPortail::EN_LIGNE);
        $config = fn (?string $ecran): bool => $this->appel(null, '/api/launch/'.$this->lancer($ecran, $enLigne), methode: 'GET')['config']['modeBorne'];
        $this->assertSame([true, false, false], [$config($musee), $config($ecranEnLigne), $config(null)]);
    }

    /** Un jeton de badge emporté hors de l'écran n'ouvre jamais une session avec les droits du compte. */
    public function testUnBadgeNeDonnePasLeCompte(): void
    {
        [$poste, $ecran] = $this->poste('B', ReglagesPortail::EN_LIGNE);
        $jeton = $this->passer($ecran, $this->badge($this->compte()['joueur']))['token'];
        $this->refus($this->appel(null, '/api/launch/'.$this->lancer(null, $poste, $jeton).'/joueur'), 401, 'NON_IDENTIFIE', 'lancé hors de l\'écran');
        $anonyme = $this->lancer(null, $poste);
        $this->assertSame(200, $this->appel(null, "/api/launch/$anonyme/visiteur", jeton: $jeton)['statut']);
        $this->refus($this->appel(null, "/api/launch/$anonyme/joueur"), 401, 'NON_IDENTIFIE', 'rattaché à un lancement d\'ailleurs');
    }

    public function testEnregistrerDesBadges(): void
    {
        $this->login($this->client);
        $groupe = (new RfidGroupe())->setNom('Visites '.$this->s);
        $this->em()->persist($groupe);
        $this->em()->flush();
        $passer = function (string $numero) use ($groupe): string {
            $page = $this->client->request('GET', '/admin/rfid/enregistrer?groupe='.$groupe->getId());
            $this->client->submit($page->filter('form[method="post"]')->last()->form(), ['numero' => $numero]);
            $this->assertResponseRedirects('/admin/rfid/enregistrer?groupe='.$groupe->getId());
            $page = $this->client->followRedirect();
            $this->assertSame('', (string) $page->filter('#numero')->attr('value'));
            $this->assertSame((string) $groupe->getId(), $page->filter('#groupe option[selected]')->attr('value'), 'groupe gardé');

            return $page->filter('.alert')->text();
        };
        [$a, $b] = [strtoupper(bin2hex(random_bytes(3))), strtoupper(bin2hex(random_bytes(7)))];
        $this->assertStringContainsString('enregistré dans', $passer($a));
        $passer($b);
        $repere = (int) substr((string) $this->rfid($a)->getLibelle(), \strlen('Badge '));
        $this->assertGreaterThan(0, $repere);
        $this->assertSame(['Badge '.($repere + 1), $groupe->getNom()], [$this->rfid($b)->getLibelle(), $this->rfid($b)->getGroupe()->getNom()]);
        $this->assertStringContainsString("déjà enregistré (Badge $repere)", $passer(strtolower($a)));
        $this->assertStringContainsString('illisible', $passer('pas un badge'));
        $this->client->request('POST', '/admin/rfid/enregistrer', ['numero' => $a, '_token' => 'faux']);
        $this->assertResponseStatusCodeSame(403);
    }

    /** Liste des postes : occupé ou libre, jamais qui ; un organisateur ne ferme que chez lui. */
    public function testListeDesPostes(): void
    {
        [$sien, $ecran] = $this->poste('A', organisateur: $org = (new Organisateur())->setLibelle('Org A '.$this->s));
        [$autre, $ecranB] = $this->poste('B', organisateur: (new Organisateur())->setLibelle('Org B '.$this->s));
        foreach ([$ecran, $ecranB] as $n => $e) {
            $jetons[] = $this->passer($e, $this->badge($this->compte('Pseudo'.$this->s)['joueur']))['token'];
        }
        $this->client->getCookieJar()->clear();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->em()->find(Organisateur::class, $org->getId()));
        $page = $this->client->request('GET', '/admin/postes');
        $this->assertStringContainsString('Un joueur en place', $page->filter('table')->text());
        $this->assertStringNotContainsString('Pseudo'.$this->s, $page->html());
        $formulaire = $page->filter('form[action$="/fermer-session"]');
        $this->assertCount(1, $formulaire);
        $this->client->request('POST', '/admin/postes/'.$autre->getId().'/fermer-session', ['_token' => $formulaire->filter('input[name="_token"]')->attr('value')]);
        $this->assertResponseStatusCodeSame(403);
        $this->client->submit($formulaire->form());
        $this->assertStringContainsString('Libre', $this->client->followRedirect()->filter('table')->text());
        $this->assertSame([false, true], array_map($this->vaut(...), $jetons));
    }

    /** « Un joueur à la fois » est une règle du service, pas de la base : plusieurs badges par partie viendront plus tard. */
    public function testPasDeContrainteUniqueEnBase(): void
    {
        [$poste] = $this->poste();
        foreach ([1, 2] as $n) {
            $visiteur = (new Visiteur())->setPseudoSon('J'.$n)->setIsAnonyme(true)->setType('invite');
            $this->em()->persist($visiteur);
            $this->em()->persist((new VisiteurAppareil($visiteur, hash('sha256', random_bytes(8)), new \DateTimeImmutable()))->installer($poste, new \DateTimeImmutable()));
        }
        $this->em()->flush();
        $this->assertCount(2, $this->em()->getRepository(VisiteurAppareil::class)->findBy(['poste' => $poste, 'revokedAt' => null]));
    }
}
