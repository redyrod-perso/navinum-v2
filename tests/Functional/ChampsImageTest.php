<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Media;
use App\Service\AdressesMedias;
use App\Service\ConfigSchema;
use App\Service\ManifestImporter;
use App\Service\MediasConfiguration;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Uid\Uuid;

/**
 * #594 : un champ image (`"format": "navinum-media"`) est trouvé partout où le schéma permet de le déclarer, comme les
 * options `x-navinum` (#589). Une forme de déclaration par cas ; les endroits refusés sont dans ParcoursSchemaTest.
 */
final class ChampsImageTest extends KernelTestCase
{
    use DatabaseTestTrait;

    private const IMAGE = ['type' => 'string', 'title' => 'Image', 'format' => 'navinum-media'];

    private Media $media;
    private string $id;
    private string $dossier;

    protected function setUp(): void
    {
        self::bootKernel();
        $racine = (string) static::getContainer()->getParameter('kernel.project_dir');
        $source = $racine.'/interactifs/sept-differences/public/medailles/eclair.jpg';
        $this->id = Uuid::v7()->toRfc4122();
        $this->dossier = $racine.'/public/interactifs/'.$this->id;
        (new Filesystem())->copy($source, $this->dossier.'/images/photo.jpg');
        $fichier = tempnam(sys_get_temp_dir(), 'media').'.jpg';
        copy($source, $fichier);
        $this->media = static::getContainer()->get(Mediatheque::class)->enregistrer(new UploadedFile($fichier, 'eclair.jpg', null, null, true), ['titre' => 'Affiche '.bin2hex(random_bytes(3))]);
    }

    protected function tearDown(): void
    {
        (new Filesystem())->remove($this->dossier);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        if (null !== ($interactif = $em->find(Interactif::class, $this->id))) {
            $em->remove($interactif);
            $em->flush();
        }
        static::getContainer()->get(Mediatheque::class)->supprimer($em->find(Media::class, $this->media->getId()));
        parent::tearDown();
    }

    /** @return iterable<string, array{0: array, 1: array}> schéma, configuration dont l'unique image vaut « IMAGE » */
    public static function formes(): iterable
    {
        $objet = static fn (array $proprietes, array $racine = []): array => ['type' => 'object', 'properties' => $proprietes] + $racine;
        $liste = static fn (array $items): array => ['type' => 'array', 'items' => $items];
        $libre = static fn (array $sous): array => ['type' => 'object', 'additionalProperties' => $sous];
        $ref = static fn (string $nom): array => ['$ref' => '#/definitions/'.$nom];
        $fiche = $objet(['nom' => ['type' => 'string'], 'image' => self::IMAGE]);
        $valeur = ['nom' => 'n', 'image' => 'IMAGE'];

        yield 'properties' => [$objet(['a' => $fiche]), ['a' => $valeur]];
        yield 'items' => [$objet(['l' => $liste($fiche)]), ['l' => [$valeur]]];
        yield 'items par rang' => [$objet(['l' => $liste([['type' => 'string'], $fiche])]), ['l' => ['x', $valeur]]];
        yield 'additionalProperties' => [$objet(['parNom' => $libre($fiche)]), ['parNom' => ['nord' => $valeur]]];
        yield 'additionalProperties, champ image lui-même' => [$objet(['parNom' => $libre(self::IMAGE)]), ['parNom' => ['nord' => 'IMAGE']]];
        yield 'additionalProperties, clés numériques' => [$objet(['parNom' => $libre($fiche)]), ['parNom' => [0 => $valeur]]];
        yield 'référence' => [$objet(['a' => $ref('image')], ['definitions' => ['image' => self::IMAGE]]), ['a' => 'IMAGE']];
        yield 'référence, titre à côté' => [$objet(['a' => $ref('image') + ['title' => 'Affiche']], ['definitions' => ['image' => self::IMAGE]]), ['a' => 'IMAGE']];
        yield 'référence dans une liste' => [$objet(['l' => $liste($ref('fiche'))], ['definitions' => ['fiche' => $fiche]]), ['l' => [$valeur]]];
        yield 'référence dans des clés libres' => [$objet(['parNom' => $libre($ref('fiche'))], ['definitions' => ['fiche' => $fiche]]), ['parNom' => ['nord' => $valeur]]];
        yield 'référence dans $defs' => [$objet(['a' => ['$ref' => '#/$defs/image']], ['$defs' => ['image' => self::IMAGE]]), ['a' => 'IMAGE']];
        yield 'suite de références' => [$objet(['a' => $ref('un')], ['definitions' => ['un' => $ref('deux'), 'deux' => $ref('image'), 'image' => self::IMAGE]]), ['a' => 'IMAGE']];
        yield 'référence récursive' => [
            $objet(['arbre' => $ref('noeud')], ['definitions' => ['noeud' => $objet(['image' => self::IMAGE, 'branches' => $liste($ref('noeud'))])]]),
            ['arbre' => ['branches' => [['branches' => [['image' => 'IMAGE']]]]]],
        ];
        yield 'référence à la racine' => [$objet(['image' => self::IMAGE, 'suite' => ['$ref' => '#']]), ['suite' => ['suite' => ['image' => 'IMAGE']]]];
    }

