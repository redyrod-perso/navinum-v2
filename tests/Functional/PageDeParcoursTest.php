<?php

namespace App\Tests\Functional;

use App\Entity\AncienneAdresse;
use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\User;
use App\Portail\Fiches;
use App\Portail\Portail;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;

/** Page d'un parcours dans l'admin (#819) : ce qu'elle montre, ses réglages sur place, l'aperçu. Le script : parcours-admin.test.cjs. */
final class PageDeParcoursTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $s;
    /** @var array<string, string> */
    private array $id = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em()->getConnection()->beginTransaction();
        $this->s = bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle("Jeu $this->s")->setLogo('/medias/logo.webp')
            ->setVariable((string) json_encode(['type' => 'object', 'x-navinum' => ['fiche' => ['duree' => 'De 15 à 45 min']]]));
        $elements = ['jeu' => $jeu, 'sien' => (new Organisateur())->setLibelle("Sien $this->s"), 'autre' => (new Organisateur())->setLibelle("Autre $this->s")];
        foreach (['A' => 'sien', 'B' => 'autre'] as $nom => $organisateur) {
            $elements[$nom] = (new Exposition())->setLibelle("$nom $this->s")->setOrganisateurEditeur($elements[$organisateur]);
        }
        // P est aussi dans l'exposition d'un autre
        $elements['P'] = (new Parcours())->setLibelle("P $this->s")->setImage('/medias/parcours.webp')->addExposition($elements['A'])->addExposition($elements['B']);
        $elements['Q'] = (new Parcours())->setLibelle("Q $this->s")->addExposition($elements['B']);
        $elements['un'] = $elements['P']->addInteractif($jeu)->setTitre("Un $this->s");
        $elements['deux'] = $elements['P']->addInteractif($jeu);
        $elements['ailleurs'] = $elements['Q']->addInteractif($jeu);
        foreach ($elements as $nom => $element) {
            $this->em()->persist($element);
            $this->id[$nom] = $element->getId()->toRfc4122();
        }
        $this->em()->flush();
        $this->em()->clear();
    }

    protected function tearDown(): void
    {
        $connexion = $this->em()->getConnection();
        while ($connexion->isTransactionActive()) {
            $connexion->rollBack();
        }
        parent::tearDown();
        unset($this->client);
    }

    public function testLaPageDonneLesTitresLesImagesEtLesDurees(): void
    {
        $this->compte('sien');
        $crawler = $this->client->request('GET', '/admin/parcours/'.$this->id['P']);
        $this->assertResponseIsSuccessful();
        $page = $this->donnees($crawler)['page'];
        $this->assertSame(["Un $this->s", "Jeu $this->s"], array_column($page['etapes'], 'titre'));
        $this->assertSame(["Un $this->s", null], array_column($page['etapes'], 'titre_saisi'));
        $this->assertSame([null, '/medias/logo.webp', null, 'De 15 à 45 min'], array_map(static fn (string $c) => $page['etapes'][0][$c], ['image', 'image_du_jeu', 'minutes', 'duree']));
        // L'exposition d'un autre est comptée, jamais nommée
        $this->assertSame([$this->id['A']], array_column($page['expositions'], 'id'));
        $this->assertSame(1, $page['expositions_masquees']);
        $this->assertStringNotContainsString("B $this->s", (string) $this->client->getResponse()->getContent());
        // Sans script : la liste, avec le titre de l'étape
        $this->assertStringContainsString("Un $this->s", $crawler->filter('[data-secours] .list-group-item')->first()->text());
    }

    public function testLImageDuParcoursNEstPlusDansSesFormulairesMaisReste(): void
    {
        $this->compte(null);
        $crawler = $this->client->request('GET', '/admin/parcours/'.$this->id['P'].'/edit');
        $this->assertResponseIsSuccessful();
        $this->assertCount(0, $crawler->filter('[name="app_parcours[image]"]'));
        $this->client->submit($crawler->filter('form[name="app_parcours"]')->form());
        $this->assertResponseRedirects();
        $this->em()->clear();
        $this->assertSame('/medias/parcours.webp', $this->em()->find(Parcours::class, $this->id['P'])->getImage());
    }

    public function testDureeEnMinutes(): void
    {
        $this->compte('sien');
        $this->assertSame([25, 'Environ 25 min'], $this->duree($this->modifier('etape', 'un', 'minutes', ' 25 ')));
        foreach (['0', '241', '-3', '2,5', 'dix', '?'] as $refusee) {
            $this->assertStringContainsString('minutes', $this->modifier('etape', 'un', 'minutes', $refusee, 422)['error'], $refusee);
        }
        // Le texte de la fiche écrit par le musée passe avant ; les minutes comptent toujours
        $etape = $this->etape('un')->setFiche(['duree' => 'Une petite demi-heure']);
        $this->em()->flush();
        $this->assertSame('Une petite demi-heure', static::getContainer()->get(Fiches::class)->pourEtape($etape)['duree']);
        $etape->setFiche(null);
        $this->em()->flush();
        $this->assertSame([null, 'De 15 à 45 min'], $this->duree($this->modifier('etape', 'un', 'minutes', '')), 'vide : la durée donnée par le jeu');
    }

    public function testImageDUnJeu(): void
    {
        $this->compte('sien');
        $page = $this->modifier('etape', 'un', 'image', '/medias/neuve.webp')['page'];
        $this->assertSame('/medias/neuve.webp', $page['etapes'][0]['image']);
        foreach (['javascript:alert(1)', '/medias/'.str_repeat('x', 255)] as $refusee) {
            $this->modifier('etape', 'un', 'image', $refusee, 422);
        }
        $this->assertSame('/medias/neuve.webp', $this->etape('un')->getImage());
        $this->assertNull($this->modifier('etape', 'un', 'image', '')['page']['etapes'][0]['image'], 'vide : celle du jeu');
    }

    public function testOuvertureEtAdresseDuParcours(): void
    {
        $this->compte('sien');
        $this->assertTrue($this->modifier('parcours', 'P', 'successif', '1')['page']['successif']);
        $this->modifier('parcours', 'P', 'successif', 'oui', 422);
        $this->assertFalse($this->modifier('parcours', 'P', 'successif', '0')['page']['successif']);

        $ancienne = $this->em()->find(Parcours::class, $this->id['P'])->getSlug();
        $this->assertSame("neuf-$this->s", $this->modifier('parcours', 'P', 'slug', "neuf-$this->s")['page']['slug']);
        $this->assertNotNull($this->em()->getRepository(AncienneAdresse::class)->findOneBy(['chemin' => $this->em()->find(Exposition::class, $this->id['A'])->getSlug().'/'.$ancienne]), 'l\'ancienne adresse est gardée');
        $prise = $this->em()->find(Parcours::class, $this->id['Q'])->getSlug();
        foreach (['Pas Bon', 'parcours', $prise] as $refusee) {
            $this->modifier('parcours', 'P', 'slug', (string) $refusee, 422);
        }
        $this->assertSame($ancienne, $this->modifier('parcours', 'P', 'slug', (string) $ancienne)['page']['slug'], 'annuler remet l\'ancienne');
    }

    public function testRefus(): void
    {
        $this->compte('sien');
        foreach ([['etape', 'un'], ['parcours', 'P']] as [$type, $nom]) {
            $this->modifier($type, $nom, 'libelle', 'x', 422);
        }
        // État périmé : rien ne change, et la page reçoit le parcours à jour
        $jeton = $this->jeton();
        $etat = $this->page()['etapes'][0]['etat'];
        $this->modifier('etape', 'un', 'minutes', '10');
        $conflit = $this->poster("/etape/{$this->id['un']}/modifier", ['champ' => 'minutes', 'valeur' => '99', 'etat' => $etat, 'page' => $this->id['P'], '_token' => $jeton], 409);
        $this->assertSame(['CONFLIT', 10], [$conflit['code'], $conflit['page']['etapes'][0]['minutes']]);
        $this->assertArrayNotHasKey('arbre', $conflit);
        $this->poster("/etape/{$this->id['un']}/modifier", ['champ' => 'minutes', 'valeur' => '99', 'etat' => $etat], 403);
        // Chez un autre : refusé, et `page` n'y donne rien
        foreach (['etape' => ['ailleurs', 'minutes', '5'], 'parcours' => ['Q', 'successif', '1']] as $type => [$nom, $champ, $valeur]) {
            $refus = $this->poster("/$type/{$this->id[$nom]}/modifier", ['champ' => $champ, 'valeur' => $valeur, 'etat' => 'x', 'page' => $this->id['Q'], '_token' => $jeton], 403);
            $this->assertArrayNotHasKey('page', $refus);
        }
        $reponse = $this->poster("/etape/{$this->id['un']}/modifier", ['champ' => 'minutes', 'valeur' => '5', 'etat' => $this->page()['etapes'][0]['etat'], 'page' => $this->id['Q'], '_token' => $jeton], 200);
        $this->assertNull($reponse['page'], 'parcours d\'un autre');
        $this->client->request('GET', '/admin/parcours/'.$this->id['Q']);
        $this->assertResponseStatusCodeSame(403);
    }

    public function testApercuDeLaPageDuPortail(): void
    {
        $this->em()->find(Exposition::class, $this->id['A'])->setEnPreparation(true);
        $this->em()->flush();
        $slug = $this->em()->find(Exposition::class, $this->id['A'])->getSlug();
        $this->client->request('GET', '/expositions/'.$slug);
        $this->assertResponseStatusCodeSame(404, 'en préparation : cachée aux visiteurs');

        $adresse = "/admin/parcours/{$this->id['P']}/apercu/{$this->id['A']}";
        $this->client->request('GET', $adresse);
        $this->assertFalse($this->client->getResponse()->isSuccessful(), 'réservé à l\'admin');

        $this->compte('sien');
        $crawler = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $corps = $crawler->filter('body');
        $this->assertSame('portail--apercu', $corps->attr('data-controller'), 'ni joueur, ni présence : rien n\'est compté');
        $this->assertNotNull($corps->attr('data-apercu'));
        $this->assertCount(1, $crawler->filter('#jeu-'.$this->id['un']));
        // L'exposition d'un autre, ou une où ce parcours n'est pas
        $this->client->request('GET', "/admin/parcours/{$this->id['P']}/apercu/{$this->id['B']}");
        $this->assertResponseStatusCodeSame(403);
        $this->client->request('GET', "/admin/parcours/{$this->id['P']}/apercu/{$this->id['jeu']}");
        $this->assertResponseStatusCodeSame(404);
        $this->client->request('GET', "/admin/parcours/{$this->id['Q']}/apercu/{$this->id['B']}");
        $this->assertResponseStatusCodeSame(403);
    }

    public function testLePortailMontreLaDureeEnMinutes(): void
    {
        $this->etape('un')->setMinutes(12);
        $this->em()->flush();
        $etape = static::getContainer()->get(Portail::class)->etape($this->etape('un'));
        $this->assertSame('Environ 12 min', Portail::presentation($etape, null)['duree']);
    }

    // --- Outils ------------------------------------------------------------------------------------------------------

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get('doctrine')->getManager();
    }

    private function etape(string $nom): ParcoursInteractif
    {
        return $this->em()->find(ParcoursInteractif::class, $this->id[$nom]);
    }

    /** @return array{?int, ?string} */
    private function duree(array $reponse): array
    {
        return [$reponse['page']['etapes'][0]['minutes'], $reponse['page']['etapes'][0]['duree']];
    }

    /** null : administrateur */
    private function compte(?string $organisateur): void
    {
        null === $organisateur ? $this->login($this->client)
            : $this->login($this->client, User::ROLE_ORGANISATEUR, $this->em()->find(Organisateur::class, $this->id[$organisateur]));
    }

    private function donnees(Crawler $crawler): array
    {
        return json_decode((string) $crawler->filter('[data-parcours]')->attr('data-parcours'), true, 512, \JSON_THROW_ON_ERROR);
    }

    private function page(): array
    {
        return $this->donnees($this->client->request('GET', '/admin/parcours/'.$this->id['P']))['page'];
    }

    private function jeton(): string
    {
        return $this->donnees($this->client->request('GET', '/admin/parcours/'.$this->id['P']))['jeton'];
    }

    private function modifier(string $type, string $nom, string $champ, string $valeur, int $statut = 200): array
    {
        $page = $this->page();
        $etat = 'parcours' === $type ? $page['etat'] : array_column($page['etapes'], 'etat', 'id')[$this->id[$nom]];

        return $this->poster("/$type/{$this->id[$nom]}/modifier", ['champ' => $champ, 'valeur' => $valeur, 'etat' => $etat, 'page' => $this->id['P'], '_token' => $this->jeton()], $statut);
    }

    private function poster(string $chemin, array $donnees, int $statut): array
    {
        $this->client->request('POST', '/admin/arbre'.$chemin, $donnees);
        $this->assertResponseStatusCodeSame($statut);

        return json_decode((string) $this->client->getResponse()->getContent(), true, 512, \JSON_THROW_ON_ERROR);
    }
}
