<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Media;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\JeuxDeDonnees\JeuInvalide;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Service\LaunchService;
use App\Service\ManifestImporter;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

/** #578 : un champ `navinum-texte` est nettoyé quel que soit le chemin d'écriture ; ses images viennent de la médiathèque. */
final class TexteMisEnFormeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const HOSTILE = '<p onclick="alert(1)" style="color:red">Bon<strong>jour</strong><script>alert(1)</script> <a href="javascript:alert(1)">toi</a></p><svg onload="alert(1)"></svg>';
    private const PROPRE = '<p>Bon<strong>jour</strong> toi</p>';
    private const INCONNUE = '0193aaaa-bbbb-7ccc-8ddd-eeeeffff0001';

    private KernelBrowser $client;
    private Media $media;
    private string $id;
    /** @var list<string> données publiées sur le hub */
    private array $publies = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $u): string {
            $this->publies[] = $u->getData();

            return 'id';
        }));
        $fichier = tempnam(sys_get_temp_dir(), 'media').'.jpg';
        copy(static::getContainer()->getParameter('kernel.project_dir').'/interactifs/sept-differences/public/medailles/eclair.jpg', $fichier);
        $this->media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'eclair.jpg', null, null, true), ['titre' => 'Port '.bin2hex(random_bytes(3))]);
        $this->id = Uuid::v7()->toRfc4122();
        $this->importer(self::HOSTILE);
    }

    protected function tearDown(): void
    {
        static::getContainer()->get(Mediatheque::class)->supprimer($this->em()->find(Media::class, $this->media->getId()));
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function importer(string $defaut, string $format = 'navinum-texte'): array
    {
        return static::getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $this->id, 'libelle' => 'Textes '.$this->id, 'configSchema' => ['type' => 'object', 'properties' => [
            'accueil' => ['type' => 'string', 'title' => 'Accueil', 'format' => $format, 'default' => $defaut],
            'ecrans' => ['type' => 'array', 'title' => 'Écrans', 'default' => [], 'items' => ['type' => 'object', 'title' => 'Écran', 'properties' => ['texte' => ['type' => 'string', 'title' => 'Texte', 'format' => $format]]]],
        ]]]))[2];
    }

    private function interactif(): Interactif
    {
        $this->em()->clear();

        return $this->em()->find(Interactif::class, $this->id);
    }

    private function image(string $id, string $alt = 'Le port'): string
    {
        return \sprintf('<img data-media="%s" alt="%s">', $id, $alt);
    }

    public function testImportDUnManifeste(): void
    {
        $this->assertSame(self::PROPRE, $this->interactif()->getDefaultConfig()['accueil']);
        $this->assertStringNotContainsString('alert', (string) $this->interactif()->getVariable());
        $this->assertStringContainsString('réécrits', implode($this->importer(self::HOSTILE)['avertissements']));
        $this->assertSame([], $this->importer(self::PROPRE)['avertissements']);

        $this->expectExceptionMessage('Image « '.self::INCONNUE.' » d\'un texte introuvable dans la médiathèque');
        $this->importer($this->image(self::INCONNUE));
    }

    /** Un champ libre devient mis en forme dans une nouvelle version : ce qui est déjà enregistré est nettoyé aussi. */
    public function testChampDevenuMisEnForme(): void
    {
        $this->importer('', 'textarea');
        $interactif = $this->interactif()->setConfiguration(['accueil' => self::HOSTILE]);
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->id);
        $etape = $parcours->addInteractif($interactif, ['ecrans' => [['texte' => self::HOSTILE]]])->getId();
        $this->em()->persist($parcours);
        $this->em()->flush();
        $this->assertSame(self::HOSTILE, $this->interactif()->getConfiguration()['accueil']);

        $this->em()->clear();
        $this->importer('');
        $this->assertSame(self::PROPRE, $this->interactif()->getConfiguration()['accueil']);
        $this->assertSame(self::PROPRE, $this->em()->find(ParcoursInteractif::class, $etape)->getConfig()['ecrans'][0]['texte']);
    }

    public function testAdminDeLInteractifEtAdressesDesImages(): void
    {
        $this->login($this->client);
        $crawler = $this->client->request('GET', "/admin/interactifs/{$this->id}/configuration");
        $this->assertResponseIsSuccessful();
        $envoyer = fn (array $config) => $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode($config)]));

        $envoyer(['accueil' => $this->image(self::INCONNUE), 'ecrans' => []]);
        $this->assertSelectorTextContains('.alert-danger', 'd\'un texte introuvable dans la médiathèque');
        $envoyer(['accueil' => $this->image((string) $this->media->getId(), ''), 'ecrans' => []]);
        $this->assertSelectorTextContains('.alert-danger', '« Accueil » : une image n’a pas de texte alternatif');
        $this->assertNull($this->interactif()->getConfiguration(), 'rien d\'enregistré');

        $image = $this->image((string) $this->media->getId());
        $envoyer(['accueil' => self::HOSTILE, 'ecrans' => [['texte' => self::HOSTILE.str_replace('<img', '<img src="https://ailleurs.exemple.org/x.png" onerror="alert(1)"', $image)]]]);
        $this->assertResponseRedirects('/admin/interactifs');
        $this->assertSame(['ecrans' => [['texte' => self::PROPRE.$image]]], $this->interactif()->getConfiguration(), 'nettoyée ; un texte égal au défaut n\'est pas un écart');
        $this->assertContains('Configuration de l’interactif « Textes '.$this->id.' »', static::getContainer()->get(Mediatheque::class)->utilisations($this->media), 'image citée : non supprimable');

        // Adresses à part : mode autonome, puis lancement
        $medias = [(string) $this->media->getId() => 'http://localhost'.$this->media->getAdresse()];
        $this->client->request('GET', "/api/interactifs/{$this->id}/configuration");
        $corps = json_decode((string) $this->client->getResponse()->getContent(), true);
        $this->assertSame($medias, $corps['medias']);
        $this->assertSame(self::PROPRE.$image, $corps['config']['ecrans'][0]['texte']);
        $token = new LaunchToken($this->interactif());
        $this->em()->persist($token);
        $this->em()->flush();
        $this->client->request('GET', '/api/launch/'.$token->getToken());
        $this->assertSame($medias, json_decode((string) $this->client->getResponse()->getContent(), true)['medias']);
    }

    /** Une image citée seulement par un texte secret trahirait la solution : ni le texte ni l'adresse ne partent au navigateur. */
    public function testImageDUnTexteSecretJamaisEnvoyee(): void
    {
        $texte = ['type' => 'string', 'title' => 'Texte', 'format' => 'navinum-texte'];
        static::getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $this->id, 'libelle' => 'Textes '.$this->id, 'configSchema' => ['type' => 'object', 'properties' => [
            'accueil' => $texte,
            'solution' => $texte + ['x-navinum' => ['secret' => true]],
        ]]]));
        $interactif = $this->interactif()->setConfiguration(['accueil' => 'Bonjour', 'solution' => $this->image((string) $this->media->getId())]);
        $token = new LaunchToken($interactif);
        $this->em()->persist($token);
        $this->em()->flush();
        foreach (["/api/interactifs/{$this->id}/configuration", '/api/launch/'.$token->getToken()] as $adresse) {
            $this->client->request('GET', $adresse);
            $this->assertResponseIsSuccessful();
            $contenu = (string) $this->client->getResponse()->getContent();
            $corps = json_decode($contenu, true);
            $this->assertSame(['accueil' => 'Bonjour'], $corps['config'], $adresse);
            $this->assertSame([], $corps['medias'], $adresse);
            $this->assertStringNotContainsString((string) $this->media->getId(), $contenu, $adresse);
        }
    }

    /** Configuration modifiée pendant le jeu : les adresses des images partent avec elle. */
    public function testAdressesPublieesAChaud(): void
    {
        $image = $this->image((string) $this->media->getId());
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->id);
        $etape = $parcours->addInteractif($this->interactif(), ['accueil' => $image]);
        $this->em()->persist($parcours);
        $this->em()->flush();
        $this->publies = [];
        static::getContainer()->get(LaunchService::class)->publishConfig($etape);
        $this->assertCount(2, $this->publies, 'l\'étape, et sa variante sur un écran du musée (#5)');
        foreach ($this->publies as $publie) {
            $donnees = json_decode($publie, true)['donnees'];
            $this->assertSame($image, $donnees['config']['accueil']);
            $this->assertSame([(string) $this->media->getId()], array_keys($donnees['medias']));
            $this->assertMatchesRegularExpression('#^https?://[^/]+'.preg_quote((string) $this->media->getAdresse(), '#').'$#', $donnees['medias'][(string) $this->media->getId()], 'adresse absolue');
        }
        $this->assertSame([false, true], array_map(static fn (string $p): bool => json_decode($p, true)['donnees']['config']['modeBorne'] ?? false, $this->publies));
    }

    /** #580 : l'éditeur et ses images ne partent qu'avec une page qui a un texte mis en forme ; le JSON reste là sans JavaScript. */
    public function testPageDeLEditeurDeTexte(): void
    {
        $this->em()->find(Media::class, $this->media->getId())->setTexteAlternatif('Le port au matin');
        $this->em()->flush();
        $this->login($this->client);
        $donnees = fn () => json_decode($this->client->getCrawler()->filter('#config-donnees')->text(null, false), true);

        $crawler = $this->client->request('GET', "/admin/interactifs/{$this->id}/configuration");
        $this->assertResponseIsSuccessful();
        $image = array_column($donnees()['textes']['medias'], null, 'id')[(string) $this->media->getId()];
        $this->assertSame(['id' => (string) $this->media->getId(), 'titre' => $this->media->getTitre(), 'adresse' => $this->media->getAdresseMiniature(), 'alt' => 'Le port au matin'], $image);
        $this->assertCount(1, $crawler->filter('dialog#texte-image form[method="dialog"] input[required][maxlength="250"]'), 'texte de remplacement obligatoire');
        $this->assertCount(0, $crawler->filter('#config-form dialog#texte-image'), 'hors du formulaire de configuration');
        // Sans JavaScript : la zone du JSON est visible et accessible, seul un script la masque
        $json = $crawler->filter('#config-json');
        $this->assertStringNotContainsString('d-none', (string) $json->attr('class'));
        $this->assertNull($json->attr('aria-hidden'));

        $this->importer('', 'textarea');
        $crawler = $this->client->request('GET', "/admin/interactifs/{$this->id}/configuration");
        $this->assertNull($donnees()['textes']);
        $this->assertCount(0, $crawler->filter('dialog#texte-image'));
    }

    public function testAdminDUneEtape(): void
    {
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->id);
        $etape = $parcours->addInteractif($this->interactif());
        $this->em()->persist($parcours);
        $this->em()->flush();
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/parcours/'.$parcours->getId().'/interactifs/'.$etape->getId().'/config');
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['accueil' => self::HOSTILE.'!', 'ecrans' => []])]));
        $this->assertResponseRedirects('/admin/parcours/'.$parcours->getId());
        $this->em()->clear();
        $this->assertSame(['accueil' => self::PROPRE.'!'], $this->em()->find(ParcoursInteractif::class, $etape->getId())->getConfig());
    }

    public function testJeuDeDonnees(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $nom = 'tmp-'.bin2hex(random_bytes(3));
        mkdir($dossier = $racine.'/data/jeux/'.$nom);
        $jeux = static::getContainer()->get(JeuxDeDonnees::class);
        $schema = json_encode(['type' => 'object', 'properties' => ['accueil' => ['type' => 'string', 'title' => 'Accueil', 'format' => 'navinum-texte', 'default' => '']]]);
        file_put_contents($manifeste = $racine."/public/$nom.json", json_encode(['id' => $id = Uuid::v7()->toRfc4122(), 'libelle' => 'Jeu '.$nom, 'configSchema' => json_decode((string) $schema)]));
        $ecrire = static fn (string $interactif, string $etape) => file_put_contents($dossier.'/jeu.yaml', json_encode([
            'interactif' => ['jeu' => ['manifeste' => "public/$nom.json", 'configuration' => ['accueil' => $interactif]]],
            'parcours' => ['p' => ['libelle' => 'Parcours '.$nom, 'interactifs' => [['interactif' => '@interactif:jeu', 'config' => ['accueil' => $etape]]]]],
        ]));
        try {
            $ecrire(self::HOSTILE, self::HOSTILE.'!');
            $jeux->charger($nom);
            $this->em()->clear();
            $interactif = $this->em()->find(Interactif::class, $id);
            $this->assertSame(self::PROPRE, $interactif->getConfiguration()['accueil']);
            $this->assertSame(self::PROPRE.'!', $interactif->getParcoursInteractifs()->first()->getConfig()['accueil']);

            $ecrire('', $this->image(self::INCONNUE));
            $this->expectException(JeuInvalide::class);
            $this->expectExceptionMessage('introuvable dans la médiathèque');
            $jeux->charger($nom);
        } finally {
            $jeux->retirer($nom);
            array_map('unlink', [$manifeste, ...glob($dossier.'/*') ?: []]);
            rmdir($dossier);
        }
    }
}
