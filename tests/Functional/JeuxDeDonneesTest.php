<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\JeuDonneesElement;
use App\Entity\Medaille;
use App\Entity\Media;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\JeuxDeDonnees\JeuInvalide;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Portail\Portail;
use App\Service\MediasConfiguration;
use App\Service\Mediatheque;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Tester\CommandTester;

/** Jeux de données (#84) : chargement, rechargement, retrait, simulation, conflits, environnements. */
class JeuxDeDonneesTest extends KernelTestCase
{
    use DatabaseTestTrait;

    private EntityManagerInterface $em;
    private JeuxDeDonnees $jeux;
    private ?string $jeuTemporaire = null;
    private ?string $manifesteTemporaire = null;

    protected function setUp(): void
    {
        self::bootKernel();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeux = static::getContainer()->get(JeuxDeDonnees::class);
        $this->jeux->retirer('test-minimal'); // reste d'un test interrompu
        $this->manifestesAJour();
    }

    protected function tearDown(): void
    {
        $this->jeux->retirer('test-minimal');
        if (null !== $this->jeuTemporaire) {
            $this->jeux->retirer(basename($this->jeuTemporaire));
            array_map('unlink', glob($this->jeuTemporaire.'/*') ?: []);
            @rmdir($this->jeuTemporaire);
        }
        if (null !== $this->manifesteTemporaire) {
            @unlink($this->manifesteTemporaire);
        }
        parent::tearDown();
    }

    private function compter(string $classe, array $criteres = []): int
    {
        return $this->em->getRepository($classe)->count($criteres);
    }

    private function dossierMedias(): string
    {
        return (string) static::getContainer()->getParameter('app.medias_dir');
    }

    public function testChargerRechargerRetirer(): void
    {
        $rapport = $this->chargerJeu();
        $this->assertContains('exposition:principale', $rapport['crees']);
        $this->assertContains('medaille:curieux', $rapport['crees']);

        $exposition = $this->em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test']);
        $this->assertNotNull($exposition);
        $this->assertSame('Musée de test (jeu minimal)', $exposition->getOrganisateurEditeur()->getLibelle());
        $this->assertStringStartsWith('/medias/', $exposition->getLogo(), 'image chargée dans la médiathèque');
        $media = $this->em->getRepository(Media::class)->findOneBy(['titre' => 'Médaille de test']);
        $this->assertSame('Étoile sur une médaille dorée', $media->getTexteAlternatif());
        $this->assertFileExists($this->dossierMedias().'/'.$media->getFichier());

        $parcours = $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours découverte (test)']);
        $this->assertSame($exposition->getLogo(), $parcours->getImage(), 'image du parcours prise dans la médiathèque');
        $this->assertCount(1, $parcours->getParcoursInteractifs());
        $placement = $parcours->getParcoursInteractifs()->first();
        $this->assertSame('Thème de test', $placement->getEffectiveConfig()['themes'][0]['libelle']);
        $this->assertSame(2, $placement->getEffectiveConfig()['nbQuestions']);
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Curieux (test)']);
        $this->assertSame($exposition->getId()->toRfc4122(), $medaille->getExposition()->getId()->toRfc4122());

        // Rechargement : rien de nouveau, tout est mis à jour
        $avant = [$this->compter(Exposition::class), $this->compter(Medaille::class), $this->compter(Media::class), $this->compter(Parcours::class)];
        $rapport = $this->chargerJeu();
        $this->assertSame([], $rapport['crees']);
        $this->assertContains('exposition:principale', $rapport['misAJour']);
        $this->assertSame($avant, [$this->compter(Exposition::class), $this->compter(Medaille::class), $this->compter(Media::class), $this->compter(Parcours::class)]);

        // Retrait : tout ce que le jeu a créé disparaît, images comprises ; l'interactif partagé reste
        $fichier = $this->dossierMedias().'/'.$media->getFichier();
        $retires = $this->retirerJeu();
        $this->assertContains('exposition:principale', $retires);
        $this->assertSame(0, $this->compter(Exposition::class, ['libelle' => 'Exposition de test']));
        $this->assertSame(0, $this->compter(Medaille::class, ['libelle' => 'Curieux (test)']));
        $this->assertSame(0, $this->compter(JeuDonneesElement::class, ['jeu' => 'test-minimal']));
        $this->assertFileDoesNotExist($fichier);
        $this->assertSame([], $this->retirerJeu(), 'retirer deux fois : rien à faire');
    }