    /** @return iterable<string, array{0: array}> */
    public static function schemas(): iterable
    {
        foreach (self::formes() as $nom => [$schema]) {
            yield $nom => [$schema];
        }
    }

    #[DataProvider('formes')]
    public function testImageTrouveeDansChaqueForme(array $schema, array $config): void
    {
        $adresse = $this->media->getAdresse();
        $medias = static::getContainer()->get(MediasConfiguration::class);
        $interactif = $this->importer($schema);

        $this->assertSame([], $medias->erreurs($schema, self::avec($config, $adresse), $interactif));
        $this->assertSame([], $medias->erreurs($schema, self::avec($config, 'images/photo.jpg'), $interactif));
        $this->assertSame(['Image « /medias/inconnue.jpg » introuvable dans la médiathèque.'], $medias->erreurs($schema, self::avec($config, '/medias/inconnue.jpg'), $interactif));
        $this->assertSame(self::avec($config, (string) static::getContainer()->get(AdressesMedias::class)->absolue($adresse)), $medias->publique($interactif, self::avec($config, $adresse)), 'adresse absolue pour le jeu');

        $interactif->setConfiguration(self::avec($config, $adresse));
        static::getContainer()->get(EntityManagerInterface::class)->flush();
        $this->assertSame(['Configuration de l’interactif « '.$interactif->getLibelle().' »'], static::getContainer()->get(Mediatheque::class)->utilisations($this->media), 'image utilisée : non supprimable');
    }

    #[DataProvider('schemas')]
    public function testImageProposeeDansLeFormulaire(array $schema): void
    {
        $formulaire = static::getContainer()->get(MediasConfiguration::class)->schemaEditeur($schema, $this->importer($schema));
        $this->assertStringNotContainsString('navinum-media', (string) json_encode($formulaire));
        $listes = [];
        $chercher = static function (array $noeud) use (&$chercher, &$listes): void {
            if (\is_array($noeud['enum'] ?? null)) {
                $listes[] = $noeud['enum'];
            }
            array_map($chercher, array_filter($noeud, \is_array(...)));
        };
        $chercher($formulaire);
        $this->assertCount(1, $listes);
        $this->assertContains($this->media->getAdresse(), $listes[0]);
    }

    /** Valeur par défaut du champ lui-même, où qu'il soit déclaré : vérifiée à l'import, proposée dans l'admin. */
    #[DataProvider('schemas')]
    public function testImageParDefautDansChaqueForme(array $schema): void
    {
        $avecDefaut = static function (array $noeud, string $defaut) use (&$avecDefaut): array {
            return (MediasConfiguration::estMedia($noeud) ? ['default' => $defaut] : []) + array_map(static fn (mixed $v): mixed => \is_array($v) ? $avecDefaut($v, $defaut) : $v, $noeud);
        };
        $this->verifierDefaut($avecDefaut($schema, 'images/photo.jpg'), $avecDefaut($schema, 'images/absente.jpg'));
    }

    /** Valeur par défaut de la configuration entière : elle contient l'image, à la place que lui donne chaque forme. */
    #[DataProvider('formes')]
    public function testImageDansLeDefautDUnParent(array $schema, array $config): void
    {
        $this->verifierDefaut(['default' => self::avec($config, 'images/photo.jpg')] + $schema, ['default' => self::avec($config, 'images/absente.jpg')] + $schema);
    }

    /** Un `default` écrit à côté d'une `$ref` entre dans la configuration par défaut : vérifié aussi. */
    public function testImageParDefautACoteDUneReference(): void
    {
        $schema = static fn (string $defaut): array => ['type' => 'object', 'properties' => ['a' => ['$ref' => '#/definitions/image', 'default' => $defaut]], 'definitions' => ['image' => self::IMAGE]];
        $this->assertSame(['a' => 'images/photo.jpg'], ConfigSchema::defaults($schema('images/photo.jpg')));
        $this->verifierDefaut($schema('images/photo.jpg'), $schema('images/absente.jpg'));
    }

    private function verifierDefaut(array $present, array $absent): void
    {
        $catalogue = static::getContainer()->get(MediasConfiguration::class)->catalogue($present, $this->importer($present));
        $this->assertSame('images/photo.jpg', $catalogue[0]['valeur'], 'image livrée proposée');
        try {
            $this->importer($absent);
            $this->fail('manifeste accepté');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('Image « images/absente.jpg » : fichier introuvable dans le dossier du jeu', $e->getMessage());
        }
    }

    private function importer(array $schema): Interactif
    {
        return static::getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $this->id, 'libelle' => 'Image '.$this->id, 'configSchema' => $schema]))[0];
    }

    private static function avec(array $config, string $image): array
    {
        array_walk_recursive($config, static function (mixed &$v) use ($image): void {
            $v = 'IMAGE' === $v ? $image : $v;
        });

        return $config;
    }
}
