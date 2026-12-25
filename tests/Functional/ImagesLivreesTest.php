<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Service\ManifestImporter;
use App\Service\MediasConfiguration;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\Uid\Uuid;

/**
 * #183 : un champ `navinum-media` accepte aussi une image livrée dans le dossier de l'interactif (`images/x.jpg`), en
 * valeur par défaut du manifeste comme dans l'admin ; les interactifs la reçoivent en adresse absolue.
 */
final class ImagesLivreesTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $id;
    private string $dossier;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $racine = (string) static::getContainer()->getParameter('kernel.project_dir');
        $this->id = Uuid::v7()->toRfc4122();
        $this->dossier = $racine.'/public/interactifs/'.$this->id;
        (new Filesystem())->copy($racine.'/interactifs/sept-differences/public/medailles/eclair.jpg', $this->dossier.'/images/photo.jpg');
    }

    protected function tearDown(): void
    {
        (new Filesystem())->remove($this->dossier);
        // Interactif importé par le test : retiré, pour ne pas allonger les listes de l'admin des autres tests
        $em = static::getContainer()->get(EntityManagerInterface::class);
        if (null !== ($interactif = $em->find(Interactif::class, $this->id))) {
            $em->remove($interactif);
            $em->flush();
        }
        parent::tearDown();
    }

    /** @param array<string, mixed> $manifeste */
    private function importer(string $defaut, array $manifeste = []): void
    {
        $schema = ['type' => 'object', 'properties' => [
            'scenes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'image' => ['type' => 'string', 'format' => 'navinum-media'],
            ]], 'default' => [['image' => $defaut]]],
        ]];
        static::getContainer()->get(ManifestImporter::class)->import((string) json_encode(
            ['id' => $this->id, 'libelle' => 'Livré '.$this->id, 'configSchema' => $schema] + $manifeste,
        ));
    }

    public function testFormeDuChemin(): void
    {
        $this->assertNull(MediasConfiguration::erreurChemin('images/photo.jpg'));
        $this->assertNull(MediasConfiguration::erreurChemin('photo.jpg'));
        $refus = [
            'http://exemple.org/a.jpg' => 'adresse',
            'https://exemple.org/a.jpg' => 'adresse',
            'data:image/png;base64,AAAA' => 'adresse',
            'javascript:alert(1)' => 'adresse',
            '/images/photo.jpg' => 'absolu',
            '\\images\\photo.jpg' => 'absolu',
            '../photo.jpg' => 'sort du dossier',
            'images/../../photo.jpg' => 'sort du dossier',
            'images/..' => 'sort du dossier',
            'images\\photo.jpg' => 'caractère interdit',
            'images/photo.jpg?v=2' => 'caractère interdit',
            "images/photo.jpg\n" => 'caractère interdit',
        ];
        foreach ($refus as $chemin => $raison) {
            $this->assertStringContainsString($raison, (string) MediasConfiguration::erreurChemin($chemin), json_encode($chemin));
        }
    }

    public function testImportAccepteUneImageLivreeExistante(): void
    {
        $this->importer('images/photo.jpg');
        $interactif = static::getContainer()->get(EntityManagerInterface::class)->find(Interactif::class, $this->id);
        $this->assertTrue($interactif->isHeberge());
        $this->assertSame('images/photo.jpg', $interactif->getConfigurationEffective()['scenes'][0]['image']);
    }

    /** Un refus par cas : fichier absent, sortie du dossier, adresse, chemin absolu, interactif externe. */
    public function testImportRefuseLesDefautsInvalides(): void
    {
        foreach ([
            'images/absente.jpg' => 'fichier introuvable dans le dossier du jeu',
            '../photo.jpg' => 'sort du dossier',
            'images/../../../../composer.json' => 'sort du dossier',
            'https://exemple.org/a.jpg' => 'adresse',
            'data:image/png;base64,AAAA' => 'adresse',
            '/images/photo.jpg' => 'introuvable dans la médiathèque',
        ] as $defaut => $raison) {
            try {
                $this->importer($defaut);
                $this->fail('défaut accepté : '.$defaut);
            } catch (\InvalidArgumentException $e) {
                $this->assertStringContainsString($raison, $e->getMessage(), $defaut);
            }
        }
        try {
            $this->importer('images/photo.jpg', ['url' => 'https://jeu.exemple.org/']);
            $this->fail('image livrée acceptée pour un interactif externe');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('pas hébergé par Navinum', $e->getMessage());
        }
        $this->assertNull(static::getContainer()->get(EntityManagerInterface::class)->find(Interactif::class, $this->id), 'rien n\'est enregistré');
    }

    /** Un lien symbolique du dossier du jeu qui mène ailleurs n'ouvre pas l'accès au reste du disque. */
    public function testLienSymboliqueVersLExterieurRefuse(): void
    {
        symlink(\dirname($this->dossier, 3).'/composer.json', $this->dossier.'/images/lien.jpg');
        $this->expectExceptionMessage('fichier introuvable dans le dossier du jeu');
        $this->importer('images/lien.jpg');
    }

    public function testAdminProposeValideEtPublieEnAdresseAbsolue(): void
    {
        $this->importer('images/photo.jpg');
        $this->login($this->client);
        $page = "/admin/interactifs/{$this->id}/configuration";
        $crawler = $this->client->request('GET', $page);
        $this->assertResponseIsSuccessful();
        $html = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString('"images\/photo.jpg"', $html, 'image livrée proposée dans la liste');
        $this->assertStringContainsString(json_encode('Image livrée avec le jeu : images/photo.jpg'), $html, 'avec son titre');

        // Même validation que l'import
        foreach (['images/absente.jpg' => 'fichier introuvable', '../photo.jpg' => 'sort du dossier', 'https://exemple.org/a.jpg' => 'adresse'] as $valeur => $raison) {
            $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['scenes' => [['image' => $valeur]]])]));
            $this->assertSelectorTextContains('.alert-danger', $raison);
        }
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['scenes' => [['image' => 'images/photo.jpg'], ['image' => '']]])]));
        $this->assertResponseRedirects('/admin/interactifs');

        // Les interactifs reçoivent l'adresse du fichier sur le domaine des interactifs ; la configuration garde le chemin
        $this->client->request('GET', "/api/interactifs/{$this->id}/configuration");
        $scenes = json_decode((string) $this->client->getResponse()->getContent(), true)['config']['scenes'];
        $this->assertSame(rtrim((string) $_SERVER['INTERACTIFS_URL'], '/')."/interactifs/{$this->id}/images/photo.jpg", $scenes[0]['image']);
        $this->assertSame('', $scenes[1]['image']);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->clear();
        $this->assertSame('images/photo.jpg', $em->find(Interactif::class, $this->id)->getConfigurationEffective()['scenes'][0]['image']);
    }

    /** #631 : une image livrée déjà choisie, que le manifeste ne cite pas, reste proposée ; sinon l'enregistrement la perdrait. */
    public function testAdminGardeUneImageLivreeHorsDesDefauts(): void
    {
        copy($this->dossier.'/images/photo.jpg', $this->dossier.'/images/choisie.jpg');
        $this->importer('images/photo.jpg');
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $medias = static::getContainer()->get(MediasConfiguration::class);
        $interactif = $em->find(Interactif::class, $this->id);
        $proposees = static fn (array $config): array => array_values(array_filter(
            $medias->schemaEditeur($interactif->getConfigSchema(), $interactif, $config)['properties']['scenes']['items']['properties']['image']['enum'],
            static fn (string $v): bool => str_starts_with($v, 'images/'),
        ));
        $this->assertSame(['images/photo.jpg'], $proposees([]));
        $this->assertSame(['images/photo.jpg', 'images/choisie.jpg'], $proposees(['scenes' => [['image' => 'images/choisie.jpg'], ['image' => 'images/photo.jpg'], ['image' => 'images/absente.jpg'], ['image' => '']]]));

        $interactif->setConfiguration(['scenes' => [['image' => 'images/choisie.jpg']]]);
        $em->flush();
        $this->login($this->client);
        $this->client->request('GET', "/admin/interactifs/{$this->id}/configuration");
        $this->assertStringContainsString(json_encode('Image livrée avec le jeu : images/choisie.jpg'), (string) $this->client->getResponse()->getContent());
    }
}
