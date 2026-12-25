<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\Organisateur;
use App\Entity\ParcoursInteractif;
use App\Entity\User;
use App\Portail\SaisieDeScene;
use App\Portail\Scenes;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/** #604 : onglet « Scène » de l'admin, sur la fiche d'une exposition et sur la page d'une étape. */
final class AdminSceneTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private Exposition $exposition;
    private ParcoursInteractif $etape;
    /** @var list<Media> */
    private array $medias = [];
    /** @var array{?string, ?string} logo et schéma de l'interactif, partagé entre les tests */
    private array $avant;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
        $this->exposition = $this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test']);
        $this->etape = $this->exposition->getParcours()->first()->getParcoursInteractifs()->first();
        $this->avant = [$this->etape->getInteractif()->getLogo(), $this->etape->getInteractif()->getVariable()];
        $this->login($this->client);
    }

    protected function tearDown(): void
    {
        $this->em()->clear();
        $this->em()->find(Interactif::class, $this->etape->getInteractif()->getId())->setLogo($this->avant[0])->setVariable($this->avant[1]);
        $this->em()->flush();
        foreach ($this->medias as $media) {
            static::getContainer()->get(Mediatheque::class)->supprimer($this->em()->find(Media::class, $media->getId()));
        }
        $this->retirerJeu();
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function image(string $type, int $largeur = 20, int $hauteur = 20, bool $detouree = false): string
    {
        $fichier = tempnam(sys_get_temp_dir(), 'scene').'.'.$type;
        $image = imagecreatetruecolor($largeur, $hauteur);
        if ($detouree) {
            imagealphablending($image, false);
            imagesavealpha($image, true);
            imagefilledrectangle($image, 0, 0, intdiv($largeur, 2), $hauteur, (int) imagecolorallocatealpha($image, 0, 0, 0, 127));
        }
        ('image'.$type)($image, $fichier);
        $this->medias[] = $media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'scene.'.$type, null, null, true), ['titre' => 'Scène '.bin2hex(random_bytes(3))]);

        return $media->getAdresse();
    }

    private function adresse(string $cible): string
    {
        return 'exposition' === $cible ? '/admin/expositions/'.$this->exposition->getId().'/scene'
            : '/admin/parcours/'.$this->etape->getParcours()->getId().'/interactifs/'.$this->etape->getId().'/scene';
    }

    private function scene(string $cible = 'exposition'): ?array
    {
        $this->em()->clear();

        return 'exposition' === $cible ? $this->em()->find(Exposition::class, $this->exposition->getId())->getScene()
            : $this->em()->find(ParcoursInteractif::class, $this->etape->getId())->getScene();
    }

    /** Envoie le formulaire tel que la page le donne, avec ces valeurs à la place des siennes. */
    private function envoyer(array $valeurs, string $cible = 'exposition'): Crawler
    {
        $formulaire = $this->client->request('GET', $this->adresse($cible))->filter('#scene-form')->form();
        $this->assertResponseIsSuccessful();
        $envoi = $formulaire->getPhpValues();
        $sol = ($valeurs['sol'] ?? []) + ($envoi['scene']['sol'] ?? []);
        $envoi['scene'] = ['sol' => $sol] + $valeurs + $envoi['scene'];

        return $this->client->request('POST', $this->adresse($cible), $envoi);
    }

    private function message(): string
    {
        return trim(preg_replace('/\s+/', ' ', $this->client->followRedirect()->filter('main > .alert')->text()));
    }

    /** Rien de composé : « Automatique », et le formulaire déjà rempli avec l'image actuelle posée au sol. */
    public function testAutomatiqueParDefautPuisComposeeDepuisLImageActuelle(): void
    {
        $logo = $this->image('jpeg', 40, 30);
        $this->exposition->setLogo($logo);
        $this->em()->flush();

        $page = $this->client->request('GET', $this->adresse('exposition'));
        $this->assertResponseIsSuccessful();
        $this->assertSame('automatique', $page->filter('[name="scene[mode]"][checked]')->attr('value'));
        $this->assertSame($logo, $page->filter('[name="scene[sol][image]"]')->attr('value'));
        $this->assertCount(0, $page->filter('[data-objets] [data-objet]'));
        $this->assertCount(0, $page->filter('#scene-retour'), 'rien à annuler');
        $this->assertCount(1, $page->filter('.nav-tabs a[href$="/edit"]'), 'onglet Fiche');

        $this->envoyer([]);
        $this->assertResponseRedirects($this->adresse('exposition'), message: 'enregistrer sans rien changer');
        $this->assertNull($this->scene());

        // Une scène sans objet, avec un sol (décision du 24/12)
        $this->envoyer(['mode' => 'composee']);
        $this->assertSame('Scène enregistrée.', $this->message());
        $this->assertSame(['image' => $logo], $this->scene()['sol'], 'pas de cadrage : celui du portail, comme en automatique');
        $this->assertSame([], $this->scene()['objets']);
        $catalogue = static::getContainer()->get(Scenes::class)->pourExposition($this->em()->find(Exposition::class, $this->exposition->getId()));
        $this->assertSame(['scene', []], [$catalogue['origine'], $catalogue['objets']]);
    }

    public function testSceneComposeeEnregistreeEtRelue(): void
    {
        [$sol, $a, $b] = [$this->image('jpeg', 40, 20), $this->image('png', detouree: true), $this->image('webp', detouree: true)];
        $this->envoyer([
            'mode' => 'composee',
            'sol' => ['image' => $sol, 'zoom' => '2', 'x' => '0', 'y' => '100'],
            'forme' => 'globe',
            'couleur' => ' #E9a05a ',
            'objets' => [['image' => $a, 'taille' => '1.15', 'animation' => 'flotte'], ['image' => $b, 'taille' => '0.25', 'animation' => 'aucune']],
        ]);
        $this->assertSame('Scène enregistrée.', $this->message());
        $this->assertEquals([
            // Moitié de ce que le portail montre d'une image de 40 × 20, à ses proportions (1,59 pour 1)
            'sol' => ['image' => $sol, 'cadrage' => ['x' => 0, 'y' => 50, 'largeur' => 39.76, 'hauteur' => 50]],
            'forme' => 'globe',
            'couleur' => '#E9a05a',
            'objets' => [['image' => $a, 'taille' => 1.15, 'animation' => 'flotte'], ['image' => $b, 'taille' => 0.25, 'animation' => 'aucune']],
        ], $this->scene());

        $page = $this->client->request('GET', $this->adresse('exposition'));
        $valeurs = $page->filter('#scene-form')->form()->getPhpValues()['scene'];
        $this->assertSame(['composee', 'globe', '2', '0', '100'], [$valeurs['mode'], $valeurs['forme'], $valeurs['sol']['zoom'], $valeurs['sol']['x'], $valeurs['sol']['y']]);
        $this->assertSame([$a, $b], array_column($valeurs['objets'], 'image'));
        $this->assertCount(0, $page->filter('[data-objets] [data-avec-fond]'));

        // Ordre et retrait : le rang des champs fait l'ordre de la scène
        $this->envoyer(['objets' => [['image' => $b, 'taille' => '1', 'animation' => 'brille']]]);
        $this->assertSame([$b], array_column($this->scene()['objets'], 'image'));
    }

    /** Un cadrage écrit à la main, plus fin que les curseurs, ne bouge pas tant qu'on n'y touche pas. */
    public function testCadrageGardeSiLesCurseursNeBougentPas(): void
    {
        $sol = $this->image('jpeg', 40, 30);
        $cadrage = ['x' => 9.5, 'y' => 52, 'largeur' => 81, 'hauteur' => 45];
        $this->exposition->setScene(['sol' => ['image' => $sol, 'cadrage' => $cadrage]]);
        $this->em()->flush();

        $this->envoyer(['couleur' => '#112233']);
        $this->assertSame('#112233', $this->scene()['couleur']);
        $this->assertEquals($cadrage, $this->scene()['sol']['cadrage']);

        $this->envoyer(['sol' => ['x' => '0']]);
        $this->assertEquals(0, $this->scene()['sol']['cadrage']['x']);
        $this->assertNotEquals($cadrage['largeur'], $this->scene()['sol']['cadrage']['largeur']);

        // Une autre image, curseurs au repos : plus de cadrage
        $this->envoyer(['sol' => ['image' => $this->image('jpeg'), 'zoom' => '1', 'x' => '50', 'y' => '50']]);
        $this->assertArrayNotHasKey('cadrage', $this->scene()['sol']);
    }

    /** L'aperçu calcule le cadrage dans le navigateur : mêmes cas que tests/Portail/scene-admin.test.mjs. */
    public function testCadrageCommunAvecLApercu(): void
    {
        $saisie = static::getContainer()->get(SaisieDeScene::class);
        foreach (json_decode((string) file_get_contents(\dirname(__DIR__).'/Portail/cadrages.json'), true, flags: \JSON_THROW_ON_ERROR) as $cas) {
            $scene = $saisie->scene(['sol' => ['image' => $this->image('jpeg', ...$cas['image'])] + $cas['curseurs']]);
            $this->assertEquals($cas['cadrage'], $scene['sol']['cadrage'] ?? null, json_encode($cas));
        }
    }

    /** Ce que la page donne à l'aperçu : la scène automatique, le sol enregistré et le texte posé à côté de la scène. */
    public function testDonneesDeLApercu(): void
    {
        [$logo, $sol] = [$this->image('jpeg', 40, 30), $this->image('jpeg', 40, 30)];
        $this->exposition->setLogo($logo);
        $this->em()->flush();
        $apercu = fn (string $cible = 'exposition'): Crawler => $this->client->request('GET', $this->adresse($cible))->filter('[data-scene-apercu]');

        $bloc = $apercu();
        $this->assertSame(['exposition', 'null'], [$bloc->attr('data-genre'), $bloc->attr('data-sol')]);
        $this->assertStringEndsWith($logo, json_decode($bloc->attr('data-automatique'), true)['sol']['image']);
        $this->assertCount(2, $bloc->filter('canvas[role="img"][aria-label]'), 'ordinateur et téléphone');
        $this->assertStringContainsString('Exposition de test', $bloc->filter('[data-texte]')->text());

        $cadrage = ['x' => 9.5, 'y' => 52, 'largeur' => 81, 'hauteur' => 45];
        $this->em()->find(Exposition::class, $this->exposition->getId())->setScene(['sol' => ['image' => $sol, 'cadrage' => $cadrage]]);
        $this->em()->flush();
        $enregistre = json_decode($apercu()->attr('data-sol'), true);
        $this->assertEquals([$sol, $cadrage], [$enregistre['image'], $enregistre['cadrage']]);
        $valeurs = $this->client->getCrawler()->filter('#scene-form')->form()->getPhpValues()['scene']['sol'];
        foreach (['zoom', 'x', 'y'] as $curseur) {
            $this->assertEquals($valeurs[$curseur], $enregistre[$curseur], 'curseurs du formulaire : pas touchés');
        }

        $this->assertSame('jeu', $apercu('etape')->attr('data-genre'));
    }

    /** Toutes les positions des curseurs donnent un cadrage accepté, et la page les relit telles quelles. */
    public function testCurseursToujoursDansLImage(): void
    {
        $saisie = static::getContainer()->get(SaisieDeScene::class);
        foreach ([[37, 23], [23, 37], [30, 30], [470, 7]] as [$largeur, $hauteur]) {
            $image = $this->image('jpeg', $largeur, $hauteur);
            for ($zoom = 1.0; $zoom <= SaisieDeScene::ZOOM_MAX; $zoom += 0.35) {
                foreach ([0, 35, 50, 100] as $x) {
                    foreach ([0, 65, 100] as $y) {
                        $curseurs = ['image' => $image, 'zoom' => (string) round($zoom, 2), 'x' => (string) $x, 'y' => (string) $y];
                        $scene = $saisie->scene(['sol' => $curseurs]);
                        $this->assertSame([], Scenes::erreursDeFormat($scene), json_encode([$largeur, $hauteur, $scene]));
                        if (470 === $largeur || !isset($scene['sol']['cadrage'])) {
                            continue; // panorama extrême : au moins 1 % de l'image, le zoom ne se relit pas
                        }
                        $relu = $saisie->valeurs($this->exposition->setScene($scene))['sol'];
                        $this->assertEqualsWithDelta($zoom, $relu['zoom'], 0.051);
                        $this->assertSame($scene['sol']['cadrage']['largeur'] >= 100 ? 50 : $x, $relu['x']);
                        $this->assertSame($scene['sol']['cadrage']['hauteur'] >= 100 ? 50 : $y, $relu['y']);
                    }
                }
            }
        }
        $this->em()->refresh($this->exposition);
    }

    public function testErreursParChamp(): void
    {
        [$jpeg, $png] = [$this->image('jpeg'), $this->image('png', detouree: true)];
        $page = $this->envoyer([
            'mode' => 'composee',
            'sol' => ['image' => 'https://exemple.org/sol.jpg'],
            'couleur' => '#e9a',
            'objets' => [['image' => $png, 'taille' => '1', 'animation' => 'aucune'], ['image' => $jpeg, 'taille' => '9', 'animation' => 'aucune'], ['image' => '', 'taille' => '1', 'animation' => 'aucune']],
        ]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertNull($this->scene(), 'rien n\'est enregistré');
        foreach ([
            'scene_sol_image' => 'L\'image doit venir de la médiathèque.',
            'scene_couleur' => 'Couleur attendue au format #rrggbb.',
            'scene_objets_1_image' => 'Un objet est une image détourée, au format PNG ou WebP.',
            'scene_objets_1_taille' => 'Taille attendue entre 0,25 et 2 (1 : taille normale).',
            'scene_objets_2_image' => 'Une image est attendue.',
        ] as $id => $message) {
            $this->assertSame($message, trim($page->filter('#'.$id.'_erreur')->text()), $id);
            $this->assertCount(1, $page->filter('[role="alert"] a[href="#'.$id.'"]'), "$id : lien dans le résumé");
            $this->assertCount(1, $page->filter('#'.$id), "$id : le lien mène au champ");
        }
        $this->assertStringContainsString('5 erreurs', $page->filter('.nav-tabs .badge')->text());
        $this->assertStringContainsString('Objet 2, Image détourée', $page->filter('[role="alert"]')->text());
        $this->assertSame('#e9a', $page->filter('#scene_couleur')->attr('value'), 'la saisie est gardée');
        $this->assertSame('true', $page->filter('#scene_objets_2_image')->attr('aria-invalid'));

        // Ni sol ni objet, puis trop d'objets
        $page = $this->envoyer(['mode' => 'composee', 'sol' => ['image' => ''], 'objets' => []]);
        $this->assertSame('Une scène a une image au sol ou au moins un objet.', trim($page->filter('#scene_objets_erreur')->text()));
        $page = $this->envoyer(['mode' => 'composee', 'objets' => array_fill(0, 6, ['image' => $png, 'taille' => '1', 'animation' => 'aucune'])]);
        $this->assertSame('Une scène a de 0 à 5 objets.', trim($page->filter('#scene_objets_erreur')->text()));
        // Valeurs hors des listes
        $this->envoyer(['mode' => 'composee', 'forme' => 'cube', 'objets' => [['image' => $png, 'taille' => 'grand', 'animation' => 'explose']]]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertNull($this->scene());
    }

    /** Un objet sans fond transparent est enregistré, avec un avertissement ; sa miniature suffit à le voir. */
    public function testAvertissementSansFondTransparent(): void
    {
        $objet = static fn (string $image): array => ['image' => $image, 'taille' => '1', 'animation' => 'aucune'];
        [$plein, $grand, $detoure] = [$this->image('png'), $this->image('webp', 600, 50), $this->image('png', 600, 50, true)];
        $this->envoyer(['mode' => 'composee', 'objets' => [$objet($detoure), $objet($plein)]]);
        $this->assertSame('Scène enregistrée, avec une remarque : l\'image de l\'objet 2 n\'a pas de fond transparent.', $this->message());
        $page = $this->client->request('GET', $this->adresse('exposition'));
        $this->assertSame([0, 1], $page->filter('[data-objets] [data-objet]')->each(static fn (Crawler $o): int => $o->filter('[data-avec-fond]')->count()));

        $this->envoyer(['objets' => [$objet($grand), $objet($plein)]]);
        $this->assertStringContainsString('les images des objets 1, 2 n\'ont pas de fond transparent.', $this->message());
    }

    /** PNG à palette avec une couleur transparente : détouré lui aussi. */
    public function testPaletteTransparente(): void
    {
        $fichier = tempnam(sys_get_temp_dir(), 'scene').'.png';
        $image = imagecreate(20, 20);
        imagecolortransparent($image, (int) imagecolorallocate($image, 255, 255, 255));
        imagefilledrectangle($image, 5, 5, 10, 10, (int) imagecolorallocate($image, 200, 0, 0));
        imagepng($image, $fichier);
        $mediatheque = static::getContainer()->get(Mediatheque::class);
        $this->medias[] = $media = $mediatheque->enregistrer(new UploadedFile($fichier, 'palette.png', null, null, true), ['titre' => 'Palette']);
        $this->assertTrue($mediatheque->aUnFondTransparent($media));
    }

    public function testRetourALAutomatique(): void
    {
        $scene = ['objets' => [['image' => $this->image('png', detouree: true)]]];
        $this->exposition->setScene($scene);
        $this->em()->flush();

        // Sans jeton valide : refusé, rien ne change
        $this->client->request('POST', $this->adresse('exposition'), ['automatique' => '1', '_token' => 'faux']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertEquals($scene, $this->scene());

        // Bouton « Revenir à la scène automatique »
        $page = $this->client->request('GET', $this->adresse('exposition'));
        $this->client->submit($page->filter('#scene-retour button[name="automatique"]')->form());
        $this->assertSame('Scène composée supprimée : l\'exposition a retrouvé sa scène automatique.', $this->message());
        $this->assertNull($this->scene());

        // Ou le choix « Automatique », puis « Enregistrer » : ce qui restait dans la partie composée ne compte pas
        $this->exposition = $this->em()->find(Exposition::class, $this->exposition->getId())->setScene($scene);
        $this->em()->flush();
        $this->envoyer(['mode' => 'automatique', 'couleur' => 'n\'importe quoi']);
        $this->assertResponseRedirects();
        $this->assertNull($this->scene());
    }

    /** Une étape dit d'où vient sa scène : la sienne, son image (#650), celle du jeu, ou l'image du jeu. */
    public function testOrigineDeLaSceneDUneEtape(): void
    {
        $montree = function (): string {
            $page = $this->client->request('GET', $this->adresse('etape'));
            $this->assertResponseIsSuccessful();
            $ligne = $page->filter('.list-group-item')->reduce(static fn (Crawler $l): bool => $l->filter('.badge')->count() > 0);
            $this->assertCount(1, $ligne);

            return $ligne->filter('.fw-semibold')->text();
        };
        $interactif = fn (): Interactif => $this->em()->find(Interactif::class, $this->etape->getInteractif()->getId());
        $schema = json_decode((string) $this->avant[1], true) ?? ['type' => 'object'];

        $interactif()->setLogo(null)->setVariable(null);
        $this->em()->flush();
        $this->assertSame('L\'image du jeu', $montree());
        $this->assertStringContainsString('boussole', (string) $this->client->getResponse()->getContent());

        $logo = $this->image('jpeg');
        $interactif()->setLogo($logo);
        $this->em()->flush();
        $this->assertSame('L\'image du jeu', $montree());

        // Scène livrée par le jeu
        $schema['x-navinum']['scene'] = ['objets' => [['image' => 'scene/objet.webp']]];
        $interactif()->setVariable((string) json_encode($schema));
        $this->em()->flush();
        $this->assertSame('La scène du jeu', $montree());

        // Image de l'étape (#650) : elle passe avant la scène du jeu, et une scène composée part d'elle
        $propre = $this->image('jpeg');
        $etape = fn (): ParcoursInteractif => $this->em()->find(ParcoursInteractif::class, $this->etape->getId());
        $etape()->setImage($propre);
        $this->em()->flush();
        $this->assertSame('L\'image de l\'étape', $montree());
        $this->envoyer(['mode' => 'composee'], 'etape');
        $this->assertSame($propre, $this->scene('etape')['sol']['image'], 'part de l\'image de l\'étape');
        $etape()->setImage(null)->setScene(null);
        $this->em()->flush();

        $this->envoyer(['mode' => 'composee'], 'etape');
        $this->assertSame('Scène enregistrée.', $this->message());
        $this->assertSame($logo, $this->scene('etape')['sol']['image'], 'part de l\'image du jeu');
        $this->assertNull($this->scene(), 'l\'exposition ne change pas');
        $this->assertSame('La scène de l\'étape', $montree());
    }

    /** Un organisateur compose la scène de ses expositions et de leurs étapes, jamais celle d'un autre. */
    public function testDroitsDUnOrganisateur(): void
    {
        [$sien, $autre] = array_map(function (string $nom): Organisateur {
            $organisateur = (new Organisateur())->setLibelle($nom.' '.bin2hex(random_bytes(3)));
            $this->em()->persist($organisateur);

            return $organisateur;
        }, ['Scène sien', 'Scène autre']);
        $this->exposition->setOrganisateurEditeur($sien);
        $this->em()->flush();
        $envoi = ['mode' => 'composee', 'sol' => ['image' => $this->image('jpeg')]];

        $this->login($this->client, User::ROLE_ORGANISATEUR, $sien);
        foreach (['exposition', 'etape'] as $cible) {
            $this->envoyer($envoi, $cible);
            $this->assertResponseRedirects($this->adresse($cible));
            $this->assertNotNull($avant[$cible] = $this->scene($cible));
        }

        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->em()->find(Organisateur::class, $autre->getId()));
        foreach (['exposition', 'etape'] as $cible) {
            foreach ([['GET', []], ['POST', ['scene' => ['mode' => 'automatique']]], ['POST', ['automatique' => '1']]] as [$methode, $corps]) {
                $this->client->request($methode, $this->adresse($cible), $corps);
                $this->assertResponseStatusCodeSame(403, "$methode $cible");
            }
            $this->assertEquals($avant[$cible], $this->scene($cible));
        }
    }
}
