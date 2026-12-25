<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Entity\Media;
use App\Entity\Parcours;
use App\Service\ManifestImporter;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Uid\Uuid;

/** Crédits des œuvres (#447) : clé `credits` du manifeste, page `/credits` du portail. */
final class CreditsTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const SCHEMA = ['type' => 'object', 'properties' => [
        'affiche' => ['type' => 'string', 'format' => 'navinum-media', 'default' => ''],
        'solution' => ['type' => 'string', 'format' => 'navinum-media', 'x-navinum' => ['secret' => true]],
    ]];

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private string $s;
    /** @var list<Media> */
    private array $medias = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->s = bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        foreach ($this->medias as $media) {
            static::getContainer()->get(Mediatheque::class)->supprimer($this->em->find(Media::class, $media->getId()));
        }
        parent::tearDown();
    }

    /** @param array<string, ?string> $infos */
    private function media(string $titre, array $infos): Media
    {
        $fichier = tempnam(sys_get_temp_dir(), 'media').'.jpg';
        copy(static::getContainer()->getParameter('kernel.project_dir').'/interactifs/sept-differences/public/medailles/eclair.jpg', $fichier);

        return $this->medias[] = static::getContainer()->get(Mediatheque::class)
            ->enregistrer(new UploadedFile($fichier, 'image.jpg', null, null, true), ['titre' => $titre.' '.$this->s] + $infos);
    }

    /** @param list<array<string, string>>|null $credits */
    private function importer(string $id, ?array $credits): Interactif
    {
        $manifeste = ['id' => $id, 'libelle' => 'Jeu crédité '.$this->s, 'version' => '1.0.0', 'configSchema' => self::SCHEMA];

        return static::getContainer()->get(ManifestImporter::class)->import((string) json_encode($manifeste + (null === $credits ? [] : ['credits' => $credits])))[0];
    }

    /** @param array<string, string> $config */
    private function placer(Interactif $interactif, array $config, ?Media $logo = null, string $fin = '+1 year'): Exposition
    {
        $exposition = (new Exposition())->setLibelle('Exposition créditée '.$this->s)->setSlug('expo-'.$this->s)
            ->setLogo($logo?->getAdresse())->setEndAt(new \DateTime($fin));
        $parcours = (new Parcours())->setLibelle('Parcours crédité '.$this->s)->setSlug('parcours-'.$this->s)->addExposition($exposition);
        $parcours->addInteractif($interactif, $config)->setOrdre(1)->setSlug('etape-'.$this->s);
        $this->em->persist($exposition);
        $this->em->persist($parcours);
        $this->em->flush();

        return $exposition;
    }

    private function page(): Crawler
    {
        $this->em->clear();
        $page = $this->client->request('GET', '/credits');
        $this->assertResponseIsSuccessful();

        return $page;
    }

    public function testCreditsDuManifesteAffiches(): void
    {
        $id = Uuid::v7()->toRfc4122();
        $interactif = $this->importer($id, [
            ['titre' => 'Un pont <b>'.$this->s, 'auteur' => 'Ada Photo', 'source' => 'https://exemple.org/pont', 'licence' => 'CC BY-SA 4.0', 'modifications' => 'Photo recadrée.'],
            ['titre' => 'Une gravure', 'source' => 'Fonds du musée', 'licence' => 'Domaine public'],
        ]);
        $this->assertCount(0, $this->page()->filter('#interactif-'.$id), 'interactif placé nulle part : pas montré');

        $this->placer($this->em->find(Interactif::class, $interactif->getId()), []);
        $page = $this->page();
        $this->assertSame('Crédits', $page->filter('h1')->text());
        $section = $page->filter('#interactif-'.$id);
        $this->assertSame('Jeu crédité '.$this->s, $section->filter('h2')->text());
        $lignes = $section->filter('li');
        $this->assertCount(2, $lignes);
        $this->assertSame('Un pont <b>'.$this->s, $lignes->eq(0)->filter('cite')->text(), 'texte échappé');
        $this->assertStringContainsString('Ada Photo', $lignes->eq(0)->text());
        $this->assertStringContainsString('Photo recadrée.', $lignes->eq(0)->text());
        $this->assertSame('https://creativecommons.org/licenses/by-sa/4.0/deed.fr', $lignes->eq(0)->filter('a[rel="license"]')->attr('href'));
        $this->assertSame('https://exemple.org/pont', $lignes->eq(0)->filter('a')->last()->attr('href'));
        $this->assertCount(0, $lignes->eq(1)->filter('a'), 'ni licence connue ni adresse : pas de lien');
        $this->assertStringContainsString('Source : Fonds du musée', $lignes->eq(1)->text());

        // Le manifeste est la seule source : ce qu'il ne déclare plus disparaît
        $this->importer($id, null);
        $this->assertCount(0, $this->page()->filter('#interactif-'.$id));
    }

    public function testCreditsInvalidesRefuses(): void
    {
        $id = Uuid::v7()->toRfc4122();
        try {
            $this->importer($id, [['titre' => 'Un pont', 'licence' => 'CC BY 4.0']]);
            $this->fail('crédit sans auteur accepté');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('"credits" : crédit 1 : « auteur » est obligatoire', $e->getMessage());
        }
        $this->assertNull($this->em->find(Interactif::class, Uuid::fromString($id)), 'rien n\'est enregistré');
    }

    public function testImagesDeLaMediathequeSansLesSecrets(): void
    {
        $id = Uuid::v7()->toRfc4122();
        $interactif = $this->importer($id, null);
        $logo = $this->media('Logo', ['auteur' => 'Bob Peintre', 'licence' => 'CC BY 4.0', 'source' => 'javascript:alert(1)']);
        $affiche = $this->media('Affiche', ['auteur' => 'Cléo Graveuse', 'licence' => 'CC0']);
        $solution = $this->media('Solution', ['auteur' => 'Dan Secret', 'licence' => 'CC BY 4.0']);
        $medaille = $this->media('Médaille', ['auteur' => 'Eve Orfèvre', 'licence' => 'CC BY 4.0']);
        $this->media('Pas utilisée', ['auteur' => 'Fred Futur', 'licence' => 'CC BY 4.0']);
        $this->em->persist((new Medaille())->setLibelle('Médaille '.$this->s)->setImage($medaille->getAdresse())->setInteractif($interactif));
        $duMusee = $this->media('Trophée', ['auteur' => 'Gus Musée', 'licence' => 'CC BY 4.0']);
        $this->em->persist($trophee = (new Medaille())->setLibelle('Trophée '.$this->s)->setImage($duMusee->getAdresse()));
        $exposition = $this->placer($interactif, ['affiche' => $affiche->getAdresse(), 'solution' => $solution->getAdresse()], $logo);

        $page = $this->page();
        $section = $page->filter('#interactif-'.$id);
        $this->assertSame(['Affiche '.$this->s, 'Médaille '.$this->s], $section->filter('cite')->each(static fn (Crawler $c) => $c->text()));
        $expositions = $page->filter('#expositions');
        $this->assertStringContainsString('Logo '.$this->s.', Bob Peintre', $expositions->text());
        $this->assertStringContainsString('Trophée '.$this->s.', Gus Musée', $expositions->text(), 'médaille du musée entier');
        $texte = $page->filter('main')->text();
        $this->assertStringNotContainsString('Solution '.$this->s, $texte, 'image secrète');
        $this->assertStringNotContainsString('Pas utilisée '.$this->s, $texte, 'image pas encore montrée');
        $this->assertCount(0, $page->filter('a[href^="javascript"]'));

        // Exposition terminée : plus rien à créditer
        $this->em->remove($this->em->find(Medaille::class, $trophee->getId()));
        $this->em->find(Exposition::class, $exposition->getId())->setEndAt(new \DateTime('-2 days'));
        $this->em->flush();
        $this->assertStringNotContainsString($this->s, $this->page()->filter('main')->text());
    }

    /** Images posées sur la scène du portail (#597) : montrées aux visiteurs, donc créditées. */
    public function testImagesDUneScene(): void
    {
        $interactif = $this->importer(Uuid::v7()->toRfc4122(), null);
        $sol = $this->media('Sol', ['auteur' => 'Hal Dallage', 'licence' => 'CC BY 4.0']);
        $objet = $this->media('Statue', ['auteur' => 'Iris Marbre', 'licence' => 'CC BY 4.0']);
        $this->placer($interactif, [])->setScene(['sol' => ['image' => $sol->getAdresse()], 'objets' => [['image' => $objet->getAdresse()]]]);
        $this->em->flush();

        $credits = $this->page()->filter('#expositions')->text();
        $this->assertStringContainsString('Sol '.$this->s.', Hal Dallage', $credits);
        $this->assertStringContainsString('Statue '.$this->s.', Iris Marbre', $credits);
    }

    /** Crédits de Navinum lui-même (#614) : une section à la fin, seulement quand il y en a. */
    public function testSectionNavinum(): void
    {
        $this->assertCount(0, $this->page()->filter('#navinum'), 'fichier livré vide : rien d\'affiché');
        $html = static::getContainer()->get('twig')->load('portail/credits.html.twig')->renderBlock('contenu', [
            'interactifs' => [], 'expositions' => [],
            'navinum' => [['titre' => 'Avatars', 'auteur' => 'Ada', 'source' => null, 'sourceUrl' => null, 'licence' => 'CC0', 'licenceUrl' => null, 'modifications' => null]],
        ]);
        $page = new Crawler($html);
        $this->assertStringContainsString('Avatars, Ada', $page->filter('#navinum')->text());
        $this->assertStringNotContainsString('Aucun crédit', $page->text());
    }

    /** Jeu livré avec des images de plusieurs auteurs : chacune est citée, une seule fois ; le domaine public n'a pas de lien. */
    public function testPhotosDUnJeuLivre(): void
    {
        $this->chargerJeu('devoilement');
        try {
            $section = $this->page()->filter('#interactif-579aa144-dca7-4ed9-bb5a-c82d218a5154');
            foreach (['Jorge Royan', 'Jebulon', 'Colin', 'Ricardo Liberato', 'Yann Forget', 'Diego Delso', 'Velatrix', 'Dietmar Rabich', 'DimiTalen', 'Paul Cézanne', 'Vincent van Gogh'] as $auteur) {
                $this->assertSame(1, substr_count($section->text(), $auteur), $auteur);
            }
            $this->assertCount(9, $section->filter('a[rel="license"]'), 'huit monuments et une photo CC0 (#409)');
            $this->assertCount(0, $this->page()->filter('#expositions li:contains("Jorge Royan")'), 'déjà citée avec le jeu');
        } finally {
            $this->retirerJeu('devoilement');
        }
    }
}
