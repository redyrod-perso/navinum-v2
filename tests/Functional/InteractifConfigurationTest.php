<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Service\ConfigSchema;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/**
 * #97 : configuration propre à l'interactif, réglée dans l'admin. Ordre : défauts du manifeste → configuration de
 * l'interactif → configuration du placement. Un import ne l'écrase jamais ; le mode autonome la lit par l'API.
 */
final class InteractifConfigurationTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const SCHEMA = ['type' => 'object', 'properties' => [
        'duree' => ['type' => 'integer', 'minimum' => 5, 'default' => 20],
        'theme' => ['type' => 'string', 'default' => 'art'],
        'joueurs' => ['type' => 'object', 'properties' => ['max' => ['type' => 'integer', 'default' => 8], 'min' => ['type' => 'integer', 'default' => 1]]],
    ]];

    private function manifeste(string $id, array $schema = self::SCHEMA): string
    {
        return (string) json_encode(['id' => $id, 'libelle' => 'Configurable '.$id, 'configSchema' => $schema]);
    }

    public function testOrdreDesConfigurationsEtImportQuiNEcrasePas(): void
    {
        self::bootKernel();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $importer = static::getContainer()->get(ManifestImporter::class);
        $id = Uuid::v7()->toRfc4122();
        [$interactif] = $importer->import($this->manifeste($id));

        $interactif->setConfiguration(['duree' => 30, 'joueurs' => ['max' => 4]]);
        $parcours = (new Parcours())->setLibelle('Parcours '.$id);
        $placement = (new ParcoursInteractif($parcours, $interactif))->setConfig(['theme' => 'mer']);
        $em->persist($parcours);
        $em->persist($placement);
        $em->flush();

        $this->assertSame(['duree' => 30, 'theme' => 'art', 'joueurs' => ['max' => 4, 'min' => 1]], $interactif->getConfigurationEffective());
        $this->assertSame(['duree' => 30, 'theme' => 'mer', 'joueurs' => ['max' => 4, 'min' => 1]], $placement->getEffectiveConfig());
        $this->assertSame(30, (new LaunchToken($interactif))->getConfig()['duree'], 'aperçu sans parcours : configuration de l\'interactif');

        // Nouvelle version du manifeste : nouveaux défauts appliqués aux réglages non modifiés, jamais aux autres
        $schema = self::SCHEMA;
        $schema['properties']['duree']['default'] = 25;
        $schema['properties']['theme']['default'] = 'histoire';
        $importer->import($this->manifeste($id, $schema));
        $em->clear();
        $recharge = $em->find(Interactif::class, Uuid::fromString($id));
        $this->assertSame(['duree' => 30, 'joueurs' => ['max' => 4]], $recharge->getConfiguration(), 'configuration de l\'admin conservée');
        $this->assertSame('histoire', $recharge->getConfigurationEffective()['theme']);
    }

    public function testDifferenceNeGardeQueLesEcarts(): void
    {
        $base = ['a' => 1, 'b' => ['x' => 1, 'y' => 2], 'l' => [1, 2]];
        $this->assertSame([], ConfigSchema::difference($base, $base));
        $this->assertSame(['b' => ['y' => 3], 'l' => [1], 'c' => true], ConfigSchema::difference($base, ['a' => 1, 'b' => ['x' => 1, 'y' => 3], 'l' => [1], 'c' => true]));
        $valeur = ['a' => 2, 'b' => ['x' => 1, 'y' => 5], 'l' => [3]];
        $this->assertSame($valeur, ConfigSchema::merge($base, ConfigSchema::difference($base, $valeur)));
    }

    public function testConfigurerLInteractifDansLAdminPuisLeLireEnModeAutonome(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $em = $client->getContainer()->get(EntityManagerInterface::class);
        $id = Uuid::v7()->toRfc4122();
        [$interactif] = $client->getContainer()->get(ManifestImporter::class)->import($this->manifeste($id));
        $this->login($client);
        $page = "/admin/interactifs/$id/configuration";

        $crawler = $client->request('GET', '/admin/interactifs?q='.$id); // recherche : la liste est paginée
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('a[href="'.$page.'"]'), 'bouton « Configuration » dans la liste');

        // Valeur hors bornes : refusée côté serveur
        $crawler = $client->request('GET', $page);
        $this->assertResponseIsSuccessful();
        $client->submit($crawler->filter('#config-form')->form(['config' => '{"duree": 1, "theme": "art"}']));
        $this->assertSelectorTextContains('.alert-danger', 'duree');

        // Enregistrée : seuls les écarts aux défauts du manifeste
        $client->submit($crawler->filter('#config-form')->form(['config' => '{"duree": 40, "theme": "art", "joueurs": {"max": 8, "min": 1}}']));
        $this->assertResponseRedirects('/admin/interactifs');
        $em->clear();
        $this->assertSame(['duree' => 40], $em->find(Interactif::class, $interactif->getId())->getConfiguration());

        // Mode autonome : lecture publique, sans connexion
        $client->request('GET', '/logout');
        $client->request('GET', "/api/interactifs/$id/configuration");
        $this->assertResponseIsSuccessful();
        $reponse = json_decode((string) $client->getResponse()->getContent(), true);
        $this->assertSame($id, $reponse['interactif']['id']);
        $this->assertSame(['duree' => 40, 'theme' => 'art', 'joueurs' => ['max' => 8, 'min' => 1]], $reponse['config']);

        $client->request('GET', '/api/interactifs/'.Uuid::v7()->toRfc4122().'/configuration');
        $this->assertResponseStatusCodeSame(404);
        $this->assertSame('INTROUVABLE', json_decode((string) $client->getResponse()->getContent(), true)['code']);

        // Réinitialisation : retour aux défauts du manifeste
        $this->login($client);
        $crawler = $client->request('GET', $page);
        $client->submit($crawler->filter('#config-form button[name="reset"]')->form());
        $this->assertResponseRedirects('/admin/interactifs');
        $em->clear();
        $this->assertNull($em->find(Interactif::class, $interactif->getId())->getConfiguration());
    }

    /** « Aperçu » (#619) : lancement marqué comme tel, la librairie y montre ses outils d'essai (badges simulés). */
    public function testApercuMarqueSonLancement(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $em = $client->getContainer()->get(EntityManagerInterface::class);
        $id = Uuid::v7()->toRfc4122();
        [$interactif] = $client->getContainer()->get(ManifestImporter::class)->import($this->manifeste($id));
        $interactif->setUrlFichierInteractif('https://jeu.test/index.html');
        $em->flush();
        $this->login($client);
        $crawler = $client->request('GET', '/admin/interactifs?q='.$id);
        $client->submit($crawler->filter('form[action="/admin/interactifs/'.$id.'/apercu"]')->form());

        $adresse = (string) $client->getResponse()->headers->get('Location');
        $this->assertMatchesRegularExpression('#\?nv=[a-f0-9]{48}$#', $adresse);
        $client->request('GET', '/logout');
        $client->request('GET', '/api/launch/'.substr($adresse, -48));
        $this->assertTrue(json_decode((string) $client->getResponse()->getContent(), true)['apercu']);
    }
}
