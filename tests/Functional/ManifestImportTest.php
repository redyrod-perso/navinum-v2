<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\Medaille;
use App\Repository\InteractifRepository;
use App\Service\ManifestImporter;
use App\Service\Mediatheque;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Tester\CommandTester;

/**
 * #63 : à l'import d'un manifeste, les règles de gamification réglées dans l'admin ne sont jamais modifiées,
 * mais les règles absentes de l'interactif (nouvelle clé du manifeste) sont ajoutées.
 */
class ManifestImportTest extends KernelTestCase
{
    private ManifestImporter $importer;
    private EntityManagerInterface $em;
    private string $s;

    protected function setUp(): void
    {
        self::bootKernel();
        $this->importer = static::getContainer()->get(ManifestImporter::class);
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->s = bin2hex(random_bytes(3));
    }

    private function manifeste(): string
    {
        return json_encode([
            'libelle' => 'Jeu '.$this->s,
            'gamification' => [
                'regles' => [
                    'xp' => [['evenement' => 'jeu.fini', 'points' => 'score * 10']],
                    'medailles' => [['medaille' => 'Rapide '.$this->s, 'evenement' => 'jeu.fini', 'si' => 'duree < 60']],
                    'attribuables' => ['Explorateur '.$this->s],
                    'scoreSession' => ['jeu.fini'],
                ],
                'medailles' => [['libelle' => 'Rapide '.$this->s], ['libelle' => 'Explorateur '.$this->s]],
            ],
        ]);
    }

    public function testNouvelInteractifRecoitToutesLesRegles(): void
    {
        [$interactif, $cree, $rapport] = $this->importer->import($this->manifeste());
        $this->assertTrue($cree);
        $this->assertSame(['xp', 'medailles', 'attribuables', 'scoreSession'], $rapport['reglesAjoutees']);
        $this->assertSame(['Rapide '.$this->s, 'Explorateur '.$this->s], $rapport['medaillesCreees']);
        $this->assertSame(['jeu.fini'], $interactif->getGamification()['scoreSession']);
    }

