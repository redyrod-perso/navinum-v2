<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\User;
use App\Incidents\LecteurIncidents;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\DomCrawler\Crawler;

/**
 * Admin › Santé › Incidents des interactifs (#564) : réservée aux administrateurs ; derniers incidents du journal
 * `incidents`, filtres, détail ; contenu venu des navigateurs toujours échappé, lignes illisibles passées.
 */
class SanteIncidentsTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const URL = '/admin/sante/incidents';
    private const INCONNU = '01a1ff1a-0000-7a84-a105-000000000564';

    private KernelBrowser $client;
    private string $dossier;
    private Interactif $interactif;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        // Dossier à part : le journal de développement de la même machine n'est ni lu ni touché
        $this->dossier = sys_get_temp_dir().'/navinum-incidents-'.bin2hex(random_bytes(4));
        mkdir($this->dossier);
        static::getContainer()->set(LecteurIncidents::class, new LecteurIncidents($this->dossier, new MockClock('2026-12-23 09:00:00 UTC')));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->interactif = (new Interactif())->setLibelle('Interactif 564 '.bin2hex(random_bytes(3)));
        $em->persist($this->interactif);
        $em->flush();
    }

    protected function tearDown(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->remove($em->find(Interactif::class, $this->interactif->getId()));
        $em->flush();
        array_map('unlink', glob($this->dossier.'/*') ?: []);
        rmdir($this->dossier);
        parent::tearDown();
    }

    private static function ligne(string $recu, array $contexte): string
    {
        return json_encode(['message' => 'incident', 'context' => $contexte, 'level' => 200, 'channel' => 'incidents', 'datetime' => $recu, 'extra' => []]);
    }

    /** Quatre incidents sur trois fichiers, plus une ligne illisible. */
    private function journal(): void
    {
        $id = (string) $this->interactif->getId();
        file_put_contents($this->dossier.'/incidents-2026-12-23.log', implode("\n", [
            self::ligne('2026-12-23T08:00:00.000000+00:00', ['module' => 'api', 'code' => 'SERVEUR', 'nombre' => 3, 'statut' => 500,
                'methode' => 'PUT', 'route' => 'api_session_etat_ecrire', 'detail' => 'Écriture refusée', 'premiere' => '2026-12-23T07:58:00.000+00:00',
                'derniere' => '2026-12-23T07:59:00.000+00:00', 'interactif' => $id, 'versionInteractif' => '1.2.3', 'versionLibrairie' => '0.77.0',
                'appareil' => ['type' => 'telephone', 'systeme' => 'android', 'navigateur' => 'chrome'], 'visiteur' => 'abcdef0123456789', 'connexion' => 'ctel42abcdefghij']),
            '{"message":"incident","context":{"module":"api","code":"COUP',
            self::ligne('2026-12-23T08:30:00.000000+00:00', ['module' => 'temps-reel', 'code' => 'RESEAU', 'nombre' => 1, 'interactif' => $id]),
        ])."\n");
        file_put_contents($this->dossier.'/incidents-2026-12-20.log', self::ligne('2026-12-20T10:00:00.000000+00:00', ['module' => 'scene', 'code' => 'SCENE_INDISPONIBLE', 'interactif' => self::INCONNU])."\n");
        file_put_contents($this->dossier.'/incidents-2026-12-12.log', self::ligne('2026-12-12T10:00:00.000000+00:00', ['module' => 'api', 'code' => 'ANCIEN', 'interactif' => null])."\n");
    }

    private function page(array $filtres = []): Crawler
    {
        $crawler = $this->client->request('GET', self::URL.([] === $filtres ? '' : '?'.http_build_query($filtres)));
        $this->assertResponseIsSuccessful();

        return $crawler;
    }

    /** @return list<string> */
    private static function codes(Crawler $page): array
    {
        return $page->filter('tr.incident td:nth-child(4) .font-monospace')->each(static fn (Crawler $c) => $c->text());
    }

    public function testPageReserveeAuxAdministrateurs(): void
    {
        $this->client->request('GET', self::URL);
        $this->assertResponseRedirects();

        $this->login($this->client, User::ROLE_ORGANISATEUR);
        $this->client->request('GET', self::URL);
        $this->assertResponseStatusCodeSame(403);
    }

    public function testListeEtDetail(): void
    {
        $this->journal();
        $this->login($this->client);
        $this->assertCount(1, $this->client->request('GET', '/admin/sante')->filter('a[href="'.self::URL.'"]'));

        $page = $this->page();
        $this->assertSame(['RESEAU', 'SERVEUR', 'SCENE_INDISPONIBLE'], self::codes($page), '7 jours, le plus récent en premier, ligne illisible passée');
        $cellules = $page->filter('tr.incident')->eq(1)->filter('td');
        $this->assertSame('23/12 09:00:00', $cellules->eq(0)->text(), 'heure de Paris');
        $this->assertSame($this->interactif->getLibelle(), $cellules->eq(1)->text());
        $this->assertSame('api', $cellules->eq(2)->text());
        $this->assertStringContainsString('× 3', $cellules->eq(3)->text());
        $this->assertSame('Écriture refusée', $cellules->eq(4)->text());
        $this->assertSame('Inconnu', $page->filter('tr.incident')->eq(2)->filter('td')->eq(1)->text());

        $detail = $page->filter('#incident-2')->text();
        foreach (['version 1.2.3', 'PUT api_session_etat_ecrire', '500', '23/12/2026 08:58:00', '23/12/2026 08:59:00', 'telephone, android, chrome', '0.77.0', 'abcdef0123456789', 'ctel42abcdefghij'] as $attendu) {
            $this->assertStringContainsString($attendu, $detail);
        }
    }

    public function testFiltres(): void
    {
        $this->journal();
        $this->login($this->client);
        $id = (string) $this->interactif->getId();
        $this->assertSame(['RESEAU', 'SERVEUR'], self::codes($this->page(['periode' => 1])));
        $this->assertSame(['RESEAU', 'SERVEUR', 'SCENE_INDISPONIBLE', 'ANCIEN'], self::codes($this->page(['periode' => 14])));
        $this->assertSame(['SERVEUR', 'ANCIEN'], self::codes($this->page(['periode' => 14, 'type' => 'api'])));
        $this->assertSame(['RESEAU', 'SERVEUR'], self::codes($this->page(['periode' => 14, 'interactif' => $id])));
        $this->assertSame(['SCENE_INDISPONIBLE', 'ANCIEN'], self::codes($this->page(['periode' => 14, 'interactif' => 'inconnu'])));

        $page = $this->page(['periode' => 14, 'interactif' => $id, 'type' => 'api']);
        $this->assertSame(['SERVEUR'], self::codes($page));
        $this->assertSame([$id, 'api', '14'], $page->filter('select option[selected]')->each(static fn (Crawler $o) => $o->attr('value')), 'filtres gardés');
        $this->assertSame(['', 'api', 'scene', 'temps-reel'], $page->filter('#type option')->each(static fn (Crawler $o) => $o->attr('value')));

        $page = $this->page(['type' => 'autre']);
        $this->assertStringContainsString('Aucun incident ne correspond à ces filtres.', $page->filter('body')->text());

        // Valeurs inconnues ou hostiles : ignorées, jamais un nom de fichier
        file_put_contents($this->dossier.'/secret.log', self::ligne('2026-12-23T08:00:00.000000+00:00', ['module' => 'api', 'code' => 'SECRET']));
        $page = $this->page(['periode' => '../secret', 'type' => '../../secret.log', 'interactif' => '../secret']);
        $this->assertSame(['RESEAU', 'SERVEUR', 'SCENE_INDISPONIBLE'], self::codes($page));
    }

    public function testJournalAbsentOuVide(): void
    {
        $this->login($this->client);
        $this->assertStringContainsString('Aucun incident sur cette période.', $this->page()->filter('body')->text());
        file_put_contents($this->dossier.'/incidents-2026-12-23.log', '');
        $this->assertStringContainsString('Aucun incident sur cette période.', $this->page()->filter('body')->text());
    }

    public function testContenuDuNavigateurEchappe(): void
    {
        $html = '"><script>alert(564)</script><img src=x onerror=alert(564)>';
        file_put_contents($this->dossier.'/incidents-2026-12-23.log', self::ligne('2026-12-23T08:00:00.000000+00:00', [
            'module' => $html, 'code' => $html, 'detail' => $html, 'methode' => $html, 'route' => $html, 'interactif' => $html,
            'versionInteractif' => $html, 'versionLibrairie' => $html, 'appareil' => ['type' => $html, 'systeme' => $html, 'navigateur' => $html],
            'visiteur' => $html, 'connexion' => $html,
        ])."\n");
        $this->login($this->client);
        $page = $this->page();
        $contenu = $this->client->getResponse()->getContent();
        $this->assertStringNotContainsString('<script>alert(564)', $contenu);
        $this->assertStringNotContainsString('<img src=x', $contenu);
        $this->assertCount(0, $page->filter('img[src="x"]'));
        $this->assertSame($html, $page->filter('tr.incident td')->eq(4)->text(), 'montré tel quel, en texte');
    }
}
