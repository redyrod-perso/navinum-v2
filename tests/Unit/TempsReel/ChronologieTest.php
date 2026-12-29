<?php

namespace App\Tests\Unit\TempsReel;

use App\TempsReel\Chronologie;
use PHPUnit\Framework\TestCase;

/**
 * Chronologie d'une partie (#425) : journal `temps_reel` et logs du hub assemblés, triés, à l'heure de Paris ; seules
 * les lignes de la partie demandée (par son code, sa clé ou un début de clé), jamais d'adresse IP.
 */
class ChronologieTest extends TestCase
{
    private const CLE = 'aaaaaaaa11111111aaaaaaaa11111111aaaaaaaa11111111aaaaaaaa11111111';
    private const AUTRE = 'bbbbbbbb22222222bbbbbbbb22222222bbbbbbbb22222222bbbbbbbb22222222';

    private static function journal(string $date, string $message, array $contexte): string
    {
        return json_encode(['message' => $message, 'context' => ['evenement' => $message] + $contexte, 'level' => 200, 'channel' => 'temps_reel', 'datetime' => $date, 'extra' => []]);
    }

    private static function hub(float $ts, string $msg, string $cle, ?string $connexion, string $dernier = ''): string
    {
        $topics = ['_deprecated_topic:/navinum/parties/'.$cle, '_deprecated_topic:/.well-known/mercure/subscriptions/%2Fnavinum%2Fparties%2F'.$cle.'{/subscriber}'];
        if (null !== $connexion) {
            $topics[] = '_deprecated_topic:/navinum/connexions/'.$connexion;
        }

        return json_encode(['level' => 'info', 'ts' => $ts, 'logger' => 'http.handlers.mercure', 'msg' => $msg,
            'subscriber' => ['id' => 'urn:uuid:0168f03a-daea-4877-9f52-da8a7103aa88', 'last_event_id' => $dernier, 'subscribed_matchers' => $topics], 'client_ip' => '192.0.2.7']);
    }

    /** @return list<string> */
    private static function journalDeLaPartie(): array
    {
        return [
            self::journal('2026-12-11T19:45:01.120000+00:00', 'publication', ['type' => 'partie.etat-partage', 'topic' => '/navinum/parties/'.self::CLE, 'cle' => self::CLE,
                'partie' => 'ABC123', 'emetteur' => 'Léa', 'connexion' => 'lea-tel', 'taille' => 812, 'duree_ms' => 4.2, 'id' => 'urn:uuid:01a2694c-511c-7c2f-8195-6229940964fb', 'ok' => true, 'route' => 'api_session_etat_partage']),
            self::journal('2026-12-11T19:45:00.500000+00:00', 'abonnement', ['cle' => self::CLE, 'emetteur' => 'Tom', 'connexion' => 'tom-tel', 'presence' => true]),
            self::journal('2026-12-11T19:45:06.000000+00:00', 'presence', ['cle' => self::CLE, 'ok' => false, 'statut' => 503, 'duree_ms' => 12.0]),
            // Navigateur : reçu dans un lot à 19:45:30, daté de l'événement (19:45:07)
            self::journal('2026-12-11T19:45:30.000000+00:00', 'navigateur.manche.depart', ['cle' => self::CLE, 'emetteur' => 'Tom', 'connexion' => 'tom-tel', 'date' => '2026-12-11T19:45:07.000+00:00', 'donnees' => ['manche' => 3]]),
            // Autre partie, même heure : jamais reprise
            self::journal('2026-12-11T19:45:02.000000+00:00', 'publication', ['type' => 'partie.etat', 'cle' => self::AUTRE, 'partie' => 'ZZZ999', 'emetteur' => 'Intrus', 'ok' => true]),
            'ligne illisible',
        ];
    }

