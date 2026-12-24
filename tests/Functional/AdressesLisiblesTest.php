<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Portail\Slugs;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Adresses lisibles du portail (#399) : `/expositions/<exposition>/<parcours>/<étape>`. Slugs calculés à la création,
 * uniques (dans le parcours pour une étape), stables quand le libellé change, modifiables dans l'admin ; 404 hors de
 * leur parent ; adresses dans les pages et les QR codes. L'API garde les identifiants.
 */
class AdressesLisiblesTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const EXPO = '/expositions/exposition-de-test';
    private const ETAPE = self::EXPO.'/parcours-decouverte-test/quiz-theme-de-test';

    private KernelBrowser $client;
    /** @var list<object> entités créées par le test, retirées à la fin */
    private array $crees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
    }

    protected function tearDown(): void
    {
        $em = $this->em();
        foreach (array_reverse($this->crees) as $entite) {
            $entite = $em->find($entite::class, $entite->getId());
            if (null !== $entite) {
                $em->remove($entite);
            }
        }
        $em->flush();
        $this->retirerJeu();
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function enregistrer(object ...$entites): void
    {
        foreach ($entites as $entite) {
            $this->em()->persist($entite);
            $this->crees[] = $entite;
        }
        $this->em()->flush();
    }

    private function parcoursDuJeu(): Parcours
    {
        return $this->em()->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours découverte (test)']);
    }

    public function testSlugsCalculesDepuisLesLibellesEtLesTitres(): void
    {
        $parcours = $this->parcoursDuJeu();
        $this->assertSame('exposition-de-test', $parcours->getExpositions()->first()->getSlug());
        $this->assertSame('parcours-decouverte-test', $parcours->getSlug(), 'accents, parenthèses : minuscules ASCII');
        $this->assertSame('quiz-theme-de-test', $parcours->getParcoursInteractifs()->first()->getSlug(), 'depuis le titre vu par le visiteur');

        $this->assertSame('ete-a-l-ile-de-re', Slugs::depuis('Été à l\'île de Ré !'));
        $this->assertSame('element', Slugs::depuis('???'));
        $this->assertSame(Slugs::LONGUEUR, \strlen(Slugs::unique(str_repeat('a', 80), [str_repeat('a', 80)])), 'suffixe dans la longueur');
    }

    public function testUniciteDansLeParent(): void
    {
        $s = bin2hex(random_bytes(3));
        // Deux expositions dont les libellés donnent le même slug
        $a = (new Exposition())->setLibelle("Été $s");
        $b = (new Exposition())->setLibelle("Ete $s");
        $this->enregistrer($a, $b);
        $this->assertSame("ete-$s", $a->getSlug());
        $this->assertSame("ete-$s-2", $b->getSlug());

        // Un parcours ne prend jamais « parcours » (adresse de la liste des parcours)
        $existant = $this->em()->getRepository(Parcours::class)->findOneBy(['slug' => 'parcours']);
        if (null === $existant) {
            $reserve = (new Parcours())->setLibelle('Parcours');
            $this->enregistrer($reserve);
            $this->assertNotSame('parcours', $reserve->getSlug());
        }

        // Deux étapes du même titre dans un parcours : -2 ; le même titre dans un autre parcours : sans suffixe
        $interactif = (new Interactif())->setLibelle("Jeu $s");
        $p1 = (new Parcours())->setLibelle("P1 $s")->addExposition($a);
        $p2 = (new Parcours())->setLibelle("P2 $s")->addExposition($a);
        $e1 = $p1->addInteractif($interactif);
        $e2 = $p1->addInteractif($interactif);
        $e3 = $p2->addInteractif($interactif);
        $this->enregistrer($interactif, $p1, $p2);
        $this->assertSame(["jeu-$s", "jeu-$s-2", "jeu-$s"], [$e1->getSlug(), $e2->getSlug(), $e3->getSlug()]);
    }

    public function testSlugStableQuandLeLibelleChange(): void
    {
        $parcours = $this->parcoursDuJeu();
        $expo = $parcours->getExpositions()->first();
        $etape = $parcours->getParcoursInteractifs()->first();
        $expo->setLibelle('Exposition renommée');
        $parcours->setLibelle('Parcours renommé (test)');
        $etape->setTitre('Titre renommé');
        $this->em()->flush();
        $this->em()->clear();

        $this->client->request('GET', self::ETAPE);
        $this->assertResponseIsSuccessful('le lien partagé reste valable');
        $this->assertSelectorTextContains('h1', 'Titre renommé');
        $parcours = $this->em()->getRepository(Parcours::class)->findOneBy(['slug' => 'parcours-decouverte-test']);
        $parcours->setLibelle('Parcours découverte (test)');
        $parcours->getExpositions()->first()->setLibelle('Exposition de test');
        $parcours->getParcoursInteractifs()->first()->setTitre(null);
        $this->em()->flush();
    }

    public function testPagesDuPortail(): void
    {
        $crawler = $this->client->request('GET', self::EXPO);
        $this->assertResponseIsSuccessful();
        // Chaque jeu y a son adresse permanente (#601), celle des QR codes
        $this->assertSame([self::ETAPE], $crawler->filter('.portail-ligne .portail-scene a')->each(static fn ($a) => $a->attr('href')));

        // Un parcours : la même page, avec lui seul, et le lien vers tous
        $crawler = $this->client->request('GET', self::EXPO.'/parcours-decouverte-test');
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('details.portail-branche'));
        $this->assertSelectorTextContains('title', 'Parcours découverte (test) · Exposition de test');
        $this->assertSame(self::EXPO.'/parcours', $crawler->selectLink('Voir tous les parcours de l\'exposition')->attr('href'));
        $this->assertSame(self::EXPO, $crawler->filter('.portail-expo-entete a.portail-expo-entete-retour')->attr('href'));

        // Une étape (adresse des QR codes) : lancée par son identifiant, l'API ne change pas
        $id = $this->parcoursDuJeu()->getParcoursInteractifs()->first()->getId()->toRfc4122();
        $crawler = $this->client->request('GET', self::ETAPE);
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('h1', 'Quiz : Thème de test');
        $this->assertSelectorExists('[data-controller="portail--lancement"][data-portail--lancement-etape-value="'.$id.'"]');
        $this->assertSame(self::EXPO.'/parcours-decouverte-test', $crawler->selectLink('Voir le parcours « Parcours découverte (test) »')->attr('href'));
        $this->assertSame(self::EXPO, $crawler->selectLink('Voir l\'exposition « Exposition de test »')->attr('href'));

        // L'identifiant d'une exposition (retour au portail depuis le bandeau d'un jeu) mène à son adresse lisible
        $expoId = $this->parcoursDuJeu()->getExpositions()->first()->getId()->toRfc4122();
        $this->client->request('GET', '/expositions/'.$expoId);
        $this->assertResponseRedirects(self::EXPO);
    }

    public function testAdressesInconnuesOuHorsDeLeurParent(): void
    {
        $s = bin2hex(random_bytes(3));
        // Un autre parcours, hors de l'exposition de test, avec sa propre étape
        $interactif = (new Interactif())->setLibelle("Ailleurs $s");
        $ailleurs = (new Parcours())->setLibelle("Ailleurs $s");
        $etape = $ailleurs->addInteractif($interactif);
        $this->enregistrer($interactif, $ailleurs);

        foreach ([
            '/expositions/inconnue',
            self::EXPO.'/inconnu',
            self::EXPO."/ailleurs-$s", // parcours qui n'est pas dans cette exposition
            self::EXPO."/ailleurs-$s/".$etape->getSlug(),
            self::EXPO.'/parcours-decouverte-test/inconnue',
            self::EXPO.'/parcours-decouverte-test/'.$etape->getSlug(), // étape d'un autre parcours
            '/etapes/'.$etape->getId()->toRfc4122(), // anciennes adresses : pas de redirection (décision du porteur)
            '/expositions/00000000-0000-0000-0000-000000000000',
            '/expositions/Exposition-De-Test', // majuscules : pas un slug
        ] as $adresse) {
            $this->client->request('GET', $adresse);
            $this->assertResponseStatusCodeSame(404, $adresse);
        }
    }

    public function testQrCodesEtAdmin(): void
    {
        $this->login($this->client);
        $parcours = $this->parcoursDuJeu();
        $id = $parcours->getId()->toRfc4122();
        $etape = $parcours->getParcoursInteractifs()->first()->getId()->toRfc4122();

        $crawler = $this->client->request('GET', "/admin/parcours/$id/qr");
        $this->assertResponseIsSuccessful();
        $this->assertMatchesRegularExpression('#^https?://[^/]+'.preg_quote(self::ETAPE, '#').'$#', $crawler->filter('.cartel p')->last()->text());

        $crawler = $this->client->request('GET', "/admin/parcours/$id");
        $this->assertSelectorTextContains('code', '…/parcours-decouverte-test/quiz-theme-de-test');

        // Modifier l'adresse d'une étape : format contrôlé ; vide, elle est recalculée depuis le titre
        $crawler = $this->client->request('GET', "/admin/parcours/$id/interactifs/$etape/config");
        $this->assertSelectorTextContains('.input-group-text', '/expositions/exposition-de-test/parcours-decouverte-test/');
        $this->assertSame('Quiz : Thème de test', $crawler->filter('#titre-etape')->attr('placeholder'), 'titre vide : celui de repli');
        $formulaire = $crawler->selectButton('Enregistrer le titre et l\'adresse')->form();
        $this->client->submit($formulaire, ['slug' => 'Mauvais Format']);
        $this->client->followRedirect();
        $this->assertSelectorTextContains('.alert', 'Étape non modifiée');
        $this->em()->clear();
        $this->assertSame('quiz-theme-de-test', $this->parcoursDuJeu()->getParcoursInteractifs()->first()->getSlug());

        $this->client->submit($formulaire, ['slug' => 'mon-quiz']);
        $this->em()->clear();
        $this->assertSame('mon-quiz', $this->parcoursDuJeu()->getParcoursInteractifs()->first()->getSlug());
        $this->client->request('GET', self::EXPO.'/parcours-decouverte-test/mon-quiz');
        $this->assertResponseIsSuccessful();
        $this->client->request('GET', self::ETAPE);
        $this->assertResponseStatusCodeSame(404, 'l\'ancienne adresse ne mène plus à l\'étape');

        $this->client->submit($formulaire, ['slug' => '']);
        $this->em()->clear();
        $this->assertSame('quiz-theme-de-test', $this->parcoursDuJeu()->getParcoursInteractifs()->first()->getSlug());

        // Titre de l'étape (#464) : champ dédié, vu dans le portail ; l'adresse ne suit que si on la vide
        $this->client->submit($formulaire, ['titre' => ' Ma visite guidée ', 'slug' => 'quiz-theme-de-test']);
        $this->em()->clear();
        $placement = $this->parcoursDuJeu()->getParcoursInteractifs()->first();
        $this->assertSame(['Ma visite guidée', 'quiz-theme-de-test'], [$placement->getTitre(), $placement->getSlug()]);
        $this->client->request('GET', self::ETAPE);
        $this->assertSelectorTextContains('h1', 'Ma visite guidée');
        $this->client->submit($formulaire, ['titre' => 'Ma visite guidée', 'slug' => '']);
        $this->em()->clear();
        $this->assertSame('ma-visite-guidee', $this->parcoursDuJeu()->getParcoursInteractifs()->first()->getSlug(), 'adresse recalculée depuis le nouveau titre');
        $this->client->submit($formulaire, ['titre' => str_repeat('x', 256), 'slug' => 'ma-visite-guidee']);
        $this->client->followRedirect();
        $this->assertSelectorTextContains('.alert-danger', 'Étape non modifiée');
        $this->client->submit($formulaire, ['titre' => '', 'slug' => '']);
        $this->em()->clear();
        $placement = $this->parcoursDuJeu()->getParcoursInteractifs()->first();
        $this->assertSame([null, 'quiz-theme-de-test'], [$placement->getTitre(), $placement->getSlug()], 'titre vidé : retour au titre de repli');

        // Adresse d'une exposition dans son formulaire : format contrôlé, « parcours » réservé pour un parcours
        $crawler = $this->client->request('GET', "/admin/parcours/$id/edit");
        $this->client->submit($crawler->filter('form[name="app_parcours"]')->form(), ['app_parcours[slug]' => 'parcours']);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', '« parcours » est réservé');
    }
}
