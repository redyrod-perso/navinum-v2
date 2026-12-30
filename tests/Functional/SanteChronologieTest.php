<?php

namespace App\Tests\Functional;

use App\Entity\User;
use App\Partie\Parties;
use App\Tests\Support\JournalSynthetique;
use App\Tests\Traits\DatabaseTestTrait;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Admin › Santé › Chronologie d'une partie (#448) : réservée aux administrateurs ; parties des dernières 24 h proposées ;
 * chronologie de la partie d'après le journal `temps_reel` (service de `app:temps-reel:chronologie`), à l'heure de
 * Paris, filtrable par joueur et par source, sans autre donnée que le pseudo dans la partie.
 */
class SanteChronologieTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $session;
    private string $code;
    private string $journal;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $suffixe = strtoupper(bin2hex(random_bytes(3)));
        $this->session = 'interactif-448/Groupe '.$suffixe;
        $this->code = 'T'.$suffixe;
        // Rotation quotidienne de Monolog : temps_reel-AAAA-MM-JJ.log ; une date lointaine n'écrase aucun vrai journal
        $dossier = static::getContainer()->getParameter('kernel.logs_dir');
        // Clone neuf (CI) : rien n'a encore été journalisé, le dossier des logs n'existe pas
        if (!is_dir($dossier)) {
            mkdir($dossier, 0o777, true);
        }
        $this->journal = $dossier.'/temps_reel-2099-'.$suffixe.'.log';
    }

    protected function tearDown(): void
    {
        $this->parties()->delete($this->session);
        if (is_file($this->journal)) {
            unlink($this->journal);
        }
        parent::tearDown();
    }

    private function parties(): Parties
    {
        return static::getContainer()->get(Parties::class);
    }

    private static function ligne(string $date, string $message, array $contexte): string
    {
        return json_encode(['message' => $message, 'context' => ['evenement' => $message] + $contexte, 'level' => 200,
            'channel' => 'temps_reel', 'datetime' => $date, 'extra' => []]);
    }

    /** Une partie en base et son journal : une publication de Léa, un événement de son navigateur, un signal, une autre partie. */
    private function partieEtJournal(): string
    {
        $this->parties()->save($this->session, ['id' => 'Groupe 448', 'code' => $this->code, 'players' => [['name' => 'Léa'], ['name' => 'Tom']]]);
        $cle = Parties::cle($this->session);
        $autre = Parties::cle($this->session.'-autre');
        file_put_contents($this->journal, implode("\n", [
            self::ligne('2026-12-11T19:45:01.120000+00:00', 'publication', ['type' => 'partie.etat', 'cle' => $cle, 'partie' => $this->code, 'emetteur' => 'Léa', 'connexion' => 'lea-tel', 'route' => 'api_session_score', 'ok' => true]),
            self::ligne('2026-12-11T19:45:30.000000+00:00', 'navigateur.manche.depart', ['cle' => $cle, 'connexion' => 'lea-tel', 'date' => '2026-12-11T19:45:07.000+00:00', 'donnees' => ['manche' => 3]]),
            self::ligne('2026-12-11T19:45:10.000000+00:00', 'publication', ['type' => 'partie.signal', 'cle' => $cle, 'partie' => $this->code, 'emetteur' => 'Tom', 'connexion' => 'tom-tel', 'ok' => true]),
            self::ligne('2026-12-11T19:46:00.000000+00:00', 'publication', ['type' => 'partie.etat', 'cle' => $autre, 'partie' => 'AUTRE1', 'emetteur' => 'Zoé', 'connexion' => 'zoe-tel', 'ok' => true]),
        ])."\n");

        return $cle;
    }

    public function testPageReserveeAuxAdministrateurs(): void
    {
        $this->client->request('GET', '/admin/sante/chronologie');
        $this->assertResponseRedirects();

        $this->login($this->client, User::ROLE_ORGANISATEUR);
        $this->client->request('GET', '/admin/sante/chronologie?partie=ABC123');
        $this->assertResponseStatusCodeSame(403);
    }

    public function testPartiesDesDernieres24Heures(): void
    {
        $cle = $this->partieEtJournal();
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/sante');
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('a[href="/admin/sante/chronologie"]'));

        $crawler = $this->client->request('GET', '/admin/sante/chronologie');
        $this->assertResponseIsSuccessful();
        $ligne = $crawler->filter('tbody tr')->reduce(fn ($tr) => str_contains($tr->text(), $this->code));
        $this->assertCount(1, $ligne);
        $this->assertStringContainsString('Groupe 448', $ligne->text());
        $this->assertSame('/admin/sante/chronologie?partie='.$cle, $ligne->filter('a')->attr('href'));
    }

    public function testChronologieDUnePartie(): void
    {
        $this->partieEtJournal();
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/sante/chronologie?partie='.strtolower($this->code));
        $this->assertResponseIsSuccessful();

        $lignes = $crawler->filter('tbody tr')->each(fn ($tr) => preg_replace('/\s+/u', ' ', trim($tr->text())));
        // Triées, à l'heure de Paris ; le navigateur à l'heure de l'événement ; la connexion de Léa reconnue par son pseudo
        $this->assertSame([
            '11/12 20:45:01.120 Léa lea-tel Serveur publication partie.etat [api_session_score]',
            '11/12 20:45:07.000 Léa lea-tel Navigateur manche.depart {"manche":3}',
            '11/12 20:45:10.000 Tom tom-tel Serveur publication partie.signal',
        ], $lignes);
        $this->assertStringNotContainsString('Zoé', $this->client->getResponse()->getContent());
        $this->assertSame(['', 'Léa', 'Tom'], $crawler->filter('#joueur option')->each(fn ($o) => $o->attr('value')));

        // Filtres : par joueur, par source, sans les signaux
        $crawler = $this->client->request('GET', '/admin/sante/chronologie?partie='.$this->code.'&joueur=L%C3%A9a&source=navigateur');
        $this->assertCount(1, $crawler->filter('tbody tr'));
        $this->assertStringContainsString('manche.depart', $crawler->filter('tbody tr')->text());

        $crawler = $this->client->request('GET', '/admin/sante/chronologie?partie='.$this->code.'&sans_signaux=1');
        $this->assertCount(2, $crawler->filter('tbody tr'));
        $this->assertStringNotContainsString('partie.signal', $crawler->filter('tbody')->text());

        // Valeur de filtre inconnue : ignorée
        $crawler = $this->client->request('GET', '/admin/sante/chronologie?partie='.$this->code.'&joueur=Inconnu&source=autre');
        $this->assertCount(3, $crawler->filter('tbody tr'));
    }

    /** #768 : la page ne garde en mémoire que la partie demandée, même avec un gros journal. */
    public function testGrosJournal(): void
    {
        $this->login($this->client);
        $this->client->request('GET', '/admin/sante/chronologie?partie='.$this->code); // page déjà rendue une fois : seul le journal compte
        JournalSynthetique::ecrire($this->journal, $this->code, Parties::cle($this->session));
        $avant = memory_get_usage();
        memory_reset_peak_usage();
        $crawler = $this->client->request('GET', '/admin/sante/chronologie?partie='.$this->code);
        $pic = memory_get_peak_usage() - $avant;
        $this->assertResponseIsSuccessful();
        $this->assertCount(3, $crawler->filter('tbody tr'));
        $this->assertLessThan(16 * 1024 * 1024, $pic);
    }

    public function testPartieInconnue(): void
    {
        $this->login($this->client);
        $this->client->request('GET', '/admin/sante/chronologie?partie=ZZZ999');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('.alert-warning', 'Rien pour la partie « ZZZ999 »');
    }
}
