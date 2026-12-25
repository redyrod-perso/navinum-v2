<?php

namespace App\Tests\Functional;

use App\Partie\CanalPartie;
use App\Partie\InvitationsNominatives;
use App\Partie\Parties;
use App\Portail\EnCeMoment;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/**
 * #426 partie 3/3 : invitations nominatives. Le créateur invite des joueurs présents qui se montrent (clé de la
 * présence) ; l'invité reçoit l'invitation en temps réel, l'accepte (il entre, à la place réservée) ou la refuse ;
 * expiration à 10 minutes, annulation au lancement, places réservées, droits et limitation de débit.
 */
class InvitationsNominativesTest extends WebTestCase
{
    private KernelBrowser $client;
    /** @var list<array<string, mixed>> abonnés du canal de présence */
    private array $abonnes = [];
    /** @var list<Update> */
    private array $publiees = [];
    private string $jeu;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
        static::getContainer()->set('http_client', new MockHttpClient(fn (): MockResponse => new MockResponse((string) json_encode(['subscriptions' => array_map(static fn (array $p) => ['active' => true, 'payload' => $p], $this->abonnes)]))));
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE);
        $this->jeu = Uuid::v7()->toRfc4122();
    }

    private function appel(string $methode, string $url, ?string $jeton = null, ?array $corps = null): array
    {
        $this->client->request($methode, $url, server: array_filter(['HTTP_AUTHORIZATION' => $jeton ? 'Bearer '.$jeton : null, 'CONTENT_TYPE' => 'application/json']), content: null === $corps ? '' : (string) json_encode($corps));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true), 'brut' => (string) $this->client->getResponse()->getContent()];
    }

    /** Compte qui se montre (ou non) et présent sur l'interactif du test ; renvoie [jeton, identifiant]. */
    private function present(string $pseudo, bool $montrer = true): array
    {
        $r = $this->appel('POST', '/api/visiteur/inscription', null, ['email' => 'invitation-'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => $pseudo, 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['status'], $r['brut']);
        $jeton = $r['body']['token'];
        $profil = $this->appel('PATCH', '/api/visiteur/moi/profil', $jeton, ['montrerAuxAutres' => $montrer]);
        $this->assertSame(200, $profil['status'], $profil['brut']);
        $this->abonnes[] = ['visiteur' => $profil['body']['id'], 'exposition' => null, 'interactif' => $this->jeu];
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE);

        return [$jeton, $profil['body']['id']];
    }

    /** Clés des joueurs visibles pour `$jeton`, par pseudo. */
    private function cles(string $jeton): array
    {
        $r = $this->appel('GET', '/api/portail/presence/visibles?interactif='.$this->jeu, $jeton);
        $this->assertSame(200, $r['status'], $r['brut']);

        return array_column($r['body']['joueurs'], 'cle', 'pseudo');
    }

    /** Partie privée créée par `$jeton` ; renvoie son identifiant. */
    private function partie(string $jeton, string $nom = 'Hôte'): string
    {
        $r = $this->appel('POST', '/api/session/create', $jeton, ['playerName' => $nom, 'prive' => true]);
        $this->assertSame(200, $r['status'], $r['brut']);

        return $r['body']['sessionId'];
    }

    private static function chemin(string $id, string $suite): string
    {
        return '/api/session/'.rawurlencode($id).$suite;
    }

    /** Publications d'un type sur un topic. */
    private function publications(string $topic, string $type): array
    {
        $trouvees = [];
        foreach ($this->publiees as $update) {
            $donnees = json_decode($update->getData(), true);
            if (\in_array($topic, $update->getTopics(), true) && $type === ($donnees['type'] ?? null)) {
                $this->assertTrue($update->isPrivate(), 'canal privé');
                $trouvees[] = $donnees['donnees'] ?? $donnees;
            }
        }

        return $trouvees;
    }

    /** Modifie directement l'état enregistré d'une partie. */
    private function modifier(string $sessionId, callable $modif): void
    {
        $parties = static::getContainer()->get(Parties::class);
        $parties->save($sessionId, $modif($parties->get($sessionId)));
    }

    public function testInviterPuisAccepterEnTempsReel(): void
    {
        [$hote] = $this->present('Hôte');
        [$lea, $leaId] = $this->present('Léa');
        $cles = $this->cles($hote);
        $this->assertArrayHasKey('Léa', $cles);
        $this->assertNotSame($cles['Léa'], $this->cles($lea)['Hôte'] ?? null);
        $this->assertNotContains($leaId, $cles, 'jamais l\'identifiant du visiteur');
        $id = $this->partie($hote);

        $r = $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$cles['Léa']]]);
        $this->assertSame(200, $r['status'], $r['brut']);
        $this->assertSame([1, 0], [$r['body']['invites'], $r['body']['indisponibles']]);
        $this->assertSame('Léa', $r['body']['session']['invitations'][0]['pseudo']);
        $this->assertEqualsWithDelta(600, $r['body']['session']['invitations'][0]['expireDans'], 2);
        $this->assertStringNotContainsString($leaId, $r['brut'], 'l\'état publié ne porte pas le visiteur invité');
        $publies = $this->publications(CanalPartie::sessionTopic($id), 'partie.etat');
        $this->assertSame(end($publies)['session']['revision'], $r['body']['session']['revision'], 'la réponse porte le numéro de l\'état publié (#624)');

        // Temps réel : l'invitation arrive sur le canal privé de Léa
        $recues = $this->publications(InvitationsNominatives::topic($leaId), 'invitation.recue');
        $this->assertCount(1, $recues);
        $invitation = $recues[0]['invitation'];
        $this->assertSame(['Hôte'], $invitation['joueurs']);
        $this->assertSame('Hôte', $invitation['de']);

        // Liste des invitations reçues, avec l'autorisation de suivre son canal
        $liste = $this->appel('GET', '/api/invitations', $lea);
        $this->assertSame(200, $liste['status'], $liste['brut']);
        $this->assertSame([$invitation['id']], array_column($liste['body']['invitations'], 'id'));
        $this->assertSame(InvitationsNominatives::topic($leaId), $liste['body']['mercure']['topic']);
        $this->assertArrayHasKey('jeton', $liste['body']['mercure']);
        $this->assertSame([], $this->appel('GET', '/api/invitations?interactif='.Uuid::v7()->toRfc4122(), $lea)['body']['invitations'], 'filtre par interactif');
        [$autre] = $this->present('Autre');
        $this->assertSame([], $this->appel('GET', '/api/invitations', $autre)['body']['invitations'], 'rien pour un autre visiteur');
        $this->assertSame(404, $this->appel('POST', '/api/invitations/'.$invitation['id'].'/accepter', $autre, ['playerName' => 'Autre'])['status'], 'seul l\'invité y répond');
        $this->assertSame(401, $this->appel('GET', '/api/invitations')['status']);

        $this->assertSame(400, $this->appel('POST', '/api/invitations/'.$invitation['id'].'/accepter', $lea, [])['status'], 'nom du joueur requis');
        $entree = $this->appel('POST', '/api/invitations/'.$invitation['id'].'/accepter', $lea, ['playerName' => 'Léa']);
        $this->assertSame(200, $entree['status'], $entree['brut']);
        $this->assertSame($id, $entree['body']['sessionId']);
        $this->assertSame(['Hôte', 'Léa'], array_column($entree['body']['session']['players'], 'name'));
        $this->assertSame([], $entree['body']['session']['invitations']);
        $this->assertArrayHasKey('jeton', $entree['body']['mercure']);

        $encore = $this->appel('POST', '/api/invitations/'.$invitation['id'].'/accepter', $lea, ['playerName' => 'Léa']);
        $this->assertSame([404, 'INVITATION_INTROUVABLE'], [$encore['status'], $encore['body']['code']]);
    }

    public function testRefuserLibereLaPlace(): void
    {
        [$hote] = $this->present('Hôte');
        [$ines] = $this->present('Inès');
        $id = $this->partie($hote);
        $this->assertSame(200, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$this->cles($hote)['Inès']]])['status']);
        $invitation = $this->appel('GET', '/api/invitations', $ines)['body']['invitations'][0];

        $r = $this->appel('POST', '/api/invitations/'.$invitation['id'].'/refuser', $ines);
        $this->assertSame(200, $r['status'], $r['brut']);
        $etat = $this->appel('GET', self::chemin($id, ''), $hote)['body'];
        $this->assertSame([], ($etat['session'] ?? $etat)['invitations']);
        $this->assertSame([], $this->appel('GET', '/api/invitations', $ines)['body']['invitations']);
        $this->assertSame(404, $this->appel('POST', '/api/invitations/'.$invitation['id'].'/refuser', $ines)['status']);
    }

    public function testSeulLeCreateurInviteDesJoueursPresentsQuiSeMontrent(): void
    {
        [$hote] = $this->present('Hôte');
        [$lea] = $this->present('Léa');
        [$cache, $cacheId] = $this->present('Caché', false);
        $cles = $this->cles($hote);
        $this->assertArrayNotHasKey('Caché', $cles, 'qui ne se montre pas n\'est pas listé');
        $id = $this->partie($hote);
        $code = static::getContainer()->get(Parties::class)->get($id)['code'];
        $this->assertSame(200, $this->appel('POST', '/api/session/code/'.$code.'/join', $lea, ['playerName' => 'Léa'])['status']);

        $nonCreateur = $this->appel('POST', self::chemin($id, '/inviter'), $lea, ['cles' => [$this->cles($lea)['Hôte']]]);
        $this->assertSame([403, 'NON_LEADER'], [$nonCreateur['status'], $nonCreateur['body']['code']]);
        $this->assertSame(401, $this->appel('POST', self::chemin($id, '/inviter'), null, ['cles' => ['x']])['status']);
        $this->assertSame(400, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => []])['status']);
        $this->assertSame(400, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [12]])['status']);

        // Clé d'un autre demandeur, clé inventée, joueur déjà dans la partie, compte caché : personne d'invitable
        $cleCache = InvitationsNominatives::cle((string) static::getContainer()->getParameter('kernel.secret'), 'x', $cacheId);
        $r = $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$cles['Léa'], str_repeat('a', 32), $cleCache]]);
        $this->assertSame([409, 'JOUEUR_INDISPONIBLE'], [$r['status'], $r['body']['code']], $r['brut']);
        $this->assertSame([], $this->appel('GET', '/api/invitations', $cache)['body']['invitations']);

        // Un joueur parti du musée (plus abonné) ne peut plus être invité
        [, $partiId] = $this->present('Parti');
        $clesAvant = $this->cles($hote);
        $this->abonnes = array_values(array_filter($this->abonnes, static fn (array $p) => $p['visiteur'] !== $partiId));
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE);
        $this->assertSame(409, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$clesAvant['Parti']]])['status']);
    }

    public function testInvitationReserveUnePlaceEtExpireApresDixMinutes(): void
    {
        [$hote] = $this->present('Hôte');
        [$lea, $leaId] = $this->present('Léa');
        [$malo] = $this->present('Malo');
        [$sami] = $this->present('Sami');
        $id = $this->partie($hote);
        $this->modifier($id, static fn (array $s) => ['maxPlayers' => 2] + $s);
        $cles = $this->cles($hote);

        $trop = $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$cles['Léa'], $cles['Malo']]]);
        $this->assertSame([409, 'GROUPE_COMPLET'], [$trop['status'], $trop['body']['code']], 'pas plus d\'invités que de places libres');
        $this->assertSame(200, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$cles['Léa']]])['status']);

        // La place de Léa est réservée : personne d'autre ne la prend par le code
        $code = static::getContainer()->get(Parties::class)->get($id)['code'];
        $complet = $this->appel('POST', '/api/session/code/'.$code.'/join', $malo, ['playerName' => 'Malo']);
        $this->assertSame([409, 'GROUPE_COMPLET'], [$complet['status'], $complet['body']['code']]);
        $this->assertSame(409, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$cles['Sami']]])['status']);
        // … sauf Léa elle-même, qui peut aussi entrer par le code : son invitation disparaît
        $parCode = $this->appel('POST', '/api/session/code/'.$code.'/join', $lea, ['playerName' => 'Léa']);
        $this->assertSame(200, $parCode['status'], $parCode['brut']);
        $this->assertSame([], $parCode['body']['session']['invitations']);
        $this->assertSame(200, $this->appel('POST', self::chemin($id, '/leave'), $lea, [])['status']);

        // Expiration : au bout de 10 minutes, l'invitation n'est plus valable et la place est libérée
        $this->assertSame(200, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$this->cles($hote)['Sami']]])['status']);
        $invitation = $this->appel('GET', '/api/invitations', $sami)['body']['invitations'][0];
        $this->modifier($id, static function (array $s): array {
            $s['invitations'][0]['expire'] = time() - 1;

            return $s;
        });
        $this->assertSame([], $this->appel('GET', '/api/invitations', $sami)['body']['invitations']);
        $expiree = $this->appel('POST', '/api/invitations/'.$invitation['id'].'/accepter', $sami, ['playerName' => 'Sami']);
        $this->assertSame([404, 'INVITATION_INTROUVABLE'], [$expiree['status'], $expiree['body']['code']]);
        $this->assertSame(200, $this->appel('POST', '/api/session/code/'.$code.'/join', $malo, ['playerName' => 'Malo'])['status'], 'place libérée');
        $this->assertNotContains($leaId, array_column(static::getContainer()->get(Parties::class)->get($id)['invitations'] ?? [], 'visiteur'));
    }

    public function testInvitationsSansReponseAnnuleesAuLancement(): void
    {
        [$hote] = $this->present('Hôte');
        [$lea, $leaId] = $this->present('Léa');
        $id = $this->partie($hote);
        $this->assertSame(200, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => [$this->cles($hote)['Léa']]])['status']);
        $invitation = $this->appel('GET', '/api/invitations', $lea)['body']['invitations'][0];

        $lancee = $this->appel('POST', self::chemin($id, '/start'), $hote, []);
        $this->assertSame(200, $lancee['status'], $lancee['brut']);
        $this->assertArrayNotHasKey('invitations', $lancee['body']['session']);
        $this->assertSame([['id' => $invitation['id']]], $this->publications(InvitationsNominatives::topic($leaId), 'invitation.annulee'));
        $this->assertSame([], $this->appel('GET', '/api/invitations', $lea)['body']['invitations']);
        $this->assertSame(404, $this->appel('POST', '/api/invitations/'.$invitation['id'].'/accepter', $lea, ['playerName' => 'Léa'])['status']);
    }

    /** Refus de chaque route, dans l'ordre des contrôles : statut, code et message (#633). */
    public function testRefusDeChaqueRoute(): void
    {
        [$hote] = $this->present('Hôte');
        [$lea] = $this->present('Léa');
        [$tom] = $this->present('Tom');
        $id = $this->partie($hote);
        $inviter = self::chemin($id, '/inviter');
        $cles = ['cles' => [$this->cles($hote)['Léa']]];
        $identifie = [401, 'NON_IDENTIFIE', 'Identifie-toi pour jouer en groupe.'];
        $liste = [400, 'VALIDATION', 'Liste des joueurs à inviter invalide (1 à 20).'];
        $perdue = [404, 'INVITATION_INTROUVABLE', 'Cette invitation n\'est plus valable : elle a expiré, ou la partie a commencé.'];

        $this->assertRefus($identifie, 'POST', $inviter, null, []);
        $this->assertRefus($liste, 'POST', self::chemin('#INCONNU', '/inviter'), $hote, ['cles' => array_fill(0, 21, 'x')]);
        $this->assertRefus($liste, 'POST', $inviter, $hote, ['cles' => ['a' => 'x']]);
        $this->assertRefus([404, 'SESSION_INTROUVABLE', 'Session non trouvée'], 'POST', self::chemin('#INCONNU', '/inviter'), $hote, $cles);
        $this->assertRefus([403, 'NON_LEADER', 'Seul le créateur de la partie peut inviter des joueurs.'], 'POST', $inviter, $lea, $cles);
        $this->assertRefus([409, 'JOUEUR_INDISPONIBLE', 'Ces joueurs ne sont plus disponibles.'], 'POST', $inviter, $hote, ['cles' => ['x']]);

        $this->assertRefus($identifie, 'GET', '/api/invitations', null);
        $this->assertRefus($identifie, 'POST', '/api/invitations/inconnue/accepter', null, []);
        $this->assertRefus($identifie, 'POST', '/api/invitations/inconnue/refuser', null, []);
        $this->assertRefus([400, 'VALIDATION', 'Nom du joueur manquant'], 'POST', '/api/invitations/inconnue/accepter', $lea, ['playerName' => ' ']);
        $this->assertRefus($perdue, 'POST', '/api/invitations/inconnue/accepter', $lea, ['playerName' => 'Léa']);
        $this->assertRefus($perdue, 'POST', '/api/invitations/inconnue/refuser', $lea, []);

        // Nom déjà pris : rien d'enregistré, l'invitation reste valable et sa place réservée
        $this->assertSame(200, $this->appel('POST', $inviter, $hote, $cles)['status']);
        $invitation = $this->appel('GET', '/api/invitations', $lea)['body']['invitations'][0]['id'];
        $avant = static::getContainer()->get(Parties::class)->get($id);
        $this->assertRefus([409, 'NOM_DEJA_PRIS', 'Un autre joueur du groupe porte déjà ce nom : choisis-en un autre.'], 'POST', "/api/invitations/$invitation/accepter", $lea, ['playerName' => ' hôte ']);
        $this->assertSame($avant, static::getContainer()->get(Parties::class)->get($id));

        // Partie démarrée : même refus pour tous, avant de regarder qui est l'hôte
        $this->assertSame(200, $this->appel('POST', self::chemin($id, '/start'), $hote, [])['status']);
        $this->assertRefus([409, 'PARTIE_DEMARREE', 'La partie a déjà commencé.'], 'POST', $inviter, $tom, $cles);
        $this->assertRefus([409, 'PARTIE_DEMARREE', 'La partie a déjà commencé.'], 'POST', $inviter, $hote, $cles);
    }

    public function testReponsesAuxInvitationsLimiteesEnDebit(): void
    {
        [$lea] = $this->present('Léa');
        for ($i = 0; $i < 200 && 200 === ($r = $this->appel('GET', '/api/invitations', $lea))['status']; ++$i);
        $trop = [429, 'TROP_DE_REQUETES', 'Trop de demandes : réessaie dans un instant.'];
        $this->assertSame($trop, [$r['status'], $r['body']['code'], $r['body']['error']]);
        $this->assertRefus($trop, 'POST', '/api/invitations/inconnue/accepter', $lea, ['playerName' => 'Léa']);
        $this->assertRefus($trop, 'POST', '/api/invitations/inconnue/refuser', $lea, []);
        $this->assertRefus([400, 'VALIDATION', 'Nom du joueur manquant'], 'POST', '/api/invitations/inconnue/accepter', $lea, []);
    }

    /** @param array{int, string, string} $attendu statut, code et message */
    private function assertRefus(array $attendu, string $methode, string $url, ?string $jeton, ?array $corps = null): void
    {
        $r = $this->appel($methode, $url, $jeton, $corps);
        $this->assertSame($attendu, [$r['status'], $r['body']['code'] ?? null, $r['body']['error'] ?? null], "$methode $url");
    }

    public function testInvitationsLimiteesEnDebit(): void
    {
        [$hote] = $this->present('Hôte');
        $id = $this->partie($hote);
        $cles = array_map(static fn (int $i) => str_pad(dechex($i), 32, '0'), range(1, 20));
        $this->assertSame(409, $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => $cles])['status']);
        $r = $this->appel('POST', self::chemin($id, '/inviter'), $hote, ['cles' => $cles]);
        $this->assertSame([429, 'TROP_DE_REQUETES'], [$r['status'], $r['body']['code']], 'une invitation compte pour un : 30 par minute');

        static::getContainer()->get(Connection::class)->executeStatement('DELETE FROM partie WHERE cle = ?', [Parties::cle($id)]);
    }
}
