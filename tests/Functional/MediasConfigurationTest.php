<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Media;
use App\Entity\Parcours;
use App\Service\ManifestImporter;
use App\Service\MediasConfiguration;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Uid\Uuid;

/**
 * #148 : un champ `"format": "navinum-media"` du schéma de configuration désigne une image de la médiathèque :
 * liste dans l'admin, validation serveur, adresse absolue envoyée aux interactifs.
 */
final class MediasConfigurationTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const SCHEMA = ['type' => 'object', 'properties' => [
        'affiche' => ['type' => 'string', 'format' => 'navinum-media', 'default' => ''],
        'scenes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
            'titre' => ['type' => 'string'],
            'image' => ['type' => 'string', 'format' => 'navinum-media'],
        ]]],
    ]];

    private KernelBrowser $client;
    private Media $media;
    private string $id;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $fichier = tempnam(sys_get_temp_dir(), 'media').'.jpg';
        copy(static::getContainer()->getParameter('kernel.project_dir').'/interactifs/sept-differences/public/medailles/eclair.jpg', $fichier);
        $this->media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'eclair.jpg', null, null, true), ['titre' => 'Affiche '.bin2hex(random_bytes(3))]);
        $this->id = Uuid::v7()->toRfc4122();
        static::getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $this->id, 'libelle' => 'Illustré '.$this->id, 'configSchema' => self::SCHEMA]));
    }

    protected function tearDown(): void
    {
        $media = static::getContainer()->get(EntityManagerInterface::class)->find(Media::class, $this->media->getId());
        static::getContainer()->get(Mediatheque::class)->supprimer($media);
        parent::tearDown();
    }

    public function testParcourirNeToucheQueLesChampsImage(): void
    {
        $config = ['affiche' => '/medias/a.jpg', 'scenes' => [['titre' => '/medias/pas-une-image', 'image' => '/medias/b.jpg']]];
        $vu = [];
        $resultat = MediasConfiguration::parcourir(self::SCHEMA, $config, function ($v) use (&$vu) { $vu[] = $v; return strtoupper($v); });
        $this->assertSame(['/medias/a.jpg', '/medias/b.jpg'], $vu);
        $this->assertSame('/medias/pas-une-image', $resultat['scenes'][0]['titre']);
        $this->assertSame('/MEDIAS/B.JPG', $resultat['scenes'][0]['image']);
    }

    public function testAdminListeValideEtEnregistre(): void
    {
        $this->login($this->client);
        $page = "/admin/interactifs/{$this->id}/configuration";
        $crawler = $this->client->request('GET', $page);
        $this->assertResponseIsSuccessful();
        $html = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString(json_encode($this->media->getAdresse()), $html, 'image proposée dans la liste');
        $this->assertStringContainsString(json_encode($this->media->getTitre(), \JSON_UNESCAPED_UNICODE), $html, 'avec son titre');

        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['affiche' => '/medias/inconnue.jpg', 'scenes' => []])]));
        $this->assertSelectorTextContains('.alert-danger', 'Image « /medias/inconnue.jpg » introuvable dans la médiathèque');

        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['affiche' => '', 'scenes' => [['titre' => 'Cabinet', 'image' => $this->media->getAdresse()]]])]));
        $this->assertResponseRedirects('/admin/interactifs');

        // Envoyée aux interactifs : adresse absolue ; la configuration garde l'adresse relative
        $this->client->request('GET', "/api/interactifs/{$this->id}/configuration");
        $config = json_decode((string) $this->client->getResponse()->getContent(), true)['config'];
        $this->assertSame('http://localhost'.$this->media->getAdresse(), $config['scenes'][0]['image']);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->clear();
        $interactif = $em->find(Interactif::class, $this->id);
        $this->assertSame($this->media->getAdresse(), $interactif->getConfiguration()['scenes'][0]['image']);

        // Lancement : adresse absolue aussi
        $token = new LaunchToken($interactif);
        $em->persist($token);
        $em->flush();
        $this->client->request('GET', '/api/launch/'.$token->getToken());
        $this->assertSame('http://localhost'.$this->media->getAdresse(), json_decode((string) $this->client->getResponse()->getContent(), true)['config']['scenes'][0]['image']);
    }

    /** La configuration d'un placement (parcours) refuse aussi une image inconnue. */
    public function testParcoursRefuseUneImageInconnue(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $interactif = $em->find(Interactif::class, $this->id);
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->id);
        $placement = $parcours->addInteractif($interactif);
        $em->persist($parcours);
        $em->flush();
        $this->login($this->client);

        $crawler = $this->client->request('GET', '/admin/parcours/'.$parcours->getId().'/interactifs/'.$placement->getId().'/config');
        $this->assertResponseIsSuccessful();
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['affiche' => '/medias/inconnue.jpg', 'scenes' => []])]));
        $this->assertSelectorTextContains('.alert-danger', 'introuvable dans la médiathèque');

        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['affiche' => $this->media->getAdresse(), 'scenes' => []])]));
        $this->assertResponseRedirects('/admin/parcours/'.$parcours->getId());
    }
}
