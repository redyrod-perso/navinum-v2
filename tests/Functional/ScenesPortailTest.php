<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/** #597 : scène d'une exposition et d'une étape, contrôlée à l'enregistrement et choisie par le catalogue. */
final class ScenesPortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private EntityManagerInterface $em;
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
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->exposition = $this->em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test']);
        $this->etape = $this->exposition->getParcours()->first()->getParcoursInteractifs()->first();
        $this->avant = [$this->etape->getInteractif()->getLogo(), $this->etape->getInteractif()->getVariable()];
    }

    protected function tearDown(): void
    {
        $interactif = $this->em->find(Interactif::class, $this->etape->getInteractif()->getId());
        $interactif->setLogo($this->avant[0])->setVariable($this->avant[1]);
        $this->em->flush();
        foreach ($this->medias as $media) {
            static::getContainer()->get(Mediatheque::class)->supprimer($this->em->find(Media::class, $media->getId()));
        }
        $this->retirerJeu();
        parent::tearDown();
    }

    private function image(string $type): string
    {
        $fichier = tempnam(sys_get_temp_dir(), 'scene').'.'.$type;
        $image = imagecreatetruecolor(20, 20);
        ('image'.$type)($image, $fichier);
        $this->medias[] = $media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'scene.'.$type, null, null, true), ['titre' => 'Scène '.bin2hex(random_bytes(3))]);

        return $media->getAdresse();
    }

    /** @return array{exposition: array<string, mixed>, etape: array<string, mixed>} scènes rendues par le catalogue */
    private function catalogue(): array
    {
        $this->client->request('GET', '/api/portail/catalogue');
        $this->assertResponseIsSuccessful();
        $corps = json_decode((string) $this->client->getResponse()->getContent(), true);
        $expo = array_values(array_filter($corps['expositions'], static fn ($e) => 'Exposition de test' === $e['libelle']))[0];
        $this->relire(); // les entités sont détachées entre deux requêtes
        $etape = array_values(array_filter($expo['parcours'][0]['etapes'], fn ($e) => $e['id'] === $this->etape->getId()->toRfc4122()))[0];

        return ['exposition' => $expo['scene'], 'etape' => $etape['scene']];
    }

    private function relire(): void
    {
        $this->em->clear();
        $this->exposition = $this->em->find(Exposition::class, $this->exposition->getId());
        $this->etape = $this->em->find(ParcoursInteractif::class, $this->etape->getId());
    }

    /** @return array<string, string> champ → message */
    private function violations(object $entite): array
    {
        $erreurs = [];
        foreach (static::getContainer()->get(ValidatorInterface::class)->validate($entite) as $violation) {
            $erreurs[$violation->getPropertyPath()] = (string) $violation->getMessage();
        }

        return $erreurs;
    }

    public function testOrdreDeChoixDUneExposition(): void
    {
        $sol = $this->image('jpeg');
        $objet = $this->image('png');
        $this->exposition->setLogo($sol)->setScene(null);
        $this->em->flush();
        $this->assertSame([
            'origine' => 'image', 'sol' => ['image' => 'http://localhost'.$sol, 'cadrage' => null],
            'forme' => 'plat', 'couleur' => null, 'objets' => [],
        ], $this->catalogue()['exposition'], 'sans scène : son image posée au sol');

        $this->exposition->setScene([
            'sol' => ['image' => $sol, 'cadrage' => ['x' => 10, 'y' => 0, 'largeur' => 50, 'hauteur' => 62.5]],
            'forme' => 'globe', 'couleur' => '#5CC2B5',
            'objets' => [['image' => $objet], ['image' => $objet, 'taille' => 1.5, 'animation' => 'flotte']],
        ]);
        $this->assertSame([], $this->violations($this->exposition));
        $this->em->flush();
        $this->assertSame([
            'origine' => 'scene',
            'sol' => ['image' => 'http://localhost'.$sol, 'cadrage' => ['x' => 10, 'y' => 0, 'largeur' => 50, 'hauteur' => 62.5]],
            'forme' => 'globe', 'couleur' => '#5cc2b5',
            'objets' => [
                ['image' => 'http://localhost'.$objet, 'taille' => 1, 'animation' => 'aucune'],
                ['image' => 'http://localhost'.$objet, 'taille' => 1.5, 'animation' => 'flotte'],
            ],
        ], $this->catalogue()['exposition'], 'sa scène d\'abord, complétée');

        $this->exposition->setLogo(null)->setScene([]);
        $this->em->flush();
        $this->assertNull($this->exposition->getScene(), 'scène vidée : automatique');
        $this->assertSame(['origine' => 'neutre', 'sol' => null, 'forme' => 'plat', 'couleur' => null, 'objets' => []], $this->catalogue()['exposition']);
    }

    public function testOrdreDeChoixDUneEtape(): void
    {
        $interactif = fn (): Interactif => $this->etape->getInteractif();
        $objet = $this->image('webp');
        $interactif()->setLogo(null);
        $this->em->flush();
        $this->assertSame('neutre', $this->catalogue()['etape']['origine']);

        $interactif()->setLogo($objet);
        $this->em->flush();
        $scene = $this->catalogue()['etape'];
        $this->assertSame(['image', 'http://localhost'.$objet], [$scene['origine'], $scene['sol']['image']]);

        // Scène du manifeste : images du dossier de l'interactif, sur le domaine des interactifs
        $schema = $interactif()->getConfigSchema() ?? ['type' => 'object', 'properties' => []];
        $schema['x-navinum']['scene'] = ['sol' => ['image' => 'images/sol.jpg'], 'objets' => [['image' => 'images/objet.png', 'animation' => 'tourne']]];
        $interactif()->setVariable((string) json_encode($schema));
        $this->em->flush();
        $scene = $this->catalogue()['etape'];
        $this->assertSame('interactif', $scene['origine']);
        $dossier = '#^https?://[^/]+/interactifs/'.$interactif()->getId()->toRfc4122().'/images/';
        $this->assertMatchesRegularExpression($dossier.'sol\.jpg$#', $scene['sol']['image']);
        $this->assertMatchesRegularExpression($dossier.'objet\.png$#', $scene['objets'][0]['image']);

        // Scène du manifeste mal formée : ignorée, le choix suivant s'applique
        $schema['x-navinum']['scene']['objets'][0]['animation'] = 'explose';
        $interactif()->setVariable((string) json_encode($schema));
        $this->em->flush();
        $this->assertSame('image', $this->catalogue()['etape']['origine']);

        $this->etape->setScene(['objets' => [['image' => $objet, 'animation' => 'brille']]]);
        $this->assertSame([], $this->violations($this->etape));
        $this->em->flush();
        $scene = $this->catalogue()['etape'];
        $this->assertSame(['scene', 'brille'], [$scene['origine'], $scene['objets'][0]['animation']]);
    }

    public function testSceneRefuseeChampParChamp(): void
    {
        $jpeg = $this->image('jpeg');
        $scene = [
            'sol' => ['image' => '/medias/2026/01/absente.jpg'],
            'forme' => 'cube',
            'script' => 'x',
            'objets' => [['image' => $jpeg], ['image' => '/medias/absente.png', 'animation' => 'explose']],
        ];
        $attendus = ['scene.forme', 'scene.objets[0].image', 'scene.objets[1].animation', 'scene.objets[1].image', 'scene.script', 'scene.sol.image'];
        foreach ([$this->exposition, $this->etape] as $entite) {
            $avant = $entite->getScene();
            $erreurs = $this->violations($entite->setScene($scene));
            ksort($erreurs);
            $this->assertSame($attendus, array_keys($erreurs));
            $this->assertStringContainsString('introuvable dans la médiathèque', $erreurs['scene.sol.image']);
            $this->assertStringContainsString('PNG ou WebP', $erreurs['scene.objets[0].image'], 'une photo n\'est pas détourée');
            $entite->setScene($avant);
        }
    }
}
