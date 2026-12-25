<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\Parties;
use App\Partie\Retour;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Retour d'un joueur dans une partie déjà lancée (#276) : la page fermée ou rechargée envoie un départ « pour revenir »
 * (`revenir: true`) ; le même visiteur reprend sa place (libellé, score, rang) pendant le délai de retour réglé par
 * l'interactif (`x-navinum.retour.delai`), puis il est refusé comme tout autre visiteur (`PARTIE_EN_COURS`).
 */
class PartieRetourTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $groupe;
    private ?Interactif $jeu = null;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->groupe = 'Retour '.bin2hex(random_bytes(4));
    }

    private function post(string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    private function chemin(string $action): string
    {
        $suffixe = null === $this->jeu ? '' : '?interactif='.$this->jeu->getId()->toRfc4122();

        return '/api/session/'.rawurlencode($this->groupe).'/'.$action.$suffixe;
    }

    /** Interactif dont le `configSchema` déclare le délai de retour. */
    private function interactif(int $delai): Interactif
    {
        $schema = ['type' => 'object', 'properties' => [], 'x-navinum' => ['retour' => ['delai' => $delai]]];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = (new Interactif())->setLibelle('Retour '.$this->groupe)->setVariable((string) json_encode($schema));
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    /** Partie lancée par Alice avec Bob et Chloé (rangs 0, 1, 2) ; renvoie l'état. */
    private function partieEnCours(): array
    {
        $source = null === $this->jeu ? [] : ['interactif' => $this->jeu->getId()->toRfc4122()];
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe] + $source);
        $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob']);
        $this->post($this->chemin('join'), 'Chloé', ['playerName' => 'Chloé']);
        $res = $this->post($this->chemin('start'), 'Alice');
        $this->assertSame(200, $res['status']);

        return $res['body']['session'];
    }

    /** Recule la date de départ des joueurs partis de `$secondes`. */
    private function vieillirDeparts(int $secondes): void
    {
        $parties = static::getContainer()->get(Parties::class);
        $id = Parties::id($this->groupe, $this->jeu?->getId()->toRfc4122());
        $session = $parties->get($id);
        foreach ($session['players'] as $i => $joueur) {
            if (isset($joueur['parti'])) {
                $session['players'][$i]['parti'] -= $secondes;
            }
        }
        $parties->save($id, $session);
    }

    public function testLeJoueurRevientDansLeDelaiAvecSonLibelleEtSonRang(): void
    {
        $session = $this->partieEnCours();
        $this->assertSame(['delai' => Retour::DELAI_DEFAUT], $session['retour'], 'délai connu des joueurs');

        // Bob recharge sa page : départ « pour revenir », il garde sa place
        $depart = $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);
        $this->assertSame(200, $depart['status']);
        $this->assertSame(['Alice', 'Bob', 'Chloé'], array_column($depart['body']['session']['players'], 'name'));
        $this->assertTrue($depart['body']['session']['players'][1]['parti']);
        $this->assertArrayNotHasKey('visiteur', $depart['body']['session']['players'][1]);

        // Il revient (même jeton visiteur), même s'il tape un autre libellé : sa place, son libellé, son rang
        $retour = $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bobby']);
        $this->assertSame(200, $retour['status']);
        $this->assertSame('playing', $retour['body']['session']['status']);
        $this->assertSame(['Alice', 'Bob', 'Chloé'], array_column($retour['body']['session']['players'], 'name'));
        $this->assertArrayNotHasKey('parti', $retour['body']['session']['players'][1]);
        $this->assertSame(['joueur' => 'Bob'], array_intersect_key($this->payloadMercure($retour['body']['mercure']['jeton']), ['joueur' => 1]));
    }

    public function testUnJoueurPresentRevientAussiSansDepartEnregistre(): void
    {
        $this->partieEnCours();
        // Page tuée par le système : aucun départ reçu, le joueur rouvre l'interactif
        $retour = $this->post($this->chemin('join'), 'Chloé', ['playerName' => 'Chloé']);
        $this->assertSame(200, $retour['status']);
        $this->assertSame(['Alice', 'Bob', 'Chloé'], array_column($retour['body']['session']['players'], 'name'));
    }

    public function testApresLeDelaiLeRetourEstRefuse(): void
    {
        $this->partieEnCours();
        $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);
        $this->vieillirDeparts(Retour::DELAI_DEFAUT + 1);

        $refus = $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob']);
        $this->assertSame([409, 'PARTIE_EN_COURS'], [$refus['status'], $refus['body']['code']]);
        $creation = $this->post('/api/session/create', 'Bob', ['playerName' => 'Bob', 'sessionId' => $this->groupe]);
        $this->assertSame([409, 'PARTIE_EN_COURS'], [$creation['status'], $creation['body']['code']]);
    }

    public function testUnAutreVisiteurEstRefuse(): void
    {
        $this->partieEnCours();
        $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);

        // Même libellé, autre visiteur : pas la place de Bob
        $refus = $this->post($this->chemin('join'), 'Intrus', ['playerName' => 'Bob']);
        $this->assertSame([409, 'PARTIE_EN_COURS'], [$refus['status'], $refus['body']['code']]);
    }

    public function testLeDepartVolontaireRetireLeJoueur(): void
    {
        $this->partieEnCours();
        $depart = $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob']);
        $this->assertSame(['Alice', 'Chloé'], array_column($depart['body']['session']['players'], 'name'));

        $refus = $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob']);
        $this->assertSame([409, 'PARTIE_EN_COURS'], [$refus['status'], $refus['body']['code']]);
    }

    public function testLHoteQuiRechargeRetrouveSaPlaceMaisPasSonRole(): void
    {
        $this->partieEnCours();
        $depart = $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);
        $this->assertSame('Bob', $depart['body']['session']['leader'], 'le premier joueur présent prend le relais');

        $retour = $this->post($this->chemin('join'), 'Alice', ['playerName' => 'Alice']);
        $this->assertSame('Alice', $retour['body']['session']['players'][0]['name']);
        $this->assertSame('Bob', $retour['body']['session']['leader']);
    }

    public function testTousPartisLaPartieAttendLeurRetourPendantLeDelai(): void
    {
        $this->partieEnCours();
        foreach (['Alice', 'Bob', 'Chloé'] as $joueur) {
            $this->post($this->chemin('leave'), $joueur, ['playerName' => $joueur, 'revenir' => true]);
        }

        // Un nouveau venu n'écrase pas la partie pendant le délai
        $this->assertSame('PARTIE_EN_COURS', $this->post($this->chemin('join'), 'Intrus', ['playerName' => 'Intrus'])['body']['code']);
        $retour = $this->post($this->chemin('join'), 'Chloé', ['playerName' => 'Chloé']);
        $this->assertSame(200, $retour['status']);
        $this->assertSame('Chloé', $retour['body']['session']['leader'], 'le premier qui revient reprend l\'hôte');

        // Passé le délai pour tous : partie abandonnée, le groupe repart sur un nouveau lobby
        $this->post($this->chemin('leave'), 'Chloé', ['playerName' => 'Chloé', 'revenir' => true]);
        $this->vieillirDeparts(Retour::DELAI_DEFAUT + 1);
        $nouveau = $this->post($this->chemin('join'), 'Intrus', ['playerName' => 'Intrus']);
        $this->assertSame([200, 'lobby'], [$nouveau['status'], $nouveau['body']['session']['status']]);
    }

    public function testReprendreNOuvrePasDeNouveauLobby(): void
    {
        $this->partieEnCours();
        foreach (['Alice', 'Bob', 'Chloé'] as $joueur) {
            $this->post($this->chemin('leave'), $joueur, ['playerName' => $joueur, 'revenir' => true]);
        }
        $this->vieillirDeparts(Retour::DELAI_DEFAUT + 1);

        $refus = $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob', 'reprendre' => true]);
        $this->assertSame([404, 'SESSION_INTROUVABLE'], [$refus['status'], $refus['body']['code']]);
    }

    public function testRetourParLeCodeDUnGroupePrive(): void
    {
        $creation = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'prive' => true]);
        $code = $creation['body']['session']['code'];
        $this->groupe = $creation['body']['sessionId'];
        $this->post("/api/session/code/$code/join", 'Bob', ['playerName' => 'Bob']);
        $this->post($this->chemin('start'), 'Alice');
        $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);

        $retour = $this->post("/api/session/code/$code/join", 'Bob', ['playerName' => 'Bob', 'reprendre' => true]);
        $this->assertSame(200, $retour['status']);
        $this->assertSame(['Alice', 'Bob'], array_column($retour['body']['session']['players'], 'name'));
    }

    public function testDansLeLobbyLeDepartRetireToujoursLeJoueur(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob']);
        $depart = $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);
        $this->assertSame(['Alice'], array_column($depart['body']['session']['players'], 'name'));
    }

    /** #480 : le créateur seul dans sa salle d'attente qui recharge la page la retrouve, avec le même code. */
    public function testLeCreateurSeulRetrouveSaSalleDAttenteApresUnRechargement(): void
    {
        $creation = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'prive' => true]);
        $code = $creation['body']['session']['code'];
        $this->groupe = $creation['body']['sessionId'];

        $depart = $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);
        $this->assertSame(200, $depart['status']);
        $this->assertSame(['Alice'], array_column($depart['body']['session']['players'], 'name'), 'le groupe n\'est pas dissous');
        $this->assertTrue($depart['body']['session']['players'][0]['parti']);

        $retour = $this->post("/api/session/code/$code/join", 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame(200, $retour['status']);
        $session = $retour['body']['session'];
        $this->assertSame(['lobby', $code, 'Alice'], [$session['status'], $session['code'], $session['leader']]);
        $this->assertArrayNotHasKey('parti', $session['players'][0]);
        $this->assertTrue($session['players'][0]['isLeader']);
    }

    public function testLaSalleDAttenteDuCreateurPartiExpireAvecLeDelai(): void
    {
        $creation = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'prive' => true]);
        $code = $creation['body']['session']['code'];
        $this->groupe = $creation['body']['sessionId'];
        $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);
        $this->vieillirDeparts(Retour::DELAI_DEFAUT + 1);

        $refus = $this->post("/api/session/code/$code/join", 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame([404, 'SESSION_INTROUVABLE'], [$refus['status'], $refus['body']['code']]);
    }

    public function testUnArrivantPendantLAbsenceDuCreateurDevientLHote(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);

        $bob = $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob']);
        $this->assertSame(['Alice', 'Bob'], array_column($bob['body']['session']['players'], 'name'));
        $this->assertSame('Bob', $bob['body']['session']['leader']);

        // Alice revient : sa place, sans son rôle d'hôte
        $alice = $this->post($this->chemin('join'), 'Alice', ['playerName' => 'Alice', 'reprendre' => true]);
        $this->assertSame([200, 'Bob'], [$alice['status'], $alice['body']['session']['leader']]);
        $this->assertArrayNotHasKey('parti', $alice['body']['session']['players'][0]);
    }

    /** #609 : revenir en recréant un groupe public du même nom vaut un vrai retour. */
    public function testRevenirParCreerEffaceLeDepart(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);
        $partie = static::getContainer()->get(Parties::class);
        $partie->annoter($this->groupe, ['personneDepuis' => time()] + $partie->get($this->groupe));

        $retour = $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->assertSame(200, $retour['status']);
        $this->assertArrayNotHasKey('parti', $retour['body']['session']['players'][0]);
        $this->assertArrayNotHasKey('personneDepuis', $partie->get($this->groupe));
    }

    /** #609 : entrer en « créant » le même groupe pendant l'absence de l'hôte donne la main, comme `join`. */
    public function testUnArrivantParCreerPendantLAbsenceDevientLHote(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice', 'revenir' => true]);

        $bob = $this->post('/api/session/create', 'Bob', ['playerName' => 'Bob', 'sessionId' => $this->groupe]);
        $this->assertSame([200, 'Bob', [false, true]], [$bob['status'], $bob['body']['session']['leader'], array_column($bob['body']['session']['players'], 'isLeader')]);
        $this->assertSame(200, $this->post($this->chemin('start'), 'Bob')['status']);
    }

    public function testDepartVolontaireDuCreateurSeulDissoutLeGroupe(): void
    {
        $this->post('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $this->groupe]);
        $depart = $this->post($this->chemin('leave'), 'Alice', ['playerName' => 'Alice']);
        $this->assertNull($depart['body']['session']);
    }

    public function testDelaiRegleParLInteractif(): void
    {
        $this->jeu = $this->interactif(30);
        $session = $this->partieEnCours();
        $this->assertSame(['delai' => 30], $session['retour']);

        $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);
        $this->vieillirDeparts(31);
        $this->assertSame('PARTIE_EN_COURS', $this->post($this->chemin('join'), 'Bob', ['playerName' => 'Bob'])['body']['code']);
    }

    public function testDelaiNulLeDepartRetireLeJoueur(): void
    {
        $this->jeu = $this->interactif(0);
        $this->partieEnCours();
        $depart = $this->post($this->chemin('leave'), 'Bob', ['playerName' => 'Bob', 'revenir' => true]);
        $this->assertSame(['Alice', 'Chloé'], array_column($depart['body']['session']['players'], 'name'));
    }

    /** Charge utile (`mercure.payload`) du jeton d'abonnement. */
    private function payloadMercure(string $jeton): array
    {
        $charge = json_decode((string) base64_decode(strtr(explode('.', $jeton)[1], '-_', '+/')), true);

        return $charge['mercure']['payload'] ?? [];
    }
}
