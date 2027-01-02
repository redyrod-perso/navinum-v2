<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\JeuDonneesElement;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\JeuxDeDonnees\JeuInvalide;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Tester\CommandTester;

/** Recharger un jeu de données garde ce qui a été rangé dans l'admin (#778). */
class JeuxDeDonneesRangementTest extends KernelTestCase
{
    use DatabaseTestTrait;

    private EntityManagerInterface $em;
    private JeuxDeDonnees $jeux;
    private string $s;
    private string $dossier;

    protected function setUp(): void
    {
        self::bootKernel();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeux = static::getContainer()->get(JeuxDeDonnees::class);
        $this->manifestesAJour();
        // Le quiz existe hors du jeu : créé par lui, il partirait au retrait avec les étapes ajoutées à la main
        if (null === $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs'])) {
            static::getContainer()->get(ManifestImporter::class)->import((string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json'));
        }
        $this->s = 'tmp-'.bin2hex(random_bytes(6));
        $this->dossier = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/'.$this->s;
        mkdir($this->dossier);
        $this->ecrire();
    }

    protected function tearDown(): void
    {
        $this->jeux->retirer($this->s);
        foreach ([Parcours::class, Exposition::class] as $classe) { // ajoutés « à la main »
            foreach ($this->em->getRepository($classe)->createQueryBuilder('e')->where('e.libelle LIKE :s')->setParameter('s', '%'.$this->s)->getQuery()->getResult() as $reste) {
                $this->em->remove($reste);
            }
            $this->em->flush();
        }
        @unlink($this->dossier.'/jeu.yaml');
        @rmdir($this->dossier);
        parent::tearDown();
    }

    /** @param array<string, string> $changer dans le fichier */
    private function ecrire(array $changer = []): void
    {
        file_put_contents($this->dossier.'/jeu.yaml', strtr(<<<YAML
            interactif:
              quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
            exposition:
              e: { libelle: 'Expo E {$this->s}', ordre: 1 }
              f: { libelle: 'Expo F {$this->s}', ordre: 2 }
            parcours:
              p:
                libelle: 'Parcours P {$this->s}'
                ordre: 1
                expositions: ['@exposition:e']
                interactifs:
                  - { interactif: '@interactif:quiz', titre: Un, slug: un, config: { nbQuestions: 3 } }
                  - { interactif: '@interactif:quiz', titre: Deux, slug: deux }
                  - { interactif: '@interactif:quiz', titre: Trois, slug: trois }
              q:
                libelle: 'Parcours Q {$this->s}'
                ordre: 2
                expositions: ['@exposition:e']
                interactifs:
                  - { interactif: '@interactif:quiz', titre: Quatre }
            YAML, $changer));
    }

    /** @return array<string, mixed> */
    private function charger(bool $simuler = false, bool $remettre = false): array
    {
        $rapport = $this->jeux->charger($this->s, $simuler, $remettre);
        $this->em->clear();

        return $rapport;
    }

    /** Élément créé par le jeu ; null s'il n'existe plus. */
    private function element(string $cle): ?object
    {
        $suivi = $this->em->getRepository(JeuDonneesElement::class)->findOneBy(['jeu' => $this->s, 'cle' => $cle]);

        return null === $suivi ? null : $this->em->find($suivi->getClasse(), $suivi->getEntiteId());
    }

    /** @return list<string> titres des étapes, dans l'ordre */
    private function titres(string $parcours): array
    {
        $this->em->clear();

        return array_map(static fn (ParcoursInteractif $e): string => (string) $e->getTitre(), array_values($this->element($parcours)->getParcoursInteractifs()->toArray()));
    }

    private function ajouter(string $parcours, string $titre, ?int $ordre = null, ?string $slug = null): ParcoursInteractif
    {
        $etape = $this->element($parcours)->addInteractif($this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs']), ['nbQuestions' => 7])
            ->setTitre($titre)->setSlug($slug)->setCreatedAt(new \DateTimeImmutable('+1 hour'));
        $etape->setOrdre($ordre ?? $etape->getOrdre());
        $this->em->flush();

        return $etape;
    }

    /** Comme un jeu chargé avant #778 : étapes non suivies, rien de noté sur le rangement. */
    private function oublierLeSuivi(): void
    {
        $bdd = $this->em->getConnection();
        $bdd->executeStatement("DELETE FROM jeu_donnees_element WHERE jeu = ? AND cle LIKE 'etape:%'", [$this->s]);
        $bdd->executeStatement('UPDATE jeu_donnees_element SET rangement = NULL WHERE jeu = ?', [$this->s]);
        $this->em->clear();
    }

    private function contient(string $texte, array $lignes): void
    {
        $this->assertStringContainsString($texte, implode("\n", $lignes));
    }

    public function testEtapesMisesAJourSansChangerDIdentifiant(): void
    {
        $this->assertContains('etape:p/un', $this->charger()['crees']);
        $id = $this->element('etape:p/un')->getId()->toRfc4122();
        $sansCle = $this->element('etape:q/quiz')->getId()->toRfc4122();
        $this->element('etape:p/un')->setConfig(['nbQuestions' => 9])->setImage('/medias/x.jpg');
        $this->em->flush();

        $this->ecrire(['titre: Un,' => 'titre: Un neuf,', 'nbQuestions: 3' => 'nbQuestions: 4', 'titre: Quatre' => 'titre: Quatre neuf', "Expo E {$this->s}" => "Expo E2 {$this->s}", 'ordre: 2' => 'ordre: 5']);
        $rapport = $this->charger();

        $etape = $this->element('etape:p/un');
        $this->assertSame([$id, 'Un neuf', ['nbQuestions' => 4], null], [$etape->getId()->toRfc4122(), $etape->getTitre(), $etape->getConfig(), $etape->getImage()]);
        $this->assertSame([$sansCle, 'Quatre neuf'], [$this->element('etape:q/quiz')->getId()->toRfc4122(), $this->element('etape:q/quiz')->getTitre()]);
        $this->assertSame(["Expo E2 {$this->s}", 5, 5], [$this->element('exposition:e')->getLibelle(), $this->element('exposition:f')->getOrdre(), $this->element('parcours:q')->getOrdre()], 'rien de changé dans l\'admin : le fichier l\'emporte');
        $this->assertSame([[], [], []], [$rapport['crees'], $rapport['gardes'], $rapport['retires']]);
        $this->assertContains('etape:p/un', $rapport['misAJour']);
    }

    public function testRangementDeLAdminGardePuisRemis(): void
    {
        $this->charger();
        $e = $this->element('exposition:e')->setLibelle('Expo renommée '.$this->s)->setOrdre(8)->setSlug('ailleurs-'.$this->s);
        $p = $this->element('parcours:p')->setLibelle('Parcours renommé '.$this->s)->setOrdre(9)->removeExposition($e)->addExposition($this->element('exposition:f'));
        $this->element('etape:q/quiz')->setTitre('Quatre renommée')->deplacerVers($p)->setOrdre(12);
        $this->em->flush();
        $id = $this->element('etape:q/quiz')->getId()->toRfc4122();

        // Deux fois : le rangement de l'admin ne passe pas pour celui du fichier au chargement suivant
        foreach ([1, 2] as $fois) {
            $rapport = $this->charger();
            $this->assertSame(['Expo renommée '.$this->s, 8], [$this->element('exposition:e')->getLibelle(), $this->element('exposition:e')->getOrdre()], "fois $fois");
            $p = $this->element('parcours:p');
            $this->assertSame(['Parcours renommé '.$this->s, 9, ["Expo F {$this->s}"]], [$p->getLibelle(), $p->getOrdre(), array_map(static fn (Exposition $x) => $x->getLibelle(), array_values($p->getExpositions()->toArray()))]);
            $etape = $this->element('etape:q/quiz');
            $this->assertSame([$id, 'Quatre renommée', 12, $p], [$etape->getId()->toRfc4122(), $etape->getTitre(), $etape->getOrdre(), $etape->getParcours()]);
            $this->assertSame([], $this->titres('parcours:q'), 'pas recréée à son ancienne place');
            $this->contient('exposition:e : nom gardé (« Expo renommée', $rapport['gardes']);
            $this->contient("parcours:p : gardé dans « Expo F {$this->s} »", $rapport['gardes']);
            $this->contient("etape:q/quiz : gardée dans le parcours « Parcours renommé {$this->s} »", $rapport['gardes']);
        }

        $rapport = $this->charger(remettre: true);
        $this->assertSame([], $rapport['gardes']);
        $this->assertSame(["Expo E {$this->s}", 1], [$this->element('exposition:e')->getLibelle(), $this->element('exposition:e')->getOrdre()]);
        $p = $this->element('parcours:p');
        $this->assertSame(["Parcours P {$this->s}", 1, ["Expo E {$this->s}"]], [$p->getLibelle(), $p->getOrdre(), array_map(static fn (Exposition $x) => $x->getLibelle(), array_values($p->getExpositions()->toArray()))]);
        $this->assertSame([['Un', 'Deux', 'Trois'], ['Quatre']], [$this->titres('parcours:p'), $this->titres('parcours:q')]);
        $this->assertSame($id, $this->element('etape:q/quiz')->getId()->toRfc4122(), 'remise en place, pas recréée');
        $this->assertSame([], $this->charger()['gardes'], 'suit de nouveau le fichier');
    }

    public function testElementSupprimeNeRevientPas(): void
    {
        $this->charger();
        $deux = $this->element('etape:p/deux');
        $deux->getParcours()->removeParcoursInteractif($deux);
        $this->em->remove($this->element('parcours:q'));
        $this->em->flush();

        foreach ([1, 2] as $fois) {
            $rapport = $this->charger();
            $this->assertSame([], $rapport['crees'], "fois $fois");
            $this->assertSame(['Un', 'Trois'], $this->titres('parcours:p'));
            $this->assertNull($this->element('parcours:q'));
            $this->contient('etape:p/deux : supprimée dans l\'admin, pas recréée', $rapport['gardes']);
            $this->contient('parcours:q : supprimé dans l\'admin, pas recréé', $rapport['gardes']);
        }
        $this->assertNotContains('etape:p/deux', $this->jeux->retirer($this->s, simuler: true), 'déjà supprimée');

        $rapport = $this->charger(remettre: true);
        $this->assertContains('etape:p/deux', $rapport['crees']);
        $this->assertContains('parcours:q', $rapport['crees']);
        $this->assertSame([['Un', 'Deux', 'Trois'], ['Quatre']], [$this->titres('parcours:p'), $this->titres('parcours:q')]);
    }

    /** L'arbre supprime une exposition avec ses parcours : rien ne revient, sauf ce qui a été rangé ailleurs avant. */
    public function testExpositionSupprimee(): void
    {
        $this->charger();
        $this->element('parcours:p')->removeExposition($this->element('exposition:e'))->addExposition($this->element('exposition:f'));
        $this->element('etape:q/quiz')->deplacerVers($this->element('parcours:p'))->setOrdre(4);
        $this->em->flush();
        $this->em->remove($this->element('parcours:q'));
        $this->em->remove($this->element('exposition:e'));
        $this->em->flush();
        $this->em->clear();

        // Une nouvelle étape dans le parcours supprimé, et un nouveau parcours dans l'exposition supprimée : nulle part où aller
        $this->ecrire(['titre: Quatre }' => "titre: Quatre }\n      - { interactif: '@interactif:quiz', titre: Cinq, slug: cinq }\n  r: { libelle: 'Parcours R {$this->s}', expositions: ['@exposition:e'], interactifs: [{ interactif: '@interactif:quiz' }] }"]);
        $rapport = $this->charger();
        $this->assertSame([], $rapport['crees']);
        $this->assertNull($this->element('exposition:e'));
        $this->assertNull($this->element('parcours:r'));
        $this->assertSame(['Un', 'Deux', 'Trois', 'Quatre'], $this->titres('parcours:p'));
        $this->contient('parcours:r : pas créé, ses expositions ont été supprimées', $rapport['gardes']);

        $this->charger(remettre: true);
        $this->assertSame([['Un', 'Deux', 'Trois'], ['Quatre', 'Cinq']], [$this->titres('parcours:p'), $this->titres('parcours:q')]);
        $this->assertNotNull($this->element('parcours:r'));
    }

    public function testEtapeAjouteeALaMainGardee(): void
    {
        $this->charger();
        $id = $this->ajouter('parcours:p', 'À la main', 3, 'cinq')->getId();
        $this->element('etape:p/trois')->setOrdre(4); // rangée entre Deux et Trois
        $this->em->flush();

        $this->ecrire(['titre: Trois, slug: trois }' => "titre: Trois, slug: trois }\n      - { interactif: '@interactif:quiz', titre: Cinq, slug: cinq }"]);
        $rapport = $this->charger();
        $this->assertSame(['etape:p/cinq'], $rapport['crees']);
        $this->assertSame(['Un', 'Deux', 'À la main', 'Trois', 'Cinq'], $this->titres('parcours:p'));
        $etape = $this->em->find(ParcoursInteractif::class, $id);
        $this->assertSame([['nbQuestions' => 7], 'cinq'], [$etape->getConfig(), $etape->getSlug()], 'jamais modifiée');
        $this->assertSame('cinq-2', $this->element('etape:p/cinq')->getSlug(), 'adresse déjà prise à la main');
        $this->assertSame([], $this->charger()['gardes']);

        $this->charger(remettre: true);
        $this->assertContains('À la main', $this->titres('parcours:p'));
        $this->assertSame('cinq-2', $this->element('etape:p/cinq')->getSlug());
    }

    public function testNouvelleEtapeASaPlace(): void
    {
        $this->charger();
        $nouvelle = ["      - { interactif: '@interactif:quiz', titre: Deux, slug: deux }" => "      - { interactif: '@interactif:quiz', titre: Neuve, slug: neuve }\n      - { interactif: '@interactif:quiz', titre: Deux, slug: deux }"];
        $this->ecrire($nouvelle);
        $this->charger();
        $this->assertSame(['Un', 'Neuve', 'Deux', 'Trois'], $this->titres('parcours:p'));
        $this->assertSame([1, 2, 3, 4], array_map(static fn (ParcoursInteractif $e) => $e->getOrdre(), array_values($this->element('parcours:p')->getParcoursInteractifs()->toArray())));

        // Retirée du fichier : supprimée, les autres gardent leur identifiant
        $id = $this->element('etape:p/deux')->getId()->toRfc4122();
        $this->ecrire();
        $this->assertSame(['etape:p/neuve'], $this->charger()['retires']);
        $this->assertSame(['Un', 'Deux', 'Trois'], $this->titres('parcours:p'));
        $this->assertSame($id, $this->element('etape:p/deux')->getId()->toRfc4122());

        // Rangées autrement dans l'admin : cet ordre est gardé, la nouvelle suit celle qui la précède dans le fichier
        foreach (['trois' => 1, 'un' => 2, 'deux' => 3] as $cle => $ordre) {
            $this->element('etape:p/'.$cle)->setOrdre($ordre);
        }
        $this->em->flush();
        $this->contient('parcours:p : ordre des étapes gardé', $this->charger()['gardes']);
        $this->assertSame(['Trois', 'Un', 'Deux'], $this->titres('parcours:p'));
        $this->ecrire($nouvelle);
        $this->charger();
        $this->assertSame(['Trois', 'Un', 'Neuve', 'Deux'], $this->titres('parcours:p'));
        $this->charger();
        $this->assertSame(['Trois', 'Un', 'Neuve', 'Deux'], $this->titres('parcours:p'));
        $this->charger(remettre: true);
        $this->assertSame(['Un', 'Neuve', 'Deux', 'Trois'], $this->titres('parcours:p'));
    }

    /** Dans le fichier, deux étapes échangent leurs adresses, une autre prend celle d'une étape retirée. */
    public function testAdressesEchangees(): void
    {
        $this->ecrire(['titre: Un, slug: un' => 'cle: a, titre: Un, slug: un', 'titre: Deux, slug: deux' => 'cle: b, titre: Deux, slug: deux']);
        $this->charger();
        $id = $this->element('etape:p/b')->getId()->toRfc4122();
        $this->ecrire(['titre: Un, slug: un' => 'cle: a, titre: Un, slug: trois', 'titre: Deux, slug: deux' => 'cle: b, titre: Deux, slug: un', "      - { interactif: '@interactif:quiz', titre: Trois, slug: trois }\n" => '']);
        $this->charger();
        $this->assertSame(['trois', 'un'], [$this->element('etape:p/a')->getSlug(), $this->element('etape:p/b')->getSlug()]);
        $this->assertSame($id, $this->element('etape:p/b')->getId()->toRfc4122());
        $this->ecrire(['titre: Un, slug: un' => 'cle: a, titre: Un, slug: un', 'titre: Deux, slug: deux' => 'cle: b, titre: Deux, slug: trois', "      - { interactif: '@interactif:quiz', titre: Trois, slug: trois }\n" => '']);
        $this->charger();
        $this->assertCount(2, array_unique([$this->element('etape:p/a')->getSlug(), $this->element('etape:p/b')->getSlug()]), 'échange : chargement accepté');

        $this->ecrire(['titre: Un, slug: un' => 'cle: a, titre: Un, slug: un', 'titre: Deux, slug: deux' => 'cle: a, titre: Deux, slug: deux']);
        $this->expectException(JeuInvalide::class);
        $this->expectExceptionMessage('clé « a » invalide ou déjà prise');
        $this->charger();
    }

    /** Chargé avant #778 : étapes reconnues au premier rechargement, renommées ou déplacées comprises, sans doublon. */
    public function testJeuChargeAvantLeSuivi(): void
    {
        $this->charger();
        $ids = array_map(fn (string $cle): string => $this->element('etape:'.$cle)->getId()->toRfc4122(), $cles = ['p/un', 'p/deux', 'p/trois', 'q/quiz']);
        $this->element('etape:p/deux')->setTitre('Deux renommée');
        $this->element('etape:p/trois')->setTitre('Trois renommée')->setSlug('autre-adresse'); // reste l'interactif et la date
        $this->element('etape:q/quiz')->deplacerVers($this->element('parcours:p'))->setOrdre(4);
        $this->element('parcours:q')->removeExposition($this->element('exposition:e'))->addExposition($this->element('exposition:f'));
        $this->em->flush();
        $main = $this->ajouter('parcours:p', 'À la main')->getId();
        $this->oublierLeSuivi();

        $simulation = $this->charger(simuler: true);
        $this->assertNull($this->element('etape:p/un'), 'simulation : rien d\'écrit');
        $rapport = $this->charger();
        $this->assertSame($simulation, $rapport);
        $this->assertSame([], $rapport['crees']);
        $this->assertSame($ids, array_map(fn (string $cle): string => $this->element('etape:'.$cle)->getId()->toRfc4122(), $cles));
        $this->assertSame(['Un', 'Deux renommée', 'Trois renommée', 'Quatre', 'À la main'], $this->titres('parcours:p'));
        $this->assertSame([], $this->titres('parcours:q'));
        $this->assertSame(["Expo F {$this->s}"], array_map(static fn (Exposition $x) => $x->getLibelle(), array_values($this->element('parcours:q')->getExpositions()->toArray())));
        $this->assertSame(['nbQuestions' => 7], $this->em->find(ParcoursInteractif::class, $main)->getConfig());
        $this->assertSame($rapport['gardes'], $this->charger()['gardes'], 'même rangement gardé au chargement suivant');
    }

    public function testJeuChargeAvantLeSuiviEtFichierComplete(): void
    {
        $this->charger();
        $this->oublierLeSuivi();
        $this->ecrire(["      - { interactif: '@interactif:quiz', titre: Deux, slug: deux }" => "      - { interactif: '@interactif:quiz', titre: Neuve, slug: neuve }\n      - { interactif: '@interactif:quiz', titre: Deux, slug: deux }"]);
        $this->assertSame(['etape:p/neuve'], $this->charger()['crees']);
        $this->assertSame(['Un', 'Neuve', 'Deux', 'Trois'], $this->titres('parcours:p'));
    }

    public function testRetirerCeQuiAEteDeplace(): void
    {
        $this->charger();
        $expo = (new Exposition())->setLibelle('Expo à la main '.$this->s);
        $parcours = (new Parcours())->setLibelle('Parcours à la main '.$this->s)->addExposition($expo);
        $this->em->persist($expo);
        $this->em->persist($parcours);
        $this->em->flush();
        $this->element('etape:p/un')->deplacerVers($parcours);
        $this->element('parcours:q')->removeExposition($this->element('exposition:e'))->addExposition($expo);
        $this->em->flush();
        $main = $parcours->addInteractif($this->element('etape:p/deux')->getInteractif())->setTitre('À la main');
        $this->em->flush();
        $this->em->clear();
        $this->charger();

        $retires = $this->jeux->retirer($this->s);
        $this->em->clear();
        $this->assertContains('etape:p/un', $retires);
        $this->assertNull($this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours Q {$this->s}"]));
        $etapes = $this->em->find(Parcours::class, $parcours->getId())->getParcoursInteractifs();
        $this->assertSame([$main->getId()->toRfc4122()], array_map(static fn (ParcoursInteractif $e) => $e->getId()->toRfc4122(), array_values($etapes->toArray())));
        $this->assertSame(0, $this->em->getRepository(JeuDonneesElement::class)->count(['jeu' => $this->s]));
    }

    public function testCommande(): void
    {
        $this->charger();
        $this->element('parcours:p')->setLibelle('Parcours renommé '.$this->s);
        $this->em->flush();
        $this->em->clear();
        $testeur = new CommandTester((new Application(static::$kernel))->find('app:jeu'));
        $testeur->execute(['action' => 'charger', 'nom' => $this->s, '--dry-run' => true]);
        $this->assertStringContainsString('Gardés comme rangés dans l\'admin (1)', $testeur->getDisplay());
        $this->assertStringContainsString('parcours:p : nom gardé', $testeur->getDisplay());
        $testeur->execute(['action' => 'charger', 'nom' => $this->s, '--remettre' => true]);
        $this->assertStringNotContainsString('Gardés comme rangés', $testeur->getDisplay());
        $this->em->clear();
        $this->assertSame("Parcours P {$this->s}", $this->element('parcours:p')->getLibelle());
    }

    /** `enPreparation` (#868) : ce que dit le fichier, sauf si l'admin a montré ou caché l'exposition depuis. */
    public function testUneExpositionEnPreparationResteCommeLAdminLaMise(): void
    {
        $fichier = ['ordre: 2 }' => 'ordre: 2, enPreparation: true }'];
        $this->ecrire($fichier);
        $this->charger();
        $this->assertFalse($this->element('exposition:e')->isEnPreparation(), 'sans la clé : montrée');
        $this->assertTrue($this->element('exposition:f')->isEnPreparation());

        $this->element('exposition:f')->setEnPreparation(false);
        $this->element('exposition:e')->setEnPreparation(true);
        $this->em->flush();
        $this->charger();
        $this->assertFalse($this->element('exposition:f')->isEnPreparation(), 'montrée par l\'admin : gardée');
        $this->assertTrue($this->element('exposition:e')->isEnPreparation(), 'cachée par l\'admin : gardée');
        $this->charger(remettre: true);
        $this->assertTrue($this->element('exposition:f')->isEnPreparation());

        $this->ecrire(['ordre: 2 }' => "ordre: 2, enPreparation: 'oui' }"]);
        $this->expectException(JeuInvalide::class);
        $this->expectExceptionMessage('enPreparation');
        $this->charger();
    }
}
