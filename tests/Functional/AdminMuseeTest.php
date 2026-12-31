<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\User;
use App\Entity\Visiteur;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Page « Programmation », menu fixe et recherche rapide de l'admin (#776). L'arbre lui-même : ArbreDuMuseeTest et musee-admin.test.cjs. */
final class AdminMuseeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private Organisateur $musee;
    /** @var array<string, string> identifiants */
    private array $id = [];
    private string $s;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->s = bin2hex(random_bytes(4));
        $this->musee = (new Organisateur())->setLibelle('Musée '.$this->s);
        $jeu = (new Interactif())->setLibelle('Jeu '.$this->s);
        $elements = [
            'sienne' => (new Exposition())->setLibelle('Sienne '.$this->s)->setOrganisateurEditeur($this->musee),
            'autre' => (new Exposition())->setLibelle('Autre '.$this->s),
        ];
        $elements['parcours'] = (new Parcours())->setLibelle('Parcours '.$this->s)->addExposition($elements['sienne']);
        $elements['voisin'] = (new Parcours())->setLibelle('Voisin '.$this->s)->addExposition($elements['autre']);
        $elements['etape'] = $elements['parcours']->addInteractif($jeu)->setTitre('Étape '.$this->s);
        foreach ([$this->musee, $jeu, ...array_values($elements)] as $e) {
            $this->em->persist($e);
        }
        $this->em->flush();
        $this->id = array_map(static fn (object $e): string => $e->getId()->toRfc4122(), $elements);
        $this->em->clear();
        $this->musee = $this->em->find(Organisateur::class, $this->musee->getId());
    }

    protected function tearDown(): void
    {
        parent::tearDown();
        unset($this->client, $this->em);
    }

    public function testMenuFixeSansExpositionNiParcoursNiJeu(): void
    {
        $this->login($this->client);
        $page = $this->client->request('GET', '/admin/groupes-badges');
        $this->assertResponseIsSuccessful();
        $menu = $page->filter('.adm-menu');
        $this->assertSame(['Programmation', 'Rendez-vous', 'Médiathèque'], $menu->filter('nav > ul a')->each(static fn ($a) => $a->text()));
        $this->assertSame(['Listes', 'Visiteurs', 'Matériel', 'Réglages'], $menu->filter('summary')->each(static fn ($a) => $a->text()));
        $this->assertSame(['Groupes de badges'], $menu->filter('[aria-current]')->each(static fn ($a) => $a->text()), 'la section la plus précise');
        $this->assertCount(1, $menu->filter('details[open]'), 'seul son groupe est ouvert');
        $this->assertStringNotContainsString($this->s, $menu->html());

        // Les listes et leurs fiches marquent leur entrée ; l'accueil, « Programmation »
        foreach ([
            '/admin' => 'Programmation',
            '/admin/expositions' => 'Expositions',
            '/admin/expositions/'.$this->id['sienne'].'/edit' => 'Expositions',
            '/admin/parcours' => 'Parcours',
            '/admin/parcours/'.$this->id['parcours'] => 'Parcours',
            '/admin/interactifs' => 'Interactifs',
        ] as $adresse => $entree) {
            $page = $this->client->request('GET', $adresse);
            $this->assertResponseIsSuccessful($adresse);
            $this->assertSame([$entree], $page->filter('.adm-menu [aria-current]')->each(static fn ($a) => $a->text()), $adresse);
        }
    }

    /** Un organisateur a les listes de ses expositions et de ses parcours, jamais celle des interactifs. */
    public function testListesDUnOrganisateur(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $page = $this->client->request('GET', '/admin/expositions');
        $this->assertResponseIsSuccessful();
        $this->assertSame(['Expositions', 'Parcours'], $page->filter('.adm-menu details[open] a')->each(static fn ($a) => $a->text()));
        $this->assertStringContainsString('Sienne '.$this->s, $page->filter('main')->text());
        $this->assertStringNotContainsString('Autre '.$this->s, $page->filter('main')->text());
        $this->client->request('GET', '/admin/interactifs');
        $this->assertResponseStatusCodeSame(403);
    }

    /** Toutes les sections d'avant restent joignables depuis le menu ou la page « Programmation ». */
    public function testChaqueSectionResteJoignable(): void
    {
        $this->login($this->client);
        $page = $this->client->request('GET', '/admin');
        $this->assertResponseIsSuccessful();
        $liens = $page->filter('a[href^="/admin"]')->each(static fn ($a) => $a->attr('href'));
        foreach (static::getContainer()->get('router')->getRouteCollection() as $nom => $route) {
            if (str_starts_with($nom, 'admin_') && str_ends_with($nom, '_index')) {
                $this->assertContains(rtrim($route->getPath(), '/'), $liens, $nom);
            }
        }
        $this->assertContains('/admin/portail', $liens);
        $this->assertContains('/admin/activite', $liens);
        $this->client->request('GET', '/admin/activite');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('main', 'Sessions d\'interactifs');
    }

    public function testLaPageDonneAuScriptDeQuoiTravailler(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $page = $this->client->request('GET', '/admin');
        $donnees = json_decode((string) $page->filter('[data-musee]')->attr('data-musee'), true, flags: \JSON_THROW_ON_ERROR);
        $this->assertContains('Jeu '.$this->s, array_column($donnees['catalogue'], 'libelle'));
        $this->assertNotSame('', $donnees['jeton']);
        // Glisser-déposer (#777) : servi par Navinum, sans CDN
        $this->assertMatchesRegularExpression('#"sortablejs": "/assets/vendor/#', $page->filter('script[type=importmap]')->text(normalizeWhitespace: false));
        // Les adresses modèles mènent à de vraies pages, une fois remplies
        $a = '00000000-0000-0000-0000-00000000000a';
        $b = '00000000-0000-0000-0000-00000000000b';
        foreach ($donnees['adresses'] as $nom => $adresse) {
            $de = str_starts_with($nom, 'exposition') || 'portail' === $nom ? 'sienne' : 'parcours';
            $this->client->request('GET', strtr($adresse, [$a => $this->id[$de], $b => $this->id['etape']]));
            $this->assertLessThan(400, $this->client->getResponse()->getStatusCode(), $nom);
        }
    }

    public function testRechercheRapideLimiteeAuPerimetreEtSansVisiteur(): void
    {
        $this->em->persist((new Visiteur())->setNom('Visiteur'.$this->s));
        $this->em->flush();

        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $lieux = $this->lieux();
        $chemin = '/admin#'.$this->id['sienne'];
        $this->assertSame($chemin, $lieux['Exposition|Sienne '.$this->s] ?? null);
        $this->assertSame($chemin.'/'.$this->id['parcours'], $lieux['Parcours|Parcours '.$this->s] ?? null);
        $this->assertSame($chemin.'/'.$this->id['parcours'].'/'.$this->id['etape'], $lieux['Jeu|Étape '.$this->s] ?? null);
        $this->assertArrayHasKey('Page|Médiathèque', $lieux);
        foreach (['Exposition|Autre '.$this->s, 'Parcours|Voisin '.$this->s, 'Catalogue|Jeu '.$this->s, 'Page|Santé', 'Page|Activité'] as $absent) {
            $this->assertArrayNotHasKey($absent, $lieux);
        }

        $this->login($this->client);
        $lieux = $this->lieux();
        foreach (['Exposition|Autre '.$this->s, 'Catalogue|Jeu '.$this->s, 'Page|Santé'] as $present) {
            $this->assertArrayHasKey($present, $lieux);
        }
        $this->assertStringNotContainsString('Visiteur'.$this->s, (string) $this->client->getResponse()->getContent());
        $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
    }

    public function testRechercheRapideFermeeSansCompte(): void
    {
        $this->client->request('GET', '/admin/aller');
        $this->assertResponseRedirects();
    }

    /** @return array<string, string> « genre|titre » => adresse */
    private function lieux(): array
    {
        $this->client->request('GET', '/admin/aller');
        $this->assertResponseIsSuccessful();
        $lieux = json_decode((string) $this->client->getResponse()->getContent(), true)['lieux'];

        return array_combine(array_map(static fn (array $l) => $l['genre'].'|'.$l['titre'], $lieux), array_column($lieux, 'adresse'));
    }
}