    public function testAssembleTrieEtALHeureDeParis(): void
    {
        $hub = [
            '2026-12-11T19:45:05.250000000Z '.self::hub(1797018305.25, 'New subscriber', self::CLE, 'tom-tel'), // préfixe de `docker logs -t`
            self::hub(1797018325.0, 'Subscriber disconnected', self::CLE, 'tom-tel', 'urn:uuid:01a2694c-511c-7c2f-8195-6229940964fb'),
            self::hub(1797018303.0, 'New subscriber', self::AUTRE, 'intrus'),
            json_encode(['level' => 'info', 'ts' => 1797018304.0, 'logger' => 'frankenphp', 'msg' => 'autre chose']),
        ];
        $e = Chronologie::assembler('abc123', self::journalDeLaPartie(), $hub);

        $this->assertSame(['20:45:00.500', '20:45:01.120', '20:45:05.250', '20:45:06.000', '20:45:07.000', '20:45:25.000'],
            array_map(static fn ($x) => $x['date']->format('H:i:s.v'), $e), 'trié, heure de Paris (UTC+1 en décembre)');
        $this->assertSame(['serveur', 'serveur', 'hub', 'serveur', 'navigateur', 'hub'], array_column($e, 'source'));
        $this->assertSame(['tom-tel', 'lea-tel', 'tom-tel', null, 'tom-tel', 'tom-tel'], array_column($e, 'connexion'), 'connexion du hub lue dans son topic marqueur');
        $this->assertSame(['Tom', 'Léa', null, null, 'Tom', null], array_column($e, 'joueur'));
        $textes = array_column($e, 'texte');
        $this->assertSame('jeton d\'abonnement délivré (avec présence)', $textes[0]);
        $this->assertSame('publication partie.etat-partage, 812 octets, 4.2 ms, id …6229940964fb [api_session_etat_partage]', $textes[1]);
        $this->assertSame('abonné …da8a7103aa88 connecté, Last-Event-ID : aucun', $textes[2]);
        $this->assertSame('présence lue, 12 ms — ÉCHEC (HTTP 503)', $textes[3]);
        $this->assertSame('manche.depart {"manche":3}', $textes[4]);
        $this->assertSame('abonné …da8a7103aa88 déconnecté', $textes[5]);
        $this->assertStringNotContainsString('192.0.2.7', json_encode($e), 'jamais l\'adresse IP du hub');

        // Sans un type de publication (signaux) : le reste est gardé
        $sans = Chronologie::assembler('abc123', self::journalDeLaPartie(), $hub, ['partie.etat-partage']);
        $this->assertCount(5, $sans);
        $this->assertNotContains('serveur', array_column(array_filter($sans, static fn ($x) => str_starts_with($x['texte'], 'publication')), 'source'));
    }

    public function testPartieDesigneeParCodeCleOuDebutDeCle(): void
    {
        $lignes = array_map(static fn ($l) => json_decode($l, true), array_slice(self::journalDeLaPartie(), 0, 5));
        $this->assertSame([self::CLE], Chronologie::cles('ABC123', $lignes));
        $this->assertSame([self::CLE], Chronologie::cles(self::CLE, []), 'clé entière, même sans ligne');
        $this->assertSame([self::AUTRE], Chronologie::cles('bbbbbbbb2', $lignes));
        $this->assertSame([], Chronologie::cles('aaaa', $lignes), 'début de clé trop court');
        $this->assertSame([], Chronologie::cles('INCONNU', $lignes));
        $this->assertSame([], Chronologie::assembler('INCONNU', self::journalDeLaPartie(), [self::hub(1797018305.25, 'New subscriber', self::CLE, null)]));

        // Un code réutilisé par un groupe qui rejoue : ses deux parties sont suivies
        $lignes[] = ['context' => ['cle' => self::AUTRE, 'partie' => 'ABC123']];
        $this->assertSame([self::CLE, self::AUTRE], Chronologie::cles('ABC123', $lignes));
    }

    /** #768 : le journal est relu, sans perdre les lignes écrites avant celle qui relie la clé au code. */
    public function testLignesEcritesAvantLeCodeRetrouvees(): void
    {
        $chemin = tempnam(sys_get_temp_dir(), 'tr768');
        try {
            file_put_contents($chemin, implode("\n", [
                self::journal('2026-12-11T19:45:00.000000+00:00', 'abonnement', ['cle' => self::CLE, 'emetteur' => 'Tom', 'connexion' => 'tom-tel']),
                self::journal('2026-12-11T19:45:01.000000+00:00', 'abonnement', ['cle' => self::AUTRE, 'emetteur' => 'Intrus']),
                self::journal('2026-12-11T19:45:02.000000+00:00', 'publication', ['type' => 'partie.etat', 'cle' => self::CLE, 'partie' => 'ABC123', 'emetteur' => 'Léa', 'connexion' => 'lea-tel']),
                self::journal('2026-12-11T19:45:03.000000+00:00', 'navigateur.manche.depart', ['cle' => self::CLE, 'connexion' => 'tom-tel', 'date' => '2026-12-11T19:45:03.000+00:00']),
            ])."\n");
            $lignes = Chronologie::lignes([$chemin, '/nulle/part/temps_reel.log']);
            $this->assertCount(4, iterator_to_array($lignes, false));
            $attendu = ['jeton d\'abonnement délivré', 'publication partie.etat', 'manche.depart'];
            foreach ([' abc123 ', self::CLE, substr(self::CLE, 0, 12)] as $partie) {
                $evenements = Chronologie::assembler($partie, $lignes);
                $this->assertSame($attendu, array_column($evenements, 'texte'), $partie);
            }
            $this->assertSame(['Tom', 'Léa', 'Tom'], array_column(Chronologie::avecActeurs($evenements), 'acteur'));
        } finally {
            unlink($chemin);
        }
    }

