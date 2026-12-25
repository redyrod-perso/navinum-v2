<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Entity\Media;
use App\Entity\PageLegale;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\User;
use App\Entity\Visiteur;
use App\Service\AdressesMedias;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Uid\Uuid;

/** Médiathèque de l'admin (#83) : envoi, contrôles, miniature, SVG nettoyé, utilisations, droits, adresses. */
class MediathequeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $dossier;
    /** @var list<string> */
    private array $temporaires = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->dossier = (string) static::getContainer()->getParameter('app.medias_dir');
    }

    protected function tearDown(): void
    {
        foreach ($this->temporaires as $fichier) {
            @unlink($fichier);
        }
        parent::tearDown();
    }

    private function fichier(string $nom, string $contenu): UploadedFile
    {
        $chemin = tempnam(sys_get_temp_dir(), 'media');
        file_put_contents($chemin, $contenu);
        $this->temporaires[] = $chemin;

        return new UploadedFile($chemin, $nom, null, null, true);
    }

    private function png(int $largeur, int $hauteur): string
    {
        $image = imagecreatetruecolor($largeur, $hauteur);
        imagefill($image, 0, 0, imagecolorallocate($image, 231, 111, 81));
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }

    private function jeton(): string
    {
        $crawler = $this->client->request('GET', '/admin/medias');
        $this->assertResponseIsSuccessful();

        return (string) $crawler->filter('form[action$="/admin/medias/envoyer"] input[name=_token]')->attr('value');
    }

    /** Envoi « comme le sélecteur » : réponse JSON. */
    private function envoyer(UploadedFile $fichier, array $infos = []): array
    {
        $this->client->request('POST', '/admin/medias/envoyer', ['_token' => $this->jeton()] + $infos, ['fichier' => $fichier], [
            'HTTP_ACCEPT' => 'application/json', 'HTTP_X_REQUESTED_WITH' => 'XMLHttpRequest',
        ]);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    private function media(string $id): ?Media
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->clear();

        return $em->getRepository(Media::class)->find(Uuid::fromString($id));
    }

    public function testEnvoiDUneImageAvecMiniatureEtInformations(): void
    {
        $this->login($this->client);
        $r = $this->envoyer($this->fichier('Nymphéas.png', $this->png(1200, 800)), [
            'titre' => 'Les Nymphéas', 'texteAlternatif' => 'Bassin aux nymphéas', 'auteur' => 'Claude Monet',
            'source' => 'Wikimedia Commons', 'licence' => 'Domaine public',
        ]);
        $this->assertSame(201, $r['status']);
        $this->assertMatchesRegularExpression('#^/medias/\d{4}/\d{2}/[0-9a-f-]{36}\.png$#', $r['body']['media']['adresse'], 'nom imprévisible, jamais le nom envoyé');
        $this->assertStringEndsWith('-mini.webp', $r['body']['media']['miniature']);

        $media = $this->media($r['body']['media']['id']);
        $this->assertSame(['Les Nymphéas', 'Bassin aux nymphéas', 'Claude Monet', 'Domaine public', 1200, 800, 'image/png', 'Nymphéas.png'],
            [$media->getTitre(), $media->getTexteAlternatif(), $media->getAuteur(), $media->getLicence(), $media->getLargeur(), $media->getHauteur(), $media->getTypeMime(), $media->getNomOriginal()]);
        $this->assertFileExists($this->dossier.'/'.$media->getFichier());
        $this->assertSame(480, getimagesize($this->dossier.'/'.$media->getMiniature())[0], 'miniature de 480 px de large');

        // Petite image : pas de miniature ; titre par défaut = nom du fichier
        $petite = $this->envoyer($this->fichier('icone.png', $this->png(64, 64)));
        $this->assertSame([201, 'icone'], [$petite['status'], $petite['body']['media']['titre']]);
        $this->assertSame($petite['body']['media']['adresse'], $petite['body']['media']['miniature']);

        // Liste du sélecteur, avec recherche
        $this->client->request('GET', '/admin/medias/choisir?q=monet');
        $liste = json_decode((string) $this->client->getResponse()->getContent(), true);
        $this->assertContains($r['body']['media']['id'], array_column($liste['medias'], 'id'));
        $this->assertNotContains($petite['body']['media']['id'], array_column($liste['medias'], 'id'));
    }

    public function testFichiersRefuses(): void
    {
        $this->login($this->client);
        foreach ([
            ['image.png', 'ceci n\'est pas une image', 'Format non accepté'],
            ['page.html', '<html><body>bonjour</body></html>', 'Format non accepté'],
            ['vide.png', '', 'Fichier vide'],
        ] as [$nom, $contenu, $message]) {
            $r = $this->envoyer($this->fichier($nom, $contenu));
            $this->assertSame(400, $r['status'], $nom);
            $this->assertStringContainsString($message, $r['body']['error'], $nom);
        }
        $r = $this->envoyer($this->fichier('geante.png', $this->png(6001, 10)));
        $this->assertStringContainsString('Image trop grande', $r['body']['error']);

        // Sans jeton de sécurité
        $this->client->request('POST', '/admin/medias/envoyer', ['_token' => 'faux'], ['fichier' => $this->fichier('a.png', $this->png(10, 10))], ['HTTP_ACCEPT' => 'application/json']);
        $this->assertResponseStatusCodeSame(403); // jeton invalide : 403 partout dans l'admin (#227)
    }

    public function testSvgNettoye(): void
    {
        $this->login($this->client);
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10" onload="alert(1)">'
            .'<script>alert(2)</script><image xlink:href="https://exemple.test/pixel.png" width="1" height="1"/>'
            .'<circle cx="5" cy="5" r="4" fill="#e76f51"/></svg>';
        $r = $this->envoyer($this->fichier('medaille.svg', $svg));
        $this->assertSame(201, $r['status']);

        $contenu = (string) file_get_contents($this->dossier.'/'.$this->media($r['body']['media']['id'])->getFichier());
        $this->assertStringContainsString('<circle', $contenu);
        foreach (['<script', 'onload', 'alert(', 'exemple.test'] as $interdit) {
            $this->assertStringNotContainsString($interdit, $contenu);
        }
    }

    public function testSuppressionRefuseeTantQueLImageEstUtilisee(): void
    {
        $this->login($this->client);
        $r = $this->envoyer($this->fichier('medaille.png', $this->png(600, 600)));
        $id = $r['body']['media']['id'];
        $media = $this->media($id);

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $medaille = (new Medaille())->setLibelle('Médaille test '.bin2hex(random_bytes(3)))->setImage($media->getAdresse());
        $em->persist($medaille);
        $em->flush();

        $crawler = $this->client->request('GET', '/admin/medias/'.$id);
        $this->assertSelectorTextContains('main', 'Médaille « '.$medaille->getLibelle().' »');
        $jeton = (string) $crawler->filter('form[action$="/supprimer"] input[name=_token]')->attr('value');

        $this->client->request('POST', '/admin/medias/'.$id.'/supprimer', ['_token' => $jeton]);
        $this->assertNotNull($this->media($id), 'image utilisée : non supprimée');

        // Le client a redémarré le noyau : gestionnaire d'entités du conteneur courant (Symfony 8.2 détache les entités
        // de l'ancien à son arrêt, un flush n'y écrirait rien)
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->getRepository(Medaille::class)->find($medaille->getId())->setImage(null);
        $em->flush();
        $this->client->request('POST', '/admin/medias/'.$id.'/supprimer', ['_token' => $jeton]);
        $this->assertResponseRedirects('/admin/medias');
        $this->assertNull($this->media($id));
        $this->assertFileDoesNotExist($this->dossier.'/'.$media->getFichier());
        $this->assertFileDoesNotExist($this->dossier.'/'.$media->getMiniature());
    }

    public function testImageDeLaConfigurationDUnJeuNonSupprimee(): void
    {
        $this->login($this->client);
        $id = $this->envoyer($this->fichier('fond.png', $this->png(600, 400)))['body']['media']['id'];
        $adresse = $this->media($id)->getAdresse();

        // Jeu dont la configuration a un champ image (format navinum-media), rempli par l'admin et par une étape
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $s = bin2hex(random_bytes(3));
        $schema = ['type' => 'object', 'properties' => ['scenes' => ['type' => 'array', 'items' => [
            'type' => 'object', 'properties' => ['image' => ['type' => 'string', 'format' => 'navinum-media']],
        ]]]];
        $jeu = (new Interactif())->setLibelle('Jeu '.$s)->setVariable(json_encode($schema))
            ->setConfiguration(['scenes' => [['image' => $adresse]]]);
        $parcours = (new Parcours())->setLibelle('Parcours '.$s);
        $etape = (new ParcoursInteractif($parcours, $jeu))->setConfig(['scenes' => [['image' => $adresse]]]);
        foreach ([$jeu, $parcours, $etape] as $entite) {
            $em->persist($entite);
        }
        $em->flush();

        $utilisations = static::getContainer()->get(Mediatheque::class)->utilisations($this->media($id));
        $this->assertContains('Configuration de l’interactif « Jeu '.$s.' »', $utilisations);
        $this->assertContains('Étape « Jeu '.$s.' » du parcours « Parcours '.$s.' »', $utilisations);

        $crawler = $this->client->request('GET', '/admin/medias/'.$id);
        $jeton = (string) $crawler->filter('form[action$="/supprimer"] input[name=_token]')->attr('value');
        $this->client->request('POST', '/admin/medias/'.$id.'/supprimer', ['_token' => $jeton]);
        $this->assertNotNull($this->media($id), 'image utilisée par un jeu : non supprimée');
    }

    /** Champs d'image des entités comptés comme une utilisation : classe, champ, libellé affiché. */
    private const CHAMPS_IMAGE = [
        [Medaille::class, 'image', 'Médaille'],
        [Interactif::class, 'logo', 'Interactif'],
        [Interactif::class, 'image1', 'Interactif'],
        [Interactif::class, 'image2', 'Interactif'],
        [Interactif::class, 'image3', 'Interactif'],
        [Interactif::class, 'url_illustration', 'Interactif'],
        [Exposition::class, 'logo', 'Exposition'],
        [Exposition::class, 'url_illustration', 'Exposition'],
        [Parcours::class, 'image', 'Parcours'],
    ];

    /** @return iterable<string, array{class-string, string, string}> */
    public static function champsImage(): iterable
    {
        foreach (self::CHAMPS_IMAGE as [$classe, $champ, $libelle]) {
            yield $libelle.'.'.$champ => [$classe, $champ, $libelle];
        }
    }

    /** Demande la suppression depuis la page de l'image ; vrai si elle est encore là. */
    private function gardeeApresSuppression(string $id): bool
    {
        $crawler = $this->client->request('GET', '/admin/medias/'.$id);
        $jeton = (string) $crawler->filter('form[action$="/supprimer"] input[name=_token]')->attr('value');
        $this->client->request('POST', '/admin/medias/'.$id.'/supprimer', ['_token' => $jeton]);

        return null !== $this->media($id);
    }

    /** #612 : chaque champ d'image d'une entité est listé et empêche la suppression, jusqu'à ce qu'il soit vidé. */
    #[DataProvider('champsImage')]
    public function testChampDImageCompteCommeUneUtilisation(string $classe, string $champ, string $libelle): void
    {
        $this->login($this->client);
        $id = $this->envoyer($this->fichier('image.png', $this->png(600, 400)))['body']['media']['id'];
        $adresse = $this->media($id)->getAdresse();
        $setter = 'set'.str_replace('_', '', ucwords($champ, '_'));

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $nom = 'Image '.bin2hex(random_bytes(3));
        $entite = (new $classe())->setLibelle($nom);
        $entite->$setter($adresse);
        $em->persist($entite);
        $em->flush();

        $this->assertSame([$libelle.' « '.$nom.' »'], static::getContainer()->get(Mediatheque::class)->utilisations($this->media($id)));
        $this->assertTrue($this->gardeeApresSuppression($id), 'image utilisée : non supprimée');

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->getRepository($classe)->find($entite->getId())->$setter(null);
        $em->flush();
        $this->assertFalse($this->gardeeApresSuppression($id), 'image libérée : supprimée');
    }

    /** #612 : garde-fou, un champ d'image ajouté à une entité doit être compté (ou écarté ici, avec sa raison). */
    public function testAucunChampDImageOublie(): void
    {
        $ecartes = [Visiteur::class.'.url_avatar']; // nom d'un avatar du portail (ProfilVisiteur::AVATARS), pas une image
        // Étape (#650) : elle a besoin d'un parcours et d'un interactif, voir testImageDUneEtapeNonSupprimee
        $attendus = [ParcoursInteractif::class.'.image', ...array_map(static fn (array $c): string => $c[0].'.'.$c[1], self::CHAMPS_IMAGE), ...$ecartes];

        $trouves = [];
        foreach (static::getContainer()->get(EntityManagerInterface::class)->getMetadataFactory()->getAllMetadata() as $meta) {
            foreach ($meta->getFieldNames() as $champ) {
                if (\in_array($meta->getTypeOfField($champ), ['string', 'text'], true)
                    && 1 === preg_match('/image|logo|illustration|photo|avatar|vignette|miniature|icone|affiche|banniere/i', $champ)
                    && Media::class !== $meta->getName()) {
                    $trouves[] = $meta->getName().'.'.$champ;
                }
            }
        }
        $this->assertEqualsCanonicalizing($attendus, $trouves, 'champ d\'image à ajouter à Mediatheque::utilisations() et à CHAMPS_IMAGE');
    }

    /** #612 : images des valeurs par défaut du schéma d'un interactif (champ image et texte mis en forme). */
    public function testImageDesValeursParDefautDUnInteractifNonSupprimee(): void
    {
        $this->login($this->client);
        $fond = $this->envoyer($this->fichier('fond.png', $this->png(20, 20)))['body']['media']['id'];
        $citee = $this->envoyer($this->fichier('citee.png', $this->png(20, 20)))['body']['media']['id'];
        $autre = $this->envoyer($this->fichier('autre.png', $this->png(20, 20)))['body']['media']['id'];

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $nom = 'Jeu '.bin2hex(random_bytes(3));
        $em->persist((new Interactif())->setLibelle($nom)->setVariable((string) json_encode(['type' => 'object', 'properties' => [
            'fond' => ['type' => 'string', 'format' => 'navinum-media', 'default' => $this->media($fond)->getAdresse()],
            'texte' => ['type' => 'string', 'format' => 'navinum-texte', 'default' => '<p><img data-media="'.$citee.'" alt="Citée"></p>'],
        ]])));
        $em->flush();

        $mediatheque = static::getContainer()->get(Mediatheque::class);
        foreach ([$fond, $citee] as $id) {
            $this->assertSame(['Valeurs par défaut de l’interactif « '.$nom.' »'], $mediatheque->utilisations($this->media($id)));
        }
        $this->assertSame([], $mediatheque->utilisations($this->media($autre)));
        foreach ([$fond, $citee] as $id) {
            $this->assertTrue($this->gardeeApresSuppression($id));
        }
        $this->assertFalse($this->gardeeApresSuppression($autre));
    }

    /** #612 : image citée dans le Markdown d'une page légale. */
    public function testImageDUnePageLegaleNonSupprimee(): void
    {
        $this->login($this->client);
        $id = $this->envoyer($this->fichier('schema.png', $this->png(20, 20)))['body']['media']['id'];
        $adresse = $this->media($id)->getAdresse();

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $page = $em->getRepository(PageLegale::class)->findOneBy(['code' => PageLegale::CONDITIONS]) ?? new PageLegale(PageLegale::CONDITIONS);
        $em->persist($page->setContenu("Voir le plan :\n\n![Plan](".$adresse.')'));
        $em->flush();

        $this->assertSame(['Page légale « Conditions d\'utilisation »'], static::getContainer()->get(Mediatheque::class)->utilisations($this->media($id)));
        $this->assertTrue($this->gardeeApresSuppression($id));
    }

    public function testDroitsDesOrganisateurs(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR);
        $r = $this->envoyer($this->fichier('affiche.png', $this->png(100, 100)), ['titre' => 'Affiche']);
        $this->assertSame(201, $r['status'], 'un organisateur peut envoyer');

        $crawler = $this->client->request('GET', '/admin/medias/'.$r['body']['media']['id']);
        $this->assertResponseIsSuccessful();
        $this->assertCount(0, $crawler->filter('form[action$="/supprimer"]'), 'pas de bouton de suppression');
        $this->client->request('POST', '/admin/medias/'.$r['body']['media']['id'].'/supprimer', ['_token' => 'x']);
        $this->assertResponseStatusCodeSame(403);
    }

    public function testAccesRefuseSansCompte(): void
    {
        $this->client->request('GET', '/admin/medias/choisir');
        $this->assertResponseRedirects();
    }

    public function testChampImageDuFormulaireDeMedaille(): void
    {
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/medailles/new');
        $this->assertCount(1, $crawler->filter('[data-selecteur-image] input[name="medaille[image]"]'));
        $this->assertCount(1, $crawler->filter('#selecteur-media'), 'sélecteur de la médiathèque présent');

        $form = $crawler->selectButton('Enregistrer')->form([
            'medaille[libelle]' => 'Médaille piégée '.bin2hex(random_bytes(3)),
            'medaille[image]' => 'javascript:alert(1)',
        ]);
        $this->client->submit($form);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('.invalid-feedback', 'Adresse d\'image non autorisée');
    }

    public function testAdressesAbsoluesPourLesInteractifsEtWebhooks(): void
    {
        $adresses = static::getContainer()->get(AdressesMedias::class);
        $pile = static::getContainer()->get(RequestStack::class);
        $pile->push(Request::create('https://musee.exemple/api/launch/x'));
        try {
            $this->assertSame('https://musee.exemple/medias/2026/11/a.webp', $adresses->absolue('/medias/2026/11/a.webp'));
            $this->assertSame('https://cdn.exemple/b.png', $adresses->absolue('https://cdn.exemple/b.png'));
            $this->assertNull($adresses->absolue(null));
            $this->assertNull($adresses->absolue(''));
        } finally {
            $pile->pop();
        }
        // Hors requête (worker, commande) : adresse du site (DEFAULT_URI)
        $this->assertMatchesRegularExpression('#^https?://[^/]+/medias/c\.png$#', $adresses->absolue('/medias/c.png'));
    }

    /** #650 : l'image propre à une étape, même citée par sa miniature, ne peut pas être supprimée. */
    public function testImageDUneEtapeNonSupprimee(): void
    {
        $this->login($this->client);
        $id = $this->envoyer($this->fichier('etape.png', $this->png(600, 400)))['body']['media']['id'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $s = bin2hex(random_bytes(3));
        $jeu = (new Interactif())->setLibelle('Jeu '.$s);
        $parcours = (new Parcours())->setLibelle('Parcours '.$s);
        $etape = (new ParcoursInteractif($parcours, $jeu))->setTitre('Étape '.$s);
        array_map($em->persist(...), [$jeu, $parcours, $etape]);
        $em->flush();
        $adresses = [$this->media($id)->getAdresse(), $this->media($id)->getAdresseMiniature()];

        foreach ($adresses as $adresse) {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $em->find(ParcoursInteractif::class, $etape->getId())->setImage($adresse);
            $em->flush();
            $this->assertSame(['Image de l’étape « Étape '.$s.' » du parcours « Parcours '.$s.' »'], static::getContainer()->get(Mediatheque::class)->utilisations($this->media($id)));
            $this->assertTrue($this->gardeeApresSuppression($id), 'image utilisée : non supprimée');
        }

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->find(ParcoursInteractif::class, $etape->getId())->setImage(null);
        $em->flush();
        $this->assertFalse($this->gardeeApresSuppression($id), 'image libérée : supprimée');
    }

    /** #597 : une image utilisée par la scène d'une exposition ou d'une étape ne peut pas être supprimée. */
    public function testImageDUneSceneNonSupprimee(): void
    {
        $this->login($this->client);
        $sol = $this->envoyer($this->fichier('sol.png', $this->png(20, 20)))['body']['media']['id'];
        $objet = $this->envoyer($this->fichier('objet.png', $this->png(20, 20)))['body']['media']['id'];
        $autre = $this->envoyer($this->fichier('autre.png', $this->png(20, 20)))['body']['media']['id'];
        $adresses = array_map(fn (string $id): string => $this->media($id)->getAdresse(), [$sol, $objet]);

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $s = bin2hex(random_bytes(3));
        $exposition = (new Exposition())->setLibelle('Expo '.$s)->setScene(['sol' => ['image' => $adresses[0]], 'objets' => [['image' => $adresses[1]]]]);
        $jeu = (new Interactif())->setLibelle('Jeu '.$s);
        $parcours = (new Parcours())->setLibelle('Parcours '.$s);
        $etape = (new ParcoursInteractif($parcours, $jeu))->setTitre('Étape '.$s)->setScene(['objets' => [['image' => $adresses[1]]]]);
        foreach ([$exposition, $jeu, $parcours, $etape] as $entite) {
            $em->persist($entite);
        }
        $em->flush();

        $mediatheque = static::getContainer()->get(Mediatheque::class);
        $this->assertSame(['Scène de l’exposition « Expo '.$s.' »'], $mediatheque->utilisations($this->media($sol)));
        $this->assertSame(['Scène de l’exposition « Expo '.$s.' »', 'Scène de l’étape « Étape '.$s.' » du parcours « Parcours '.$s.' »'], $mediatheque->utilisations($this->media($objet)));
        $this->assertSame([], $mediatheque->utilisations($this->media($autre)));

        foreach ([$sol => true, $objet => true, $autre => false] as $id => $gardee) {
            $crawler = $this->client->request('GET', '/admin/medias/'.$id);
            $jeton = (string) $crawler->filter('form[action$="/supprimer"] input[name=_token]')->attr('value');
            $this->client->request('POST', '/admin/medias/'.$id.'/supprimer', ['_token' => $jeton]);
            $this->assertSame($gardee, null !== $this->media($id));
        }
    }
}
