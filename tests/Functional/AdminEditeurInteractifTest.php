<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\User;
use App\Service\EditeurInteractif;
use App\Service\ManifestImporter;
use App\Service\MediasConfiguration;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\Uid\Uuid;

/**
 * Éditeur dédié fourni par un interactif (#411) : onglet « Éditeur du jeu » de la configuration si le manifeste déclare
 * une page (`x-navinum.editeur.page`), iframe sur le sous-domaine des interactifs avec l'origine de l'admin, page absente
 * ou interactif externe signalés, configuration toujours validée par le serveur, organisateur limité à ses expositions.
 * Aperçu du jeu à côté du formulaire (#580, `x-navinum.apercu`) : mêmes règles d'ouverture.
 */
final class AdminEditeurInteractifTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const SCHEMA = [
        'type' => 'object',
        'x-navinum' => ['editeur' => ['page' => 'editeur/index.html']],
        'properties' => [
            'nb' => ['title' => 'Nombre', 'type' => 'integer', 'minimum' => 1, 'maximum' => 5, 'default' => 2],
            'image' => ['title' => 'Image', 'type' => 'string', 'format' => 'navinum-media', 'default' => ''],
            'code' => ['title' => 'Code', 'type' => 'string', 'x-navinum' => ['secret' => true]],
        ],
    ];

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private ?string $dossier = null;

    protected function tearDown(): void
    {
        if (null !== $this->dossier) {
            (new Filesystem())->remove($this->dossier);
        }
        parent::tearDown();
    }

    /** Interactif hébergé important le schéma, avec (ou sans) la page de son éditeur dans son dossier. */
    private function interactif(array $schema = self::SCHEMA, bool $page = true): Interactif
    {
        $this->client ??= static::createClient();
        $this->em = $this->client->getContainer()->get(EntityManagerInterface::class);
        $id = Uuid::v7()->toRfc4122();
        [$interactif] = $this->client->getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $id, 'libelle' => 'Jeu '.$id, 'configSchema' => $schema]));
        $interactif->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)->setConfiguration(['code' => 'sesame']);
        $this->em->flush();
        $this->dossier = static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/'.$id;
        if ($page) {
            (new Filesystem())->dumpFile($this->dossier.'/editeur/index.html', '<!doctype html><title>Éditeur</title>');
        }

        return $interactif;
    }

    private function placement(Interactif $interactif, ?Organisateur $organisateur = null): ParcoursInteractif
    {
        $expo = (new Exposition())->setLibelle('Expo '.bin2hex(random_bytes(3)))->setOrganisateurEditeur($organisateur);
        $parcours = (new Parcours())->setLibelle('Parcours '.bin2hex(random_bytes(3)))->addExposition($expo);
        $placement = $parcours->addInteractif($interactif);
        $this->em->persist($expo);
        $this->em->persist($parcours);
        $this->em->flush();

        return $placement;
    }

    private static function url(ParcoursInteractif $p): string
    {
        return '/admin/parcours/'.$p->getParcours()->getId().'/interactifs/'.$p->getId().'/config';
    }

    /** @return array<string, mixed> données passées au module de l'admin */
    private static function donnees(Crawler $crawler): array
    {
        return json_decode($crawler->filter('#config-donnees')->text(), true, flags: \JSON_THROW_ON_ERROR);
    }

    public function testOngletEditeurAvecLaPageDuJeuSurLeSousDomaineDesInteractifs(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $interactif = $this->interactif();
        $media = (new Media())->setFichier('editeur-'.bin2hex(random_bytes(3)).'.webp')->setNomOriginal('a.webp')->setTypeMime('image/webp')->setTaille(10)->setTitre('Plan du musée');
        $this->em->persist($media);
        $this->em->flush();
        $placement = $this->placement($interactif);

        $crawler = $this->client->request('GET', self::url($placement).'?onglet=editeur');
        $this->assertResponseIsSuccessful();
        $this->assertSame('true', $crawler->filter('#onglet-editeur')->attr('aria-selected'));
        $this->assertStringStartsWith('Éditeur du jeu', trim($crawler->filter('#onglet-editeur')->text()));
        $iframe = $crawler->filter('#panneau-editeur iframe');
        $dossier = 'http://interactif.localhost:8002/interactifs/'.$interactif->getId()->toRfc4122().'/';
        $this->assertSame($dossier.'editeur/index.html?admin='.rawurlencode('http://localhost'), $iframe->attr('data-src'));
        $this->assertSame('allow-scripts allow-same-origin', $iframe->attr('sandbox'), 'ni formulaires, ni fenêtres, ni navigation de l\'admin');
        $this->assertNull($iframe->attr('src'), 'chargée à l\'ouverture de l\'onglet seulement');

        $editeur = self::donnees($crawler)['editeur'];
        $this->assertSame('http://interactif.localhost:8002', $editeur['origine']);
        $this->assertSame(['adresse', 'origine', 'secrets', 'medias', 'schema', 'erreurs'], array_keys($editeur));
        $this->assertFalse($editeur['secrets'], 'sans déclaration, les secrets restent masqués pour l\'éditeur (#412)');
        $this->assertSame(['editeur' => ['page' => 'editeur/index.html']], $editeur['schema']['x-navinum']);
        $this->assertSame('navinum-media', $editeur['schema']['properties']['image']['format'], 'schéma tel que déclaré');
        $this->assertContains(['valeur' => $media->getAdresse(), 'titre' => 'Plan du musée', 'adresse' => 'http://localhost'.$media->getAdresse(), 'type' => 'image/webp', 'id' => (string) $media->getId()], $editeur['medias']);
        $this->assertStringNotContainsString('sesame', (string) json_encode($editeur), 'aucun secret dans ce que lit l\'éditeur');

        // Page des réglages (#824) : le même éditeur, dans une fenêtre, chargé à l'ouverture seulement
        $crawler = $this->client->request('GET', preg_replace('#/config$#', '/reglages', self::url($placement)));
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('[data-ouvrir-editeur]'));
        $fenetre = $crawler->filter('dialog iframe[data-src*="editeur/index.html"]');
        $this->assertSame($iframe->attr('data-src'), $fenetre->attr('data-src'));
        $this->assertSame('allow-scripts allow-same-origin', $fenetre->attr('sandbox'));
        $this->assertNull($fenetre->attr('src'));
        $donnees = json_decode($crawler->filter('#reglages-donnees')->text(), true);
        $this->assertFalse($donnees['editeur']['secrets'], 'la page masque les secrets avant de les donner à l\'éditeur');
        $this->assertStringNotContainsString('sesame', (string) json_encode($donnees['editeur']));

        // Configuration de l'interactif : même onglet
        $crawler = $this->client->request('GET', '/admin/interactifs/'.$interactif->getId().'/configuration');
        $this->assertCount(1, $crawler->filter('#onglet-editeur'));
    }

    /** #412 : un éditeur qui place des zones secrètes les reçoit en clair, s'il le déclare (le reste ne change pas). */
    public function testSecretsEnClairPourLEditeurQuiLeDeclare(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $schema = self::SCHEMA;
        $schema['x-navinum']['editeur']['secrets'] = true;
        $placement = $this->placement($this->interactif($schema));

        $crawler = $this->client->request('GET', self::url($placement).'?onglet=editeur');
        $this->assertResponseIsSuccessful();
        $this->assertTrue(self::donnees($crawler)['editeur']['secrets']);
    }

    public function testSansDeclarationPasDOngletEtOngletInconnuRamenéAGeneral(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $schema = self::SCHEMA;
        unset($schema['x-navinum']);
        $placement = $this->placement($this->interactif($schema));

        $crawler = $this->client->request('GET', self::url($placement).'?onglet=editeur');
        $this->assertResponseIsSuccessful();
        $this->assertCount(0, $crawler->filter('#onglet-editeur, #panneau-editeur, iframe'));
        $this->assertSame('true', $crawler->filter('#onglet-general')->attr('aria-selected'));
        $this->assertNull(self::donnees($crawler)['editeur']);
    }

    public function testPageAbsenteOuInteractifExterneSignales(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $interactif = $this->interactif(page: false);
        $placement = $this->placement($interactif);

        $crawler = $this->client->request('GET', self::url($placement).'?onglet=editeur');
        $this->assertSelectorTextContains('#editeur-indisponible', 'La page de l\'éditeur (editeur/index.html) est absente du dossier du jeu');
        $this->assertCount(0, $crawler->filter('iframe'));
        $this->assertNull(self::donnees($crawler)['editeur']);

        $interactif->setEmplacement(Interactif::EMPLACEMENT_EXTERNE)->setUrlFichierInteractif('https://jeu.example/index.html');
        $this->em->flush();
        $crawler = $this->client->request('GET', self::url($placement).'?onglet=editeur');
        $this->assertSelectorTextContains('#editeur-indisponible', 'ne s\'ouvre que pour un interactif hébergé');
        $this->assertCount(0, $crawler->filter('iframe'));
    }

    public function testInteractifsSurLOrigineDeLAdminRefuses(): void
    {
        $interactif = $this->interactif();
        $c = $this->client->getContainer();
        // INTERACTIFS_URL mal réglé (même origine que l'admin) : l'iframe `allow-same-origin` sortirait de son bac à sable
        $editeurs = new EditeurInteractif($c->get(MediasConfiguration::class), (string) $c->getParameter('kernel.project_dir'), 'https://musee.example/');
        $vue = $editeurs->vue($interactif, self::SCHEMA, 'https://musee.example');
        $this->assertArrayNotHasKey('adresse', $vue);
        $this->assertStringContainsString('autre origine que l\'admin', $vue['erreur']);
        $this->assertArrayHasKey('adresse', $editeurs->vue($interactif, self::SCHEMA, 'https://admin.musee.example'));
    }

    public function testConfigurationProposeeInvalideRefuseeParLeServeur(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $placement = $this->placement($this->interactif());
        $crawler = $this->client->request('GET', self::url($placement));
        $token = $crawler->filter('#config-form input[name="_token"]')->attr('value');

        // Ce qu'un éditeur fautif ferait reporter dans les onglets : hors bornes, image inconnue, clé inattendue
        $this->client->request('POST', self::url($placement), ['_token' => $token, 'config' => json_encode(['nb' => 9, 'image' => '/medias/inconnue.webp', 'code' => '•••'])]);
        $this->assertResponseStatusCodeSame(200);
        $this->assertSelectorTextContains('#config-erreurs-serveur', 'Nombre');
        $this->assertSelectorTextContains('#config-erreurs-serveur', 'introuvable dans la médiathèque');
        $this->em->clear();
        $this->assertNull($this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig(), 'rien d\'enregistré');

        // Erreurs du serveur transmises à l'éditeur (api.editeur.lire().erreurs)
        $erreurs = self::donnees($this->client->getCrawler())['editeur']['erreurs'];
        $this->assertNotEmpty($erreurs);
        $this->assertStringContainsString('introuvable dans la médiathèque', implode(' ', $erreurs));
    }

    /** Schéma avec un onglet montré par l'aperçu et un autre sans, champ secret compris (#580). */
    private const SCHEMA_APERCU = [
        'type' => 'object',
        'x-navinum' => ['apercu' => ['page' => 'editeur/index.html', 'onglets' => ['textes']], 'ui' => ['onglets' => [
            ['id' => 'textes', 'titre' => 'Textes', 'champs' => ['image', 'code']],
            ['id' => 'nombres', 'titre' => 'Nombres', 'champs' => ['nb']],
        ]]],
        'properties' => self::SCHEMA['properties'],
    ];

    /** #580 : page du jeu à côté du formulaire, sur les onglets déclarés, avec de quoi montrer les images. */
    public function testApercuDuJeuACoteDesOngletsDeclares(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $interactif = $this->interactif(self::SCHEMA_APERCU);
        $media = (new Media())->setFichier('apercu-'.bin2hex(random_bytes(3)).'.webp')->setNomOriginal('a.webp')->setTypeMime('image/webp')->setTaille(10)->setTitre('Plan du musée');
        $this->em->persist($media);
        $this->em->flush();
        $placement = $this->placement($interactif);

        foreach ([self::url($placement), '/admin/interactifs/'.$interactif->getId().'/configuration'] as $url) {
            $crawler = $this->client->request('GET', $url);
            $this->assertResponseIsSuccessful();
            $iframe = $crawler->filter('#config-apercu iframe');
            $this->assertSame('http://interactif.localhost:8002/interactifs/'.$interactif->getId()->toRfc4122().'/editeur/index.html?admin='.rawurlencode('http://localhost'), $iframe->attr('data-src'));
            $this->assertSame('allow-scripts allow-same-origin', $iframe->attr('sandbox'));
            $this->assertNull($iframe->attr('src'), 'chargée quand l\'aperçu s\'affiche seulement');
            $this->assertSame(['textes'], $crawler->filter('[data-apercu-bascule]')->each(static fn ($b) => $b->attr('data-apercu-bascule')));
            $this->assertCount(0, $crawler->filter('#onglet-editeur'), 'l\'aperçu n\'ouvre pas d\'onglet');
        }

        $donnees = self::donnees($crawler);
        $this->assertSame(['onglets', 'origine', 'medias'], array_keys($donnees['apercu']));
        $this->assertSame('http://interactif.localhost:8002', $donnees['apercu']['origine']);
        $this->assertSame('http://localhost'.$media->getAdresse(), $donnees['apercu']['medias']['valeurs'][$media->getAdresse()]);
        $this->assertSame('http://localhost'.$media->getAdresse(), $donnees['apercu']['medias']['textes'][(string) $media->getId()]);
        $this->assertStringNotContainsString('sesame', (string) json_encode($donnees['apercu']));
        $textes = array_values(array_filter($donnees['onglets'], static fn (array $o): bool => 'textes' === $o['id']))[0];
        $this->assertTrue($textes['schema']['properties']['image']['x-navinum']['media'], 'image reconnue par l\'admin, à donner en adresse absolue');
        $this->assertTrue($textes['schema']['properties']['code']['x-navinum']['secret'], 'secret reconnu par l\'admin, à retirer');
    }

    public function testApercuIndisponibleOuNonDeclare(): void
    {
        $this->client = static::createClient();
        $this->login($this->client);
        $interactif = $this->interactif(self::SCHEMA_APERCU, page: false);
        $placement = $this->placement($interactif);

        $crawler = $this->client->request('GET', self::url($placement));
        $this->assertCount(1, $crawler->filter('[data-apercu-indisponible]'));
        $this->assertSelectorTextContains('#panneau-textes [data-apercu-indisponible]', 'La page de l\'aperçu (editeur/index.html) est absente du dossier du jeu');
        $this->assertCount(0, $crawler->filter('iframe, [data-apercu-bascule]'));
        $this->assertNull(self::donnees($crawler)['apercu']);

        $interactif->setEmplacement(Interactif::EMPLACEMENT_EXTERNE)->setUrlFichierInteractif('https://jeu.example/index.html');
        $this->em->flush();
        $this->client->request('GET', self::url($placement));
        $this->assertSelectorTextContains('[data-apercu-indisponible]', 'L\'aperçu du jeu ne s\'ouvre que pour un interactif hébergé');

        $crawler = $this->client->request('GET', self::url($this->placement($this->interactif())));
        $this->assertCount(0, $crawler->filter('#config-apercu, [data-apercu-indisponible]'), 'sans déclaration, rien ne change');
        $this->assertNull(self::donnees($crawler)['apercu']);
    }

    public function testOrganisateurLimiteASesExpositions(): void
    {
        $this->client = static::createClient();
        $interactif = $this->interactif();
        $mien = (new Organisateur())->setLibelle('Org A '.bin2hex(random_bytes(3)));
        $autre = (new Organisateur())->setLibelle('Org B '.bin2hex(random_bytes(3)));
        $this->em->persist($mien);
        $this->em->persist($autre);
        $this->em->flush();
        $chezMoi = $this->placement($interactif, $mien);
        $ailleurs = $this->placement($interactif, $autre);
        $this->login($this->client, User::ROLE_ORGANISATEUR, $mien);

        $crawler = $this->client->request('GET', self::url($chezMoi).'?onglet=editeur');
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('#panneau-editeur iframe'));
        $this->client->request('GET', self::url($ailleurs).'?onglet=editeur');
        $this->assertResponseStatusCodeSame(403);
        $this->client->request('GET', '/admin/interactifs/'.$interactif->getId().'/configuration?onglet=editeur');
        $this->assertResponseStatusCodeSame(403);
    }
}
