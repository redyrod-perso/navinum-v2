<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\JeuxDeDonnees\JeuInvalide;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Portail\Cartes;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/** Exposition montrée « en carte » (#874) : réglages, limites de chaque affichage, catalogue, jeux de données. */
final class VueEnCarteTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $s;
    private ?string $jeuTemporaire = null;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        if (null !== $this->jeuTemporaire) {
            @unlink($this->jeuTemporaire.'/jeu.yaml');
            @rmdir($this->jeuTemporaire);
        }
        $em = $this->em();
        $em->clear();
        $em->getConnection()->executeStatement('DELETE FROM jeu_donnees_element WHERE jeu LIKE :s', ['s' => 'tmp-'.$this->s.'%']);
        foreach ([Parcours::class, Exposition::class, Interactif::class] as $classe) {
            foreach ($em->getRepository($classe)->createQueryBuilder('e')->where('e.libelle LIKE :s')->setParameter('s', '%'.$this->s)->getQuery()->getResult() as $entite) {
                $em->remove($entite);
            }
            $em->flush();
        }
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function exposition(string $nom, int $parcours, string $affichage = Exposition::CARTE, bool $places = true): Exposition
    {
        $e = (new Exposition())->setLibelle("$nom {$this->s}")->setAffichage($affichage)->setFondCarte('france');
        $this->em()->persist($e);
        $this->em()->persist($jeu = (new Interactif())->setLibelle("$nom jeu {$this->s}"));
        for ($i = 1; $i <= $parcours; ++$i) {
            $p = (new Parcours())->setLibelle(\sprintf('%s lieu %02d %s', $nom, $i, $this->s))->setOrdre($i)->addExposition($e);
            if ($places) {
                $p->setLatitude(43 + $i / 4)->setLongitude(1 + $i / 5)->setPhrase("Phrase $i")->setRepere('phare');
            }
            $p->addInteractif($jeu);
            $this->em()->persist($p);
        }
        $this->em()->flush();

        return $this->relire($e);
    }

    /** @param array<string, mixed> $valeurs */
    private function soumettre(string $adresse, string $formulaire, array $valeurs): void
    {
        $this->em()->clear();
        $crawler = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $this->client->submit($crawler->filter('form[name="'.$formulaire.'"]')->form(),
            array_combine(array_map(static fn (string $c) => $formulaire."[$c]", array_keys($valeurs)), $valeurs));
    }

    /** @return list<string> */
    private function erreurs(Exposition $e): array
    {
        $erreurs = [];
        foreach (static::getContainer()->get(ValidatorInterface::class)->validate($e) as $erreur) {
            $erreurs[] = (string) $erreur->getMessage();
        }

        return $erreurs;
    }

    private function relire(Exposition $e): Exposition
    {
        $this->em()->clear();

        return $this->em()->find(Exposition::class, $e->getId());
    }

    public function testCheminParDefautEtFondLivre(): void
    {
        $e = new Exposition();
        $this->assertSame(['chemin', null, 5], [$e->getAffichage(), $e->getFondCarte(), $e->parcoursMax()]);
        $this->assertSame(20, $e->setAffichage(Exposition::CARTE)->parcoursMax());

        $cartes = static::getContainer()->get(Cartes::class);
        $this->assertNotEmpty($cartes->fonds());
        foreach (array_keys($cartes->fonds()) as $cle) {
            $fond = $cartes->fond($cle);
            $this->assertSame(['sud', 'nord', 'ouest', 'est'], array_keys($fond['bornes']));
            $this->assertSame([], \App\Portail\Credits::erreurs($fond['credits']), 'source et licence de chaque donnée');
            $this->assertNotEmpty($fond['credits']);
            foreach ($cartes->adresses($cle) as $adresse) {
                $this->assertFileExists(static::getContainer()->getParameter('kernel.project_dir').'/public'.strtok($adresse, '?'));
            }
        }
        foreach (['../fonds/france/carte', 'france/../france', '', 'Phare', "phare\n"] as $cle) {
            $this->assertNull($cartes->repere($cle), "clé refusée : $cle");
            $this->assertNull($cartes->fond($cle));
        }
    }

    public function testLimiteSelonLAffichage(): void
    {
        $carte = $this->exposition('Carte', 19);
        $chemin = $this->exposition('Chemin', 4, Exposition::CHEMIN);
        $this->login($this->client);
        $ajouter = function (Exposition $e, string $nom): void {
            $this->soumettre('/admin/parcours/new', 'app_parcours', ['libelle' => "$nom {$this->s}", 'expositions' => [$e->getId()->toRfc4122()]]);
        };
        $ajouter($carte, 'Vingtième');
        $this->assertResponseRedirects();
        $ajouter($carte, 'Vingt et unième');
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', 'a déjà 20 parcours');
        $ajouter($chemin, 'Cinquième');
        $this->assertResponseRedirects();
        $ajouter($chemin, 'Sixième');
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', 'a déjà 5 parcours');
        $this->assertSame([20, 5], [$this->relire($carte)->getParcours()->count(), $this->relire($chemin)->getParcours()->count()]);

        // Le même nombre dans l'arbre de l'admin
        $this->client->request('GET', '/admin/arbre');
        $arbre = array_column(json_decode((string) $this->client->getResponse()->getContent(), true)['arbre']['expositions'], null, 'id');
        $vue = $arbre[$carte->getId()->toRfc4122()];
        $this->assertSame([20, true, 1], [$vue['parcours_max'], $vue['pleine'], \count($vue['hors_carte'])], 'le vingtième n\'a pas de place');
        $this->assertSame(5, $arbre[$chemin->getId()->toRfc4122()]['parcours_max']);
    }

    public function testRevenirAuCheminAvecTropDeParcoursEstRefuse(): void
    {
        $e = $this->exposition('Six', 6);
        $this->login($this->client);
        $adresse = '/admin/expositions/'.$e->getId().'/edit';
        $this->soumettre($adresse, 'exposition', ['affichage' => 'chemin']);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', 'Cette exposition a 6 parcours et le chemin en montre 5 au plus');
        $this->assertTrue($this->relire($e)->estEnCarte());

        $this->assertNotEmpty($this->erreurs($this->relire($e)->setAffichage('chemin')), 'aussi refusé hors du formulaire');

        // Avec cinq, rien ne s'y oppose ; le fond choisi est gardé
        $em = $this->em();
        $em->remove($this->relire($e)->getParcours()->first());
        $em->flush();
        $this->soumettre($adresse, 'exposition', ['affichage' => 'chemin']);
        $this->assertResponseRedirects();
        $e = $this->relire($e);
        $this->assertSame(['chemin', 'france'], [$e->getAffichage(), $e->getFondCarte()]);
    }

    public function testExpositionEnCheminDejaTropPleineResteModifiable(): void
    {
        $e = $this->exposition('Ancienne', 7, Exposition::CHEMIN);
        $this->login($this->client);
        $this->soumettre('/admin/expositions/'.$e->getId().'/edit', 'exposition', ['synopsis' => 'Changée']);
        $this->assertResponseRedirects();
        $this->assertSame('Changée', $this->relire($e)->getSynopsis());
    }

    public function testCarteSansFondOuFondInconnuRefuses(): void
    {
        $e = $this->exposition('Fond', 1, Exposition::CHEMIN);
        $this->login($this->client);
        $this->soumettre('/admin/expositions/'.$e->getId().'/edit', 'exposition', ['affichage' => 'carte', 'fondCarte' => '']);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', 'Choisissez le fond de la carte');
        $this->assertNotEmpty($this->erreurs($this->relire($e)->setAffichage('globe')));
        $this->assertNotEmpty($this->erreurs($this->relire($e)->setAffichage('carte')->setFondCarte('../secret')));
    }

    /** @return iterable<string, array{array<string, string>, string}> */
    public static function lieuxRefuses(): iterable
    {
        yield 'latitude seule' => [['latitude' => '45', 'longitude' => ''], 'Donnez la latitude et la longitude'];
        yield 'latitude hors bornes' => [['latitude' => '91', 'longitude' => '2'], 'de -90 à 90'];
        yield 'longitude hors bornes' => [['latitude' => '45', 'longitude' => '181'], 'de -180 à 180'];
        yield 'pas un nombre' => [['latitude' => 'nord', 'longitude' => '2'], 'de -90 à 90'];
        yield 'phrase trop longue' => [['phrase' => str_repeat('é', 121)], '120 caractères au plus'];
    }

    /** @param array<string, string> $valeurs */
    #[DataProvider('lieuxRefuses')]
    public function testLieuRefuse(array $valeurs, string $message): void
    {
        $p = $this->exposition('Lieu', 1)->getId();
        $parcours = $this->em()->find(Exposition::class, $p)->getParcours()->first()->getId();
        $this->login($this->client);
        $this->soumettre("/admin/parcours/$parcours/edit", 'app_parcours', $valeurs);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', $message);
    }

    public function testLieuSaisiPuisDansLeCatalogue(): void
    {
        $e = $this->exposition('Saisie', 2, places: false);
        $parcours = $e->getParcours()->first();
        $this->login($this->client);
        $this->soumettre('/admin/parcours/'.$parcours->getId().'/edit', 'app_parcours', ['latitude' => '48.8566', 'longitude' => '2.3522', 'phrase' => "  Au bord \n du fleuve ", 'repere' => 'pont']);
        $this->assertResponseRedirects();
        $this->client->request('GET', '/api/portail/catalogue');
        $expo = array_column(json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'], null, 'id')[$e->getId()->toRfc4122()];
        $this->assertSame(['carte', 'france'], [$expo['affichage'], $expo['fondCarte']]);
        $lieux = array_map(static fn (array $p): array => [$p['latitude'], $p['longitude'], $p['phrase'], $p['repere']], $expo['parcours']);
        $this->assertSame([[48.8566, 2.3522, 'Au bord du fleuve', 'pont'], [null, null, null, null]], $lieux);

        // L'autre n'a pas de place : dit sur la fiche de l'exposition, jamais bloquant
        $this->client->request('GET', '/admin/expositions/'.$e->getId().'/edit');
        $this->assertSelectorTextContains('#hors-carte', 'Saisie lieu 02');
        $this->assertSelectorTextNotContains('#hors-carte', 'Saisie lieu 01');
    }

    public function testPositionDepuisLaPageDuParcours(): void
    {
        $e = $this->exposition('Page', 1, places: false);
        $id = $e->getParcours()->first()->getId()->toRfc4122();
        $this->login($this->client);
        $crawler = $this->client->request('GET', "/admin/parcours/$id");
        $page = json_decode($crawler->filter('[data-parcours]')->attr('data-parcours'), true);
        $this->assertSame(['france'], array_keys($page['cartes']['fonds']));
        $this->assertSame(['', false], [$page['page']['position'], $page['page']['expositions'][0]['place']]);
        $etat = $page['page']['etat'];
        $modifier = function (string $champ, string $valeur) use (&$etat, $id, $page): array {
            $this->client->request('POST', "/admin/arbre/parcours/$id/modifier", ['champ' => $champ, 'valeur' => $valeur, 'etat' => $etat, 'page' => $id, '_token' => $page['jeton']]);
            $reponse = json_decode((string) $this->client->getResponse()->getContent(), true);
            $etat = $reponse['page']['etat'] ?? $etat;

            return $reponse;
        };
        foreach (['48.8566, 2.3522' => '48.8566, 2.3522', '48,8566 2,3522' => '48.8566, 2.3522', '-21,55' => '-21, 55', '0;0' => '0, 0'] as $saisie => $lue) {
            $this->assertSame($lue, $modifier('position', $saisie)['page']['position'] ?? null, $saisie);
        }
        $this->assertFalse($modifier('position', '10, 10')['page']['expositions'][0]['place'], 'hors du fond');
        $this->assertTrue($modifier('position', '45.1, 3.2')['page']['expositions'][0]['place']);
        $this->assertStringContainsString('Écris la latitude', $modifier('position', 'quelque part')['error']);
        $this->assertStringContainsString('-90 à 90', $modifier('position', '95, 2')['error']);
        $this->assertStringContainsString('Repère inconnu', $modifier('repere', 'inconnu')['error']);
        $this->assertSame('phare', $modifier('repere', 'phare')['page']['repere']);
        $this->assertSame('Un phare', $modifier('phrase', 'Un phare')['page']['phrase']);
        $this->assertSame('', $modifier('position', '')['page']['position']);
    }

    public function testPageEnCarte(): void
    {
        $e = $this->exposition('Visite', 3);
        $sans = $this->em()->find(Parcours::class, $e->getParcours()[1]->getId());
        $sans->setLatitude(null)->setLongitude(null);
        $this->em()->flush();
        $crawler = $this->client->request('GET', '/expositions/'.$e->getSlug());
        $this->assertResponseIsSuccessful();
        $page = $crawler->filter('[data-controller="portail--carte portail--presentation"]');
        $this->assertSame('2', $page->attr('data-portail--carte-nombre-value'));
        // Le fond et le code de la carte sont annoncés d'emblée : ils n'attendent pas le code du portail
        $this->assertCount(3, $crawler->filter('link[rel="preload"][as="fetch"][href^="/cartes/fonds/"]'));
        $this->assertCount(1, $crawler->filter('link[rel="modulepreload"][href*="/portail/carte/maquette"]'));
        // La vraie liste, sans script : chaque parcours a son jeu, celui sans place après les autres et sans coordonnées
        $lieux = $crawler->filter('.carte-lieu');
        $this->assertSame([true, true, false], $lieux->each(static fn ($l): bool => null !== $l->attr('data-lieu')));
        $this->assertStringContainsString('lieu 02', $lieux->eq(2)->text());
        $this->assertSame(['latitude' => 43.25, 'longitude' => 1.2, 'phrase' => 'Phrase 1', 'repere' => 'phare'], \array_slice(json_decode((string) $lieux->eq(0)->attr('data-lieu'), true), 2));
        $liens = $crawler->filter('.carte-jeu')->each(static fn ($a): string => (string) $a->attr('href'));
        $this->assertCount(3, array_unique($liens));
        $fond = json_decode((string) $page->attr('data-portail--carte-fond-value'), true);
        $this->assertSame(['maisons', 'phare'], array_keys($fond['reperes']));
        $this->assertArrayNotHasKey('credits', $fond['carte']);
        // Le lien d'un jeu (QR code) : la même page, sa présentation déjà là
        $crawler = $this->client->request('GET', $liens[2]);
        $this->assertResponseIsSuccessful();
        $this->assertNotNull($crawler->filter('.portail-carte')->attr('data-ouverte'));
        $this->assertSelectorExists('dialog.portail-presentation[open]');
        $this->assertSelectorNotExists('[data-portail--exposition-target]');
    }

    public function testRienDeLaCarteSurUnePageEnChemin(): void
    {
        $sansPlace = $this->exposition('Nulle part', 2, places: false);
        $chemin = $this->exposition('Chemin', 2, Exposition::CHEMIN);
        foreach ([$chemin, $sansPlace] as $e) { // aucun parcours placé : le chemin, qui les montre tous
            $this->client->request('GET', '/expositions/'.$e->getSlug());
            $this->assertResponseIsSuccessful();
            $this->assertSelectorExists('.portail-accueil--expo');
            $this->assertSelectorNotExists('.portail-carte, link[href*="portail-carte"]');
            $this->assertStringNotContainsString('/cartes/', (string) $this->client->getResponse()->getContent());
        }
    }

    public function testLieuBientotSaisiPuisMontreSansRienOuvrir(): void
    {
        $e = $this->exposition('Suite', 2);
        $this->login($this->client);
        $adresse = '/admin/expositions/'.$e->getId().'/edit';
        $saisir = function (array $champs) use ($adresse): void {
            $this->em()->clear();
            $form = $this->client->request('GET', $adresse)->filter('form[name="exposition"]')->form();
            $this->client->submit($form, array_combine(array_map(static fn (string $c): string => "exposition[bientot][$c]", array_keys($champs)), $champs));
        };
        $expo = function () use ($e): array {
            $this->client->request('GET', '/api/portail/catalogue');

            return array_column(json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'], null, 'id')[$e->getId()->toRfc4122()];
        };
        $this->assertNull($expo()['bientot']);
        foreach ([
            [['nom' => 'Le phare'], 'Donnez la latitude'],
            [['latitude' => '45', 'longitude' => '2'], 'Donnez un nom au lieu'],
            [['nom' => 'Le phare', 'latitude' => '10', 'longitude' => '2'], 'en dehors du fond'],
            [['nom' => 'Le phare', 'latitude' => '91', 'longitude' => '2'], 'de -90 à 90'],
            [['nom' => str_repeat('é', 61), 'latitude' => '45', 'longitude' => '2'], '60 caractères au plus'],
        ] as [$champs, $message]) {
            $saisir($champs);
            $this->assertResponseStatusCodeSame(422);
            $this->assertSelectorTextContains('.invalid-feedback', $message);
        }
        $saisir(['nom' => " Le \n phare ", 'latitude' => '45', 'longitude' => '2', 'phrase' => 'Au large']);
        $this->assertResponseRedirects();
        $this->assertSame(['nom' => 'Le phare', 'latitude' => 45, 'longitude' => 2, 'phrase' => 'Au large', 'repere' => null], $expo()['bientot']);

        // Au bout du tour, sans lien ni jeu, et hors du compte des lieux
        $page = '/expositions/'.$e->getSlug();
        $crawler = $this->client->request('GET', $page);
        $lieu = $crawler->filter('.carte-lieu')->last();
        $this->assertSame('3', $crawler->filter('.portail-carte')->attr('data-portail--carte-nombre-value'));
        $this->assertStringContainsString('Le phare', $lieu->text());
        $this->assertSame('Bientôt', $lieu->filter('.carte-rang')->text());
        $this->assertSame('1 / 2', $crawler->filter('.carte-rang')->first()->text());
        $this->assertSame(['#lieu-bientot'], $lieu->filter('a')->each(static fn ($a): string => (string) $a->attr('href')));
        $this->client->request('GET', $page.'/bientot');
        $this->assertNotSame(200, $this->client->getResponse()->getStatusCode());
        $this->client->request('GET', $page.'/le-phare');
        $this->assertNotSame(200, $this->client->getResponse()->getStatusCode());

        // En chemin : gardé, pas montré ; vidé : enlevé
        $this->soumettre($adresse, 'exposition', ['affichage' => 'chemin']);
        $this->assertNull($expo()['bientot']);
        $this->assertStringNotContainsString('Le phare', (string) $this->client->request('GET', $page)->html());
        $this->assertNotNull($this->relire($e)->getBientot());
        $this->client->request('GET', '/api/expositions/'.$e->getId(), server: ['HTTP_ACCEPT' => 'application/ld+json']);
        $this->assertResponseIsSuccessful();
        $this->assertStringNotContainsString('Le phare', (string) $this->client->getResponse()->getContent(), 'ni par l\'API des expositions');
        $saisir(['nom' => '', 'latitude' => '', 'longitude' => '', 'phrase' => '', 'repere' => '']);
        $this->assertNull($this->relire($e)->getBientot());
    }

    public function testLieuBientotSeulNeFaitPasUneCarte(): void
    {
        $e = $this->exposition('Seul', 1, places: false)->setBientot(['nom' => 'Le phare', 'latitude' => 45, 'longitude' => 2]);
        $this->em()->flush();
        $this->client->request('GET', '/expositions/'.$e->getSlug());
        $this->assertSelectorExists('.portail-accueil--expo');
    }

    /** Un parcours dans deux expositions : la même place, et une adresse par exposition. */
    public function testParcoursDansDeuxExpositions(): void
    {
        $e = $this->exposition('Une', 2);
        $autre = $this->exposition('Deux', 1);
        $partage = $this->em()->find(Parcours::class, $this->relire($e)->getParcours()->first()->getId());
        $partage->addExposition($this->em()->find(Exposition::class, $autre->getId()));
        $this->em()->flush();
        $etape = $partage->getParcoursInteractifs()->first()->getId()->toRfc4122();
        $vus = [];
        foreach ([$e, $autre] as $expo) {
            $crawler = $this->client->request('GET', '/expositions/'.$expo->getSlug());
            $lieu = $crawler->filter('#lieu-'.$partage->getId());
            $this->assertCount(1, $lieu);
            $jeu = $lieu->filter('.carte-jeu');
            $this->assertStringStartsWith('/expositions/'.$expo->getSlug().'/', (string) $jeu->attr('href'));
            $vus[] = [$jeu->attr('data-etape-id'), json_decode((string) $lieu->attr('data-lieu'), true)];
        }
        $this->assertSame($vus[0], $vus[1]); // la même étape : la progression du joueur se voit dans les deux
        $this->assertSame($etape, $vus[0][0]);
    }

    /** Source et licence du relief, seulement quand une carte est montrée (#878). */
    public function testCreditsDuFondDeCarte(): void
    {
        $e = $this->exposition('Crédits', 1);
        $attendus = array_column(static::getContainer()->get(Cartes::class)->fond('france')['credits'], 'titre');
        $compter = function () use ($attendus): array {
            $titres = $this->client->request('GET', '/credits')->filter('#expositions cite')->each(static fn ($c): string => $c->text());

            return array_map(static fn (string $t): int => \count(array_keys($titres, $t, true)), $attendus);
        };
        $this->exposition('Crédits encore', 1);
        $this->assertSame(array_fill(0, \count($attendus), 1), $compter(), 'une fois, même avec deux cartes');
        foreach ($this->em()->getRepository(Exposition::class)->findBy(['affichage' => Exposition::CARTE]) as $carte) {
            if (str_contains($carte->getLibelle(), $this->s)) {
                $carte->setAffichage(Exposition::CHEMIN);
            }
        }
        $this->em()->flush();
        $this->assertSame(array_fill(0, \count($attendus), 0), $compter());
    }

    public function testApercuDansLAdmin(): void
    {
        $e = $this->exposition('Aperçu', 2)->setEnPreparation(true);
        $this->em()->flush();
        $this->client->request('GET', '/admin/expositions/'.$e->getId().'/apercu');
        $this->assertResponseRedirects(); // connexion demandée
        $this->login($this->client);
        foreach (['/admin/expositions/'.$e->getId().'/apercu', '/admin/parcours/'.$e->getParcours()->first()->getId().'/apercu/'.$e->getId()] as $adresse) {
            $this->client->request('GET', $adresse);
            $this->assertResponseIsSuccessful();
            $this->assertSelectorExists('body[data-apercu] .portail-carte');
        }
    }

    public function testJeuDeDonnees(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.$this->s;
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        $jeux = static::getContainer()->get(JeuxDeDonnees::class);
        $ecrire = function (string $champs, int $nombre, string $lieu = ', latitude: 45, longitude: 2.5, phrase: Ici, repere: pont') use ($s): void {
            $yaml = "exposition:\n  e: { libelle: 'Expo {$this->s}'$champs }\nparcours:\n";
            for ($i = 1; $i <= $nombre; ++$i) {
                $yaml .= "  p$i: { libelle: 'P$i {$this->s}', expositions: ['@exposition:e']$lieu }\n";
            }
            file_put_contents($this->jeuTemporaire.'/jeu.yaml', $yaml);
        };
        $refuser = function (string $message) use ($jeux, $s): void {
            try {
                $jeux->charger($s);
                $this->fail("chargement accepté, refus attendu : $message");
            } catch (JeuInvalide $e) {
                $this->assertStringContainsString($message, $e->getMessage());
            }
        };
        $expo = function (): Exposition {
            $this->em()->clear();

            return $this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => "Expo {$this->s}"]);
        };
        $ecrire(', affichage: carte, fondCarte: france', 21);
        $refuser('aurait 21 parcours, 20 au plus');
        $ecrire(', affichage: carte, fondCarte: france', 20);
        $jeux->charger($s);
        $jeux->charger($s);
        $p = $expo()->getParcours()->first();
        $this->assertSame([20, 45.0, 2.5, 'Ici', 'pont'], [$expo()->getParcours()->count(), $p->getLatitude(), $p->getLongitude(), $p->getPhrase(), $p->getRepere()]);
        $ecrire(', affichage: chemin', 20);
        $refuser('exposition:e : affichage : Cette exposition a 20 parcours');

        // Clés absentes : ce que l'admin a réglé reste
        $e = $expo();
        $e->getParcours()->first()->setLatitude(47.0);
        $this->em()->flush();
        $ecrire(", bientot: { nom: 'Là-bas', latitude: 45, longitude: 2.5, repere: phare }", 20, '');
        $jeux->charger($s);
        $ecrire('', 20, '');
        $jeux->charger($s);
        $this->assertSame(['nom' => 'Là-bas', 'latitude' => 45, 'longitude' => 2.5, 'repere' => 'phare'], $expo()->getBientot());
        $this->assertTrue($expo()->estEnCarte());
        $this->assertContains(47.0, $expo()->getParcours()->map(static fn (Parcours $p) => $p->getLatitude())->getValues());

        foreach ([
            [', affichage: globe', '', 'exposition:e : affichage : Affichage inconnu'],
            [', affichage: carte, fondCarte: lune', '', 'exposition:e : fondCarte : Fond de carte inconnu'],
            [', affichage: carte, fondCarte: null', '', 'exposition:e : fondCarte : Choisissez le fond'],
            [", bientot: { nom: 'Là', latitude: 10, longitude: 2 }", '', 'exposition:e : bientot[latitude] : Ce lieu est en dehors'],
            [", bientot: { nom: 'Là', latitude: '45', longitude: 2 }", '', 'exposition:e : bientot[latitude] : Donnez la latitude'],
            [", bientot: { nom: 'Là', latitude: 45, longitude: 2, adresse: x }", '', 'Champ inconnu : « adresse »'],
            [", bientot: { nom: [x], latitude: 45, longitude: 2 }", '', 'bientot[nom] : Un texte est attendu'],
            [', bientot: demain', '', 'exposition:e : bientot : un lieu'],
            ['', ', latitude: 45, longitude: null', 'parcours:p1 : longitude : Donnez la latitude'],
            ['', ', latitude: nord', 'parcours:p1 : latitude : un nombre'],
            ['', ', repere: inconnu', 'parcours:p1 : repere : Repère inconnu'],
            ['', ', phrase: '.str_repeat('a', 121), 'parcours:p1 : phrase : La phrase est trop longue'],
        ] as [$champs, $lieu, $message]) {
            $ecrire($champs, 1, $lieu);
            $refuser($message);
        }
    }
}
