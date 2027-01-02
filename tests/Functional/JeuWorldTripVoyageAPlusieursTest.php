<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\ParcoursInteractif;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * WorldTrip, voyage à plusieurs (#406, partie 2/2), avec le VRAI manifeste et les vraies missions du jeu de données :
 * Léa (leader) et Tom jouent le voyage dans une seule partie (variante `@voyage`, démarrée sans épreuve). Chaque
 * mission est une épreuve **partagée** de cette partie (`x-navinum.partie.enchainement`), lancée par le leader : une
 * étape réglée par l'un l'est pour l'équipe (sa bonne réponse et son explication révélées à tous), les indices sont
 * communs, et chacun reçoit ses XP (`mission.terminee` : étapes de la mission, indices de l'équipe comptés une fois, #530).
 */
class JeuWorldTripVoyageAPlusieursTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '321b5d33-b5da-446b-9b93-089f113df25a';
    private const ROSA = '/destinations/0/missions/0/etapes';
    private const MARCO = '/destinations/1/missions/0/etapes';

    private KernelBrowser $client;
    private string $groupe;
    /** @var array<string, string> jeton de lancement de chaque joueur (un appareil chacun) */
    private array $jetons = [];
    private MockClock $horloge;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-16 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        $this->chargerJeu('worldtrip');
        $this->chargerJeu('voyages-test');
        $this->groupe = 'Voyage '.bin2hex(random_bytes(4));

        // Un voyage de deux destinations : le marché (mission de Rosa) puis le village (mission de Marco)
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, self::ID);
        $placements = [];
        foreach ($em->getRepository(ParcoursInteractif::class)->findBy(['interactif' => $jeu]) as $placement) {
            $placements[$placement->getEffectiveConfig()['destinations'][0]['scene']] = $placement;
        }
        ksort($placements);
        $this->assertSame(['bordeaux', 'la-rochelle', 'lyon', 'marche', 'marseille', 'nantes', 'paris', 'village'], array_keys($placements), 'un placement par voyage');
        $destinations = [$placements['marche']->getEffectiveConfig()['destinations'][0], $placements['village']->getEffectiveConfig()['destinations'][0]];
        $placements['marche']->setConfig(['destinations' => $destinations] + ($placements['marche']->getConfig() ?? []));
        foreach (['Lea', 'Tom'] as $joueur) {
            $lancement = new LaunchToken($jeu, $placements['marche']);
            $em->persist($lancement);
            $this->jetons[$joueur] = $lancement->getToken();
        }
        $em->flush();
        $this->assertSame(['marche', 'village'], array_column($placements['marche']->getEffectiveConfig()['destinations'], 'scene'));
        foreach ($this->jetons as $joueur => $jeton) {
            $this->client->jsonRequest('POST', "/api/launch/$jeton/visiteur", [], $this->enTetesJoueur($this->client, $joueur));
            $this->assertResponseIsSuccessful();
        }
    }

    protected function tearDown(): void
    {
        try {
            static::getContainer()->get(EntityManagerInterface::class)->createQuery('DELETE FROM '.LaunchToken::class.' l WHERE l.token IN (:jetons)')
                ->setParameter('jetons', array_values($this->jetons))->execute();
            static::getContainer()->get(EntityManagerInterface::class)->clear();
            $this->retirerJeu('voyages-test');
            $this->retirerJeu('worldtrip');
        } finally {
            parent::tearDown();
        }
    }

    /** Appel de la partie de voyage, comme le jeu (lancement du voyage : sa configuration secrète). */
    private function appel(string $joueur, string $action, array $data = []): array
    {
        $url = 'create' === $action ? '/api/session/create' : '/api/session/'.rawurlencode($this->groupe).'/'.$action;
        $this->client->jsonRequest('POST', $url, $data + ['playerName' => $joueur, 'launchToken' => $this->jetons[$joueur]], $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true) ?? []];
    }

    private function repondre(string $joueur, int $etape, string $reponse): array
    {
        return $this->appel($joueur, 'verifier', ['reponse' => $reponse, 'element' => $etape])['body'];
    }

    /**
     * `mission.terminee` envoyé par chacun à la fin de la mission (`signalerFin()`) : ses gains. `$rang` : l'épreuve que
     * le jeu nomme (`epreuveRang`, #481), aucune si null.
     */
    private function fin(string $joueur, ?int $rang = null): array
    {
        $this->client->jsonRequest('POST', "/api/launch/{$this->jetons[$joueur]}/events", ['type' => 'mission.terminee', 'payload' => [
            'groupe' => $this->groupe, 'joueur' => $joueur, 'mission' => 'x', 'total' => 99, 'indices' => 0,
        ] + (null === $rang ? [] : ['epreuveRang' => $rang])], $this->enTetesJoueur($this->client, $joueur));
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true)['gamification'];
    }

    /**
     * #481 : Tom est hors ligne à la fin de la mission de Rosa et Léa lance aussitôt celle de Marco. Le `mission.terminee`
     * de Tom arrive pendant la mission de Marco : il nomme son épreuve (`epreuveRang` 1) et il est jugé sur la mission
     * de Rosa telle qu'à sa fin (mêmes XP que Léa), pas sur celle de Marco en cours. Au-delà de 10 min, plus rien.
     */
    public function testUnResultatEnvoyeEnRetardEstJugeSurSaMission(): void
    {
        $this->appel('Lea', 'create', ['sessionId' => $this->groupe]);
        $this->appel('Tom', 'join');
        $this->assertSame(200, $this->appel('Lea', 'start', ['variante' => '@voyage'])['status']);
        $this->assertSame(200, $this->appel('Lea', 'epreuve', ['epreuve' => self::ROSA, 'variante' => '@voyage'])['status']);
        $this->assertTrue($this->repondre('Tom', 0, '2')['juste']);
        $this->assertTrue($this->repondre('Tom', 1, '3')['juste']);
        $this->assertTrue($this->repondre('Lea', 2, 'marche/pres-fontaine')['juste']);
        $lea = $this->fin('Lea', 1);
        $this->assertNotSame([], $lea['xp']);

        // Léa lance la mission de Marco avant que l'envoi de Tom n'arrive ; Tom règle déjà une étape de Marco
        $this->horloge->sleep(30);
        $marco = $this->appel('Lea', 'epreuve', ['epreuve' => self::MARCO, 'variante' => '@voyage']);
        $this->assertSame(200, $marco['status']);
        $this->assertArrayNotHasKey('epreuvesRecentes', $marco['body']['session'], 'interne au serveur');
        $this->assertTrue($this->repondre('Tom', 0, '2')['juste']);

        $this->horloge->sleep(60);
        $tom = $this->fin('Tom', 1);
        $this->assertSame(array_column($lea['xp'], 'points'), array_column($tom['xp'], 'points'), 'jugé sur la mission de Rosa');
        $this->assertSame(array_column($lea['medailles'], 'libelle'), array_column($tom['medailles'], 'libelle'));
        $this->assertSame([], $this->fin('Tom', 7)['xp'], 'épreuve jamais jouée : rien');

        // Mission de Marco finie : son propre résultat, sans mélange avec Rosa
        $this->assertTrue($this->repondre('Lea', 1, 'village/pres-filets')['juste']);
        $this->assertSame([30, 20, 20], array_column($this->fin('Tom', 2)['xp'], 'points'));

        // Plus de 10 min après la fin de la mission de Rosa : un envoi qui la nomme ne compte plus
        $this->horloge->sleep(600);
        $this->assertSame([], $this->fin('Lea', 1)['xp'], 'trop tard');
    }

    /**
     * #563 : le même `mission.terminee` de Tom arrive deux fois (nouvel essai du réseau, double appui), pendant la
     * mission puis en retard : même réponse, mais XP, médailles et journal ne comptent qu'une fois.
     */
    public function testUnResultatEnvoyeDeuxFoisNEstCompteQuUneFois(): void
    {
        $this->appel('Lea', 'create', ['sessionId' => $this->groupe]);
        $this->appel('Tom', 'join');
        $this->appel('Lea', 'start', ['variante' => '@voyage']);
        $this->appel('Lea', 'epreuve', ['epreuve' => self::ROSA, 'variante' => '@voyage']);
        $this->repondre('Tom', 0, '2');
        $this->repondre('Tom', 1, '3');
        $this->assertTrue($this->repondre('Lea', 2, 'marche/pres-fontaine')['juste']);

        $premier = $this->fin('Tom', 1);
        $this->assertNotSame([], $premier['xp']);
        $total = $premier['totalXp'];
        $this->assertSame($premier, $this->fin('Tom', 1), 'même réponse au second envoi');

        // Léa lance la mission de Marco : le même envoi arrive encore, dans les 10 min
        $this->horloge->sleep(30);
        $this->assertSame(200, $this->appel('Lea', 'epreuve', ['epreuve' => self::MARCO, 'variante' => '@voyage'])['status']);
        $this->assertSame($premier, $this->fin('Tom', 1), 'renvoyé en retard');

        // Le résultat de Léa, lui, compte ; et la mission de Marco rapporte ses propres XP à Tom, une fois
        $this->assertSame(array_column($premier['xp'], 'points'), array_column($this->fin('Lea', 1)['xp'], 'points'));
        $this->repondre('Tom', 0, '2');
        $this->assertTrue($this->repondre('Lea', 1, 'village/pres-filets')['juste']);
        $marco = $this->fin('Tom', 2);
        $this->assertSame([30, 20, 20], array_column($marco['xp'], 'points'));
        $this->assertSame($total + 70, $marco['totalXp'], 'Rosa une fois, Marco une fois');
        $this->assertSame($marco, $this->fin('Tom', 2));
    }

    public function testDeuxJoueursEnchainentDeuxMissionsPartagees(): void
    {
        // Partie de voyage : créée par Léa, rejointe par Tom, démarrée sans épreuve
        $this->appel('Lea', 'create', ['sessionId' => $this->groupe]);
        $this->assertSame(200, $this->appel('Tom', 'join')['status']);
        $depart = $this->appel('Lea', 'start', ['variante' => '@voyage']);
        $this->assertSame(200, $depart['status'], (string) json_encode($depart['body']));
        $this->assertArrayNotHasKey('epreuve', $depart['body']['session'] ?? []);

        // Seul le leader lance une mission ; elle reste dans la partie de voyage (variante gardée)
        $parTom = $this->appel('Tom', 'epreuve', ['epreuve' => self::ROSA, 'variante' => '@voyage']);
        $this->assertSame([403, 'NON_LEADER'], [$parTom['status'], $parTom['body']['code']]);
        $rosa = $this->appel('Lea', 'epreuve', ['epreuve' => self::ROSA, 'variante' => '@voyage']);
        $this->assertSame(200, $rosa['status'], (string) json_encode($rosa['body']));
        $this->assertSame(['@voyage', 1, true], [$rosa['body']['session']['variante'], $rosa['body']['session']['epreuve']['rang'], $rosa['body']['session']['epreuve']['partage']]);

        // Quiz : Tom demande un indice (commun à l'équipe), Léa répond juste ; sa réponse et l'explication sont pour tous
        $indice = $this->appel('Tom', 'indice', ['element' => 0]);
        $this->assertSame(200, $indice['status']);
        $this->assertFalse($this->repondre('Tom', 0, '1')['juste']);
        $quiz = $this->repondre('Lea', 0, '2');
        $this->assertTrue($quiz['juste']);
        $resolu = $quiz['session']['epreuve']['resolus'][0];
        $this->assertSame(['Lea', ['2']], [$resolu['joueur'], $resolu['revele']['solution']]);
        $this->assertNotEmpty($resolu['revele']['explication']);
        $this->assertCount(1, (array) $quiz['session']['epreuve']['indices']['0'], 'indice révélé à l\'équipe');
        $this->assertTrue($this->repondre('Tom', 0, '2')['deja'] ?? false, 'déjà réglée par Léa : Tom passe à la suite');

        // Dialogue par Tom, collecte par Léa : la mission est finie, la partie de voyage continue
        $this->assertTrue($this->repondre('Tom', 1, '3')['juste']);
        $collecte = $this->repondre('Lea', 2, 'marche/pres-fontaine');
        $this->assertTrue($collecte['juste']);
        $this->assertSame('playing', $collecte['session']['status']);
        $this->assertNotNull($collecte['session']['epreuve']['fin']);

        // XP pour chacun, avant la mission suivante : 3 étapes × 15 ; l'indice de Tom coûte à toute l'équipe, compté
        // une fois (#530 : `indicesEquipe`) : −5 pour chacun, ni bonus ni « Mission sans indice »
        $lea = $this->fin('Lea');
        $this->assertSame([40, 20], array_column($lea['xp'], 'points'), 'l\'indice de Tom coûte aussi à Léa ; bonus « En équipe » (#502)');
        $this->assertSame(['Joueur', 'En équipe'], array_column($lea['xp'], 'typologie'));
        $this->assertSame(['Première mission', 'En équipe'], array_column($lea['medailles'], 'libelle'));
        $tom = $this->fin('Tom');
        $this->assertSame([40, 20], array_column($tom['xp'], 'points'));
        $this->assertSame(array_column($lea['medailles'], 'libelle'), array_column($tom['medailles'], 'libelle'));

        // Destination suivante, mission de Marco : les compteurs repartent de zéro, chacun ses XP de cette mission
        $marco = $this->appel('Lea', 'epreuve', ['epreuve' => self::MARCO, 'variante' => '@voyage']);
        $this->assertSame([200, 2], [$marco['status'], $marco['body']['session']['epreuve']['rang'] ?? null]);
        $this->assertTrue($this->repondre('Tom', 0, '2')['juste']);
        $this->assertFalse($this->repondre('Lea', 1, 'village/bout-ponton')['juste']);
        $this->assertTrue($this->repondre('Lea', 1, 'village/pres-filets')['juste']);
        $this->assertSame([30, 20, 20], array_column($this->fin('Tom')['xp'], 'points'), 'sans indice pour cette mission');
        $lea = $this->fin('Lea');
        $this->assertSame([30, 20, 20], array_column($lea['xp'], 'points'));
        $this->assertNotContains('En équipe', array_column($lea['medailles'], 'libelle'), 'une seule fois par visiteur');
    }

    /**
     * #770 : +5 XP au premier de l'équipe qui trouve l'objet cherché, une fois par objet ; rien pour un endroit qu'aucune mission ne
     * fait chercher, ni pour qui joue seul. Vrai manifeste, l'objet de Rosa étant rattaché à un endroit comme dans les vraies villes.
     */
    public function testBonusDuPremierQuiTrouve(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $lancement = $em->getRepository(LaunchToken::class)->findOneBy(['token' => $this->jetons['Lea']]);
        $placement = $lancement->getParcoursInteractif();
        $config = $placement->getEffectiveConfig();
        $config['destinations'][0]['missions'][0]['etapes'][2]['ouChercher'] = 'marche/pres-fontaine';
        $placement->setConfig($config);
        $em->flush();
        $trouver = function (string $joueur, string $objet): array {
            $this->client->jsonRequest('POST', "/api/launch/{$this->jetons[$joueur]}/events", ['type' => 'objet.trouve', 'payload' => ['groupe' => $this->groupe, 'objet' => $objet]], $this->enTetesJoueur($this->client, $joueur));
            $this->assertResponseIsSuccessful();
            $r = json_decode((string) $this->client->getResponse()->getContent(), true);

            return [$r['decouverte'], array_column($r['gamification']['xp'], 'points')];
        };
        $this->appel('Lea', 'create', ['sessionId' => $this->groupe]);
        $this->assertSame(['seul', []], $trouver('Lea', 'marche/pres-fontaine'), 'partie pas commencée');
        $this->appel('Tom', 'join');
        $this->appel('Lea', 'start', ['variante' => '@voyage']);
        $this->appel('Lea', 'epreuve', ['epreuve' => self::ROSA, 'variante' => '@voyage']);

        $this->assertSame(['nouvelle', [5]], $trouver('Tom', 'marche/pres-fontaine'));
        $this->assertSame(['deja', []], $trouver('Tom', 'marche/pres-fontaine'));
        $this->assertSame(['deja', []], $trouver('Lea', 'marche/pres-fontaine'), 'trouvé par Tom');
        $this->assertSame(['inconnue', []], $trouver('Lea', 'marche/devant-citrons'), 'aucune mission ne le fait chercher');

        // XP de mission identiques pour les deux
        $this->repondre('Tom', 0, '2');
        $this->repondre('Tom', 1, '3');
        $this->assertTrue($this->repondre('Lea', 2, 'marche/pres-fontaine')['juste']);
        $this->assertSame(array_column($this->fin('Lea', 1)['xp'], 'points'), array_column($this->fin('Tom', 1)['xp'], 'points'));
    }

    public function testUneMissionNeSeLancePasPendantUneAutre(): void
    {
        $this->appel('Lea', 'create', ['sessionId' => $this->groupe]);
        $this->appel('Tom', 'join');
        $this->appel('Lea', 'start', ['variante' => '@voyage']);
        $this->appel('Lea', 'epreuve', ['epreuve' => self::ROSA, 'variante' => '@voyage']);
        $this->repondre('Tom', 0, '2');

        $autre = $this->appel('Lea', 'epreuve', ['epreuve' => self::MARCO, 'variante' => '@voyage']);
        $this->assertSame([409, 'EPREUVE_EN_COURS'], [$autre['status'], $autre['body']['code']]);
        // Une mission pas finie ne rapporte rien, quoi que dise le navigateur
        $this->assertSame([], $this->fin('Tom')['xp']);
    }
}
