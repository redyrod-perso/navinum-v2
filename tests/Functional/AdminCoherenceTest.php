<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Organisateur;
use App\Entity\PageLegale;
use App\Entity\Parcours;
use App\Entity\Typologie;
use App\Entity\User;
use App\Entity\Visiteur;
use App\Entity\Xp;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * #227 : jeton CSRF invalide traité pareil partout dans l'admin (403, rien de modifié), pagination sans doublon dans la
 * liste des parcours d'un organisateur, confirmation de suppression chiffrée (ce qui part en cascade).
 */
final class AdminCoherenceTest extends WebTestCase
{
    use DatabaseTestTrait;

    private static function em(KernelBrowser $client): EntityManagerInterface
    {
        return $client->getContainer()->get(EntityManagerInterface::class);
    }

    private static function interactif(KernelBrowser $client): Interactif
    {
        $i = (new Interactif())->setLibelle('Coherence '.bin2hex(random_bytes(4)));
        self::em($client)->persist($i);
        self::em($client)->flush();

        return $i;
    }

    /** @return iterable<string, array{\Closure(KernelBrowser): array{0: string, 1?: array<string, string>}}> adresse et en-têtes */
    public static function formulairesAvecJeton(): iterable
    {
        yield 'suppression (CRUD générique)' => [fn (KernelBrowser $c) => ['/admin/interactifs/'.self::interactif($c)->getId().'/delete']];
        yield 'import du manifeste' => [fn () => ['/admin/interactifs/import']];
        yield 'configuration de l\'interactif' => [fn (KernelBrowser $c) => ['/admin/interactifs/'.self::interactif($c)->getId().'/configuration']];
        yield 'règles de gamification' => [fn (KernelBrowser $c) => ['/admin/interactifs/'.self::interactif($c)->getId().'/gamification']];
        yield 'étape de parcours' => [function (KernelBrowser $c) {
            $p = (new Parcours())->setLibelle('Coherence '.bin2hex(random_bytes(4)));
            self::em($c)->persist($p);
            self::em($c)->flush();

            return ['/admin/parcours/'.$p->getId().'/interactifs'];
        }];
        yield 'déconnexion d\'un visiteur' => [function (KernelBrowser $c) {
            $v = (new Visiteur())->setNom('Coherence');
            self::em($c)->persist($v);
            self::em($c)->flush();

            return ['/admin/visiteurs/'.$v->getId().'/deconnecter'];
        }];
        yield 'clé d\'intégration' => [fn () => ['/admin/integrations']];
        yield 'webhook' => [fn () => ['/admin/integrations/webhooks']];
        yield 'page légale' => [fn () => ['/admin/pages-legales/'.array_key_first(PageLegale::PAGES)]];
        yield 'santé : message en échec' => [fn () => ['/admin/sante/echecs/123/supprimer']];
        yield 'médiathèque : envoi (formulaire)' => [fn () => ['/admin/medias/envoyer']];
        yield 'médiathèque : envoi (sélecteur, JSON)' => [fn () => ['/admin/medias/envoyer', ['HTTP_ACCEPT' => 'application/json', 'HTTP_X_REQUESTED_WITH' => 'XMLHttpRequest']]];
    }