    public function testInteractifEtTypologieDejaPresentsNonModifiesNiRetires(): void
    {
        // Le quiz et la typologie existent déjà, hors du jeu
        if (null === $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs'])) {
            static::getContainer()->get(\App\Service\ManifestImporter::class)->import((string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json'));
        }
        if (null === $this->em->getRepository(\App\Entity\Typologie::class)->findOneBy(['libelle' => 'Joueur'])) {
            $this->em->persist((new \App\Entity\Typologie())->setLibelle('Joueur'));
            $this->em->flush();
        }
        $rapport = $this->chargerJeu();
        $this->assertContains('interactif:quiz', $rapport['partages']);
        $this->assertContains('typologie:joueur', $rapport['partages'], 'typologie existante : utilisée sans être reprise');
        $quiz = $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs']);
        $this->assertNotNull($quiz);

        // Un quiz déjà présent avant le jeu n'est jamais retiré
        $this->retirerJeu();
        $this->em->clear();
        $this->assertNotNull($this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs']));
    }

    public function testSimulationNEcritRien(): void
    {
        $fichiers = \count(glob($this->dossierMedias().'/*/*/*') ?: []);
        $expositions = $this->compter(Exposition::class);

        $rapport = $this->jeux->charger('test-minimal', simuler: true);
        $this->assertContains('exposition:principale', $rapport['crees']);
        $this->assertSame($expositions, $this->compter(Exposition::class));
        $this->assertSame(0, $this->compter(JeuDonneesElement::class, ['jeu' => 'test-minimal']));
        $this->assertSame($fichiers, \count(glob($this->dossierMedias().'/*/*/*') ?: []), 'aucun fichier laissé');
    }

    public function testSimulationDuRetraitNeSupprimeRien(): void
    {
        $this->chargerJeu();
        $media = $this->em->getRepository(Media::class)->findOneBy(['titre' => 'Médaille de test']);
        $fichier = $this->dossierMedias().'/'.$media->getFichier();
        $suivis = $this->compter(JeuDonneesElement::class, ['jeu' => 'test-minimal']);

        $retires = $this->jeux->retirer('test-minimal', simuler: true);

        $this->assertContains('exposition:principale', $retires, 'la simulation liste ce qui serait supprimé');
        $this->em->clear();
        $this->assertSame(1, $this->compter(Exposition::class, ['libelle' => 'Exposition de test']));
        $this->assertSame(1, $this->compter(Medaille::class, ['libelle' => 'Curieux (test)']));
        $this->assertSame($suivis, $this->compter(JeuDonneesElement::class, ['jeu' => 'test-minimal']));
        $this->assertFileExists($fichier, 'images conservées');
    }

    public function testRetraitGardeUneImageUtiliseeAilleurs(): void
    {
        $this->chargerJeu();
        $media = $this->em->getRepository(Media::class)->findOneBy(['titre' => 'Médaille de test']);
        $fichier = $this->dossierMedias().'/'.$media->getFichier();
        // Un autre jeu, hors du jeu de données, utilise cette image dans sa configuration
        $autre = (new Interactif())->setLibelle('Autre jeu '.bin2hex(random_bytes(3)))
            ->setVariable(json_encode(['type' => 'object', 'properties' => ['fond' => ['type' => 'string', 'format' => 'navinum-media']]]))
            ->setConfiguration(['fond' => $media->getAdresse()]);
        $this->em->persist($autre);
        $this->em->flush();

        $this->jeux->retirer('test-minimal');

        $this->assertFileExists($fichier, 'image encore utilisée : conservée');
        $this->em->remove($this->em->find(Interactif::class, $autre->getId()));
        $this->em->remove($this->em->find(Media::class, $media->getId()));
        $this->em->flush();
    }

    public function testConflitAvecUneDonneeExistanteRefuseSansRienModifier(): void
    {
        $existante = (new Medaille())->setLibelle('Curieux (test)')->setDescription('Médaille d\'un vrai musée');
        $this->em->persist($existante);
        $this->em->flush();
        $expositions = $this->compter(Exposition::class);

        try {
            $this->chargerJeu();
            $this->fail('conflit attendu');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('medaille:curieux', $e->getMessage());
            $this->assertStringContainsString('existe déjà hors de ce jeu', $e->getMessage());
        }
        $this->assertSame($expositions, $this->compter(Exposition::class), 'transaction annulée');
        $this->assertSame(0, $this->compter(JeuDonneesElement::class, ['jeu' => 'test-minimal']));
        $this->assertSame('Médaille d\'un vrai musée', $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Curieux (test)'])->getDescription());

        $this->em->remove($this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Curieux (test)']));
        $this->em->flush();
    }

    public function testJeuInvalideOuInterditDansCetEnvironnement(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<'YAML'
            titre: Jeu invalide
            environnements: [test]
            interactif:
              quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
            parcours:
              mauvais:
                libelle: Parcours mal configuré
                interactifs:
                  - { interactif: '@interactif:quiz', config: { nbQuestions: trois } }
            YAML);
        try {
            $this->jeux->charger(basename($this->jeuTemporaire));
            $this->fail('configuration invalide attendue');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('configuration de « Quiz multi-joueurs » invalide', $e->getMessage());
        }
        $this->assertSame(0, $this->compter(Parcours::class, ['libelle' => 'Parcours mal configuré']));

        file_put_contents($this->jeuTemporaire.'/jeu.yaml', "environnements: [prod]\n");
        $this->expectExceptionMessage('n\'est pas prévu pour l\'environnement « test »');
        $this->jeux->charger(basename($this->jeuTemporaire));
    }

    public function testLeJeuDeDemonstrationNeSeChargePasDansLesTests(): void
    {
        $this->expectExceptionMessage('« demo-musee » n\'est pas prévu pour l\'environnement « test » (dev, prod)');
        $this->jeux->charger('demo-musee');
    }

    /** #169 : une médaille déclarée par le manifeste de l'interactif n'est pas redéclarée par un jeu de données. */
    public function testMedailleDInteractifRefusee(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', "interactif:\n  quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }\nmedaille:\n  m: { libelle: 'Sans faute', interactif: '@interactif:quiz' }\n");
        try {
            $this->jeux->charger(basename($this->jeuTemporaire));
            $this->fail('médaille d\'interactif refusée attendue');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('déjà déclarée dans le manifeste', $e->getMessage());
        }
    }

    /**
     * #483 : un interactif partagé dont le manifeste en base est plus ancien que le fichier désigné par le jeu bloque le
     * chargement, aussi en simulation, avec la commande d'import à lancer ; rien n'est écrit.
     */
    public function testManifesteEnBasePlusAncienRefuse(): void
    {
        $chemin = 'public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json';
        $fichier = static::getContainer()->getParameter('kernel.project_dir').'/'.$chemin;
        $version = json_decode((string) file_get_contents($fichier), true)['version'];
        $quiz = $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs'])
            ?? static::getContainer()->get(\App\Service\ManifestImporter::class)->import((string) file_get_contents($fichier))[0];
        $quiz->setVersion('0.0.1');
        $this->em->flush();
        $expositions = $this->compter(Exposition::class);
        try {
            foreach ([true, false] as $simuler) {
                try {
                    $this->jeux->charger('test-minimal', simuler: $simuler);
                    $this->fail('manifeste en base plus ancien : chargement refusé attendu');
                } catch (JeuInvalide $e) {
                    $this->assertStringContainsString('version 0.0.1 en base', $e->getMessage());
                    $this->assertStringContainsString("($version)", $e->getMessage());
                    $this->assertStringContainsString("bin/console app:interactif:import $chemin", $e->getMessage());
                }
                $this->assertSame($expositions, $this->compter(Exposition::class), 'rien n\'est écrit');
                $this->assertSame(0, $this->compter(JeuDonneesElement::class, ['jeu' => 'test-minimal']));
            }
            // Une version égale ou plus récente en base passe
            $quiz = $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs']);
            $quiz->setVersion('99.0.0');
            $this->em->flush();
            $this->assertContains('interactif:quiz', $this->jeux->charger('test-minimal', simuler: true)['partages']);
        } finally {
            $quiz = $this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Quiz multi-joueurs']);
            $quiz->setVersion($version);
            $this->em->flush();
        }
    }

    /** #483 : un champ de configuration que le schéma de l'interactif ne déclare pas est refusé (pas ignoré). */
    public function testChampDeConfigurationInconnuRefuse(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<'YAML'
            interactif:
              quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
            parcours:
              p:
                libelle: Parcours au champ inconnu (test)
                interactifs:
                  - interactif: '@interactif:quiz'
                    config:
                      nbQuestionz: 3
                      themes: [{ id: t, libelle: Thème, couleur: rouge, questions: [] }]
            YAML);
        try {
            $this->jeux->charger(basename($this->jeuTemporaire), simuler: true);
            $this->fail('champ inconnu : chargement refusé attendu');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('champs inconnus du schéma', $e->getMessage());
            $this->assertStringContainsString('nbQuestionz, themes[0].couleur', $e->getMessage());
        }
    }

    /**
     * Jeu temporaire dont l'interactif, propre au test, a des champs image dans une liste, une définition et un secret (#631).
     *
     * @param string $config configuration de l'étape, en YAML sur une ligne
     */
    private function jeuAvecImages(string $config, string $configuration = '{}'): string
    {
        $racine = (string) static::getContainer()->getParameter('kernel.project_dir');
        $nom = 'tmp-'.bin2hex(random_bytes(3));
        $this->jeuTemporaire = "$racine/data/jeux/$nom";
        mkdir($this->jeuTemporaire);
        copy("$racine/data/jeux/test-minimal/images/medaille-test.svg", $this->jeuTemporaire.'/a.svg');
        copy("$racine/data/jeux/test-minimal/images/medaille-test.svg", $this->jeuTemporaire.'/b.svg');
        $image = ['type' => 'string', 'title' => 'Image', 'format' => 'navinum-media'];
        // Interactif propre au test : créé, puis retiré, par le jeu
        $this->manifesteTemporaire = "$racine/public/$nom.json";
        file_put_contents($this->manifesteTemporaire, json_encode(['libelle' => 'Interactif '.$nom, 'configSchema' => [
            'type' => 'object',
            'definitions' => ['image' => $image],
            'properties' => [
                'titre' => ['type' => 'string', 'title' => 'Titre'],
                'fond' => ['$ref' => '#/definitions/image'],
                'solution' => $image + ['x-navinum' => ['secret' => true]],
                'scenes' => ['type' => 'array', 'title' => 'Scènes', 'items' => ['type' => 'object', 'title' => 'Scène', 'properties' => ['image' => $image, 'legende' => ['type' => 'string', 'title' => 'Légende']]]],
            ],
        ]]));
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<YAML
            image:
              a: { fichier: a.svg, titre: 'Image A $nom' }
              b: { fichier: b.svg, titre: 'Image B $nom' }
            interactif:
              i: { manifeste: public/$nom.json, configuration: $configuration }
            parcours:
              p:
                libelle: Parcours $nom
                interactifs:
                  - { interactif: '@interactif:i', config: $config }
            YAML);

        return $nom;
    }

    private function image(string $titre): ?Media
    {
        return $this->em->getRepository(Media::class)->findOneBy(['titre' => $titre]);
    }

    /** #631 : `@image:cle` dans une configuration devient l'adresse de l'image, là où le schéma attend une image. */
    public function testImagesDeLaMediathequeDansLaConfiguration(): void
    {
        $nom = $this->jeuAvecImages(
            "{ fond: '@image:a', solution: '@image:b', scenes: [{ image: '@image:b', legende: 'Écrire à @image' }, { image: '' }] }",
            "{ fond: '@image:b' }",
        );
        $this->jeux->charger($nom);

        $adresses = [$this->image("Image A $nom")->getAdresse(), $this->image("Image B $nom")->getAdresse()];
        $etape = $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours $nom"])->getParcoursInteractifs()->first();
        $this->assertSame(['fond' => $adresses[0], 'solution' => $adresses[1], 'scenes' => [['image' => $adresses[1], 'legende' => 'Écrire à @image'], ['image' => '']]], $etape->getConfig());
        $this->assertSame(['fond' => $adresses[1]], $etape->getInteractif()->getConfiguration(), 'configuration de l\'interactif aussi');
        $publique = static::getContainer()->get(MediasConfiguration::class)->publique($etape->getInteractif(), $etape->getEffectiveConfig());
        $this->assertMatchesRegularExpression('#^https?://[^/]+'.preg_quote($adresses[0], '#').'$#', $publique['fond'], 'adresse absolue pour le jeu');
        $this->assertArrayNotHasKey('solution', $publique, 'image secrète : jamais envoyée');

        // Rechargement : mêmes images, rien en double
        $this->jeux->charger($nom);
        $this->assertSame(1, $this->compter(Media::class, ['titre' => "Image A $nom"]));

        // Retrait : les images partent avec le jeu, sauf celle qu'une étape hors du jeu utilise encore
        $autre = (new Interactif())->setLibelle('Autre '.$nom)->setVariable(json_encode(['type' => 'object', 'properties' => ['fond' => ['type' => 'string', 'format' => 'navinum-media']]]));
        $parcours = (new Parcours())->setLibelle('Autre '.$nom);
        $this->em->persist($autre);
        $this->em->persist($parcours);
        $parcours->addInteractif($autre, ['fond' => $adresses[0]]);
        $this->em->flush();
        $fichiers = array_map(fn (string $a): string => $this->dossierMedias().substr($a, \strlen('/medias')), $adresses);
        try {
            $this->jeux->retirer($nom);
            $this->assertFileExists($fichiers[0], 'encore utilisée par une étape hors du jeu : conservée');
            $this->assertFileDoesNotExist($fichiers[1]);
            $this->assertNull($this->image("Image B $nom"));
        } finally {
            $this->em->remove($this->em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Autre '.$nom]));
            $this->em->flush();
            $this->em->remove($this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Autre '.$nom]));
            if (null !== $reste = $this->image("Image A $nom")) {
                static::getContainer()->get(Mediatheque::class)->supprimer($reste);
            }
            $this->em->flush();
        }
    }

    /** #650 : clé `image` d'une étape, facultative ; relue à chaque chargement, image retirée avec le jeu. */
    public function testImageDUneEtape(): void
    {
        $nom = $this->jeuAvecImages('{}');
        $fichier = $this->jeuTemporaire.'/jeu.yaml';
        $yaml = (string) file_get_contents($fichier);
        $avec = fn (string $image): int|false => file_put_contents($fichier, str_replace("'@interactif:i', config", "'@interactif:i', image: $image, config", $yaml));
        $image = function () use ($nom): ?string {
            $this->em->clear();

            return $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours $nom"])->getParcoursInteractifs()->first()->getImage();
        };
        $avec("'@image:a'");
        $this->jeux->charger($nom);
        $adresse = $this->image("Image A $nom")->getAdresse();
        $this->assertSame($adresse, $image());

        $avec("'@image:absente'");
        try {
            $this->jeux->charger($nom);
            $this->fail('référence inconnue acceptée');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('@image:absente', $e->getMessage());
        }
        static::getContainer()->get('doctrine')->resetManager();
        $this->assertSame($adresse, $image(), 'chargement refusé : rien n\'est changé');

        file_put_contents($fichier, $yaml);
        $this->jeux->charger($nom);
        $this->assertNull($image(), 'clé retirée : l\'étape reprend l\'image du jeu');

        $avec("'@image:a'");
        $this->jeux->charger($nom);
        $this->jeux->retirer($nom);
        $this->assertNull($this->image("Image A $nom"), 'retirée avec le jeu');
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function referencesRefusees(): iterable
    {
        yield 'clé inconnue' => ["{ scenes: [{ image: '@image:a' }, { image: '@image:absente' }] }", '{}', 'scenes[1].image : Référence « @image:absente » inconnue'];
        yield 'clé inconnue, par $ref' => ["{ fond: '@image:absente' }", '{}', 'fond : Référence « @image:absente » inconnue'];
        yield 'autre type' => ["{ fond: '@parcours:p' }", '{}', 'fond : Référence « @parcours:p » invalide (attendu : @image:cle)'];
        yield 'hors d\'un champ image' => ["{ scenes: [{ legende: '@image:a' }] }", '{}', 'scenes[0].legende : « @image:a » : le schéma de l\'interactif n\'attend pas une image'];
        yield 'configuration de l\'interactif' => ['{}', "{ solution: '@image:absente' }", 'solution : Référence « @image:absente » inconnue'];
    }

    /** #631 : une référence refusée bloque le chargement, avec le champ en cause ; ni donnée ni fichier ne reste. */
    #[DataProvider('referencesRefusees')]
    public function testImageDeConfigurationRefusee(string $config, string $configuration, string $message): void
    {
        $nom = $this->jeuAvecImages($config, $configuration);
        $fichiers = \count(glob($this->dossierMedias().'/*/*/*') ?: []);
        foreach ([true, false] as $simuler) {
            try {
                $this->jeux->charger($nom, simuler: $simuler);
                $this->fail('chargement refusé attendu');
            } catch (JeuInvalide $e) {
                $this->assertStringContainsString("configuration de « Interactif $nom » : $message", $e->getMessage());
            }
            $this->assertNull($this->image("Image A $nom"));
            $this->assertSame($fichiers, \count(glob($this->dossierMedias().'/*/*/*') ?: []), 'aucun fichier laissé');
        }
    }

    /**
     * #502 : une médaille commune à deux jeux est créée par le premier chargé ; retirer celui-ci la laisse au second, qui
     * l'emporte à son tour.
     */
    public function testMedailleCommuneRetireeAvecLeDernierJeuQuiLaDonne(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $s = bin2hex(random_bytes(3));
        $medaille = 'Commune '.$s;
        $noms = ["tmp-a-$s", "tmp-b-$s"];
        try {
            foreach ($noms as $nom) {
                mkdir("$racine/data/jeux/$nom");
                file_put_contents("$racine/public/$nom.json", json_encode(['libelle' => 'Interactif '.$nom, 'gamification' => [
                    'regles' => ['xp' => [], 'medailles' => [['medaille' => $medaille, 'evenement' => 'fin']]],
                    'medailles' => [['libelle' => $medaille, 'partagee' => true]],
                ]]));
                file_put_contents("$racine/data/jeux/$nom/jeu.yaml", "interactif:\n  i: { manifeste: public/$nom.json }\n");
                $this->jeux->charger($nom);
            }
            $this->assertSame(1, $this->compter(Medaille::class, ['libelle' => $medaille]));

            $this->jeux->retirer($noms[0], simuler: true);
            $this->assertSame(1, $this->compter(JeuDonneesElement::class, ['jeu' => $noms[1]]), 'simulation : rien ne change');
            $retires = $this->jeux->retirer($noms[0]);
            $this->assertSame(['interactif:i'], $retires, 'médaille encore donnée par l\'autre jeu');
            $this->assertSame(1, $this->compter(Medaille::class, ['libelle' => $medaille]));

            $this->assertCount(2, $this->jeux->retirer($noms[1]));
            $this->assertSame(0, $this->compter(Medaille::class, ['libelle' => $medaille]));
        } finally {
            foreach ($noms as $nom) {
                $this->jeux->retirer($nom);
                @unlink("$racine/data/jeux/$nom/jeu.yaml");
                @rmdir("$racine/data/jeux/$nom");
                @unlink("$racine/public/$nom.json");
            }
        }
    }

    /**
     * #570 : les réglages communs de Navinum (onglet Général) se règlent aussi dans un jeu de données, que l'interactif
     * les déclare ou non, avec les contrôles de l'admin : le niveau par défaut est un des niveaux proposés.
     */
    public function testReglagesCommunsEtNiveauParDefautControles(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $nom = 'tmp-'.bin2hex(random_bytes(3));
        $this->jeuTemporaire = $racine.'/data/jeux/'.$nom;
        mkdir($this->jeuTemporaire);
        $manifeste = "public/$nom.json";
        $charger = function (string $configuration, string $config) use ($nom, $manifeste): ?string {
            file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<YAML
                interactif:
                  i: { manifeste: $manifeste, configuration: $configuration }
                parcours:
                  p: { libelle: Parcours $nom, interactifs: [{ interactif: '@interactif:i', config: $config }] }
                YAML);
            try {
                $this->jeux->charger($nom, simuler: true);

                return null;
            } catch (JeuInvalide $e) {
                return $e->getMessage();
            }
        };
        try {
            file_put_contents($racine.'/'.$manifeste, json_encode(['libelle' => 'Interactif '.$nom, 'configSchema' => [
                'type' => 'object',
                'x-navinum' => ['difficultes' => ['niveaux' => [['id' => 'a', 'nom' => 'A'], ['id' => 'b', 'nom' => 'B']]]],
                'properties' => ['n' => ['title' => 'N', 'type' => 'integer', 'default' => 1]],
            ]]));
            $refus = '« Niveau par défaut » : choisissez un des niveaux proposés.';
            $this->assertNull($charger('{ n: 2 }', '{ modeBorne: true, niveauxProposes: [b], niveauParDefaut: b }'));
            $this->assertStringContainsString($refus, (string) $charger('{ n: 2 }', '{ niveauxProposes: [a], niveauParDefaut: b }'), 'placement');
            $this->assertStringContainsString($refus, (string) $charger('{ niveauxProposes: [b] }', '{ n: 2 }'), 'configuration de l\'interactif');
            $this->assertStringContainsString($refus, (string) $charger('{ niveauxProposes: [b], niveauParDefaut: b }', '{ niveauParDefaut: a }'), 'niveaux repris de l\'interactif');
            $this->assertStringContainsString('niveauxProposes[0]', (string) $charger('{ n: 2 }', '{ niveauxProposes: [z] }'), 'niveau inconnu');
            $this->assertStringContainsString('champ inconnu du schéma', (string) $charger('{ n: 2 }', '{ niveauxPropose: [a] }'), 'faute de frappe');
        } finally {
            unlink($racine.'/'.$manifeste);
        }
    }

    /** #226 : un jeu.yaml mal formé donne un message lisible (fichier, ligne), pas une trace brute. */
    public function testJeuYamlMalForme(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', "exposition:\n  a: { libelle: A\n  b: [\n");
        foreach (['charger' => fn () => $this->jeux->charger(basename($this->jeuTemporaire), true), 'lister' => fn () => $this->jeux->lister()] as $action => $appel) {
            try {
                $appel();
                $this->fail("$action : JeuInvalide attendue");
            } catch (JeuInvalide $e) {
                $this->assertStringContainsString('data/jeux/'.basename($this->jeuTemporaire).'/jeu.yaml mal formé', $e->getMessage(), $action);
                $this->assertStringContainsString('line', $e->getMessage(), $action.' : la ligne de l\'erreur est donnée');
            }
        }
    }

    public function testReferenceInconnueEtNomInvalide(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', "exposition:\n  a: { libelle: A, editeur: '@organisateur:absent' }\n");
        try {
            $this->jeux->charger(basename($this->jeuTemporaire));
            $this->fail('référence inconnue attendue');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('@organisateur:absent', $e->getMessage());
        }

        $this->expectException(JeuInvalide::class);
        $this->jeux->charger('../etc');
    }

    /** #399 : un jeu peut donner l'adresse (slug) d'une exposition, d'un parcours et d'une étape ; format contrôlé. */
    public function testSlugsDonnesParLeJeu(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<YAML
            interactif:
              quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
            exposition:
              e: { libelle: 'Expo $s', slug: 'expo-$s' }
            parcours:
              p:
                libelle: 'Parcours $s'
                slug: 'chemin-$s'
                expositions: ['@exposition:e']
                interactifs:
                  - { interactif: '@interactif:quiz', slug: 'premier-quiz' }
                  - { interactif: '@interactif:quiz' }
            YAML);
        $this->jeux->charger($s);
        $parcours = $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours $s"]);
        $this->assertSame("chemin-$s", $parcours->getSlug());
        $this->assertSame("expo-$s", $parcours->getExpositions()->first()->getSlug());
        $this->assertSame(['premier-quiz', 'quiz-multi-joueurs'], array_map(fn ($pi) => $pi->getSlug(), $parcours->getParcoursInteractifs()->toArray()), 'sans slug : calculé depuis le titre');
        $this->jeux->retirer($s);

        file_put_contents($this->jeuTemporaire.'/jeu.yaml', "exposition:\n  e: { libelle: 'Expo $s', slug: 'Pas Un Slug' }\n");
        try {
            $this->jeux->charger($s);
            $this->fail('slug invalide refusé attendu');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('slug « Pas Un Slug » invalide', $e->getMessage());
        }
    }

    /**
     * #464 : le titre d'une étape se donne à côté de `config` ; l'ancienne `config.titre` est déplacée avec un
     * avertissement, sauf pour un interactif qui déclare lui-même un réglage `titre` (la malle).
     */
    public function testTitreDesEtapes(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<YAML
            interactif:
              quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
              malle: { manifeste: public/interactifs/61e70d90-0753-4ad6-933e-b3f9317c8944/navinum.json }
            parcours:
              p:
                libelle: 'Parcours $s'
                interactifs:
                  - { interactif: '@interactif:quiz', titre: 'Le grand quiz' }
                  - { interactif: '@interactif:quiz', config: { titre: 'Ancienne forme', nbQuestions: 3 } }
                  - { interactif: '@interactif:malle', config: { titre: 'Ma malle' } }
            YAML);
        $rapport = $this->jeux->charger($s);
        $this->assertCount(1, $rapport['avertissements']);
        $this->assertStringContainsString('« titre » de l\'étape « Quiz multi-joueurs »', $rapport['avertissements'][0]);

        $etapes = $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours $s"])->getParcoursInteractifs()->toArray();
        $this->assertSame(['Le grand quiz', 'Ancienne forme', null], array_map(fn ($pi) => $pi->getTitre(), $etapes));
        $this->assertSame([null, ['nbQuestions' => 3], ['titre' => 'Ma malle']], array_map(fn ($pi) => $pi->getConfig(), $etapes), 'réglage de la malle laissé dans sa configuration');
        $this->assertSame(['Le grand quiz', 'Ancienne forme', 'La malle à ranger'], array_map(Portail::titre(...), $etapes), 'le titre de l\'étape ne lit jamais config.titre');
        $this->assertSame(['le-grand-quiz', 'ancienne-forme', 'la-malle-a-ranger'], array_map(fn ($pi) => $pi->getSlug(), $etapes));
    }

    public function testCommande(): void
    {
        $commande = (new Application(static::$kernel))->find('app:jeu');
        $testeur = new CommandTester($commande);

        $testeur->execute(['action' => 'charger', 'nom' => 'test-minimal', '--dry-run' => true]);
        $this->assertSame(0, $testeur->getStatusCode());
        $this->assertStringContainsString('Simulation', $testeur->getDisplay());

        $testeur->execute(['action' => 'charger', 'nom' => 'test-minimal']);
        $testeur->execute([]);
        $this->assertMatchesRegularExpression('/test-minimal\s+Jeu minimal de test\s+test, dev\s+oui/', $testeur->getDisplay());

        // Retrait : simulation, puis confirmation refusée, puis acceptée ; rien n'est supprimé avant la confirmation
        $testeur->execute(['action' => 'retirer', 'nom' => 'test-minimal', '--dry-run' => true]);
        $this->assertStringContainsString('Simulation du retrait', $testeur->getDisplay());
        $testeur->setInputs(['no']);
        $testeur->execute(['action' => 'retirer', 'nom' => 'test-minimal']);
        $this->assertSame(1, $testeur->getStatusCode());
        $this->assertStringContainsString('annulé', $testeur->getDisplay());
        $this->em->clear();
        $this->assertSame(1, $this->compter(Exposition::class, ['libelle' => 'Exposition de test']), 'toujours chargé');
        $testeur->setInputs(['yes']);
        $testeur->execute(['action' => 'retirer', 'nom' => 'test-minimal']);
        $this->assertStringContainsString('retiré', $testeur->getDisplay());
        $this->em->clear();
        $this->assertSame(0, $this->compter(Exposition::class, ['libelle' => 'Exposition de test']));

        $testeur->execute(['action' => 'charger', 'nom' => 'inexistant']);
        $this->assertSame(1, $testeur->getStatusCode());
    }

    /** Fiche du portail réglée sur un placement (#705) : images résolues, contrôles de l'admin, retirée avec sa clé. */
    public function testFicheDUnPlacement(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        imagejpeg(imagecreatetruecolor(10, 10), $this->jeuTemporaire.'/vue.jpg');
        $charger = function (string $etape) use ($s): ?array {
            file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<YAML
                image:
                  vue: { fichier: vue.jpg, titre: 'Vue $s' }
                interactif:
                  quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
                exposition:
                  e: { libelle: 'Expo $s' }
                parcours:
                  p:
                    libelle: 'Parcours $s'
                    expositions: ['@exposition:e']
                    interactifs:
                      - { interactif: '@interactif:quiz'$etape }
                YAML);
            $this->jeux->charger($s);
            $this->em->clear();

            return $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours $s"])->getParcoursInteractifs()->first()->getFiche();
        };
        $fiche = $charger(", fiche: { duree: 10 min, etapes: [{ titre: Un, texte: Deux, image: '@image:vue' }], arrivee: { titre: Fin, texte: Bravo, image: '@image:vue' } }");
        $vue = $this->em->getRepository(Media::class)->findOneBy(['titre' => "Vue $s"])->getAdresse();
        $this->assertEquals(['duree' => '10 min', 'etapes' => [['titre' => 'Un', 'texte' => 'Deux', 'image' => $vue]], 'arrivee' => ['titre' => 'Fin', 'texte' => 'Bravo', 'image' => $vue]], $fiche);
        foreach ([
            '{ couleur: rouge }' => 'parcours:p, étape 1 : fiche.couleur : Clé inconnue',
            '{ etapes: [{ titre: Un }] }' => 'fiche.etapes[0].texte : Un texte est attendu',
            "{ arrivee: { titre: Un, texte: Deux, image: '@image:absente' } }" => '@image:absente',
            '{ arrivee: { titre: Un, texte: Deux, image: /medias/absente.jpg } }' => 'fiche.arrivee.image : Image « /medias/absente.jpg » introuvable',
            'bonjour' => 'fiche : Une fiche est un objet',
        ] as $refusee => $message) {
            try {
                $charger(', fiche: '.$refusee);
                $this->fail("fiche acceptée : $refusee");
            } catch (JeuInvalide $e) {
                $this->assertStringContainsString($message, $e->getMessage());
            }
        }
        $this->assertNull($charger(''));
        $this->jeux->retirer($s);
        $this->assertSame(0, $this->compter(Media::class, ['titre' => "Vue $s"]));
    }

    /** #597 : scènes d'une exposition et d'une étape, chargées, remises à jour, contrôlées et retirées avec leurs images. */
    public function testScenes(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        $image = imagecreatetruecolor(10, 10);
        imagepng($image, $this->jeuTemporaire.'/objet.png');
        imagejpeg($image, $this->jeuTemporaire.'/sol.jpg');
        $ecrire = fn (string $exposition, string $etape) => file_put_contents($this->jeuTemporaire.'/jeu.yaml', <<<YAML
            image:
              objet: { fichier: objet.png, titre: 'Objet $s' }
              sol: { fichier: sol.jpg, titre: 'Sol $s' }
            interactif:
              quiz: { manifeste: public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json }
            exposition:
              e: { libelle: 'Expo $s'$exposition }
            parcours:
              p:
                libelle: 'Parcours $s'
                expositions: ['@exposition:e']
                interactifs:
                  - { interactif: '@interactif:quiz'$etape }
            YAML);
        $lire = function () use ($s): array {
            $this->em->clear();
            $parcours = $this->em->getRepository(Parcours::class)->findOneBy(['libelle' => "Parcours $s"]);

            return [$parcours->getExpositions()->first()->getScene(), $parcours->getParcoursInteractifs()->first()->getScene()];
        };

        $ecrire(", scene: { sol: { image: '@image:sol' }, couleur: '#5cc2b5', objets: [{ image: '@image:objet', animation: flotte }] }", ", scene: { objets: [{ image: '@image:objet' }] }");
        $this->jeux->charger($s);
        $adresse = fn (string $titre): string => $this->em->getRepository(Media::class)->findOneBy(['titre' => $titre])->getAdresse();
        [$sol, $objet] = [$adresse("Sol $s"), $adresse("Objet $s")];
        $this->assertEquals([ // l'ordre des clés n'est pas garanti par la base
            ['sol' => ['image' => $sol], 'couleur' => '#5cc2b5', 'objets' => [['image' => $objet, 'animation' => 'flotte']]],
            ['objets' => [['image' => $objet]]],
        ], $lire());

        // Scène refusée : message avec le champ, rien n'est modifié
        foreach ([
            ["scene: { objets: [{ image: '@image:objet', animation: explose }] }", 'exposition:e : scene.objets[0].animation'],
            ["scene: { objets: [{ image: '@image:sol' }] }", 'exposition:e : scene.objets[0].image : Un objet est une image détourée'],
            ["scene: { objets: [{ image: '/medias/absente.png' }] }", 'introuvable dans la médiathèque'],
            ["scene: { objets: [{ image: '@image:inconnue' }] }", '@image:inconnue'],
            ['scene: texte', 'exposition:e : scene : Une scène est un objet'],
        ] as [$scene, $message]) {
            $ecrire(', '.$scene, '');
            try {
                $this->jeux->charger($s);
                $this->fail("scène acceptée : $scene");
            } catch (JeuInvalide $e) {
                $this->assertStringContainsString($message, $e->getMessage());
            }
        }
        $ecrire('', ', scene: { objets: [] }');
        try {
            $this->jeux->charger($s);
            $this->fail('scène d\'étape sans objet acceptée');
        } catch (JeuInvalide $e) {
            $this->assertStringContainsString('parcours:p, étape 1 : scene.objets', $e->getMessage());
        }
        $this->assertSame([$sol, $objet], [$lire()[0]['sol']['image'], $lire()[1]['objets'][0]['image']]);

        // Scènes retirées du fichier : automatiques de nouveau
        $ecrire('', '');
        $this->jeux->charger($s);
        $this->assertSame([null, null], $lire());

        // Retrait : les images d'une scène du jeu partent avec lui, sauf si une autre scène s'en sert
        $ecrire(", scene: { sol: { image: '@image:sol' }, objets: [{ image: '@image:objet' }] }", '');
        $this->jeux->charger($s);
        $autre = (new Exposition())->setLibelle("Autre $s")->setScene(['objets' => [['image' => $objet]]]);
        $this->em->persist($autre);
        $this->em->flush();
        $this->jeux->retirer($s);
        $this->assertSame(0, $this->compter(Media::class, ['titre' => "Sol $s"]));
        $this->assertSame(1, $this->compter(Media::class, ['titre' => "Objet $s"]), 'encore utilisée par une autre scène');

        $this->em->remove($this->em->find(Exposition::class, $autre->getId()));
        $this->em->flush();
        static::getContainer()->get(\App\Service\Mediatheque::class)->supprimer($this->em->getRepository(Media::class)->findOneBy(['titre' => "Objet $s"]));
    }

    /** #870 : scènes posées sur une exposition et une étape créées dans l'admin, sans toucher au reste. */
    public function testScenesPoseesSurUnContenuDeLAdmin(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        imagepng(imagecreatetruecolor(10, 10), $this->jeuTemporaire.'/objet.png');
        $ecrire = fn (string $scenes) => file_put_contents($this->jeuTemporaire.'/jeu.yaml', "image:\n  objet: { fichier: objet.png, titre: 'Objet $s' }\nscene:\n$scenes");
        $ligne = static fn (string $cle, string $adresse, string $taille = '1.0'): string => "  $cle: { adresse: '$adresse', scene: { objets: [{ image: '@image:objet', taille: $taille }] } }\n";

        // Rien à ces adresses : un avertissement, rien de créé
        $expositions = $this->compter(Exposition::class);
        $ecrire($ligne('expo', "expo-$s").$ligne('etape', "expo-$s/parcours-a/etape-a"));
        $rapport = $this->jeux->charger($s);
        $this->assertCount(2, $rapport['avertissements']);
        $this->assertStringContainsString("« expo-$s/parcours-a/etape-a »", $rapport['avertissements'][1]);
        $this->assertSame($expositions, $this->compter(Exposition::class));

        $interactif = (new Interactif())->setLibelle("Interactif $s");
        $exposition = (new Exposition())->setLibelle("Expo $s")->setSlug("expo-$s")->setSynopsis('Écrit dans l\'admin')->setOrdre(42);
        $parcours = (new Parcours())->setLibelle("Parcours $s")->setSlug('parcours-a')->addExposition($exposition);
        $etape = (new ParcoursInteractif($parcours, $interactif))->setSlug('etape-a')->setTitre('Titre de l\'admin');
        foreach ([$interactif, $exposition, $parcours, $etape] as $entite) {
            $this->em->persist($entite);
        }
        $this->em->flush();
        [$idExposition, $idEtape] = [$exposition->getId(), $etape->getId()];
        $tailles = function () use ($idExposition, $idEtape): array {
            $this->em->clear();

            return array_map(static fn (object $e): mixed => $e->getScene()['objets'][0]['taille'] ?? null, [$this->em->find(Exposition::class, $idExposition), $this->em->find(ParcoursInteractif::class, $idEtape)]);
        };
        $composer = function (?array $scene) use ($idExposition): void {
            $this->em->find(Exposition::class, $idExposition)->setScene($scene);
            $this->em->flush();
        };

        try {
            $this->jeux->charger($s, simuler: true);
            $this->assertSame([null, null], $tailles(), 'simulation');

            // Posées, puis suivies à chaque chargement, sans doublon ; le reste ne change pas
            $this->assertSame(['scene:expo', 'scene:etape'], $this->jeux->charger($s)['crees']);
            $this->assertEquals([1, 1], $tailles());
            $ecrire($ligne('expo', "expo-$s", '1.5').$ligne('etape', "expo-$s/parcours-a/etape-a", '1.5'));
            $rapport = $this->jeux->charger($s);
            $this->assertSame([[], ['image:objet', 'scene:expo', 'scene:etape'], []], [$rapport['crees'], $rapport['misAJour'], $rapport['gardes']]);
            $this->assertEquals([1.5, 1.5], $tailles());
            $exposition = $this->em->find(Exposition::class, $idExposition);
            $this->assertSame(["Expo $s", 'Écrit dans l\'admin', 42, 1], [$exposition->getLibelle(), $exposition->getSynopsis(), $exposition->getOrdre(), $exposition->getParcours()->count()]);
            $this->assertSame('Titre de l\'admin', $this->em->find(ParcoursInteractif::class, $idEtape)->getTitre());

            // Scène recomposée, ou rendue automatique, dans l'admin : gardée, sauf avec --remettre
            $objet = $exposition->getScene()['objets'][0]['image'];
            foreach ([['objets' => [['image' => $objet, 'taille' => 0.5]]], null] as $scene) {
                $composer($scene);
                $this->assertSame(['scene:expo : scène réglée dans l\'admin'], $this->jeux->charger($s)['gardes']);
                $this->assertEquals([$scene['objets'][0]['taille'] ?? null, 1.5], $tailles());
            }
            $this->jeux->charger($s, remettre: true);
            $this->assertEquals([1.5, 1.5], $tailles());

            // Retirée du fichier : automatique de nouveau
            $ecrire($ligne('expo', "expo-$s", '1.5'));
            $this->assertSame(['scene:etape'], $this->jeux->charger($s)['retires']);
            $this->assertEquals([1.5, null], $tailles());

            // Une autre adresse sous la même clé : la scène change de place
            $ecrire($ligne('expo', "expo-$s/parcours-a/etape-a", '1.5'));
            $this->jeux->charger($s);
            $this->assertEquals([null, 1.5], $tailles());

            // Retrait : la scène et l'image partent, l'étape reste ; une scène de l'admin reste
            $ecrire($ligne('expo', "expo-$s").$ligne('etape', "expo-$s/parcours-a/etape-a"));
            $this->jeux->charger($s);
            $this->assertSame(['scene:etape', 'scene:expo', 'image:objet'], $this->trier($this->jeux->retirer($s)));
            $this->assertEquals([null, null], $tailles());
            $this->assertNull($this->image("Objet $s"));
            $composer(['sol' => ['image' => '/medias/de-l-admin.webp']]);
            $this->assertSame(['scene:expo : scène réglée dans l\'admin'], $this->jeux->charger($s)['gardes']);
            $this->jeux->retirer($s);
            $this->em->clear();
            $this->assertSame('/medias/de-l-admin.webp', $this->em->find(Exposition::class, $idExposition)->getScene()['sol']['image']);

            foreach ([["expo-$s/parcours-a", '1.0', 'adresse'], ["expo-$s", '9.0', 'scene:expo : scene.objets[0].taille']] as [$adresse, $taille, $message]) {
                $ecrire($ligne('expo', $adresse, $taille));
                try {
                    $this->jeux->charger($s);
                    $this->fail("accepté : $adresse, $taille");
                } catch (JeuInvalide $e) {
                    $this->assertStringContainsString($message, $e->getMessage());
                }
            }
        } finally {
            $this->jeux->retirer($s);
            $this->em->clear();
            foreach ([[ParcoursInteractif::class, $idEtape], [Parcours::class, $parcours->getId()], [Exposition::class, $idExposition], [Interactif::class, $interactif->getId()]] as [$classe, $id]) {
                $this->em->remove($this->em->find($classe, $id));
                $this->em->flush();
            }
        }
    }

    /**
     * Éléments retirés, scènes d'abord : l'ordre des scènes entre elles n'est pas garanti par la base.
     *
     * @param list<string> $retires
     *
     * @return list<string>
     */
    private function trier(array $retires): array
    {
        $scenes = array_filter($retires, static fn (string $cle): bool => str_starts_with($cle, 'scene:'));
        sort($scenes);

        return [...$scenes, ...array_values(array_diff($retires, $scenes))];
    }

    /** #598 : ordre, question et réponse d'une exposition, cinq parcours au plus, ceux de l'admin compris. */
    public function testOrdreQuestionEtNombreDeParcours(): void
    {
        $this->jeuTemporaire = static::getContainer()->getParameter('kernel.project_dir').'/data/jeux/tmp-'.bin2hex(random_bytes(3));
        $s = basename($this->jeuTemporaire);
        mkdir($this->jeuTemporaire);
        /** @param list<string> $parcours clés des parcours de l'exposition `e` ; ceux de `$ailleurs` vont dans `f` */
        $ecrire = function (string $champs, array $parcours, array $ailleurs = []) use ($s): void {
            $yaml = "exposition:\n  e: { libelle: 'Expo $s'$champs }\n  f: { libelle: 'Autre $s' }\nparcours:\n";
            foreach ($parcours as $p) {
                $yaml .= "  $p: { libelle: 'Parcours $p $s', expositions: ['@exposition:e'] }\n";
            }
            foreach ($ailleurs as $p) {
                $yaml .= "  $p: { libelle: 'Parcours $p $s', expositions: ['@exposition:f'] }\n";
            }
            file_put_contents($this->jeuTemporaire.'/jeu.yaml', $yaml);
        };
        $refuser = function (string $message) use ($s): void {
            try {
                $this->jeux->charger($s);
                $this->fail("chargement accepté, refus attendu : $message");
            } catch (JeuInvalide $e) {
                $this->assertStringContainsString($message, $e->getMessage());
            }
        };
        $expo = function () use ($s): Exposition {
            $this->em->clear();

            return $this->em->getRepository(Exposition::class)->findOneBy(['libelle' => "Expo $s"]);
        };

        $cinq = ['p1', 'p2', 'p3', 'p4', 'p5'];
        $ecrire(', ordre: 2, question: "D\'où vient ce mot ?", reponse: Du latin.', [...$cinq, 'p6']);
        $refuser("exposition:e : l'exposition « Expo $s » aurait 6 parcours, 5 au plus");
        $this->assertNull($this->em->getRepository(Exposition::class)->findOneBy(['libelle' => "Expo $s"]), 'rien n\'est écrit');

        $ecrire(', ordre: 2, question: "D\'où vient ce mot ?", reponse: Du latin.', $cinq);
        $this->jeux->charger($s);
        $this->jeux->charger($s); // à cinq : toujours rechargeable
        $e = $expo();
        $this->assertSame([2, 'D\'où vient ce mot ?', 'Du latin.', 5], [$e->getOrdre(), $e->getQuestion(), $e->getReponse(), $e->getParcours()->count()]);

        // Un parcours part dans une autre exposition, un nouveau prend sa place : seul le résultat compte
        $ecrire('', ['p6', 'p2', 'p3', 'p4', 'p5'], ['p1']);
        $this->jeux->charger($s);
        $e = $expo();
        $this->assertSame([null, null, 5], [$e->getQuestion(), $e->getReponse(), $e->getParcours()->count()], 'retirés du fichier : vides');

        // L'ordre du fichier n'est qu'une valeur par défaut : celui de l'admin survit à un rechargement
        $e->setOrdre(7);
        $this->em->flush();
        $ecrire(', ordre: 2', ['p6', 'p2', 'p3', 'p4', 'p5'], ['p1']);
        $this->jeux->charger($s);
        $this->assertSame(7, $expo()->getOrdre());

        foreach ([
            [', question: Pourquoi', 'exposition:e : reponse : Écrivez la réponse'],
            [', reponse: Parce que', 'exposition:e : question : Écrivez la question'],
            [', reponse: Oui, question: '.str_repeat('a', 151), 'exposition:e : question : La question est trop longue'],
            [', ordre: -1', 'exposition:e : ordre :'],
            [', ordre: premier', 'exposition:e : ordre : un nombre entier'],
        ] as [$champs, $message]) {
            $ecrire($champs, []);
            $refuser($message);
        }

        // Parcours ajouté hors du jeu (données antérieures à la règle) : le rechargement passe, un ajout du jeu non
        $manuel = (new Parcours())->setLibelle("Manuel $s")->addExposition($expo());
        $this->em->persist($manuel);
        $this->em->flush();
        $ecrire('', ['p6', 'p2', 'p3', 'p4', 'p5'], ['p1']);
        $this->jeux->charger($s);
        $this->assertSame(6, $expo()->getParcours()->count());
        $ecrire('', ['p6', 'p2', 'p3', 'p4', 'p5', 'p1']);
        $refuser('aurait 7 parcours');
        $this->assertSame(6, $expo()->getParcours()->count());

        $this->em->remove($this->em->find(Parcours::class, $manuel->getId()));
        $this->em->flush();
        $this->jeux->retirer($s);
    }
}
