<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;

/**
 * Anciennes adresses du portail (#773) : après un déplacement ou un changement d'adresse, un QR code imprimé ou un lien
 * partagé mène encore à l'élément (302), sans rien montrer de plus que sa page. Départ : l'étape J du parcours P1 de
 * l'exposition A ; P2 est aussi dans A, B n'a pas de parcours.
 */
class AnciennesAdressesTest extends WebTestCase
{
    private KernelBrowser $client;
    /** Suffixe propre au test, dans toutes les adresses */
    private string $s;
    private Exposition $a;
    private Exposition $b;
    private Parcours $p1;
    private Parcours $p2;
    private ParcoursInteractif $j;
    private Interactif $jeu;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
        $this->jeu = (new Interactif())->setLibelle("J $this->s");
        $this->a = (new Exposition())->setLibelle("A $this->s")->setOrdre(1);
        $this->b = (new Exposition())->setLibelle("B $this->s")->setOrdre(2);
        $this->p1 = (new Parcours())->setLibelle("P1 $this->s")->addExposition($this->a);
        $this->p2 = (new Parcours())->setLibelle("P2 $this->s")->addExposition($this->a);
        $this->j = $this->p1->addInteractif($this->jeu);
        foreach ([$this->jeu, $this->a, $this->b, $this->p1, $this->p2] as $entite) {
            $this->em()->persist($entite);
        }
        $this->em()->flush();
        $this->relire();
    }

    protected function tearDown(): void
    {
        $this->em()->clear();
        foreach ([Parcours::class, Exposition::class, Interactif::class] as $classe) {
            foreach ($this->em()->getRepository($classe)->createQueryBuilder('x')->where('x.libelle LIKE :s')->setParameter('s', '% '.$this->s)->getQuery()->getResult() as $entite) {
                $this->em()->remove($entite);
            }
            $this->em()->flush();
        }
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    /** Repart de la base, comme une nouvelle requête (les éléments supprimés gardent leur dernier état). */
    private function relire(): void
    {
        $this->em()->clear();
        foreach (['a', 'b', 'p1', 'p2', 'j', 'jeu'] as $nom) {
            $this->$nom = $this->em()->find($this->$nom::class, $this->$nom->getId()) ?? $this->$nom;
        }
    }

    private function enregistrer(): void
    {
        $this->em()->flush();
        $this->relire();
    }

    /** Une requête vide la mémoire de Doctrine : les éléments du test sont relus après. */
    private function ouvrir(string $adresse): Crawler
    {
        $crawler = $this->client->request('GET', $adresse);
        $this->relire();

        return $crawler;
    }

    /** `a/p1/j` → `/expositions/a-<s>/p1-<s>/j-<s>` */
    private function adresse(string $chemin): string
    {
        return '/expositions/'.implode('/', array_map(fn (string $m) => "$m-$this->s", explode('/', $chemin)));
    }

    private function assertMene(string $ancienne, string $nouvelle, string $message = ''): void
    {
        $this->ouvrir($this->adresse($ancienne));
        $this->assertResponseRedirects($this->adresse($nouvelle), 302, $message);
    }

    private function assertCode(int $code, string $chemin, string $message = ''): void
    {
        $this->ouvrir($this->adresse($chemin));
        $this->assertResponseStatusCodeSame($code, $message);
    }

    public function testEtapeDeplaceePlusieursFoisPuisRevenue(): void
    {
        $id = $this->j->getId()->toRfc4122();
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $this->assertSame($id, $this->p2->getParcoursInteractifs()->first()->getId()->toRfc4122(), 'même étape, pas une copie');
        $this->assertCount(0, $this->p1->getParcoursInteractifs());
        $this->assertMene('a/p1/j', 'a/p2/j');

        $this->j->setSlug("k-$this->s");
        $this->enregistrer();
        $this->p2->removeExposition($this->a)->addExposition($this->b);
        $this->enregistrer();
        foreach (['a/p1/j', 'a/p2/j', 'a/p2/k'] as $ancienne) {
            $this->assertMene($ancienne, 'b/p2/k', $ancienne);
        }
        $this->assertCode(200, 'b/p2/k');

        // Le parcours d'origine supprimé : l'étape n'y est plus, son ancienne adresse reste
        $this->em()->remove($this->p1);
        $this->enregistrer();
        $this->assertMene('a/p1/j', 'b/p2/k');
    }

    public function testRetourALaPlaceDOrigine(): void
    {
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $this->j->deplacerVers($this->p1);
        $this->enregistrer();
        $this->assertCode(200, 'a/p1/j');
        $this->assertMene('a/p2/j', 'a/p1/j');
    }

    public function testParcoursDeplace(): void
    {
        $this->p1->removeExposition($this->a)->addExposition($this->b);
        $this->enregistrer();
        $this->assertMene('a/p1', 'b/p1');
        $this->assertMene('a/p1/j', 'b/p1/j');
        $this->ouvrir($this->adresse('b/p1').'?nvgroupe=ABCD');
        $this->assertResponseRedirects($this->adresse('b').'?nvgroupe=ABCD#jeu-'.$this->j->getId()->toRfc4122(), 302);
    }

    public function testAdressesModifieesALaMain(): void
    {
        $this->a->setSlug("aa-$this->s");
        $this->enregistrer();
        $this->p1->setSlug("pp-$this->s");
        $this->enregistrer();
        $this->assertMene('a', 'aa');
        $this->assertMene('a/p1', 'aa/pp');
        $this->assertMene('aa/p1/j', 'aa/pp/j');
        $this->assertMene('a/p1/j', 'aa/pp/j');
        $this->ouvrir($this->adresse('a').'/parcours');
        $this->assertResponseRedirects($this->adresse('aa'), 302, 'ancienne liste des parcours');
        $this->assertCode(404, 'a/pp', 'n\'a jamais été une adresse');
    }

    public function testParametresGardes(): void
    {
        $this->a->setSlug("aa-$this->s");
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $this->ouvrir($this->adresse('a/p1/j').'?nvgroupe=ABCD&exposition=x&_fragment=y');
        $cible = (string) $this->client->getResponse()->headers->get('Location');
        $this->assertResponseStatusCodeSame(302);
        $this->assertSame($this->adresse('aa/p2/j'), parse_url($cible, \PHP_URL_PATH));
        parse_str((string) parse_url($cible, \PHP_URL_QUERY), $parametres);
        $this->assertEquals(['nvgroupe' => 'ABCD', 'exposition' => 'x', '_fragment' => 'y'], $parametres);
    }

    public function testAncienneAdresseReprise(): void
    {
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $autre = $this->p1->addInteractif($this->jeu);
        $this->enregistrer();
        $crawler = $this->ouvrir($this->adresse('a/p1/j'));
        $this->assertResponseIsSuccessful('l\'adresse actuelle l\'emporte');
        $this->assertStringContainsString($autre->getId()->toRfc4122(), $crawler->filter('body')->html());

        // Quittée à son tour : elle désigne le dernier à l'avoir portée
        $autre = $this->p1->getParcoursInteractifs()->first();
        $autre->setSlug("l-$this->s");
        $this->enregistrer();
        $this->assertMene('a/p1/j', 'a/p1/l');
    }

    public function testAdressePriseDansLeParcoursDArrivee(): void
    {
        $this->p2->addInteractif($this->jeu);
        $this->enregistrer();
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $this->assertSame("j-$this->s-2", $this->j->getSlug());
        $this->ouvrir($this->adresse('a/p1/j'));
        $this->assertResponseRedirects($this->adresse('a/p2/j').'-2', 302);
    }

    public function testElementSupprime(): void
    {
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $this->p2->removeParcoursInteractif($this->j);
        $this->enregistrer();
        $this->assertCode(404, 'a/p1/j');
        $this->assertCode(404, 'a/p2/j');
        $this->assertSame(0, (int) $this->em()->getConnection()->fetchOne('SELECT COUNT(*) FROM ancienne_adresse WHERE chemin LIKE ?', ["%/j-$this->s"]));
    }

    public function testParcoursPartage(): void
    {
        $this->p1->addExposition($this->b);
        $this->p2->addExposition($this->b);
        $this->enregistrer();
        $this->assertCode(200, 'a/p1/j');
        $this->assertCode(200, 'b/p1/j');

        // Chaque ancienne adresse reste dans son exposition
        $this->j->deplacerVers($this->p2);
        $this->enregistrer();
        $this->assertMene('a/p1/j', 'a/p2/j');
        $this->assertMene('b/p1/j', 'b/p2/j');
        $this->b->setSlug("bb-$this->s");
        $this->enregistrer();
        $this->assertMene('b/p1/j', 'bb/p2/j', 'même si elle a changé d\'adresse');

        // Retiré d'une seule exposition : l'autre garde la sienne
        $this->p2->removeExposition($this->a);
        $this->enregistrer();
        $this->assertCode(200, 'bb/p2/j');
        $this->assertMene('a/p2/j', 'bb/p2/j');
    }

    public function testExpositionSupprimeeParcoursGardeAilleurs(): void
    {
        $this->p1->addExposition($this->b);
        $this->enregistrer();
        $this->em()->remove($this->a);
        $this->enregistrer();
        $this->assertCode(404, 'a');
        $this->assertMene('a/p1/j', 'b/p1/j');
    }

    public function testExpositionTermineeNonMontree(): void
    {
        $this->p1->removeExposition($this->a)->addExposition($this->b);
        $this->p2->addInteractif($this->jeu); // A garde un jeu : sinon elle n'est plus montrée (#775)
        $this->b->setEndAt(new \DateTimeImmutable('-2 days'));
        $this->enregistrer();
        $this->assertCode(404, 'a/p1', 'la cible n\'est pas visible');
        $this->assertCode(404, 'a/p1/j');

        // Une adresse actuelle mais non montrée l'emporte aussi : 404, pas l'ancien porteur
        $this->a->setSlug("aa-$this->s");
        $this->enregistrer();
        $this->assertMene('a', 'aa');
        $this->b->setSlug("a-$this->s");
        $this->enregistrer();
        $this->assertCode(404, 'a');
    }
}