    /** #169 : l'admin fait foi ; un nouvel import ne réécrit jamais une médaille existante, il la signale. */
    public function testMedailleModifieeDansLAdminJamaisReecrite(): void
    {
        $this->importer->import($this->manifeste());
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Rapide '.$this->s]);
        $medaille->setDescription('Texte revu dans l\'admin');
        $this->em->flush();

        [, , $rapport] = $this->importer->import($this->manifeste());
        $this->assertSame([], $rapport['medaillesCreees']);
        $this->assertSame(['Rapide '.$this->s, 'Explorateur '.$this->s], $rapport['medaillesExistantes']);
        $this->em->clear();
        $this->assertSame('Texte revu dans l\'admin', $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Rapide '.$this->s])->getDescription());
        $this->assertSame(1, $this->em->getRepository(Medaille::class)->count(['libelle' => 'Rapide '.$this->s]), 'aucun doublon');
    }

    public function testReglesDeLAdminConserveesNouvellesReglesAjoutees(): void
    {
        $reglesAdmin = ['xp' => [['evenement' => 'jeu.fini', 'points' => '5']], 'medailles' => []];
        $this->em->persist((new Interactif())->setLibelle('Jeu '.$this->s)->setGamification($reglesAdmin));
        $this->em->flush();

        [$interactif, $cree, $rapport] = $this->importer->import($this->manifeste());
        $this->assertFalse($cree);
        $this->assertSame(['attribuables', 'scoreSession'], $rapport['reglesAjoutees']);
        $regles = $interactif->getGamification();
        $this->assertSame($reglesAdmin['xp'], $regles['xp'], 'règles XP de l\'admin intactes');
        $this->assertSame([], $regles['medailles'], 'liste vide laissée volontairement : conservée');
        $this->assertSame(['jeu.fini'], $regles['scoreSession']);

        // Nouvel import : plus rien à ajouter
        $this->assertSame([], $this->importer->import($this->manifeste())[2]['reglesAjoutees']);
    }

    /** #185 : une nouvelle version du manifeste ajoute ses règles nouvelles, une à une, sans toucher à celles de l'admin. */
    public function testNouvelleVersionAjouteLesNouvellesReglesSansToucherALAdmin(): void
    {
        $reglesAdmin = ['xp' => [['evenement' => 'jeu.fini', 'points' => '5']], 'medailles' => [], 'attribuables' => [], 'scoreSession' => []];
        $this->em->persist((new Interactif())->setLibelle('Jeu '.$this->s)->setVersion('1.0.0')->setGamification($reglesAdmin));
        $this->em->flush();
        $manifeste = json_decode($this->manifeste(), true);
        $manifeste['version'] = '1.1.0';
        $manifeste['gamification']['regles']['xp'][] = ['evenement' => 'quiz.repondu', 'points' => '20', 'si' => 'correct'];

        $simulation = $this->importer->import(json_encode($manifeste), null, true)[2]['reglesAjoutees'];
        [$interactif, , $rapport] = $this->importer->import(json_encode($manifeste));

        $attendus = ['xp:quiz.repondu', 'medailles:Rapide '.$this->s, 'attribuables:Explorateur '.$this->s, 'scoreSession:jeu.fini'];
        $this->assertSame($attendus, $simulation, 'la simulation annonce les mêmes ajouts');
        $this->assertSame($attendus, $rapport['reglesAjoutees']);
        $regles = $interactif->getGamification();
        $this->assertSame([['evenement' => 'jeu.fini', 'points' => '5'], ['evenement' => 'quiz.repondu', 'points' => '20', 'si' => 'correct']],
            $regles['xp'], 'règle de l\'admin intacte (points 5), nouvelle règle ajoutée');
        $this->assertSame('Rapide '.$this->s, $regles['medailles'][0]['medaille']);
        $this->assertSame('1.1.0', $interactif->getVersion());

        // Règle retirée dans l'admin : un nouvel import de la même version ne la remet pas
        $regles['xp'] = [$regles['xp'][0]];
        $interactif->setGamification($regles);
        $this->em->flush();
        $this->assertSame([], $this->importer->import(json_encode($manifeste))[2]['reglesAjoutees']);
        $this->assertCount(1, $interactif->getGamification()['xp']);
    }

    public function testSimulationNEnregistreRien(): void
    {
        [$interactif, $cree, $rapport] = $this->importer->import($this->manifeste(), null, true);
        $this->assertNull($interactif);
        $this->assertTrue($cree);
        $this->assertCount(4, $rapport['reglesAjoutees']);
        $this->assertNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu '.$this->s]));
    }

    public function testCommandeDryRun(): void
    {
        $fichier = tempnam(sys_get_temp_dir(), 'manifeste');
        file_put_contents($fichier, $this->manifeste());
        $commande = new CommandTester((new Application(self::$kernel))->find('app:interactif:import'));

        $this->assertSame(0, $commande->execute(['manifest' => $fichier, '--dry-run' => true]));
        $affichage = preg_replace('/[\s!]+/', ' ', $commande->getDisplay()); // retours à la ligne de la console
        $this->assertStringContainsString('Rien n\'a été enregistré', $affichage);
        $this->assertStringContainsString('scoreSession', $affichage);
        $this->assertNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu '.$this->s]));

        $this->assertSame(0, $commande->execute(['manifest' => $fichier]));
        $this->assertStringContainsString('créé', $commande->getDisplay());
        unlink($fichier);
    }

    public function testChampSansTitreSignaleSansEmpecherLImport(): void
    {
        $manifeste = json_decode($this->manifeste(), true);
        $manifeste['configSchema'] = ['type' => 'object', 'properties' => [
            'duree' => ['type' => 'integer', 'title' => 'Durée (secondes)', 'default' => 60],
            'scenes' => ['type' => 'array', 'title' => 'Scènes', 'items' => ['type' => 'object', 'properties' => [
                'titre' => ['type' => 'string', 'title' => 'Titre de la scène'],
                'r' => ['type' => 'integer'],
            ]]],
            'son' => ['type' => 'boolean', 'title' => '  '],
        ]];
        $fichier = tempnam(sys_get_temp_dir(), 'manifeste');
        file_put_contents($fichier, json_encode($manifeste));
        $commande = new CommandTester((new Application(self::$kernel))->find('app:interactif:import'));

        $this->assertSame(0, $commande->execute(['manifest' => $fichier]), 'un avertissement n\'empêche pas l\'import');
        $affichage = preg_replace('/[\s!]+/', ' ', $commande->getDisplay());
        $this->assertStringContainsString('Champ sans « title » dans le configSchema : scenes[].r (le formulaire de l\'admin affichera « r »).', $affichage);
        $this->assertStringContainsString('Champ sans « title » dans le configSchema : son', $affichage, 'titre vide : signalé');
        $this->assertStringNotContainsString('duree', $affichage);
        $this->assertNotNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu '.$this->s]));
        unlink($fichier);

        [, , $rapport] = $this->importer->import($this->manifeste(), null, true);
        $this->assertSame([], $rapport['avertissements'], 'sans configSchema : rien à signaler');
    }

    /** Dossier temporaire d'un interactif, avec une image de médaille valide et un fichier qui n'est pas une image. */
    private function dossierInteractif(): string
    {
        $dossier = sys_get_temp_dir().'/interactif-'.$this->s;
        @mkdir($dossier.'/medailles', 0777, true);
        copy(static::getContainer()->getParameter('kernel.project_dir').'/interactifs/sept-differences/public/medailles/eclair.jpg', $dossier.'/medailles/eclair.jpg');
        file_put_contents($dossier.'/medailles/pas-une-image.jpg', 'texte');

        return $dossier;
    }

    private function manifesteAvecImages(string $image): string
    {
        return json_encode(['libelle' => 'Jeu illustré '.$this->s, 'gamification' => ['medailles' => [
            ['libelle' => 'Éclair '.$this->s, 'image' => $image, 'texteAlternatif' => 'Médaille ornée d\'un éclair'],
            ['libelle' => 'Sans image '.$this->s],
        ]]]);
    }

    /** #147 : l'image d'une médaille du manifeste est importée dans la médiathèque. */
    public function testImageDeMedailleImporteeDansLaMediatheque(): void
    {
        $dossier = $this->dossierInteractif();
        [, , $simulation] = $this->importer->import($this->manifesteAvecImages('medailles/eclair.jpg'), null, true, $dossier);
        $this->assertSame(['Éclair '.$this->s], $simulation['imagesImportees']);
        $this->assertNull($this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Éclair '.$this->s]), 'simulation : rien');

        [, , $rapport] = $this->importer->import($this->manifesteAvecImages('medailles/eclair.jpg'), null, false, $dossier);
        $this->assertSame(['Éclair '.$this->s], $rapport['imagesImportees']);
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Éclair '.$this->s]);
        $media = $this->em->getRepository(Media::class)->findOneBy(['titre' => 'Médaille Éclair '.$this->s]);
        $this->assertNotNull($media);
        $this->assertSame($media->getAdresse(), $medaille->getImage());
        $this->assertSame('Médaille ornée d\'un éclair', $media->getTexteAlternatif());
        $this->assertNull($this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Sans image '.$this->s])->getImage());

        // Nouvel import : la médaille existe, son image n'est jamais remplacée ni réimportée
        $medaille->setImage('/medias/choisie-par-l-admin.png');
        $this->em->flush();
        [, , $encore] = $this->importer->import($this->manifesteAvecImages('medailles/eclair.jpg'), null, false, $dossier);
        $this->assertSame([], $encore['imagesImportees']);
        $this->assertSame('/medias/choisie-par-l-admin.png', $medaille->getImage());

        static::getContainer()->get(Mediatheque::class)->supprimer($media);
    }

    /** #147 : image hors du dossier, absente ou refusée par la médiathèque → import refusé, rien d'enregistré. */
    public function testImageInvalideRefusee(): void
    {
        $dossier = $this->dossierInteractif();
        $avant = $this->em->getRepository(Media::class)->count([]);
        foreach (['../../etc/passwd', 'medailles/absente.png', 'medailles/pas-une-image.jpg', ''] as $image) {
            try {
                $this->importer->import($this->manifesteAvecImages($image), null, false, $dossier);
                $this->fail("image « $image » acceptée");
            } catch (\InvalidArgumentException $e) {
                $this->assertStringContainsString('Éclair '.$this->s, $e->getMessage());
            }
        }
        $this->assertNull($this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Éclair '.$this->s]));
        $this->assertNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu illustré '.$this->s]));
        $this->assertSame($avant, $this->em->getRepository(Media::class)->count([]));
    }
}