    /** #768 : un code qui ne s'écrit pas tel quel en JSON (accent) est trouvé lui aussi. */
    public function testCodeAccentue(): void
    {
        $lignes = [self::journal('2026-12-11T19:45:00.000000+00:00', 'publication', ['type' => 'partie.etat', 'cle' => self::CLE, 'partie' => 'ÉTÉ/26'])];
        $this->assertCount(1, Chronologie::assembler('ÉTÉ/26', $lignes));
    }

    /** #448 : un événement sans pseudo (hub, navigateur) prend celui vu pour la même connexion, sinon la connexion. */
    public function testActeursParConnexion(): void
    {
        $date = new \DateTimeImmutable('2026-12-11T20:00:00+01:00');
        $evenements = Chronologie::avecActeurs([
            ['date' => $date, 'source' => 'hub', 'connexion' => 'lea-tel', 'joueur' => null, 'texte' => 'abonné connecté'],
            ['date' => $date, 'source' => 'serveur', 'connexion' => 'lea-tel', 'joueur' => 'Léa', 'texte' => 'publication'],
            ['date' => $date, 'source' => 'hub', 'connexion' => 'tom-tel', 'joueur' => null, 'texte' => 'abonné connecté'],
            ['date' => $date, 'source' => 'serveur', 'connexion' => null, 'joueur' => null, 'texte' => 'présence lue'],
        ]);
        $this->assertSame(['Léa', 'Léa', 'tom-tel', null], array_column($evenements, 'acteur'));
    }

    /** #609 : les signaux ne sont plus écrits un par un ; leur bilan, leurs refus et leurs échecs restent lisibles. */
    public function testBilanEtRefusDesSignaux(): void
    {
        $lignes = [
            self::journal('2026-12-11T19:46:00.100000+00:00', 'signaux', ['cle' => self::CLE, 'partie' => 'ABC123', 'emetteur' => 'Léa', 'connexion' => 'lea-tel', 'route' => 'api_session_signal',
                'de' => '2026-12-11T19:45:00.000+00:00', 'a' => '2026-12-11T19:45:59.750+00:00', 'acceptes' => 230, 'types' => ['position' => 228, 'viens-ici' => 2], 'refus' => 3, 'echecs' => 1, 'lentes' => 2]),
            self::journal('2026-12-11T19:46:30.000000+00:00', 'signaux', ['cle' => self::CLE, 'emetteur' => 'Tom', 'de' => '2026-12-11T19:46:29.000+00:00', 'a' => '2026-12-11T19:46:29.000+00:00', 'acceptes' => 1, 'types' => ['position' => 1]]),
            self::journal('2026-12-11T19:45:10.000000+00:00', 'signal.refuse', ['cle' => self::CLE, 'emetteur' => 'Léa', 'type' => 'position', 'intervalle' => 250]),
        ];
        $this->assertSame([
            'signal position refusé : plus d\'un par 250 ms',
            'signaux de 20:45:00 à 20:45:59 : 230 (position 228, viens-ici 2), 3 refusés, 1 en échec, 2 lents',
            'signaux de 20:46:29 à 20:46:29 : 1 (position 1)',
        ], array_column(Chronologie::assembler('ABC123', $lignes), 'texte'));

        // « Sans les signaux » : les refus restent, ce sont eux qu'on cherche
        $this->assertSame(['signal position refusé : plus d\'un par 250 ms'], array_column(Chronologie::assembler('ABC123', $lignes, [], ['partie.signal']), 'texte'));
    }
}
