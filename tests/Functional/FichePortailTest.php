<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\ManifestImporter;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/** #705 : fiche d'un jeu, livrée par son manifeste, réglée champ par champ par le musée, montrée par le portail. */
final class FichePortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const PAGE = '/expositions/exposition-de-test/parcours-decouverte-test/quiz-theme-de-test';
    private const LIVREE = [
        'sousTitre' => 'pour tous', 'duree' => '10 min', 'texte' => 'Le texte du jeu.', 'image' => ['fichier' => 'logo.jpg', 'texteAlternatif' => 'Affiche du jeu'],
        'etapes' => [['titre' => 'Un', 'texte' => 'Premier pas.', 'image' => ['fichier' => 'logo.jpg', 'texteAlternatif' => 'Vue du jeu']], ['titre' => 'Deux', 'texte' => 'Second pas.']],
        'arrivee' => ['titre' => 'Bravo', 'texte' => 'Une médaille.'],
    ];

    private KernelBrowser $client;
    private ParcoursInteractif $etape;
    /** @var list<string> */
    private array $medias = [];
    /** @var array{?string, ?string, ?string, ?string, ?string} */
    private array $avant;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
        $this->etape = $this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test'])->getParcours()->first()->getParcoursInteractifs()->first();
        $jeu = $this->etape->getInteractif();
        $this->avant = [$jeu->getVariable(), $jeu->getLogo(), $jeu->getSynopsis(), $jeu->getDescription(), $jeu->getImage1()];
    }

    protected function tearDown(): void
    {
        $this->em()->clear();
        $this->jeu()->setVariable($this->avant[0])->setLogo($this->avant[1])->setSynopsis($this->avant[2])->setDescription($this->avant[3])->setImage1($this->avant[4]);
        $this->etape()->setFiche(null)->setImage(null);
        $this->em()->flush();
        foreach ($this->medias as $id) {
            static::getContainer()->get(Mediatheque::class)->supprimer($this->em()->find(Media::class, $id));
        }
        $this->retirerJeu();
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function etape(): ParcoursInteractif
    {
        return $this->em()->find(ParcoursInteractif::class, $this->etape->getId());
    }

    private function jeu(): Interactif
    {
        return $this->em()->find(Interactif::class, $this->etape->getInteractif()->getId());
    }

    private function image(string $texte): string
    {
        $fichier = tempnam(sys_get_temp_dir(), 'fiche').'.png';
        imagepng(imagecreatetruecolor(20, 20), $fichier);
        $media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'fiche.png', null, null, true), ['titre' => 'Fiche', 'texteAlternatif' => $texte]);
        $this->medias[] = $media->getId()->toRfc4122();

        return $media->getAdresse();
    }

    /** Fiche livrée par le jeu, dans son schéma. */
    private function livrer(?array $fiche): void
    {
        $this->em()->clear();
        $schema = json_decode((string) $this->avant[0], true);
        unset($schema['x-navinum']['fiche']);
        if (null !== $fiche) {
            $schema['x-navinum']['fiche'] = $fiche;
        }
        $this->jeu()->setVariable(json_encode($schema));
        $this->em()->flush();
    }

    private function regler(?array $fiche): void
    {
        $this->em()->clear();
        $this->etape()->setFiche($fiche);
        $this->em()->flush();
    }

    /** @return array<string, mixed> `fiche` de l'étape dans le catalogue de l'API */
    private function fiche(): array
    {
        $this->client->request('GET', '/api/portail/catalogue');
        $this->assertResponseIsSuccessful();
        $etapes = array_merge(...array_column(array_merge(...array_column(json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'], 'parcours')), 'etapes'));

        return array_column($etapes, 'fiche', 'id')[$this->etape->getId()->toRfc4122()];
    }

    public function testSansFicheLaPresentationExistanteReste(): void
    {
        $this->livrer(null);
        $this->assertSame(['sousTitre' => null, 'duree' => null, 'texte' => null, 'image' => null, 'etapes' => [], 'arrivee' => null], $this->fiche());
        $this->jeu()->setSynopsis('Le synopsis.')->setDescription('La description.')->setLogo($this->image('x'));
        $this->em()->flush();
        $page = $this->client->request('GET', self::PAGE);
        $this->assertSame('Le synopsis.', $page->filter('.portail-presentation-synopsis')->text());
        $this->assertSame('La description.', $page->filter('.portail-presentation-description')->text());
        $this->assertCount(1, $page->filter('.portail-affiche-image:not([hidden]) img[fetchpriority=high]'));
        $this->assertCount(1, $page->filter('.portail-fiche-chemin[hidden]'), 'pas de chemin vide');
        $this->assertCount(0, $page->filter('.portail-fiche-pas, template[data-portail--presentation-target="modele"]'));
    }

    public function testFicheLivreeParLeJeuPuisChampsDuMusee(): void
    {
        $this->livrer(self::LIVREE);
        $fiche = $this->fiche();
        $this->assertSame(['pour tous', '10 min', 'Le texte du jeu.', 'Affiche du jeu'], [$fiche['sousTitre'], $fiche['duree'], $fiche['texte'], $fiche['image']['texteAlternatif']]);
        $this->assertStringEndsWith('/interactifs/'.$this->jeu()->getId().'/logo.jpg', $fiche['image']['adresse']);
        $this->assertSame([['Un', 'Vue du jeu'], ['Deux', null]], array_map(static fn (array $e): array => [$e['titre'], $e['image']['texteAlternatif'] ?? null], $fiche['etapes']));
        $this->assertSame(['titre' => 'Bravo', 'texte' => 'Une médaille.', 'image' => null], $fiche['arrivee']);

        // Champ par champ : le reste suit le jeu ; une étape cachée, une ajoutée
        $image = $this->image('Choisie par le musée');
        $this->regler(['duree' => '1 h', 'etapes' => [['texte' => 'Texte du musée.', 'image' => $image], ['cachee' => true], ['titre' => 'Trois', 'texte' => 'Ajoutée.']], 'arrivee' => ['cachee' => true]]);
        $fiche = $this->fiche();
        $this->assertSame(['pour tous', '1 h', 'Le texte du jeu.', null], [$fiche['sousTitre'], $fiche['duree'], $fiche['texte'], $fiche['arrivee']]);
        $this->assertSame([
            ['titre' => 'Un', 'texte' => 'Texte du musée.', 'image' => ['adresse' => 'http://localhost'.$image, 'texteAlternatif' => 'Choisie par le musée']],
            ['titre' => 'Trois', 'texte' => 'Ajoutée.', 'image' => null],
        ], $fiche['etapes']);
        $this->assertContains('Fiche de l’étape « Quiz : Thème de test » du parcours « Parcours découverte (test) »', static::getContainer()->get(Mediatheque::class)->utilisations($this->em()->find(Media::class, $this->medias[0])));

        // Image de l'étape (#650) : celle du musée, avant celle du jeu
        $this->etape()->setImage($image);
        $this->em()->flush();
        $this->assertSame('http://localhost'.$image, $this->fiche()['image']['adresse']);
    }

    /** Nouvelle version du jeu : ses textes changent, ceux du musée jamais. */
    public function testImportNeToucheJamaisAuxTextesDuMusee(): void
    {
        $this->livrer(self::LIVREE);
        $this->regler($musee = ['texte' => 'Le texte du musée.']);
        $dossier = static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/'.$this->jeu()->getId();
        $manifeste = json_decode((string) file_get_contents($dossier.'/navinum.json'), true);
        unset($manifeste['gamification'], $manifeste['logo']);
        $manifeste['configSchema']['x-navinum']['fiche'] = ['texte' => 'Nouveau texte du jeu.', 'duree' => '20 min', 'image' => ['fichier' => 'logo.jpg']];
        $importer = static::getContainer()->get(ManifestImporter::class);
        $importer->import((string) json_encode($manifeste));
        $this->em()->clear();
        $this->assertSame($musee, $this->etape()->getFiche());
        $fiche = $this->fiche();
        $this->assertSame(['Le texte du musée.', '20 min', []], [$fiche['texte'], $fiche['duree'], $fiche['etapes']]);
        $this->regler(null);
        $this->assertSame('Nouveau texte du jeu.', $this->fiche()['texte']);

        // Fichiers contrôlés, simulation comprise
        foreach (['absente.webp' => 'introuvable', 'navinum.json' => 'n\'est pas une image'] as $fichier => $message) {
            $manifeste['configSchema']['x-navinum']['fiche'] = ['etapes' => [['titre' => 'x', 'texte' => 'x', 'image' => ['fichier' => $fichier]]]];
            foreach ([true, false] as $simulation) {
                try {
                    $importer->import((string) json_encode($manifeste), null, $simulation);
                    $this->fail("image acceptée : $fichier");
                } catch (\InvalidArgumentException $e) {
                    $this->assertStringContainsString('x-navinum.fiche.etapes[0].image', $e->getMessage());
                    $this->assertStringContainsString($message, $e->getMessage());
                }
            }
        }
    }

    public function testVersionSelonLaConfiguration(): void
    {
        $noms = array_column($this->etape->getEffectiveConfig()['themes'], 'libelle');
        $this->assertSame(['Thème de test'], $noms);
        $this->livrer(['texte' => 'Commun.', 'duree' => '10 min', 'champ' => 'themes.libelle', 'versions' => ['Thème de test' => ['texte' => 'Pour ce thème.'], 'Autre' => ['texte' => 'Autre.']]]);
        $this->assertSame(['Pour ce thème.', '10 min'], [$this->fiche()['texte'], $this->fiche()['duree']], 'le reste vient de la fiche commune');

        // Deux contenus dans la même étape : la fiche commune
        $config = $this->etape()->getConfig();
        $config['themes'][] = ['id' => 'autre', 'libelle' => 'Autre'] + $config['themes'][0];
        $this->etape()->setConfig($config);
        $this->em()->flush();
        $this->assertSame('Commun.', $this->fiche()['texte']);
    }

    /** #706 : une étape par niveau, fermée tant que la mémoire du joueur ne dit pas le niveau d'avant fini ; phrases au lancement du jeu. */
    public function testNiveauxDeDifficulte(): void
    {
        $livrer = function (array $proposes): void {
            $bloc = ['texte' => 'x'];
            $this->livrer([
                'etapes' => [['titre' => 'Court', 'niveau' => 'facile'] + $bloc, ['titre' => 'Long', 'niveau' => 'complet', 'apres' => 'facile'] + $bloc],
                'arrivee' => ['titre' => 'Fin', 'niveau' => 'complet'] + $bloc,
                'champ' => 'themes.libelle', 'versions' => ['Thème de test' => ['niveaux' => ['facile' => ['texte' => 'Du jeu.', 'image' => ['fichier' => 'logo.jpg']], 'complet' => ['texte' => 'Tout.']]]],
            ]);
            $schema = json_decode((string) $this->jeu()->getVariable(), true);
            $schema['x-navinum']['difficultes'] = ['niveaux' => [['id' => 'facile', 'nom' => 'Facile'], ['id' => 'complet', 'nom' => 'Complet']]];
            $this->jeu()->setVariable(json_encode($schema));
            $this->etape()->setConfig(['niveauxProposes' => $proposes] + $this->etape()->getConfig());
            $this->em()->flush();
        };
        $livrer(['facile', 'complet']);
        $cle = $this->jeu()->getId().'/Thème de test/facile';
        $fiche = $this->fiche();
        $this->assertArrayNotHasKey('verrou', $fiche['etapes'][0]);
        $this->assertSame(['cle' => $cle, 'texte' => 'S\'ouvre quand le niveau 1 est fini'], $fiche['etapes'][1]['verrou']);
        $page = $this->client->request('GET', self::PAGE);
        $this->assertSame([$cle], $page->filter('.portail-fiche-chemin .portail-fiche-verrou')->extract(['data-verrou']));

        // Phrase du musée, sinon du jeu : données au jeu par son lancement
        $this->regler(['niveaux' => ['facile' => ['texte' => 'Du musée.']]]);
        $this->client->request('POST', '/api/portail/etapes/'.$this->etape->getId().'/lancer');
        parse_str((string) parse_url(json_decode((string) $this->client->getResponse()->getContent(), true)['url'], \PHP_URL_QUERY), $adresse);
        $this->client->request('GET', '/api/launch/'.$adresse['nv']);
        $niveaux = json_decode((string) $this->client->getResponse()->getContent(), true)['niveaux'];
        $this->assertSame(['Du musée.', 'Tout.', null], [$niveaux['facile']['texte'], $niveaux['complet']['texte'], $niveaux['complet']['image']]);
        $this->assertStringEndsWith('/logo.jpg', $niveaux['facile']['image']['adresse']);

        // Le joueur a fini le premier niveau : la progression donne la clé du verrou
        $this->client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Lia']);
        $entetes = ['HTTP_AUTHORIZATION' => 'Bearer '.json_decode((string) $this->client->getResponse()->getContent(), true)['token']];
        $finis = function () use ($entetes): array {
            $this->client->request('GET', '/api/visiteur/moi/progression', server: $entetes);

            return json_decode((string) $this->client->getResponse()->getContent(), true)['niveauxFinis'];
        };
        $this->assertSame([], $finis());
        $this->client->jsonRequest('PUT', '/api/visiteur/moi/memoire/'.$this->jeu()->getId(), ['etat' => ['niveauxFinis' => ['Thème de test' => ['facile']]]], $entetes);
        $this->assertResponseIsSuccessful();
        $this->assertSame([$cle], $finis());

        // Niveaux que le musée ne propose pas : ni leur étape, ni un verrou que rien n'ouvrirait
        $livrer(['facile']);
        $this->assertSame([['Court'], null], [array_column($this->fiche()['etapes'], 'titre'), $this->fiche()['arrivee']]);
        $livrer(['complet']);
        $fiche = $this->fiche();
        $this->assertSame(['Long'], array_column($fiche['etapes'], 'titre'));
        $this->assertArrayNotHasKey('verrou', $fiche['etapes'][0]);

        // Réglage de l'admin
        $livrer(['facile', 'complet']);
        $this->login($this->client);
        $adresse = '/admin/parcours/'.$this->etape->getParcours()->getId().'/interactifs/'.$this->etape->getId().'/fiche';
        $page = $this->client->request('GET', $adresse);
        $this->assertSame('Du musée.', $page->filter('#fiche_niveaux_facile_texte')->text());
        $this->assertStringContainsString('Texte du jeu : « Tout. »', $page->filter('#fiche-form')->text());
        $this->client->submit($page->selectButton('Enregistrer')->form(), ['fiche[niveaux][facile][texte]' => '', 'fiche[niveaux][complet][texte]' => '<b>x</b>']);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame(['#fiche_niveaux_complet_texte'], $this->client->getCrawler()->filter('.alert-danger li a')->extract(['href']));
        $this->client->submit($this->client->request('GET', $adresse)->selectButton('Enregistrer')->form(), ['fiche[niveaux][facile][texte]' => '', 'fiche[niveaux][complet][texte]' => 'Partout.']);
        $this->assertResponseRedirects($adresse);
        $this->em()->clear();
        $this->assertSame(['niveaux' => ['complet' => ['texte' => 'Partout.']]], $this->etape()->getFiche());
    }

    /** #760 : troisième niveau optionnel, nom et durée d'un niveau propres au contenu de l'étape, au lancement du jeu et dans l'admin. */
    public function testNiveauOptionnelEtNomDuContenu(): void
    {
        $this->livrer(['etapes' => [], 'champ' => 'themes.libelle', 'versions' => ['Thème de test' => ['niveaux' => ['facile' => ['nom' => 'Le port', 'duree' => '15 min'], 'suite' => ['nom' => 'La mer']]]]]);
        $schema = json_decode((string) $this->jeu()->getVariable(), true);
        $schema['x-navinum']['difficultes'] = ['niveaux' => [['id' => 'facile', 'nom' => 'Facile', 'duree' => '1 h'], ['id' => 'complet', 'nom' => 'Complet'], ['id' => 'suite', 'nom' => 'Suite', 'optionnel' => true]]];
        $this->jeu()->setVariable(json_encode($schema));
        $this->em()->flush();

        $this->client->request('POST', '/api/portail/etapes/'.$this->etape->getId().'/lancer');
        parse_str((string) parse_url(json_decode((string) $this->client->getResponse()->getContent(), true)['url'], \PHP_URL_QUERY), $adresse);
        $this->client->request('GET', '/api/launch/'.$adresse['nv']);
        $niveaux = json_decode((string) $this->client->getResponse()->getContent(), true)['niveaux'];
        $this->assertSame(['texte' => null, 'image' => null, 'nom' => 'Le port', 'duree' => '15 min'], $niveaux['facile']);
        $this->assertArrayNotHasKey('complet', $niveaux);

        $this->login($this->client);
        $base = '/admin/parcours/'.$this->etape->getParcours()->getId().'/interactifs/'.$this->etape->getId();
        $champs = fn (): array => $this->client->request('GET', $base.'/fiche')->filter('textarea[id^=fiche_niveaux_]')->extract(['id']);
        $this->assertSame(['fiche_niveaux_facile_texte', 'fiche_niveaux_complet_texte'], $champs(), 'niveau non proposé : rien à en dire');
        $this->assertStringContainsString('Phrase du niveau « Le port »', $this->client->getCrawler()->filter('#fiche-form')->text());
        $this->client->request('GET', $base.'/config');
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString('Le port', $page);
        $this->assertStringContainsString('La mer', $page, 'à cocher par le musée');

        $this->etape()->setConfig(['niveauxProposes' => ['facile', 'complet', 'suite']] + $this->etape()->getConfig());
        $this->em()->flush();
        $this->assertContains('fiche_niveaux_suite_texte', $champs());
        // Phrase du musée gardée quand le niveau est décoché, puis la fiche enregistrée
        $this->etape()->setFiche(['niveaux' => ['suite' => ['texte' => 'Au large.']]])->setConfig(['niveauxProposes' => ['facile', 'complet']] + $this->etape()->getConfig());
        $this->em()->flush();
        $this->client->submit($this->client->request('GET', $base.'/fiche')->filter('#fiche-form')->form());
        $this->assertResponseRedirects();
        $this->assertSame(['niveaux' => ['suite' => ['texte' => 'Au large.']]], $this->etape()->getFiche());
        // Fiche de l'interactif : les noms déclarés, et ce qui est optionnel
        $this->assertStringContainsString('Seulement dans les étapes qui le proposent', $this->client->request('GET', '/admin/interactifs/'.$this->jeu()->getId().'/edit')->filter('#niveaux-difficulte')->text());
    }

    public function testPageDuPortail(): void
    {
        $this->livrer(['etapes' => [['titre' => 'Un & deux', 'texte' => 'a < b', 'image' => ['fichier' => 'logo.jpg']]] + self::LIVREE['etapes']] + self::LIVREE);
        $page = $this->client->request('GET', self::PAGE);
        $this->assertResponseIsSuccessful();
        $this->assertSame('10 min', $page->filter('.portail-presentation-infos > :first-child')->text());
        $this->assertSame('Le texte du jeu.', $page->filter('.portail-presentation-synopsis')->text());
        $chemin = $page->filter('.portail-fiche-chemin:not([hidden]) > .portail-fiche-pas');
        $this->assertSame(['Un & deux', 'Deux', 'Bravo'], $chemin->each(static fn ($pas) => $pas->filter('h3')->text()));
        $this->assertStringContainsString('portail-fiche-pas--droite', (string) $chemin->eq(0)->attr('class'));
        $this->assertStringNotContainsString('portail-fiche-pas--droite', (string) $chemin->eq(1)->attr('class'));
        $this->assertSame('lazy', $chemin->eq(0)->filter('img')->attr('loading'));

        // Page de l'exposition : le chemin attend dans un modèle, et n'est pas répété dans les données de la page
        $page = $this->client->request('GET', '/expositions/exposition-de-test');
        $this->assertCount(1, $page->filter('template[data-portail--presentation-target="modele"][data-jeu="'.$this->etape->getId().'"]'));
        $index = json_decode($page->filter('#portail-etapes')->text(), true)[$this->etape->getId()->toRfc4122()];
        $this->assertArrayNotHasKey('chemin', $index);
        $this->assertSame('pour tous', $index['affiche']['sousTitre']);
    }

    public function testReglerDansLAdmin(): void
    {
        $this->livrer(self::LIVREE);
        $this->login($this->client);
        $adresse = '/admin/parcours/'.$this->etape->getParcours()->getId().'/interactifs/'.$this->etape->getId().'/fiche';
        $page = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $this->assertStringContainsString('Texte du jeu : « Le texte du jeu. »', $page->filter('#fiche-form')->text());
        $this->assertSame('', $page->filter('#fiche_texte')->text());
        $this->assertCount(0, $page->filter('#fiche-livree'), 'rien à reprendre');
        $enregistrer = function (array $valeurs) use ($adresse): void {
            $this->client->submit($this->client->request('GET', $adresse)->selectButton('Enregistrer')->form(), $valeurs);
        };

        $image = $this->image('Vue');
        $enregistrer(['fiche[texte]' => ' Le musée. ', 'fiche[etapes][1][image]' => $image, 'fiche[etapes][0][cachee]' => '1']);
        $this->assertResponseRedirects($adresse);
        $this->em()->clear();
        $this->assertEquals(['texte' => 'Le musée.', 'etapes' => [['cachee' => true], ['image' => $image]]], $this->etape()->getFiche());

        // Refusés : rien n'est enregistré, et chaque erreur mène à son champ
        $enregistrer(['fiche[texte]' => 'Un <script>', 'fiche[etapes][2][texte]' => 'Sans titre', 'fiche[arrivee][image]' => 'https://exemple.fr/a.png']);
        $this->assertResponseStatusCodeSame(422);
        $page = $this->client->getCrawler();
        $this->assertSame(['#fiche_texte', '#fiche_etapes_2_titre', '#fiche_arrivee_image'], $page->filter('.alert-danger li a')->extract(['href']));
        $this->assertStringContainsString('Étape 3, Titre : Un titre est attendu', $page->filter('.alert-danger')->text());
        $this->em()->clear();
        $this->assertSame('Le musée.', $this->etape()->getFiche()['texte']);

        // Aperçu de la saisie, sans rien enregistrer ; image refusée et HTML neutralisés
        $page = $this->client->request('POST', $adresse.'/apercu', ['fiche' => ['texte' => 'Essai <b>', 'etapes' => [['titre' => 'Neuf', 'image' => 'https://exemple.fr/a.png']], 'arrivee' => ['image' => 'x']]]);
        $this->assertResponseIsSuccessful();
        $this->assertSame('Essai <b>', $page->filter('.portail-presentation-synopsis')->text());
        $this->assertSame('Neuf', $page->filter('.portail-fiche-pas h3')->first()->text());
        $this->assertStringNotContainsString('exemple.fr', (string) $this->client->getResponse()->getContent());
        $this->assertCount(0, $page->filter('script'));
        $this->client->request('POST', $adresse.'/apercu', ['fiche' => 'x']);
        $this->assertResponseIsSuccessful();
        $this->em()->clear();
        $this->assertSame('Le musée.', $this->etape()->getFiche()['texte']);

        // Revenir à la fiche du jeu
        $this->client->submit($this->client->request('GET', $adresse)->filter('#fiche-livree')->form());
        $this->assertResponseRedirects($adresse);
        $this->em()->clear();
        $this->assertNull($this->etape()->getFiche());
        $this->assertSame('Le texte du jeu.', $this->fiche()['texte']);
        $this->client->request('POST', $adresse, ['livree' => '1', '_token' => 'faux']);
        $this->assertResponseStatusCodeSame(403);
    }
}
