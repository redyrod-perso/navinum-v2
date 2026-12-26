<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Partie\Parties;
use App\Partie\PartiesOuvertes;
use App\Portail\EnCeMoment;
use App\Service\LaunchService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * #498 (#401 1/7) : parties ouvertes. L'hôte qui se montre aux autres ouvre sa partie (réglages ou création) ; elle est
 * listée sur le portail pour les comptes qui se montrent (le nombre seul pour les autres), rejointe sans code par son
 * identifiant opaque, annoncée et retirée en temps réel sur le canal de présence, comptée dans la présence. Générique :
 * aucun jeu.
 */
class PartiesOuvertesTest extends WebTestCase
{
    private KernelBrowser $client;
    /** @var list<Update> */
    private array $publiees = [];
    private Interactif $jeu;
    /** @var list<string> parties créées, supprimées à la fin */
    private array $parties = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
        static::getContainer()->set('http_client', new MockHttpClient(fn (): MockResponse => new MockResponse((string) json_encode(['subscriptions' => []]))));
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE);
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE_PARTIES);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Jeu ouvert '.bin2hex(random_bytes(3)));
        $em->persist($this->jeu);
        $em->flush();
    }

    protected function tearDown(): void
    {
        try {
            $parties = static::getContainer()->get(Parties::class);
            foreach ($this->parties as $id) {
                $parties->delete($id);
            }
        } finally {
            parent::tearDown();
        }
    }

    private function appel(string $methode, string $url, ?string $jeton = null, ?array $corps = null): array
    {
        $this->client->request($methode, $url, server: array_filter(['HTTP_AUTHORIZATION' => $jeton ? 'Bearer '.$jeton : null, 'CONTENT_TYPE' => 'application/json']), content: null === $corps ? '' : (string) json_encode($corps));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true), 'brut' => (string) $this->client->getResponse()->getContent()];
    }

    /** Compte (qui se montre ou non) ; renvoie [jeton, identifiant]. */
    private function compte(string $pseudo, bool $montrer = true): array
    {
        $r = $this->appel('POST', '/api/visiteur/inscription', null, ['email' => 'ouverte-'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => $pseudo, 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['status'], $r['brut']);
        $profil = $this->appel('PATCH', '/api/visiteur/moi/profil', $r['body']['token'], ['montrerAuxAutres' => $montrer]);
        $this->assertSame(200, $profil['status'], $profil['brut']);

        return [$r['body']['token'], $profil['body']['id']];
    }

    /** Partie privée de `$jeton` sur le jeu du test ; renvoie [identifiant de groupe, réponse]. */
    private function partie(string $jeton, string $nom, array $autres = []): array
    {
        $r = $this->appel('POST', '/api/session/create', $jeton, ['playerName' => $nom, 'prive' => true, 'interactif' => $this->jeu->getId()->toRfc4122()] + $autres);
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->parties[] = Parties::id($r['body']['sessionId'], $r['body']['session']['interactif']);

        return [$r['body']['sessionId'], $r['body']];
    }

    private function chemin(string $id, string $suite): string
    {
        return '/api/session/'.rawurlencode($id).$suite.'?interactif='.$this->jeu->getId()->toRfc4122();
    }

    private function ouvrir(string $id, string $jeton, bool $ouverte = true): array
    {
        return $this->appel('POST', $this->chemin($id, '/reglages'), $jeton, ['ouverte' => $ouverte]);
    }

    private function liste(string $jeton): array
    {
        $r = $this->appel('GET', '/api/portail/parties-ouvertes?interactif='.$this->jeu->getId()->toRfc4122(), $jeton);
        $this->assertSame(200, $r['status'], $r['brut']);

        return $r['body'];
    }

    /** Événements `partie.ouverte` / `partie.fermee` publiés sur le canal de présence. */
    private function annonces(): array
    {
        $types = [];
        foreach ($this->publiees as $update) {
            $donnees = json_decode($update->getData(), true);
            if ([EnCeMoment::TOPIC] === $update->getTopics() && str_starts_with((string) ($donnees['type'] ?? ''), 'partie.')) {
                $this->assertTrue($update->isPrivate(), 'canal privé');
                $types[] = [$donnees['type'], $donnees['donnees']];
            }
        }

        return $types;
    }

    public function testLHoteOuvreSaPartieQuiEstListeeEtRejointeSansCode(): void
    {
        [$hote, $hoteId] = $this->compte('Hôte');
        [$lea, $leaId] = $this->compte('Léa');
        // Genre (#669) : renseigné, il ne doit apparaître ni dans la partie, ni dans la liste
        $this->assertSame('femme', $this->appel('PATCH', '/api/visiteur/moi/profil', $hote, ['genre' => 'femme'])['body']['genre']);
        [$id, $creee] = $this->partie($hote, 'Hôte');
        $this->assertStringNotContainsString('femme', (string) json_encode($creee));
        $this->assertNull($creee['session']['ouverte'], 'fermée par défaut');
        $this->assertSame(0, $this->liste($lea)['total']);

        $r = $this->ouvrir($id, $hote);
        $this->assertSame(200, $r['status'], $r['brut']);
        $ouverte = $r['body']['session']['ouverte'];
        $this->assertMatchesRegularExpression('/^[0-9a-f]{24}$/', $ouverte['id']);
        $this->assertArrayNotHasKey('ouverteAnnoncee', $r['body']['session'], 'drapeau interne');
        $this->assertSame([['partie.ouverte', ['interactif' => $this->jeu->getId()->toRfc4122(), 'exposition' => null]]], $this->annonces());

        // Vue par Léa : la partie, sans code ni identifiant de visiteur ; l'hôte ne voit pas la sienne
        $vue = $this->liste($lea);
        $this->assertSame(1, $vue['total']);
        $partie = $vue['parties'][0];
        $this->assertSame(['id', 'interactif', 'etape', 'exposition', 'jeu', 'titre', 'rendezVous', 'hote', 'joueurs', 'max', 'depuis', 'lien'], array_keys($partie));
        $this->assertSame([$ouverte['id'], $this->jeu->getLibelle(), 'Hôte', 1, 8, null], [$partie['id'], $partie['jeu'], $partie['hote']['pseudo'], $partie['joueurs'], $partie['max'], $partie['lien']]);
        $this->assertSame(['pseudo', 'avatar', 'avatarReglages'], array_keys($partie['hote']), 'de quoi dessiner son avatar (#500), rien d\'autre');
        $code = static::getContainer()->get(Parties::class)->get($this->parties[0])['code'];
        $brut = $this->appel('GET', '/api/portail/parties-ouvertes', $lea)['brut'];
        $this->assertStringNotContainsString('femme', $brut, 'genre jamais montré');
        foreach ([$code, $hoteId, $leaId, $id] as $secret) {
            $this->assertStringNotContainsString($secret, $brut, 'jamais le code, le groupe ni un visiteur');
        }
        $this->assertSame(0, $this->liste($hote)['total'], 'pas la partie où l\'on joue déjà');
        $this->assertSame(0, $this->appel('GET', '/api/portail/parties-ouvertes?interactif='.$this->jeu->getId()->toRfc4122().'&exposition=00000000-0000-7000-8000-000000000000', $lea)['body']['total'], 'filtre par exposition');

        // Léa rejoint sans code ; elle est marquée « arrivée par les parties ouvertes »
        $entree = $this->appel('POST', '/api/session/ouverte/'.$ouverte['id'].'/join', $lea, ['playerName' => 'Léa']);
        $this->assertSame(200, $entree['status'], $entree['brut']);
        $this->assertSame($id, $entree['body']['sessionId']);
        $this->assertSame(['Hôte', 'Léa'], array_column($entree['body']['session']['players'], 'name'));
        $this->assertTrue($entree['body']['session']['players'][1]['ouverte']);
        $this->assertArrayNotHasKey('ouverte', $entree['body']['session']['players'][0]);
        $this->assertArrayHasKey('jeton', $entree['body']['mercure']);
        [$tiers] = $this->compte('Tiers');
        $this->assertSame([1, 2], [$this->liste($tiers)['total'], $this->liste($tiers)['parties'][0]['joueurs']], 'toujours listée pour les autres');
        $this->assertCount(1, $this->annonces(), 'une arrivée ne la réannonce pas');

        // Démarrage : retirée de la liste, annoncée fermée
        $this->assertSame(200, $this->appel('POST', $this->chemin($id, '/start'), $hote)['status']);
        $this->assertSame(0, $this->liste($tiers)['total']);
        $this->assertSame('partie.fermee', array_column($this->annonces(), 0)[1] ?? null);
        $plusOuverte = $this->appel('POST', '/api/session/ouverte/'.$ouverte['id'].'/join', $tiers, ['playerName' => 'Tiers']);
        $this->assertSame([404, 'SESSION_INTROUVABLE'], [$plusOuverte['status'], $plusOuverte['body']['code']]);
    }

    public function testSeulsLesComptesQuiSeMontrentOuvrentVoientEtRejoignent(): void
    {
        [$cache] = $this->compte('Caché', false);
        [$id] = $this->partie($cache, 'Caché');
        $refus = $this->ouvrir($id, $cache);
        $this->assertSame([409, 'PROFIL_CACHE'], [$refus['status'], $refus['body']['code']]);
        $creation = $this->appel('POST', '/api/session/create', $cache, ['playerName' => 'Caché', 'prive' => true, 'ouverte' => true, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $this->assertSame([409, 'PROFIL_CACHE'], [$creation['status'], $creation['body']['code']], 'ni à la création');

        [$hote] = $this->compte('Hôte');
        [$idHote, $creee] = $this->partie($hote, 'Hôte', ['ouverte' => true]);
        $this->assertNotNull($creee['session']['ouverte'], 'ouverte dès la création');
        $ouverte = $creee['session']['ouverte']['id'];

        // Compte caché : le nombre seulement ; invité ou anonyme : 401
        $vue = $this->appel('GET', '/api/portail/parties-ouvertes?interactif='.$this->jeu->getId()->toRfc4122(), $cache);
        $this->assertSame([403, 'PROFIL_CACHE', 1], [$vue['status'], $vue['body']['code'], $vue['body']['total']]);
        $this->assertStringContainsString('"parEtape":{}', $vue['brut'], 'partie hors d\'une étape : dans le total seulement');
        $this->assertArrayNotHasKey('parties', $vue['body']);
        $this->assertSame(401, $this->appel('GET', '/api/portail/parties-ouvertes')['status']);
        $invite = $this->appel('POST', '/api/visiteur/invite', null, ['pseudo' => 'Invité']);
        $this->assertSame(401, $this->appel('GET', '/api/portail/parties-ouvertes', $invite['body']['token'])['status'], 'un invité : refusé (le nombre est dans la présence)');

        $rejoindre = $this->appel('POST', '/api/session/ouverte/'.$ouverte.'/join', $cache, ['playerName' => 'Caché']);
        $this->assertSame([403, 'PROFIL_CACHE'], [$rejoindre['status'], $rejoindre['body']['code']]);
        $this->assertSame(401, $this->appel('POST', '/api/session/ouverte/'.$ouverte.'/join', null, ['playerName' => 'X'])['status']);
        [$lea] = $this->compte('Léa');
        $this->assertSame(400, $this->appel('POST', '/api/session/ouverte/'.$ouverte.'/join', $lea, [])['status'], 'nom du joueur requis');
        $this->assertSame(404, $this->appel('POST', '/api/session/ouverte/'.str_repeat('a', 24).'/join', $lea, ['playerName' => 'Léa'])['status'], 'identifiant inconnu');
        $this->assertSame(404, $this->appel('POST', '/api/session/ouverte/'.rawurlencode($idHote).'/join', $lea, ['playerName' => 'Léa'])['status'], 'jamais par le nom du groupe');

        // L'hôte qui se cache ensuite : sa partie n'est plus listée ni rejointe
        $this->assertSame(200, $this->appel('PATCH', '/api/visiteur/moi/profil', $hote, ['montrerAuxAutres' => false])['status']);
        $this->assertSame(0, $this->liste($lea)['total']);
        $this->assertSame(404, $this->appel('POST', '/api/session/ouverte/'.$ouverte.'/join', $lea, ['playerName' => 'Léa'])['status']);
    }

    public function testReglagesReservesALHoteEtInterrupteurEteint(): void
    {
        [$hote] = $this->compte('Hôte');
        [$lea] = $this->compte('Léa');
        [$id, $creee] = $this->partie($hote, 'Hôte');
        $code = $creee['session']['code'];
        $this->assertSame(200, $this->appel('POST', '/api/session/code/'.$code.'/join', $lea, ['playerName' => 'Léa'])['status']);
        $this->assertSame([403, 'NON_LEADER'], [$this->ouvrir($id, $lea)['status'], $this->ouvrir($id, $lea)['body']['code']]);
        $this->assertSame(400, $this->appel('POST', $this->chemin($id, '/reglages'), $hote, ['ouverte' => 'oui'])['status']);

        $this->assertSame(200, $this->ouvrir($id, $hote)['status']);
        [$tiers] = $this->compte('Tiers');
        $this->assertSame(1, $this->liste($tiers)['total']);
        $ferme = $this->ouvrir($id, $hote, false);
        $this->assertSame(200, $ferme['status']);
        $this->assertNull($ferme['body']['session']['ouverte']);
        $this->assertSame(0, $this->liste($tiers)['total']);
        $this->assertSame(['partie.ouverte', 'partie.fermee'], array_column($this->annonces(), 0));
    }

    public function testPartiePleineOuDisperseeRetireeDeLaListe(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu->setVariable((string) json_encode(['type' => 'object', 'properties' => [], 'x-navinum' => ['joueurs' => ['max' => 2]]]));
        $em->flush();
        [$hote] = $this->compte('Hôte');
        [$lea] = $this->compte('Léa');
        [$tom] = $this->compte('Tom');
        [$id, $creee] = $this->partie($hote, 'Hôte', ['ouverte' => true]);
        $ouverte = $creee['session']['ouverte']['id'];
        $this->assertSame(1, $this->liste($tom)['total']);
        $this->assertSame(200, $this->appel('POST', '/api/session/ouverte/'.$ouverte.'/join', $lea, ['playerName' => 'Léa'])['status']);
        $this->assertSame(0, $this->liste($tom)['total'], 'pleine');
        $this->assertSame(404, $this->appel('POST', '/api/session/ouverte/'.$ouverte.'/join', $tom, ['playerName' => 'Tom'])['status']);
        $this->assertSame(['partie.ouverte', 'partie.fermee'], array_column($this->annonces(), 0));

        // Léa part : une place se libère, la partie revient dans la liste
        $this->assertSame(200, $this->appel('POST', $this->chemin($id, '/leave'), $lea)['status']);
        $this->assertSame(1, $this->liste($tom)['total']);
        // L'hôte part à son tour : plus personne, partie supprimée et annoncée fermée
        $this->assertSame(200, $this->appel('POST', $this->chemin($id, '/leave'), $hote)['status']);
        $this->assertSame(0, $this->liste($tom)['total']);
        $this->assertSame(['partie.ouverte', 'partie.fermee', 'partie.ouverte', 'partie.fermee'], array_column($this->annonces(), 0));
    }

    public function testLienVersLEtapeEtNombreDansLaPresence(): void
    {
        [$hote] = $this->compte('Hôte');
        [$lea] = $this->compte('Léa');
        // Après les requêtes (gestionnaire d'entités remis à zéro) : le jeu est relu
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, $this->jeu->getId());
        $s = bin2hex(random_bytes(3));
        $expo = (new Exposition())->setLibelle("Expo ouverte $s");
        $parcours = (new Parcours())->setLibelle("Parcours ouvert $s")->addExposition($expo);
        $etape = $parcours->addInteractif($jeu);
        $em->persist($expo);
        $em->persist($parcours);
        $em->flush();
        $jeton = static::getContainer()->get(LaunchService::class)->createToken($jeu, $etape)->getToken();
        [$groupe, $creee] = $this->partie($hote, 'Hôte', ['launchToken' => $jeton, 'ouverte' => true]);
        $this->assertSame([$etape->getId()->toRfc4122(), $expo->getId()->toRfc4122()], [$creee['session']['etape'], $creee['session']['exposition']], 'la partie garde l\'étape de son lancement');

        $partie = $this->liste($lea)['parties'][0];
        $this->assertSame($expo->getId()->toRfc4122(), $partie['exposition']);
        $this->assertSame([$this->jeu->getLibelle(), "Parcours ouvert $s"], [$partie['jeu'], $partie['titre']], 'nom de l\'étape de la partie (#591)');
        $this->assertStringEndsWith('/expositions/'.$expo->getSlug().'/'.$parcours->getSlug().'/'.$etape->getSlug().'?nvouverte='.$partie['id'], $partie['lien']);
        $this->assertSame(1, $this->appel('GET', '/api/portail/parties-ouvertes?exposition='.$expo->getId()->toRfc4122(), $lea)['body']['total']);
        $this->assertSame([['partie.ouverte', ['interactif' => $this->jeu->getId()->toRfc4122(), 'exposition' => $expo->getId()->toRfc4122()]]], $this->annonces());

        // Le nombre, pour tous, dans la présence (borne comprise), en tout et par étape (#500)
        $parEtape = [$etape->getId()->toRfc4122() => 1];
        $nombres = $this->appel('GET', '/api/portail/presence')['body'];
        $this->assertSame([1, $parEtape], [$nombres['parties'], $nombres['partiesParEtape']]);
        $this->assertSame(['total' => 1, 'parEtape' => $parEtape], static::getContainer()->get(PartiesOuvertes::class)->nombres($expo->getId()->toRfc4122()));
        [$cache] = $this->compte('Caché', false);
        $vue = $this->appel('GET', '/api/portail/parties-ouvertes?exposition='.$expo->getId()->toRfc4122(), $cache)['body'];
        $this->assertSame([1, $parEtape], [$vue['total'], $vue['parEtape']]);

        // Refermée : le nombre suit tout de suite, sans attendre la fin du cache
        $this->assertSame(200, $this->ouvrir($groupe, $hote, false)['status']);
        $nombres = $this->appel('GET', '/api/portail/presence');
        $this->assertSame([0, []], [$nombres['body']['parties'], $nombres['body']['partiesParEtape']]);
        $this->assertStringContainsString('"partiesParEtape":{}', $nombres['brut']);
    }
}