    /** Même comportement partout sur un jeton invalide : 403. */
    #[DataProvider('formulairesAvecJeton')]
    public function testJetonInvalideDonneUne403(\Closure $adresse): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $this->login($client);
        [$url, $entetes] = $adresse($client) + [1 => []];
        $client->request('POST', $url, ['_token' => 'faux', 'libelle' => 'x', 'manifest' => '{}', 'contenu' => 'x'], [], $entetes);
        $this->assertResponseStatusCodeSame(403, $url);
    }

    public function testSuppressionRefuseeNeSupprimeRien(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $this->login($client);
        $i = self::interactif($client);
        $client->request('POST', '/admin/interactifs/'.$i->getId().'/delete', ['_token' => 'faux']);
        $this->assertResponseStatusCodeSame(403);
        self::em($client)->clear();
        $this->assertNotNull(self::em($client)->find(Interactif::class, $i->getId()));
    }

    /** Un parcours présent dans deux expositions de l'organisateur : une seule ligne, 30 par page, total juste. */
    public function testParcoursDUnOrganisateurSansDoublonNiPageFaussee(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $em = self::em($client);
        $org = (new Organisateur())->setLibelle('Org '.bin2hex(random_bytes(4)));
        $em->persist($org);
        $expositions = [];
        foreach ([1, 2] as $n) {
            $expositions[] = $x = (new Exposition())->setLibelle("Expo $n ".bin2hex(random_bytes(4)))->setOrganisateurEditeur($org);
            $em->persist($x);
        }
        $prefixe = 'Double'.bin2hex(random_bytes(3));
        foreach (range(1, 31) as $n) {
            $p = (new Parcours())->setLibelle(\sprintf('%s %02d', $prefixe, $n));
            $p->addExposition($expositions[0]);
            $p->addExposition($expositions[1]);
            $em->persist($p);
        }
        $em->flush();
        $this->login($client, User::ROLE_ORGANISATEUR, $org);

        $crawler = $client->request('GET', '/admin/parcours?q='.$prefixe);
        $this->assertResponseIsSuccessful();
        $lignes = $crawler->filter('tbody tr')->each(fn ($tr) => trim($tr->filter('td')->first()->text()));
        $this->assertCount(30, $lignes, '30 parcours par page');
        $this->assertCount(30, array_unique($lignes), 'aucun parcours en double');
        $this->assertCount(1, $crawler->filter('.pagination a.page-link:not([aria-label])')->reduce(fn ($a) => '2' === trim($a->text())), 'deux pages');
        $this->assertCount(0, $crawler->filter('.pagination a.page-link')->reduce(fn ($a) => '3' === trim($a->text())), 'pas de troisième page');

        $crawler = $client->request('GET', '/admin/parcours?q='.$prefixe.'&page=2');
        $this->assertSame([\sprintf('%s 31', $prefixe)], $crawler->filter('tbody tr')->each(fn ($tr) => trim($tr->filter('td')->first()->text())));
    }

    /** La confirmation dit ce qui part en cascade, d'après le nombre réel en base. */
    public function testConfirmationDeSuppressionChiffree(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $em = self::em($client);
        $this->login($client);

        $typologie = (new Typologie())->setLibelle('Cascade '.bin2hex(random_bytes(4)));
        $em->persist($typologie);
        foreach ([1, 2] as $n) {
            $v = (new Visiteur())->setNom("Cascade $n");
            $em->persist($v);
            $em->persist((new Xp())->setVisiteur($v)->setTypologie($typologie)->setScore(10));
        }
        $interactif = self::interactif($client);
        $parcours = (new Parcours())->setLibelle('Cascade '.bin2hex(random_bytes(4)));
        $placement = $parcours->addInteractif($interactif);
        $em->persist($parcours);
        $em->persist(new LaunchToken($interactif, $placement));
        $em->persist(new LaunchToken($interactif, $placement));
        $em->flush();

        $client->request('GET', '/admin/typologies?q='.urlencode((string) $typologie->getLibelle()));
        $this->assertSame('Supprimer définitivement cet élément ? Seront aussi supprimés : 2 lignes d’XP de visiteurs.', $this->confirmation($client));

        $client->request('GET', '/admin/interactifs?q='.urlencode($interactif->getLibelle()));
        $this->assertSame('Supprimer définitivement cet élément ? Seront aussi supprimés : 1 étape de parcours (avec ses rendez-vous), 2 jetons de lancement.', $this->confirmation($client));

        // Sans rien de lié : la question seule
        $seul = self::interactif($client);
        $client->request('GET', '/admin/interactifs?q='.urlencode($seul->getLibelle()));
        $this->assertSame('Supprimer définitivement cet élément ?', $this->confirmation($client));
    }

    /** Texte du confirm() de la première ligne de la liste, décodé (Twig l'échappe pour JavaScript : \xHH, \uHHHH). */
    private function confirmation(KernelBrowser $client): string
    {
        $html = html_entity_decode((string) $client->getResponse()->getContent());
        $this->assertSame(1, preg_match("#return confirm\\('([^']*)'\\)#", $html, $m), 'confirmation présente');
        $texte = preg_replace_callback('#\\\\x([0-9A-Fa-f]{2})#', static fn (array $h): string => \chr((int) hexdec($h[1])), $m[1]);

        return (string) json_decode('"'.$texte.'"');
    }
}
