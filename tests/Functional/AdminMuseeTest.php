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

/** Interface de l'admin (#621) : le musée en arbre, menu, recherche rapide, fil d'Ariane, barre « Enregistrer ». */
final class AdminMuseeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private Organisateur $musee;
    private Exposition $sienne;
    private Exposition $autre;
    private Parcours $parcours;
    private Parcours $voisin;
    private Parcours $libre;
    private string $s;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->s = bin2hex(random_bytes(4));
        $this->musee = (new Organisateur())->setLibelle('Musée '.$this->s);
        $this->sienne = (new Exposition())->setLibelle('Sienne '.$this->s)->setOrganisateurEditeur($this->musee);
        $this->autre = (new Exposition())->setLibelle('Autre '.$this->s);
        $jeu = (new Interactif())->setLibelle('Jeu '.$this->s)->setEmplacement(Interactif::EMPLACEMENT_NAVINUM);
        $this->parcours = (new Parcours())->setLibelle('Parcours '.$this->s)->addExposition($this->sienne);
        $this->voisin = (new Parcours())->setLibelle('Voisin '.$this->s)->addExposition($this->autre);
        $this->libre = (new Parcours())->setLibelle('Libre '.$this->s);
        $etape = $this->parcours->addInteractif($jeu);
        $etape->setTitre('Étape '.$this->s);
        foreach ([$this->musee, $this->sienne, $this->autre, $jeu, $this->parcours, $this->voisin, $this->libre, $etape] as $e) {
            $this->em->persist($e);
        }
        $this->em->flush();
        $this->em->clear(); // l'arbre relit tout, comme à une vraie requête
        $this->musee = $this->em->find(Organisateur::class, $this->musee->getId());
    }

    public function testLOrganisateurNeVoitQueSonMusee(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $page = $this->client->request('GET', '/admin');
        $this->assertResponseIsSuccessful();
        $etape = $this->parcours->getParcoursInteractifs()->first();
        $this->assertSelectorTextContains('main .adm-etapes a[href="/admin/parcours/'.$this->parcours->getId().'/interactifs/'.$etape->getId().'/config"]', 'Étape '.$this->s);
        $this->assertCount(1, $page->filter('.adm-arbre a[href="/admin/parcours/'.$this->parcours->getId().'"]'), 'son parcours est dans le menu');
        foreach (['Autre ', 'Voisin ', 'Libre '] as $nom) {
            $this->assertStringNotContainsString($nom.$this->s, $page->html(), $nom.': hors de son périmètre');
        }
        $this->assertCount(0, $page->filter('nav a[href="/admin/visiteurs"], nav a[href="/admin/sante"]'), 'sections réservées absentes du menu');
    }

    public function testLAdminVoitAussiLesParcoursSansExposition(): void
    {
        $this->login($this->client);
        $this->client->request('GET', '/admin');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('#exposition-'.$this->autre->getId(), 'Voisin '.$this->s);
        $this->assertSelectorTextContains('[aria-labelledby="titre-libres"]', 'Libre '.$this->s);
    }

    public function testRechercheRapideLimiteeAuPerimetreEtSansVisiteur(): void
    {
        $visiteur = (new Visiteur())->setNom('Visiteur'.$this->s);
        $this->em->persist($visiteur);
        $this->em->flush();

        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $lieux = $this->lieux();
        $this->assertContains('Exposition|Sienne '.$this->s, $lieux);
        $this->assertContains('Parcours|Parcours '.$this->s, $lieux);
        $this->assertContains('Étape|Étape '.$this->s, $lieux);
        $this->assertContains('Page|Médiathèque', $lieux);
        foreach (['Exposition|Autre '.$this->s, 'Parcours|Voisin '.$this->s, 'Parcours|Libre '.$this->s, 'Interactif|Jeu '.$this->s, 'Page|Santé', 'Page|Comptes'] as $absent) {
            $this->assertNotContains($absent, $lieux);
        }

        $this->login($this->client);
        $lieux = $this->lieux();
        foreach (['Exposition|Autre '.$this->s, 'Parcours|Libre '.$this->s, 'Interactif|Jeu '.$this->s, 'Page|Santé'] as $present) {
            $this->assertContains($present, $lieux);
        }
        $this->assertStringNotContainsString('Visiteur'.$this->s, (string) $this->client->getResponse()->getContent());
        $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
    }

    public function testRechercheRapideFermeeSansCompte(): void
    {
        $this->client->request('GET', '/admin/aller');
        $this->assertResponseRedirects();
    }

    public function testExpositionCreeeMeneASaPlaceSurLAccueil(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $page = $this->client->request('GET', '/admin/expositions/new');
        $this->client->submit($page->filter('form[data-enregistrer]')->form(['exposition[libelle]' => 'Neuve '.$this->s]));
        $id = $this->em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Neuve '.$this->s])?->getId();
        $this->assertResponseRedirects('/admin#exposition-'.$id);
        $this->client->followRedirect();
        $this->assertSelectorExists('#exposition-'.$id.' a[href="/admin/parcours/new?exposition='.$id.'"]');
    }

    public function testAjouterUnParcoursDepuisSonExposition(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $form = $this->client->request('GET', '/admin/parcours/new?exposition='.$this->sienne->getId())->filter('main form')->form();
        $this->assertStringContainsString((string) $this->sienne->getId(), json_encode($form->getPhpValues()), 'exposition choisie d\'avance');

        foreach ([(string) $this->autre->getId(), 'pas-un-identifiant', '0193aaaa-bbbb-7ccc-8ddd-eeeeffff0001'] as $refuse) {
            $form = $this->client->request('GET', '/admin/parcours/new?exposition='.$refuse)->filter('main form')->form();
            $this->assertResponseIsSuccessful();
            $this->assertStringNotContainsString($refuse, json_encode($form->getPhpValues()), 'exposition d\'un autre, ou inconnue : ignorée');
        }
    }

    public function testFilDArianeEtMenuDisentOuLOnEst(): void
    {
        $this->login($this->client);
        $etape = $this->parcours->getParcoursInteractifs()->first();
        $page = $this->client->request('GET', '/admin/parcours/'.$this->parcours->getId().'/interactifs/'.$etape->getId().'/config');
        $this->assertResponseIsSuccessful();
        $fil = $page->filter('nav[aria-label="Fil d\'Ariane"]');
        $this->assertCount(1, $fil);
        $this->assertSame(['Sienne '.$this->s, 'Parcours '.$this->s], $fil->filter('a')->each(static fn ($a) => $a->text()));
        $this->assertSame('Parcours '.$this->s, $page->filter('.adm-arbre [aria-current]')->text());

        // Groupes de badges : la section la plus précise, pas « Badges RFID »
        $page = $this->client->request('GET', '/admin/groupes-badges');
        $this->assertSame(['Groupes de badges'], $page->filter('.adm-groupe [aria-current]')->each(static fn ($a) => $a->text()));
        $this->assertCount(1, $page->filter('.adm-groupe[open] a[href="/admin/groupes-badges"]'), 'son groupe est ouvert');
    }

    public function testLaListeDesParcoursMeneASesEtapes(): void
    {
        $this->login($this->client);
        $page = $this->client->request('GET', '/admin/parcours?q='.$this->s);
        $this->assertCount(1, $page->filter('main td a[href="/admin/parcours/'.$this->parcours->getId().'"]'));
    }

    public function testBarreEnregistrerDansChaqueFormulaireEtRefusSignale(): void
    {
        $this->login($this->client);
        $etape = $this->parcours->getParcoursInteractifs()->first();
        foreach ([
            '/admin/expositions/new', '/admin/expositions/'.$this->sienne->getId().'/edit', '/admin/expositions/'.$this->sienne->getId().'/scene',
            '/admin/portail', '/admin/pages-legales/confidentialite', '/admin/interactifs/'.$etape->getInteractif()->getId().'/gamification',
            '/admin/parcours/'.$this->parcours->getId().'/interactifs/'.$etape->getId().'/config',
        ] as $adresse) {
            $page = $this->client->request('GET', $adresse);
            $this->assertResponseIsSuccessful($adresse);
            $this->assertCount(1, $page->filter('form[data-enregistrer] [data-barre] button[type="submit"]'), $adresse);
            $this->assertStringNotContainsString('refuse', $page->filter('form[data-enregistrer]')->attr('data-enregistrer'), $adresse);
        }

        $page = $this->client->request('GET', '/admin/expositions/'.$this->sienne->getId().'/edit');
        $page = $this->client->submit($page->filter('form[data-enregistrer]')->form(['exposition[libelle]' => '']));
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame('refuse', $page->filter('form[data-enregistrer]')->attr('data-enregistrer'), 'saisie refusée : la barre dit que rien n\'est enregistré');
    }

    public function testReglagesDUneEtapeEnregistrerPuisEssayerSansQuitterLaPage(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->musee);
        $etape = $this->parcours->getParcoursInteractifs()->first();
        $adresse = '/admin/parcours/'.$this->parcours->getId().'/interactifs/'.$etape->getId();
        $page = $this->client->request('GET', $adresse.'/config?onglet=general');
        $this->assertSelectorTextContains('h1', 'Étape '.$this->s);
        $this->assertCount(0, $page->filter('main a[href^="/admin/interactifs/"]'), 'pas de lien vers une page interdite à l\'organisateur');

        $this->client->submit($page->filter('#config-form [data-barre-valider]')->form());
        $this->assertResponseRedirects($adresse.'/config?onglet=general');
        $this->client->submit($page->filter('#config-form')->form());
        $this->assertResponseRedirects('/admin/parcours/'.$this->parcours->getId(), message: 'sans le bouton de la barre : comme avant');
    }

    /** @return list<string> */
    private function lieux(): array
    {
        $this->client->request('GET', '/admin/aller');
        $this->assertResponseIsSuccessful();

        return array_map(static fn (array $l) => $l['genre'].'|'.$l['titre'], json_decode((string) $this->client->getResponse()->getContent(), true)['lieux']);
    }
}
