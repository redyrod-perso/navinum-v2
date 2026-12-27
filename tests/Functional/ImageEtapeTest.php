<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\ParcoursInteractif;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/** #650 : image propre à une étape, montrée par le portail à la place de celle du jeu, et réglée dans l'admin. */
final class ImageEtapeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const PAGE = '/expositions/exposition-de-test/parcours-decouverte-test/quiz-theme-de-test';

    private KernelBrowser $client;
    private ParcoursInteractif $etape;
    /** @var list<string> identifiants des images créées */
    private array $medias = [];
    /** @var array<string, ?string> images et schéma de l'interactif, partagé entre les tests */
    private array $avant;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
        $this->etape = $this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test'])->getParcours()->first()->getParcoursInteractifs()->first();
        $jeu = $this->etape->getInteractif();
        $this->avant = ['Logo' => $jeu->getLogo(), 'Image1' => $jeu->getImage1(), 'Image2' => $jeu->getImage2(), 'Image3' => $jeu->getImage3(), 'Variable' => $jeu->getVariable()];
    }

    protected function tearDown(): void
    {
        $this->em()->clear();
        $this->regler(null, $this->avant);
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

    private function image(?string $texteAlternatif = null, int $cote = 20): Media
    {
        $fichier = tempnam(sys_get_temp_dir(), 'etape').'.png';
        imagepng(imagecreatetruecolor($cote, $cote), $fichier);
        $media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'etape.png', null, null, true), ['titre' => 'Étape', 'texteAlternatif' => $texteAlternatif]);
        $this->medias[] = $media->getId()->toRfc4122();

        return $media;
    }

    /** @param array<string, ?string> $jeu champs de l'interactif à changer (nom du setter) */
    private function regler(?string $image, array $jeu = []): void
    {
        $this->em()->clear();
        $this->em()->find(ParcoursInteractif::class, $this->etape->getId())->setImage($image);
        $interactif = $this->em()->find(Interactif::class, $this->etape->getInteractif()->getId());
        foreach ($jeu as $champ => $valeur) {
            $interactif->{'set'.$champ}($valeur);
        }
        $this->em()->flush();
    }

    private function imageEnregistree(): ?string
    {
        $this->em()->clear();

        return $this->em()->find(ParcoursInteractif::class, $this->etape->getId())->getImage();
    }

    /** @return array<string, mixed> l'étape dans le catalogue de l'API */
    private function catalogue(): array
    {
        $this->client->request('GET', '/api/portail/catalogue');
        $this->assertResponseIsSuccessful();
        $etapes = array_merge(...array_column(array_merge(...array_column(json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'], 'parcours')), 'etapes'));

        return array_column($etapes, null, 'id')[$this->etape->getId()->toRfc4122()];
    }

    /** @return list<array{string, string}> adresse et texte des images de la présentation, à l'arrivée sur l'étape */
    private function presentation(): array
    {
        $page = $this->client->request('GET', self::PAGE);
        $this->assertResponseIsSuccessful();
        $vues = [];
        foreach (['.portail-affiche-image', '.portail-presentation-images'] as $bloc) { // la première est l'affiche (#705)
            $images = $page->filter($bloc)->filter('img')->extract(['src', 'alt']);
            $this->assertSame([] === $images, null !== $page->filter($bloc)->attr('hidden'), 'bloc caché sans image');
            array_push($vues, ...$images);
        }

        return $vues;
    }

    public function testEtapeSansImageMontreCelleDuJeu(): void
    {
        $logo = $this->image('Texte du logo')->getAdresse();
        $sans = ['Logo' => null, 'Image1' => null, 'Image2' => null, 'Image3' => null, 'Variable' => null];
        $this->regler(null, $sans);
        $this->assertNull($this->catalogue()['image']);
        $this->assertSame([], $this->presentation());

        $this->regler(null, ['Logo' => $logo]);
        $etape = $this->catalogue();
        $this->assertSame(['adresse' => 'http://localhost'.$logo, 'texteAlternatif' => '', 'origine' => 'interactif'], $etape['image']);
        $this->assertSame('http://localhost'.$logo, $etape['interactif']['image']);
        $this->assertSame([['http://localhost'.$logo, '']], $this->presentation());

        // Images de présentation du jeu (#317) : comme avant, elles passent avant son logo
        $images = [$this->image()->getAdresse(), $this->image()->getAdresse()];
        $this->regler(null, ['Image1' => $images[0], 'Image3' => $images[1]]);
        $this->assertSame([['http://localhost'.$images[0], ''], ['http://localhost'.$images[1], '']], $this->presentation());
    }

    public function testImageDeLEtapeALaPlaceDeCellesDuJeu(): void
    {
        $image = $this->image('Des pommes "rouges" & des oranges', 600);
        $jeu = ['Logo' => $this->image()->getAdresse(), 'Image1' => $this->image()->getAdresse(), 'Variable' => json_encode(['type' => 'object', 'x-navinum' => ['scene' => ['objets' => [['image' => 'scene/objet.webp']]]]])];
        $this->regler(null, $jeu);
        $this->assertSame('interactif', $this->catalogue()['scene']['origine']);

        $adresse = 'http://localhost'.$image->getAdresse();
        $this->regler($image->getAdresse());
        $etape = $this->catalogue();
        $this->assertSame(['adresse' => $adresse, 'texteAlternatif' => 'Des pommes "rouges" & des oranges', 'origine' => 'etape'], $etape['image']);
        $this->assertSame('http://localhost'.$jeu['Logo'], $etape['interactif']['image'], 'l\'image du jeu ne change pas');
        $this->assertSame(['image', $adresse], [$etape['scene']['origine'], $etape['scene']['sol']['image']], 'passe avant la scène du jeu');
        $this->assertSame([[$adresse, 'Des pommes "rouges" & des oranges']], $this->presentation());

        // Miniature : même texte ; adresse extérieure ou image sans texte : texte vide
        foreach ([[$image->getAdresseMiniature(), 'Des pommes "rouges" & des oranges'], ['https://exemple.fr/a.jpg', ''], [$this->image()->getAdresse(), '']] as [$autre, $texte]) {
            $this->regler($autre);
            $this->assertSame($texte, $this->catalogue()['image']['texteAlternatif'], $autre);
        }
    }

    public function testChoisirRemplacerEtRetirerDansLAdmin(): void
    {
        $this->login($this->client);
        $adresse = '/admin/parcours/'.$this->etape->getParcours()->getId().'/interactifs/'.$this->etape->getId().'/config';
        $enregistrer = function (array $valeurs) use ($adresse): string {
            $this->client->submit($this->client->request('GET', $adresse)->selectButton('Enregistrer l\'étape')->form(), $valeurs);
            $this->assertResponseRedirects($adresse);

            return $this->client->followRedirect()->filter('.alert')->text();
        };
        [$une, $deux] = [$this->image()->getAdresse(), $this->image()->getAdresse()];

        $page = $this->client->request('GET', $adresse);
        $this->assertSame('', (string) $page->filter('[data-selecteur-image] #image')->attr('value'));
        $this->assertStringContainsString('Sans image : celle du jeu', $page->filter('#image-aide')->text());

        foreach ([$une, $deux] as $image) {
            $enregistrer(['image' => $image]);
            $this->assertSame($image, $this->imageEnregistree());
        }
        $this->assertSame($deux, $this->client->request('GET', $adresse)->filter('[data-apercu]')->attr('src'));

        // Un autre champ refusé : rien n'est enregistré, image comprise
        $this->assertStringContainsString('Étape non modifiée', $enregistrer(['image' => $une, 'slug' => 'Mauvais Format']));
        $this->assertSame($deux, $this->imageEnregistree());

        $enregistrer(['image' => '']);
        $this->assertNull($this->imageEnregistree());
    }

    /** @return iterable<string, array{mixed}> */
    public static function imagesRefusees(): iterable
    {
        yield 'script' => ['javascript:alert(1)'];
        yield 'données' => ['data:image/svg+xml,x'];
        yield 'trop longue' => ['https://exemple.fr/'.str_repeat('a', 255)];
        yield 'liste' => [['a']];
    }

    #[DataProvider('imagesRefusees')]
    public function testImageRefusee(mixed $image): void
    {
        $this->login($this->client);
        $base = '/admin/parcours/'.$this->etape->getParcours()->getId().'/interactifs/'.$this->etape->getId();
        $jeton = $this->client->request('GET', $base.'/config')->filter('form[action$="/adresse"] input[name=_token]')->attr('value');
        $this->client->request('POST', $base.'/adresse', ['_token' => $jeton, 'slug' => 'quiz-theme-de-test', 'image' => $image]);
        $this->assertStringContainsString('Étape non modifiée', $this->client->followRedirect()->filter('.alert')->text());
        $this->assertNull($this->imageEnregistree());
    }
}
