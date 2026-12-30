<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LogVisite;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\RendezVous;
use App\Entity\User;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Event\OnFlushEventArgs;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Routing\RouterInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Actions de l'arbre du musée (#774) : créer, renommer, déplacer, supprimer, avec les droits et les conflits.
 *
 * Départ : l'organisateur 1 a A (parcours P1 : étapes J1, J2 ; P2 : étape J3) et B (parcours P3, vide). L'organisateur 2 a
 * C (parcours P4 : étape J4). Tout passe par les routes, avec l'arbre qu'elles renvoient, comme la page.
 */
final class ArbreDuMuseeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    /** Suffixe propre au test, dans tous les noms */
    private string $s;
    /** @var array<string, string> identifiant de chaque élément du départ */
    private array $id = [];
    /** @var array<string, mixed> dernier arbre reçu */
    private array $arbre = [];
    private string $jeton = '';

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        // Tout est annulé à la fin : ranger les expositions peut renuméroter aussi celles des autres tests
        $this->em()->getConnection()->beginTransaction();
        $this->s = bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle("Jeu $this->s");
        $org1 = (new Organisateur())->setLibelle("Org1 $this->s");
        $org2 = (new Organisateur())->setLibelle("Org2 $this->s");
        $elements = ['jeu' => $jeu, 'org1' => $org1, 'org2' => $org2];
        foreach (['A' => $org1, 'C' => $org2, 'B' => $org1] as $nom => $org) {
            $elements[$nom] = (new Exposition())->setLibelle("$nom $this->s")->setOrganisateurEditeur($org)->setOrdre(9000 + \count($elements));
        }
        foreach (['P1' => 'A', 'P2' => 'A', 'P3' => 'B', 'P4' => 'C'] as $nom => $expo) {
            $elements[$nom] = (new Parcours())->setLibelle("$nom $this->s")->setOrdre(\count($elements))->addExposition($elements[$expo]);
        }
        foreach (['J1' => 'P1', 'J2' => 'P1', 'J3' => 'P2', 'J4' => 'P4'] as $nom => $parcours) {
            $elements[$nom] = $elements[$parcours]->addInteractif($jeu)->setTitre("$nom $this->s");
        }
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
        // PHPUnit garde les tests en mémoire jusqu'à la fin : ni le dernier arbre, ni les réponses du client
        $this->arbre = [];
        unset($this->client);
    }

    // --- Lire --------------------------------------------------------------------------------------------------------

    public function testLArbreDeLAdminEtCeluiDUnOrganisateur(): void
    {
        $orphelin = $this->parcours('Orphelin');
        $this->admin();
        $this->assertSame(['A', 'C', 'B'], $this->noms($this->arbre['expositions']));
        $this->assertSame(['P1', 'P2'], $this->noms($this->noeud('A')['parcours']));
        $this->assertSame(['J1', 'J2'], $this->noms($this->noeud('P1')['etapes'], 'titre'));
        $this->assertContains($orphelin, array_column($this->arbre['sans_exposition'], 'id'));

        $this->organisateur('org1');
        $this->assertSame(['A', 'B'], array_map(fn (array $e) => $this->nom($e['libelle']), $this->arbre['expositions']));
        $this->assertSame([], $this->arbre['sans_exposition']);
        $this->assertSame([true, false], array_column($this->arbre['expositions'], 'dans_le_portail'), 'B n\'a pas de jeu (#775)');
        $this->assertStringNotContainsString("C $this->s", (string) $this->client->getResponse()->getContent());
    }

    // --- Créer -------------------------------------------------------------------------------------------------------

    public function testCreerUneExpositionUnParcoursEtUneEtape(): void
    {
        $this->organisateur('org1');
        $reponse = $this->agir('/exposition', ['nom' => "  Neuve $this->s ", 'place' => $this->arbre['place']], 201);
        $expo = $this->em()->find(Exposition::class, $reponse['element']['id']);
        $this->assertSame("Neuve $this->s", $expo->getLibelle());
        $this->assertSame($this->id['org1'], $expo->getOrganisateurEditeur()?->getId()->toRfc4122(), 'éditeur : son organisateur');
        $this->assertNotNull($expo->getMode());
        $this->assertSame(['A', 'B', 'Neuve'], $this->noms($this->arbre['expositions']), 'à la fin');

        $id = $reponse['element']['id'];
        $reponse = $this->agir("/exposition/$id/parcours", ['nom' => "Chemin $this->s", 'place' => $this->noeud($id)['place']], 201);
        $parcours = $reponse['element']['id'];
        $this->assertSame([$parcours], array_column($this->noeud($id)['parcours'], 'id'));

        $reponse = $this->agir("/parcours/$parcours/etape", ['interactif' => $this->id['jeu'], 'place' => $this->noeud($parcours)['place']], 201);
        $this->assertSame([$reponse['element']['id']], array_column($this->noeud($parcours)['etapes'], 'id'));
        $this->assertNull($this->noeud($reponse['element']['id'])['titre_saisi']);
        $this->assertNotNull($this->noeud($reponse['element']['id'])['slug']);
    }

    public function testCreationsRefusees(): void
    {
        $this->organisateur('org1');
        foreach (['' => 'obligatoire', "A $this->s" => 'déjà', str_repeat('x', 256) => 'trop long'] as $nom => $message) {
            $this->assertStringContainsString($message, $this->agir('/exposition', ['nom' => $nom, 'place' => $this->arbre['place']], 422)['error']);
        }
        $a = '/exposition/'.$this->id['A'].'/parcours';
        $this->assertStringContainsString('déjà', $this->agir($a, ['nom' => "P4 $this->s", 'place' => $this->noeud('A')['place']], 422)['error']);
        $this->remplir('A');
        $this->assertTrue($this->noeud('A')['pleine']);
        $this->assertStringContainsString('5 parcours, le maximum', $this->agir($a, ['nom' => "Sixième $this->s", 'place' => $this->noeud('A')['place']], 422)['error']);
        $this->lire();
        $this->assertCount(5, $this->noeud('A')['parcours']);

        $etape = $this->agir('/parcours/'.$this->id['P1'].'/etape', ['interactif' => Uuid::v7()->toRfc4122(), 'place' => $this->noeud('P1')['place']], 422);
        $this->assertStringContainsString('catalogue', $etape['error']);
        $this->assertSame('VALIDATION', $etape['code']);
    }

    // --- Renommer ----------------------------------------------------------------------------------------------------

    public function testRenommerGardeLAdresse(): void
    {
        $this->organisateur('org1');
        foreach (['exposition' => 'A', 'parcours' => 'P1', 'etape' => 'J1'] as $type => $nom) {
            $slug = $this->noeud($nom)['slug'];
            $this->agir("/$type/{$this->id[$nom]}/renommer", ['nom' => "Autre $type $this->s", 'etat' => $this->noeud($nom)['etat']]);
            $this->assertSame("Autre $type $this->s", $this->noeud($nom)['libelle'] ?? $this->noeud($nom)['titre']);
            $this->assertSame($slug, $this->noeud($nom)['slug']);
        }
        // Étape : un nom vide redonne le titre du jeu
        $this->agir("/etape/{$this->id['J1']}/renommer", ['nom' => ' ', 'etat' => $this->noeud('J1')['etat']]);
        $this->assertSame("Jeu $this->s", $this->noeud('J1')['titre']);
    }

    public function testRenommerRefuse(): void
    {
        $this->organisateur('org1');
        foreach (['exposition' => ['A', 'B'], 'parcours' => ['P1', 'P2']] as $type => [$nom, $pris]) {
            foreach (["$pris $this->s", '  '] as $refuse) {
                $this->agir("/$type/{$this->id[$nom]}/renommer", ['nom' => $refuse, 'etat' => $this->noeud($nom)['etat']], 422);
            }
            $this->lire();
            $this->assertSame("$nom $this->s", $this->noeud($nom)['libelle']);
        }
    }

    // --- Déplacer ----------------------------------------------------------------------------------------------------

    public function testDeplacerUneExpositionNeBougePasCellesDesAutres(): void
    {
        $this->organisateur('org1');
        $this->agir("/exposition/{$this->id['B']}/deplacer", ['position' => 0, 'etat' => $this->noeud('B')['etat'], 'place' => $this->arbre['place']]);
        $this->assertSame(['B', 'A'], $this->noms($this->arbre['expositions']));
        $this->admin();
        $this->assertSame(['B', 'C', 'A'], $this->noms($this->arbre['expositions']), 'C garde son rang');
        $this->assertSame(9004, $this->em()->find(Exposition::class, $this->id['C'])->getOrdre(), 'et son numéro');
    }

    public function testDeplacerSansOrdreNumerote(): void
    {
        foreach (['P1', 'P2'] as $nom) {
            $this->em()->find(Parcours::class, $this->id[$nom])->setOrdre(null);
        }
        $this->em()->flush();
        $this->organisateur('org1');
        $this->agir("/parcours/{$this->id['P2']}/deplacer", $this->deplacementDeParcours('P2', 'A', 'A', 0));
        $this->assertSame(['P2', 'P1'], $this->noms($this->noeud('A')['parcours']));
        $this->agir("/etape/{$this->id['J2']}/deplacer", $this->deplacementDEtape('J2', 'P1', 'P1', 0));
        $this->assertSame(['J2', 'J1'], $this->noms($this->noeud('P1')['etapes'], 'titre'));
        $this->agir("/etape/{$this->id['J2']}/deplacer", $this->deplacementDEtape('J2', 'P1', 'P1', 2), 422);
        $this->agir("/etape/{$this->id['J2']}/deplacer", ['position' => 'x'] + $this->deplacementDEtape('J2', 'P1', 'P1', 0), 422);
    }

    public function testDeplacerUnParcoursVersUneAutreExposition(): void
    {
        $this->organisateur('org1');
        $this->agir("/parcours/{$this->id['P1']}/deplacer", $this->deplacementDeParcours('P1', 'A', 'B', 0));
        $this->assertSame(['P2'], $this->noms($this->noeud('A')['parcours']));
        $this->assertSame(['P1', 'P3'], $this->noms($this->noeud('B')['parcours']));
        $this->assertSame(['J1', 'J2'], $this->noms($this->noeud('P1')['etapes'], 'titre'));
    }

    public function testUnParcoursPartageNeQuitteQueLExpositionDeDepart(): void
    {
        $this->partager('P1', 'C');
        $this->admin();
        $this->assertTrue($this->noeud('P1')['partage']);
        $deja = $this->agir("/parcours/{$this->id['P1']}/deplacer", $this->deplacementDeParcours('P1', 'A', 'C', 0), 422);
        $this->assertStringContainsString('est déjà dans l\'exposition', $deja['error']);
        $this->agir("/parcours/{$this->id['P1']}/deplacer", $this->deplacementDeParcours('P1', 'A', 'B', 1));
        $this->assertSame(['B', 'C'], $this->expositionsDe('P1'));
    }

    public function testExpositionPleineRefuseUnParcours(): void
    {
        $this->remplir('B');
        $this->organisateur('org1');
        $refus = $this->agir("/parcours/{$this->id['P1']}/deplacer", $this->deplacementDeParcours('P1', 'A', 'B', 0), 422);
        $this->assertStringContainsString("« B $this->s »", $refus['error']);
        $this->assertSame(['A'], $this->expositionsDe('P1'));
        // Pleine, elle se range encore
        $dernier = $this->noeud('B')['parcours'][4]['id'];
        $this->agir("/parcours/$dernier/deplacer", ['depuis' => $this->id['B'], 'vers' => $this->id['B'], 'position' => 0, 'etat' => $this->noeud($dernier)['etat'], 'place_depart' => $this->noeud('B')['place'], 'place_arrivee' => $this->noeud('B')['place']]);
        $this->assertSame($dernier, $this->noeud('B')['parcours'][0]['id']);
    }

    /** « Dans aucune exposition » : l'administrateur en sort un parcours, et peut l'y remettre pour annuler. */
    public function testParcoursSansExposition(): void
    {
        $id = $this->parcours('Orphelin');
        $this->admin();
        $donnees = fn (string $depuis, string $vers): array => ['depuis' => $depuis, 'vers' => $vers, 'position' => 0, 'etat' => $this->noeud($id)['etat'], 'place_depart' => $this->noeud('B')['place'], 'place_arrivee' => $this->noeud('B')['place']];
        $this->agir("/parcours/$id/deplacer", $donnees('', $this->id['B']));
        $this->assertSame(['Orphelin', 'P3'], $this->noms($this->noeud('B')['parcours']));
        $this->agir("/parcours/$id/deplacer", $donnees($this->id['B'], ''));
        $this->assertContains($id, array_column($this->arbre['sans_exposition'], 'id'));

        $this->organisateur('org1');
        $this->agir("/parcours/{$this->id['P1']}/deplacer", ['vers' => ''] + $this->deplacementDeParcours('P1', 'A', 'B', 0), 403);
        $this->assertSame(['A'], $this->expositionsDe('P1'));
    }

    public function testDeplacerUneEtapeGardeSonIdentifiantEtCeQuiEnDepend(): void
    {
        $j1 = $this->em()->find(ParcoursInteractif::class, $this->id['J1'])->setConfig(['cle' => 'valeur'])->setSlug('meme-adresse');
        $this->em()->find(ParcoursInteractif::class, $this->id['J3'])->setSlug('meme-adresse');
        $rendezVous = $this->rendezVous($j1);
        $poste = $this->poste($j1, 'A');
        $this->em()->flush();
        $this->organisateur('org1');

        $this->agir("/etape/{$this->id['J1']}/deplacer", $this->deplacementDEtape('J1', 'P1', 'P2', 0));
        $this->assertSame(['J2'], $this->noms($this->noeud('P1')['etapes'], 'titre'));
        $this->assertSame(['J1', 'J3'], $this->noms($this->noeud('P2')['etapes'], 'titre'));
        $this->em()->clear();
        $etape = $this->em()->find(ParcoursInteractif::class, $this->id['J1']);
        $this->assertSame(['cle' => 'valeur'], $etape->getConfig());
        $this->assertSame('meme-adresse-2', $etape->getSlug());
        $this->assertSame($etape, $this->em()->find(RendezVous::class, $rendezVous)->getEtape());
        $this->assertSame($etape, $this->em()->find(Poste::class, $poste)->getEtapeOuverte(), 'même exposition : l\'écran l\'ouvre encore');

        $this->lire();
        $this->agir("/etape/{$this->id['J1']}/deplacer", $this->deplacementDEtape('J1', 'P2', 'P3', 0));
        $this->em()->clear();
        $this->assertNull($this->em()->find(Poste::class, $poste)->getEtapeOuverte(), 'autre exposition : il ouvre la page de la sienne');
    }

    // --- Supprimer ---------------------------------------------------------------------------------------------------

    public function testSupprimerUneExpositionEtSesParcoursSeuls(): void
    {
        $this->partager('P2', 'C');
        $rendezVous = $this->rendezVous($this->em()->find(ParcoursInteractif::class, $this->id['J1']));
        $poste = $this->poste($this->em()->find(ParcoursInteractif::class, $this->id['J1']), 'A');
        $this->em()->persist($log = (new LogVisite())->setExposition($this->em()->find(Exposition::class, $this->id['A']))->setInteractif($this->em()->find(Interactif::class, $this->id['jeu']))->setScore(12)->setStartAt(new \DateTimeImmutable()));
        $this->em()->flush();
        $this->organisateur('org1');

        $bilan = $this->bilan('exposition', 'A');
        $this->assertSame([$this->id['P1']], array_column($bilan['parcours_supprimes'], 'id'));
        $this->assertSame([$this->id['P2']], array_column($bilan['parcours_gardes'], 'id'));
        $this->assertSame([[], 1], [$bilan['parcours_gardes'][0]['expositions'], $bilan['parcours_gardes'][0]['expositions_masquees']], 'l\'exposition d\'un autre n\'est pas nommée');
        $this->assertStringNotContainsString("C $this->s", (string) $this->client->getResponse()->getContent());
        $this->assertSame([$this->id['J1'], $this->id['J2']], array_column($bilan['jeux'], 'id'));
        $this->assertSame([$rendezVous], array_column($bilan['rendez_vous'], 'id'));
        $this->assertSame([[$poste, 'supprime']], array_map(static fn (array $e) => [$e['id'], $e['effet']], $bilan['ecrans']));

        $this->agir("/exposition/{$this->id['A']}/supprimer", ['etat' => $bilan['etat']]);
        $this->em()->clear();
        $this->assertNull($this->em()->find(Exposition::class, $this->id['A']));
        $this->assertNull($this->em()->find(Parcours::class, $this->id['P1']));
        $this->assertNull($this->em()->find(ParcoursInteractif::class, $this->id['J1']));
        $this->assertSame(['C'], $this->expositionsDe('P2'));
        $this->assertNotNull($this->em()->find(Interactif::class, $this->id['jeu']));
        $this->assertSame(12, $this->em()->find(LogVisite::class, $log->getId())?->getScore(), 'scores et journal des visites gardés');
    }

    /** La même règle depuis la page d'admin actuelle, annoncée dans la confirmation. */
    public function testSupprimerUneExpositionDepuisSaPage(): void
    {
        $this->partager('P2', 'B');
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/expositions?q='.urlencode("A $this->s"));
        $formulaire = $crawler->filter('form[action$="'.$this->id['A'].'/delete"]');
        $this->assertStringContainsString('1 parcours et ses étapes', (string) json_decode('"'.$formulaire->attr('onsubmit').'"'));
        $this->client->submit($formulaire->form());
        $this->em()->clear();
        $this->assertNull($this->em()->find(Exposition::class, $this->id['A']));
        $this->assertNull($this->em()->find(Parcours::class, $this->id['P1']));
        $this->assertSame(['B'], $this->expositionsDe('P2'));
    }

    public function testSupprimerUnParcoursPartageDemandeDeChoisir(): void
    {
        $this->partager('P1', 'B');
        $this->organisateur('org1');
        $bilan = $this->bilan('parcours', 'P1', 'A');
        $this->assertTrue($bilan['partage'] && $bilan['partout_permis']);
        $this->assertSame([$this->id['B']], array_column($bilan['expositions'], 'id'));
        $donnees = ['exposition' => $this->id['A'], 'etat' => $bilan['etat']];
        $chemin = "/parcours/{$this->id['P1']}/supprimer";

        $this->assertSame($bilan, $this->agir($chemin, $donnees, 422)['bilan'], 'sans choix');
        $this->agir($chemin, ['portee' => 'autre'] + $donnees, 422);
        $this->assertSame($bilan, $this->agir($chemin, ['portee' => 'partout'] + $donnees, 422)['bilan'], 'sans confirmation');
        $this->assertSame(['A', 'B'], $this->expositionsDe('P1'));

        $this->agir($chemin, ['portee' => 'exposition'] + $donnees);
        $this->assertSame(['B'], $this->expositionsDe('P1'));
        $this->assertSame(['J1', 'J2'], $this->noms($this->noeud('P1')['etapes'], 'titre'));

        // Il n'est plus que dans B : le retirer le laisserait sans exposition
        $bilan = $this->bilan('parcours', 'P1', 'B');
        $this->agir($chemin, ['portee' => 'exposition', 'exposition' => $this->id['B'], 'etat' => $bilan['etat']], 422);
        $this->agir($chemin, ['exposition' => $this->id['B'], 'etat' => $bilan['etat']]);
        $this->assertNull($this->em()->find(Parcours::class, $this->id['P1']));
    }

    public function testSupprimerPartoutConfirme(): void
    {
        $this->partager('P1', 'B');
        $this->organisateur('org1');
        $bilan = $this->bilan('parcours', 'P1', 'A');
        $this->agir("/parcours/{$this->id['P1']}/supprimer", ['exposition' => $this->id['A'], 'etat' => $bilan['etat'], 'portee' => 'partout', 'confirme' => '1']);
        $this->assertNull($this->em()->find(Parcours::class, $this->id['P1']));
        $this->assertSame(['P3'], $this->noms($this->noeud('B')['parcours']));
    }

    public function testUnOrganisateurNeSupprimePasPartoutLeParcoursDUnAutre(): void
    {
        $this->partager('P1', 'C');
        $etranger = $this->poste($this->em()->find(ParcoursInteractif::class, $this->id['J1']), 'C');
        $this->em()->flush();
        $this->organisateur('org1');
        $bilan = $this->bilan('parcours', 'P1', 'A');
        $this->assertSame([true, false, [], 1], [$bilan['partage'], $bilan['partout_permis'], $bilan['expositions'], $bilan['expositions_masquees']]);
        $this->assertSame([[], 1], [$bilan['ecrans'], $bilan['ecrans_masques']]);
        $this->assertStringNotContainsString($etranger, (string) $this->client->getResponse()->getContent());

        $donnees = ['exposition' => $this->id['A'], 'etat' => $bilan['etat']];
        $refus = $this->agir("/parcours/{$this->id['P1']}/supprimer", ['portee' => 'partout', 'confirme' => '1'] + $donnees, 403);
        $this->assertStringNotContainsString("C $this->s", $refus['error']);
        // Ni depuis la page d'admin actuelle
        $id = $this->id['P1'];
        $this->client->request('POST', "/admin/parcours/$id/delete", ['_token' => $this->jeton('delete'.$id)]);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame(['A', 'C'], $this->expositionsDe('P1'));

        $this->agir("/parcours/$id/supprimer", ['portee' => 'exposition'] + $donnees);
        $this->assertSame(['C'], $this->expositionsDe('P1'));
    }

    public function testSupprimerUneEtape(): void
    {
        $poste = $this->poste($this->em()->find(ParcoursInteractif::class, $this->id['J1']), 'A');
        $this->em()->flush();
        $this->organisateur('org1');
        $bilan = $this->bilan('etape', 'J1');
        $this->assertSame([[$poste, 'page_exposition']], array_map(static fn (array $e) => [$e['id'], $e['effet']], $bilan['ecrans']));
        $this->agir("/etape/{$this->id['J1']}/supprimer", ['etat' => $bilan['etat']]);
        $this->assertSame(['J2'], $this->noms($this->noeud('P1')['etapes'], 'titre'));
        $this->em()->clear();
        $this->assertNotNull($this->em()->find(Interactif::class, $this->id['jeu']), 'le jeu reste dans le catalogue');
        $this->assertNotNull($this->em()->find(Poste::class, $poste));
    }

    /** Le diffuseur gère l'exposition, mais ne la supprime pas (#475). */
    public function testLeDiffuseurNeSupprimePas(): void
    {
        $this->em()->find(Exposition::class, $this->id['C'])->setOrganisateurDiffuseur($this->em()->find(Organisateur::class, $this->id['org1']));
        $this->em()->flush();
        $this->organisateur('org1');
        $this->assertFalse($this->noeud('C')['supprimable']);
        $this->client->request('GET', "/admin/arbre/exposition/{$this->id['C']}/bilan");
        $this->assertResponseStatusCodeSame(403);
        $this->agir("/exposition/{$this->id['C']}/supprimer", ['etat' => ''], 403);
        $this->assertNotNull($this->em()->find(Exposition::class, $this->id['C']));
    }

    // --- Deux personnes en même temps --------------------------------------------------------------------------------

    public function testConflitQuandLElementOuSaPlaceAChange(): void
    {
        $this->organisateur('org1');
        $renommer = ['nom' => "Moi $this->s", 'etat' => $this->noeud('P1')['etat']];
        $deplacer = $this->deplacementDeParcours('P1', 'A', 'B', 0);
        $creer = ['nom' => "Encore $this->s", 'place' => $this->noeud('B')['place']];
        $etape = $this->deplacementDEtape('J1', 'P1', 'P2', 0);
        $exposition = ['position' => 0, 'etat' => $this->noeud('B')['etat'], 'place' => $this->arbre['place']];
        $bilanA = $this->bilan('exposition', 'A');
        $bilanJ3 = $this->bilan('etape', 'J3');

        // Quelqu'un d'autre : P1 renommé, un parcours de plus dans B, J3 supprimée, une exposition de plus
        $this->em()->find(Parcours::class, $this->id['P1'])->setLibelle("Lui $this->s");
        $this->em()->remove($this->em()->find(ParcoursInteractif::class, $this->id['J3']));
        $this->em()->persist((new Exposition())->setLibelle("D $this->s")->setOrganisateurEditeur($this->em()->find(Organisateur::class, $this->id['org1'])));
        $this->parcours('P5', 'B');
        $this->em()->clear();

        foreach ([
            "/parcours/{$this->id['P1']}/renommer" => $renommer,
            "/parcours/{$this->id['P1']}/deplacer" => $deplacer,
            "/exposition/{$this->id['B']}/parcours" => $creer,
            "/etape/{$this->id['J1']}/deplacer" => $etape,
            "/exposition/{$this->id['B']}/deplacer" => $exposition,
            "/exposition/{$this->id['A']}/supprimer" => ['etat' => $bilanA['etat']],
            "/etape/{$this->id['J3']}/supprimer" => ['etat' => $bilanJ3['etat']],
            '/exposition' => ['nom' => "Encore $this->s", 'place' => $exposition['place']],
        ] as $chemin => $donnees) {
            $reponse = $this->agir($chemin, $donnees, 409);
            $this->assertStringStartsWith('L\'arbre a changé', $reponse['error'], $chemin);
            $this->assertSame('CONFLIT', $reponse['code']);
            $this->assertSame("Lui $this->s", $this->noeud('P1')['libelle'], 'arbre à jour renvoyé');
        }
        $this->assertSame(['A'], $this->expositionsDe('P1'));
        $this->assertSame(['P3', 'P5'], $this->noms($this->noeud('B')['parcours']));
    }

    /** Un parcours annoncé gardé, plus utilisé ailleurs au moment de confirmer, n'est pas supprimé sans l'avoir dit. */
    public function testLeBilanNEstPlusValableSiLePartageChange(): void
    {
        $this->partager('P2', 'B');
        $this->organisateur('org1');
        $bilan = $this->bilan('exposition', 'A');
        $this->em()->find(Parcours::class, $this->id['P2'])->removeExposition($this->em()->find(Exposition::class, $this->id['B']));
        $this->em()->flush();
        $this->em()->clear();
        $this->agir("/exposition/{$this->id['A']}/supprimer", ['etat' => $bilan['etat']], 409);
        $this->assertSame(['A'], $this->expositionsDe('P2'));
    }

    /** Nom pris au même instant depuis une autre page, donc hors du verrou de l'arbre : conflit, jamais une erreur 500. */
    public function testNomPrisPendantLEnregistrement(): void
    {
        $this->organisateur('org1');
        $rival = new class("Course $this->s") {
            public function __construct(private readonly string $libelle)
            {
            }

            public function onFlush(OnFlushEventArgs $args): void
            {
                $args->getObjectManager()->getConnection()->executeStatement(
                    'INSERT INTO parcours (id, libelle, slug, is_tosync, created_at, updated_at) VALUES (?, ?, ?, true, NOW(), NOW())',
                    [Uuid::v7()->toRfc4122(), $this->libelle, 'course-'.bin2hex(random_bytes(4))]);
            }
        };
        $evenements = $this->em()->getEventManager();
        $evenements->addEventListener('onFlush', $rival);
        try {
            $reponse = $this->agir("/exposition/{$this->id['A']}/parcours", ['nom' => "Course $this->s", 'place' => $this->noeud('A')['place']], 409);
        } finally {
            $evenements->removeEventListener('onFlush', $rival);
        }
        $this->assertSame('CONFLIT', $reponse['code']);
        $this->assertSame(['P1', 'P2'], $this->noms($this->noeud('A')['parcours']));
        // Et l'arbre fonctionne encore ensuite
        $this->agir("/exposition/{$this->id['A']}/parcours", ['nom' => "Course $this->s", 'place' => $this->noeud('A')['place']], 201);
    }

    // --- Droits ------------------------------------------------------------------------------------------------------

    /** @return iterable<string, array{string, string, array<string, string>}> route, nom de l'élément, données */
    public static function actionsChezUnAutre(): iterable
    {
        yield 'créer un parcours' => ['admin_arbre_creer_parcours', '/exposition/{C}/parcours', ['nom' => 'x {s}']];
        yield 'créer une étape' => ['admin_arbre_creer_etape', '/parcours/{P4}/etape', ['interactif' => '{jeu}']];
        foreach (['exposition' => 'C', 'parcours' => 'P4', 'etape' => 'J4'] as $type => $nom) {
            yield "renommer $type" => ['admin_arbre_renommer', "/$type/{{$nom}}/renommer", ['nom' => 'x {s}']];
            yield "supprimer $type" => ['admin_arbre_supprimer', "/$type/{{$nom}}/supprimer", ['exposition' => '{C}', 'portee' => 'partout', 'confirme' => '1']];
            yield "bilan $type" => ['admin_arbre_bilan', "/$type/{{$nom}}/bilan", []];
        }
        yield 'modifier son exposition' => ['admin_arbre_modifier', '/exposition/{C}/modifier', ['champ' => 'synopsis', 'valeur' => 'x']];
        yield 'modifier son parcours' => ['admin_arbre_modifier', '/parcours/{P4}/modifier', ['champ' => 'successif', 'valeur' => '1']];
        yield 'modifier son étape' => ['admin_arbre_modifier', '/etape/{J4}/modifier', ['champ' => 'minutes', 'valeur' => '5']];
        yield 'déplacer son exposition' => ['admin_arbre_deplacer', '/exposition/{C}/deplacer', ['position' => '0']];
        yield 'prendre un parcours' => ['admin_arbre_deplacer', '/parcours/{P4}/deplacer', ['position' => '0', 'depuis' => '{C}', 'vers' => '{A}']];
        yield 'donner un parcours' => ['admin_arbre_deplacer', '/parcours/{P1}/deplacer', ['position' => '0', 'depuis' => '{A}', 'vers' => '{C}']];
        yield 'prendre une étape' => ['admin_arbre_deplacer', '/etape/{J4}/deplacer', ['position' => '0', 'vers' => '{P1}']];
        yield 'donner une étape' => ['admin_arbre_deplacer', '/etape/{J1}/deplacer', ['position' => '0', 'vers' => '{P4}']];
    }

    /** @param array<string, string> $donnees */
    #[DataProvider('actionsChezUnAutre')]
    public function testUnOrganisateurNeToucheARienChezUnAutre(string $route, string $chemin, array $donnees): void
    {
        $noms = array_combine(array_map(static fn (string $n) => '{'.$n.'}', array_keys($this->id)), $this->id) + ['{s}' => $this->s];
        $this->organisateur('org1');
        $donnees = array_map(static fn (string $v) => strtr($v, $noms), $donnees);
        if ('admin_arbre_bilan' === $route) {
            $this->client->request('GET', '/admin/arbre'.strtr($chemin, $noms));
            $this->assertResponseStatusCodeSame(403);
        } else {
            $this->agir(strtr($chemin, $noms), $donnees, 403);
        }
        $this->assertSame($route, $this->client->getRequest()->attributes->get('_route'));
        $this->assertStringNotContainsString(' '.$this->s, (string) $this->client->getResponse()->getContent());

        $this->organisateur('org2');
        $this->assertSame(['C'], $this->noms($this->arbre['expositions']));
        $this->assertSame(['P4'], $this->noms($this->noeud('C')['parcours']));
        $this->assertSame(['J4'], $this->noms($this->noeud('P4')['etapes'], 'titre'));
        $this->organisateur('org1');
        $this->assertSame(['A', 'B'], $this->noms($this->arbre['expositions']));
        $this->assertSame(['J1', 'J2'], $this->noms($this->noeud('P1')['etapes'], 'titre'));
    }

    /** Une route de l'arbre qui reçoit un élément a son cas dans actionsChezUnAutre(). */
    public function testChaqueRouteAUnCasDeDroits(): void
    {
        $avecElement = [];
        foreach (static::getContainer()->get(RouterInterface::class)->getRouteCollection() as $nom => $route) {
            if (str_starts_with($nom, 'admin_arbre_') && str_contains($route->getPath(), '{id}')) {
                $avecElement[] = $nom;
            }
        }
        $this->assertNotSame([], $avecElement);
        $this->assertSame([], array_values(array_diff($avecElement, array_column(iterator_to_array(self::actionsChezUnAutre()), 0))));
    }

    // --- Modifier (panneau, #776) ------------------------------------------------------------------------------------

    public function testModifierUneExposition(): void
    {
        $this->organisateur('org1');
        $modifier = fn (string $champ, string $valeur, int $statut = 200): array => $this->agir('/exposition/'.$this->id['A'].'/modifier', ['champ' => $champ, 'valeur' => $valeur, 'etat' => $this->noeud('A')['etat']], $statut);
        $this->assertFalse($this->noeud('A')['en_preparation']);
        foreach (['en_preparation' => '1', 'synopsis' => ' Une phrase ', 'debut' => '2026-03-01', 'fin' => '2030-04-30', 'mode' => 'sur_place'] as $champ => $valeur) {
            $modifier($champ, $valeur);
        }
        $a = $this->noeud('A');
        $this->assertSame(['Une phrase', '2026-03-01', '2030-04-30', 'sur_place'], [$a['synopsis'], $a['debut'], $a['fin'], $a['mode']]);
        $this->assertSame([true, false], [$a['en_preparation'], $a['dans_le_portail']], 'cachée (#818)');
        $this->assertSame(["Jeu $this->s"], $a['sans_borne'], 'sur place : le jeu qui ne sait pas tourner sur une borne est signalé');

        foreach ([['fin', '2026-02-28', 'avant le début'], ['debut', '2030-05-01', 'avant le début'], ['debut', '2026-02-31', 'n\'existe pas'], ['debut', '0002-01-01', 'n\'existe pas'],
            ['fin', 'demain', 'n\'existe pas'], ['mode', '', 'Mode'], ['mode', 'ailleurs', 'Mode'], ['en_preparation', '', 'préparation'], ['organisateurEditeur', 'x', 'ne se modifie pas ici']] as [$champ, $valeur, $message]) {
            $this->assertStringContainsString($message, $modifier($champ, $valeur, 422)['error'], "$champ : $valeur");
        }
        $this->lire();
        $this->assertSame(['2026-03-01', '2030-04-30', 'sur_place'], [$this->noeud('A')['debut'], $this->noeud('A')['fin'], $this->noeud('A')['mode']], 'un refus ne change rien');

        foreach (['synopsis', 'debut', 'fin'] as $champ) {
            $modifier($champ, '');
            $this->assertNull($this->noeud('A')[$champ]);
        }
    }

    public function testModifierAvecUnEtatDepasse(): void
    {
        $this->organisateur('org1');
        $ancien = $this->noeud('A')['etat'];
        $this->agir('/exposition/'.$this->id['A'].'/modifier', ['champ' => 'synopsis', 'valeur' => 'Un', 'etat' => $ancien]);
        // Dans la même seconde aussi
        $refus = $this->agir('/exposition/'.$this->id['A'].'/modifier', ['champ' => 'synopsis', 'valeur' => 'Deux', 'etat' => $ancien], 409);
        $this->assertSame('CONFLIT', $refus['code']);
        $this->assertSame('Un', $this->noeud('A')['synopsis']);
    }

    public function testJetonObligatoire(): void
    {
        $this->organisateur('org1');
        $this->jeton = 'faux';
        $refus = $this->agir("/parcours/{$this->id['P1']}/renommer", ['nom' => "Non $this->s", 'etat' => $this->noeud('P1')['etat']], 403);
        $this->assertSame('NON_AUTORISE', $refus['code']);
        $this->assertSame("P1 $this->s", $this->em()->find(Parcours::class, $this->id['P1'])->getLibelle());
    }

    // --- Outils ------------------------------------------------------------------------------------------------------

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function admin(): void
    {
        $this->login($this->client);
        $this->jeton = $this->jeton('arbre');
        $this->lire();
    }

    private function organisateur(string $nom): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->em()->find(Organisateur::class, $this->id[$nom]));
        $this->jeton = $this->jeton('arbre');
        $this->lire();
    }

    /** @return array<string, mixed> */
    private function lire(): array
    {
        $this->client->request('GET', '/admin/arbre');
        $this->assertResponseIsSuccessful();

        return $this->recevoir()['arbre'];
    }

    /**
     * @param array<string, mixed> $donnees
     *
     * @return array<string, mixed> réponse ; son arbre devient l'arbre connu
     */
    private function agir(string $chemin, array $donnees, int $statut = 200): array
    {
        $this->client->request('POST', '/admin/arbre'.$chemin, $donnees + ['_token' => $this->jeton]);
        $this->assertSame($statut, $this->client->getResponse()->getStatusCode(), $chemin.' : '.substr((string) $this->client->getResponse()->getContent(), 0, 300));
        $this->em()->clear();

        return $this->recevoir();
    }

    /** @return array<string, mixed> */
    private function bilan(string $type, string $nom, ?string $exposition = null): array
    {
        $this->client->request('GET', "/admin/arbre/$type/{$this->id[$nom]}/bilan".(null === $exposition ? '' : '?exposition='.$this->id[$exposition]));
        $this->assertResponseIsSuccessful();

        return $this->recevoir()['bilan'];
    }

    /** Les éléments des autres tests, restés en base, sont écartés de la liste des expositions par `noms()`. */
    private function recevoir(): array
    {
        $reponse = json_decode((string) $this->client->getResponse()->getContent(), true, 512, \JSON_THROW_ON_ERROR);
        $this->arbre = $reponse['arbre'] ?? $this->arbre;

        return $reponse;
    }

    /** Élément de l'arbre connu, par son nom de départ ou son identifiant. */
    private function noeud(string $nom): array
    {
        $id = $this->id[$nom] ?? $nom;
        $parcours = $this->arbre['sans_exposition'];
        foreach ($this->arbre['expositions'] as $e) {
            if ($e['id'] === $id) {
                return $e;
            }
            $parcours = [...$parcours, ...$e['parcours']];
        }
        foreach ($parcours as $p) {
            foreach ([$p, ...$p['etapes']] as $element) {
                if ($element['id'] === $id) {
                    return $element;
                }
            }
        }
        $this->fail("$nom n'est pas dans l'arbre");
    }

    /**
     * @param list<array<string, mixed>> $elements
     *
     * @return list<string> noms sans suffixe, ceux de ce test seulement
     */
    private function noms(array $elements, string $champ = 'libelle'): array
    {
        return array_values(array_map($this->nom(...), array_filter(array_column($elements, $champ), fn (string $l) => str_ends_with($l, $this->s))));
    }

    private function nom(string $libelle): string
    {
        return substr($libelle, 0, -\strlen($this->s) - 1);
    }

    /** @return array<string, mixed> */
    private function deplacementDeParcours(string $nom, string $depuis, string $vers, int $position): array
    {
        return ['depuis' => $this->id[$depuis], 'vers' => $this->id[$vers], 'position' => $position, 'etat' => $this->noeud($nom)['etat'],
            'place_depart' => $this->noeud($depuis)['place'], 'place_arrivee' => $this->noeud($vers)['place']];
    }

    /** @return array<string, mixed> */
    private function deplacementDEtape(string $nom, string $depuis, string $vers, int $position): array
    {
        return ['vers' => $this->id[$vers], 'position' => $position, 'etat' => $this->noeud($nom)['etat'],
            'place_depart' => $this->noeud($depuis)['place'], 'place_arrivee' => $this->noeud($vers)['place']];
    }

    /** @return list<string> noms des expositions du parcours, en base */
    private function expositionsDe(string $parcours): array
    {
        $this->em()->clear();
        $noms = $this->em()->find(Parcours::class, $this->id[$parcours])->getExpositions()->map(fn (Exposition $e) => $this->nom($e->getLibelle()))->getValues();
        sort($noms);

        return $noms;
    }

    private function parcours(string $nom, ?string $exposition = null): string
    {
        $parcours = (new Parcours())->setLibelle("$nom $this->s")->setOrdre(100);
        if (null !== $exposition) {
            $parcours->addExposition($this->em()->find(Exposition::class, $this->id[$exposition]));
        }
        $this->em()->persist($parcours);
        $this->em()->flush();

        return $parcours->getId()->toRfc4122();
    }

    private function partager(string $parcours, string $exposition): void
    {
        $this->em()->find(Parcours::class, $this->id[$parcours])->addExposition($this->em()->find(Exposition::class, $this->id[$exposition]));
        $this->em()->flush();
        $this->em()->clear();
    }

    /** Complète l'exposition à 5 parcours. */
    private function remplir(string $exposition): void
    {
        $n = $this->em()->find(Exposition::class, $this->id[$exposition])->getParcours()->count();
        for (; $n < Exposition::PARCOURS_MAX; ++$n) {
            $this->parcours("Plus$n", $exposition);
        }
        $this->em()->clear();
        if ([] !== $this->arbre) {
            $this->lire();
        }
    }

    private function rendezVous(ParcoursInteractif $etape): string
    {
        $this->em()->persist($r = (new RendezVous())->setTitre("Rendez-vous $this->s")->setEtape($etape)->setHeure(new \DateTimeImmutable('18:00'))->setActif(false));

        return $r->getId()->toRfc4122();
    }

    private function poste(ParcoursInteractif $etape, string $exposition): string
    {
        $this->em()->persist($p = (new Poste())->setNom("Poste $this->s")->setExposition($this->em()->find(Exposition::class, $this->id[$exposition]))->setDestination(Poste::ETAPE)->setEtape($etape));

        return $p->getId()->toRfc4122();
    }

    /** Jeton CSRF valide pour la session du compte connecté. */
    private function jeton(string $id): string
    {
        $this->client->request('GET', '/admin');
        $requete = $this->client->getRequest();
        $pile = static::getContainer()->get('request_stack');
        $pile->push($requete);
        try {
            $valeur = static::getContainer()->get('security.csrf.token_manager')->getToken($id)->getValue();
        } finally {
            $pile->pop();
        }
        $requete->getSession()->save();

        return $valeur;
    }
}
