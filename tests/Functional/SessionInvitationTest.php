<?php

namespace App\Tests\Functional;

use App\Partie\Invitation;
use App\Partie\Parties;
use App\Tests\Traits\JoueursTrait;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #105 : création de groupe améliorée. Code court et nom généré, groupes privés rejoints par code seulement, hôte qui
 * règle le groupe et exclut un joueur, lobby abandonné rouvert.
 */
class SessionInvitationTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
    }

    /** Appel au nom du visiteur `$joueur` (null : sans jeton). */
    private function appel(string $methode, string $url, ?string $joueur, array $data = []): array
    {
        $this->client->jsonRequest($methode, $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    private static function chemin(string $id, string $suite = ''): string
    {
        return '/api/session/'.rawurlencode($id).$suite;
    }

    /** Groupe privé créé par `$hote` ; renvoie l'état publié. */
    private function groupePrive(string $hote = 'Hôte', array $data = []): array
    {
        $res = $this->appel('POST', '/api/session/create', $hote, ['playerName' => $hote, 'prive' => true] + $data);
        $this->assertSame(200, $res['status'], json_encode($res['body']));

        return $res['body']['session'];
    }

    public function testGroupePriveCodeCourtNomGenereRejointParCodeSeulement(): void
    {
        $session = $this->groupePrive();
        $this->assertMatchesRegularExpression('/^['.Invitation::ALPHABET.']{'.Invitation::LONGUEUR.'}$/', $session['code']);
        $this->assertSame('#'.$session['code'], $session['id'], 'identifiant = code, jamais le nom');
        $this->assertTrue($session['prive']);
        $this->assertMatchesRegularExpression('/^Les \S+ \S+$/u', $session['nom'], 'nom généré');
        $this->assertNull($session['rfidGroupeName'], 'un groupe privé n\'est pas annoncé dans la liste publique des groupes');

        $parNom = $this->appel('POST', self::chemin($session['id'], '/join'), 'Léa', ['playerName' => 'Léa']);
        $this->assertSame([404, 'SESSION_INTROUVABLE'], [$parNom['status'], $parNom['body']['code']], 'pas par son identifiant');
        // Le nom généré est tiré d'une petite liste : un groupe PUBLIC du même nom, laissé par un autre test, se
        // rejoindrait par ce nom (c'est un autre groupe, voir le test suivant). Ici, aucun homonyme (#280).
        static::getContainer()->get(Parties::class)->delete(Parties::id($session['nom'], null));
        $parNom = $this->appel('POST', self::chemin($session['nom'], '/join'), 'Léa', ['playerName' => 'Léa']);
        $this->assertSame(404, $parNom['status'], 'ni par son nom');

        $saisi = strtolower(substr($session['code'], 0, 3).'-'.substr($session['code'], 3));
        $res = $this->appel('POST', '/api/session/code/'.$saisi.'/join', 'Léa', ['playerName' => 'Léa']);
        $this->assertSame(200, $res['status'], 'code saisi en minuscules, avec un tiret');
        $this->assertSame($session['id'], $res['body']['sessionId']);
        $this->assertSame(['Hôte', 'Léa'], array_column($res['body']['session']['players'], 'name'));
        $this->assertArrayHasKey('jeton', $res['body']['mercure']);

        // Suite de la partie : par son identifiant, comme tout groupe
        $etat = $this->appel('GET', self::chemin($session['id']), 'Léa');
        $this->assertSame(200, $etat['status']);
        $this->assertSame(200, $this->appel('POST', self::chemin($session['id'], '/start'), 'Hôte')['status']);
    }

    /**
     * #280 : un groupe public qui porte le même nom qu'un groupe privé se rejoint par ce nom, mais on n'entre jamais
     * ainsi dans le groupe privé (il ne se rejoint que par son code). Ce cas faisait échouer le test précédent au hasard.
     */
    public function testUnGroupePublicHomonymeNeMeneJamaisAuGroupePrive(): void
    {
        $prive = $this->groupePrive();
        $parties = static::getContainer()->get(Parties::class);
        $parties->delete(Parties::id($prive['nom'], null));
        $public = $this->appel('POST', '/api/session/create', 'Max', ['playerName' => 'Max', 'sessionId' => $prive['nom']]);
        $this->assertSame(200, $public['status'], json_encode($public['body']));
        $this->assertFalse($public['body']['session']['prive'] ?? false);

        $parNom = $this->appel('POST', self::chemin($prive['nom'], '/join'), 'Léa', ['playerName' => 'Léa']);
        $this->assertSame(200, $parNom['status'], 'le groupe public homonyme se rejoint par son nom');
        $this->assertNotSame($prive['id'], $parNom['body']['sessionId']);
        $this->assertSame(['Max', 'Léa'], array_column($parNom['body']['session']['players'], 'name'));

        $etat = $this->appel('GET', self::chemin($prive['id']), 'Hôte');
        $this->assertSame(['Hôte'], array_column($etat['body']['session']['players'], 'name'), 'personne n\'est entré dans le groupe privé');
        $parties->delete(Parties::id($prive['nom'], null));
    }

    public function testCodeInconnuOuInvalideEtSansJeton(): void
    {
        foreach (['ZZZZZZ', 'abc', 'I0I0I0'] as $code) {
            $res = $this->appel('POST', '/api/session/code/'.$code.'/join', 'Léa', ['playerName' => 'Léa']);
            $this->assertSame([404, 'SESSION_INTROUVABLE'], [$res['status'], $res['body']['code']], $code);
        }
        $session = $this->groupePrive();
        $res = $this->appel('POST', '/api/session/code/'.$session['code'].'/join', null, ['playerName' => 'Léa']);
        $this->assertSame([401, 'NON_IDENTIFIE'], [$res['status'], $res['body']['code']]);
    }

    /** #496 : après trop de codes inconnus, le visiteur ne peut plus entrer par code un moment, même avec le bon. */
    public function testTropDeCodesInconnusBloquentLEntreeParCode(): void
    {
        $session = $this->groupePrive();
        $parties = static::getContainer()->get(Parties::class);
        for ($i = 0; $i < 10; ++$i) {
            do {
                $inconnu = Invitation::code();
            } while (null !== $parties->parCode($inconnu));
            $res = $this->appel('POST', '/api/session/code/'.$inconnu.'/join', 'Léa', ['playerName' => 'Léa']);
            $this->assertSame([404, 'SESSION_INTROUVABLE'], [$res['status'], $res['body']['code']], 'essai '.($i + 1));
        }

        $bloque = $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Léa', ['playerName' => 'Léa']);
        $this->assertSame([429, 'TROP_DE_TENTATIVES'], [$bloque['status'], $bloque['body']['code']], 'même le bon code');
        $this->assertSame(200, $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Tom', ['playerName' => 'Tom'])['status'], 'un autre visiteur entre');
        $etat = $this->appel('GET', self::chemin($session['id']), 'Hôte');
        $this->assertSame(['Hôte', 'Tom'], array_column($etat['body']['session']['players'], 'name'));
    }

    public function testGroupePublicGardeSonNomEtADesormaisUnCode(): void
    {
        $nom = 'Classe '.bin2hex(random_bytes(3));
        $session = $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom])['body']['session'];
        $this->assertSame([$nom, $nom, false], [$session['id'], $session['nom'], $session['prive']]);
        $this->assertNotEmpty($session['code']);

        $res = $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Bob', ['playerName' => 'Bob']);
        $this->assertSame([200, $nom], [$res['status'], $res['body']['sessionId']], 'un groupe public se rejoint aussi par son code');
        $this->assertSame(200, $this->appel('POST', self::chemin($nom, '/join'), 'Zoé', ['playerName' => 'Zoé'])['status'], 'et par son nom');

        $genere = $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice'])['body']['session'];
        $this->assertMatchesRegularExpression('/^Les /u', $genere['id'], 'sans nom : nom généré, qui est aussi son identifiant');

        $diese = $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => '#ABCDEF']);
        $this->assertSame([400, 'SESSION_INVALIDE'], [$diese['status'], $diese['body']['code']], '« # » réservé aux groupes privés');
    }

    public function testLHoteRegleLeGroupeDansLeLobby(): void
    {
        $session = $this->groupePrive('Hôte', ['nom' => 'Les Archivistes']);
        $this->assertSame('Les Archivistes', $session['nom'], 'nom choisi');
        $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Léa', ['playerName' => 'Léa']);
        $url = self::chemin($session['id'], '/reglages');

        $refus = $this->appel('POST', $url, 'Léa', ['nom' => 'Pirates']);
        $this->assertSame([403, 'NON_LEADER'], [$refus['status'], $refus['body']['code']]);
        $refus = $this->appel('POST', $url, 'Inconnu', ['nom' => 'Pirates']);
        $this->assertSame([403, 'NON_AUTORISE'], [$refus['status'], $refus['body']['code']]);

        $res = $this->appel('POST', $url, 'Hôte', ['nom' => ' Les Explorateurs ', 'options' => ['difficulte' => 'difficile', 'duree' => 10]]);
        $this->assertSame(200, $res['status']);
        $this->assertSame('Les Explorateurs', $res['body']['session']['nom']);
        $this->assertSame(['difficulte' => 'difficile', 'duree' => 10], $res['body']['session']['options']);
        $this->assertSame($session['id'], $res['body']['session']['id'], 'renommer ne change pas l\'identifiant');
        $this->assertSame('Les Explorateurs', $this->appel('GET', self::chemin($session['id']), 'Léa')['body']['session']['nom'], 'publié au groupe');

        foreach ([['options' => [1, 2]], ['options' => 'facile'], ['options' => ['x' => str_repeat('a', 5000)]]] as $invalide) {
            $this->assertSame(400, $this->appel('POST', $url, 'Hôte', $invalide)['status'], json_encode($invalide));
        }
        $vide = $this->appel('POST', $url, 'Hôte', ['nom' => '']);
        $this->assertSame([400, 'SESSION_INVALIDE'], [$vide['status'], $vide['body']['code']]);
        $this->assertNull($this->appel('POST', $url, 'Hôte', ['options' => null])['body']['session']['options'], 'options effacées');

        $this->appel('POST', self::chemin($session['id'], '/start'), 'Hôte');
        $tard = $this->appel('POST', $url, 'Hôte', ['nom' => 'Trop tard']);
        $this->assertSame([409, 'PARTIE_DEMARREE'], [$tard['status'], $tard['body']['code']]);
    }

    public function testLeNomDUnGroupePublicNeChangePas(): void
    {
        $nom = 'Classe '.bin2hex(random_bytes(3));
        $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom]);
        $res = $this->appel('POST', self::chemin($nom, '/reglages'), 'Alice', ['nom' => 'Autre']);
        $this->assertSame([400, 'VALIDATION'], [$res['status'], $res['body']['code']]);
        $this->assertSame(200, $this->appel('POST', self::chemin($nom, '/reglages'), 'Alice', ['options' => ['niveau' => 2]])['status'], 'options permises');
    }

    public function testLHoteExclutUnJoueurQuiNePeutPlusRevenir(): void
    {
        $session = $this->groupePrive();
        foreach (['Léa', 'Tom'] as $joueur) {
            $this->appel('POST', '/api/session/code/'.$session['code'].'/join', $joueur, ['playerName' => $joueur]);
        }
        $url = self::chemin($session['id'], '/exclure');

        $this->assertSame('NON_LEADER', $this->appel('POST', $url, 'Léa', ['joueur' => 'Tom'])['body']['code']);
        $this->assertSame('VALIDATION', $this->appel('POST', $url, 'Hôte', ['joueur' => 'Personne'])['body']['code']);
        $this->assertSame('VALIDATION', $this->appel('POST', $url, 'Hôte', ['joueur' => 'Hôte'])['body']['code'], 'l\'hôte ne s\'exclut pas');

        $res = $this->appel('POST', $url, 'Hôte', ['joueur' => ' tom ']);
        $this->assertSame(200, $res['status']);
        $this->assertSame(['Hôte', 'Léa'], array_column($res['body']['session']['players'], 'name'));
        $this->assertSame(['Tom'], $res['body']['session']['exclusions'], 'le groupe (et Tom) voit l\'exclusion');
        $this->assertArrayNotHasKey('exclus', $res['body']['session'], 'jamais l\'identifiant d\'un visiteur');

        $retour = $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Tom', ['playerName' => 'Thomas']);
        $this->assertSame([403, 'EXCLU'], [$retour['status'], $retour['body']['code']], 'même sous un autre nom');
        $lecture = $this->appel('GET', self::chemin($session['id']), 'Tom');
        $this->assertSame([403, 'NON_AUTORISE'], [$lecture['status'], $lecture['body']['code']]);
        $this->assertSame(403, $this->appel('POST', self::chemin($session['id'], '/abonnement'), 'Tom')['status'], 'plus d\'abonnement au canal du groupe');

        $this->appel('POST', self::chemin($session['id'], '/start'), 'Hôte');
        $this->assertSame('PARTIE_DEMARREE', $this->appel('POST', $url, 'Hôte', ['joueur' => 'Léa'])['body']['code'], 'exclusion dans le lobby seulement');
    }

    public function testLobbyAbandonneRouvertPourLeJoueurQuiArrive(): void
    {
        $session = $this->groupePrive('Fantôme');
        $connexion = static::getContainer()->get(Connection::class);
        $connexion->executeStatement("UPDATE partie SET donnees = jsonb_set(donnees::jsonb, '{lastUpdate}', '0')::json WHERE code = ?", [$session['code']]);

        $res = $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Léa', ['playerName' => 'Léa']);
        $this->assertSame(200, $res['status']);
        $this->assertSame(['Léa'], array_column($res['body']['session']['players'], 'name'), 'le joueur parti sans prévenir ne garde pas sa place');
        $this->assertSame('Léa', $res['body']['session']['leader']);
        $this->assertSame([$session['code'], $session['nom'], true], [$res['body']['session']['code'], $res['body']['session']['nom'], $res['body']['session']['prive']], 'même groupe');
    }

    public function testGroupeVideSupprimeEtSonCodeLibere(): void
    {
        $session = $this->groupePrive('Seul');
        $this->assertSame(200, $this->appel('POST', self::chemin($session['id'], '/leave'), 'Seul')['status']);
        $res = $this->appel('POST', '/api/session/code/'.$session['code'].'/join', 'Léa', ['playerName' => 'Léa']);
        $this->assertSame(404, $res['status'], 'groupe vide supprimé');
    }
}
