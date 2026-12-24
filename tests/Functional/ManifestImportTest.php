<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Media;
use App\Entity\Medaille;
use App\Entity\Parcours;
use App\Gamification\RulesSchema;
use App\Partie\ConfigurationPartie;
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

    /**
     * #226 : à version égale, les règles du manifeste qui ne sont pas reprises sont listées dans le rapport (la règle
     * XP gardée de l'admin, les listes laissées vides), sans rien modifier ; la commande les affiche en alerte.
     */
    public function testReglesNonAppliqueesSignalees(): void
    {
        $reglesAdmin = ['xp' => [['evenement' => 'jeu.fini', 'points' => '5']], 'medailles' => [], 'attribuables' => [], 'scoreSession' => []];
        $this->em->persist((new Interactif())->setLibelle('Jeu '.$this->s)->setVersion('1.0.0')->setGamification($reglesAdmin));
        $this->em->flush();
        $manifeste = json_decode($this->manifeste(), true);
        $manifeste['version'] = '1.0.0';

        [$interactif, , $rapport] = $this->importer->import(json_encode($manifeste));
        $this->assertSame([], $rapport['reglesAjoutees']);
        $this->assertSame(['xp:jeu.fini', 'medailles:Rapide '.$this->s, 'attribuables:Explorateur '.$this->s, 'scoreSession:jeu.fini'], $rapport['reglesNonAppliquees']);
        $this->assertSame($reglesAdmin, $interactif->getGamification(), 'rien n\'est modifié');

        $fichier = tempnam(sys_get_temp_dir(), 'manifeste');
        file_put_contents($fichier, json_encode($manifeste));
        $commande = new CommandTester((new Application(self::$kernel))->find('app:interactif:import'));
        $this->assertSame(0, $commande->execute(['manifest' => $fichier, '--dry-run' => true]));
        unlink($fichier);
        $affichage = preg_replace('/[\s!\]\[]+/', ' ', $commande->getDisplay());
        $this->assertStringContainsString('Règles du manifeste non appliquées', $affichage);
        $this->assertStringContainsString('scoreSession:jeu.fini', $affichage);

        // Une fois les règles reportées dans l'admin, plus rien à signaler
        $interactif->setGamification(RulesSchema::normalize($manifeste['gamification']['regles']));
        $this->em->flush();
        $this->assertSame([], $this->importer->import(json_encode($manifeste))[2]['reglesNonAppliquees']);
    }

    /** #226 : une médaille du manifeste déjà déclarée par un autre interactif est signalée, et reste à celui-ci. */
    public function testMedailleDUnAutreInteractifSignalee(): void
    {
        $this->importer->import($this->manifeste()); // « Jeu … » déclare Rapide et Explorateur
        $autre = json_decode($this->manifeste(), true);
        $autre['libelle'] = 'Autre '.$this->s;

        [$interactif, , $rapport] = $this->importer->import(json_encode($autre));
        $this->assertSame(['Rapide '.$this->s.' (interactif « Jeu '.$this->s.' »)', 'Explorateur '.$this->s.' (interactif « Jeu '.$this->s.' »)'], $rapport['medaillesPartagees']);
        $this->em->clear();
        $this->assertSame('Jeu '.$this->s, $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Rapide '.$this->s])->getInteractif()->getLibelle());

        // Le jeu qui les a déclarées n'est pas concerné
        $this->assertSame([], $this->importer->import($this->manifeste())[2]['medaillesPartagees']);
    }

    /** #502 : médaille commune à plusieurs jeux (`partagee`), créée par le premier, rattachée à aucun, jamais signalée. */
    public function testMedailleCommuneAPlusieursJeux(): void
    {
        $commune = ['libelle' => 'Commune '.$this->s, 'condition' => 'Jouer.', 'partagee' => true];
        $manifeste = fn (string $jeu, array $medaille): string => (string) json_encode(['libelle' => "$jeu {$this->s}", 'gamification' => ['medailles' => [$medaille]]]);

        $this->assertSame([$commune['libelle']], $this->importer->import($manifeste('Un', $commune))[2]['medaillesCreees']);
        $this->em->clear();
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $commune['libelle']]);
        $this->assertSame([null, 'Jouer.'], [$medaille->getInteractif(), $medaille->getConditionObtention()]);
        $rapport = $this->importer->import($manifeste('Deux', $commune))[2];
        $this->assertSame([[], [$commune['libelle']], []], [$rapport['medaillesCreees'], $rapport['medaillesExistantes'], $rapport['medaillesPartagees']]);

        // Rattachée à un jeu dans l'admin : le manifeste dit qu'elle est commune, toujours pas d'alerte ; sinon, si
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $commune['libelle']]);
        $medaille->setInteractif($this->em->getRepository(Interactif::class)->findOneBy(['libelle' => 'Un '.$this->s]));
        $this->em->flush();
        $this->assertSame([], $this->importer->import($manifeste('Deux', $commune))[2]['medaillesPartagees']);
        $this->assertCount(1, $this->importer->import($manifeste('Deux', ['partagee' => 'oui'] + $commune))[2]['medaillesPartagees'], 'vrai ou rien');
    }

    /** #589 : une option de champ que Navinum ne lirait pas à cet endroit refuse le manifeste, rien n'est enregistré. */
    public function testOptionDeChampHorsDePorteeRefusee(): void
    {
        $manifeste = json_decode($this->manifeste(), true);
        $manifeste['configSchema'] = ['type' => 'object', 'properties' => ['reponse' => ['oneOf' => [['type' => 'string', 'x-navinum' => ['secret' => true]]]]]];
        try {
            $this->importer->import(json_encode($manifeste));
            $this->fail('manifeste accepté');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('reponse.oneOf : « x-navinum » n\'est pas lu à cet endroit', $e->getMessage());
        }
        $this->assertNull($this->em->getRepository(Interactif::class)->findOneBy(['libelle' => $manifeste['libelle']]));
    }

    /** #589 : les manifestes livrés sont acceptés à l'import, et leur schéma est gardé tel quel. */
    public function testManifestesLivresImportesSansChangement(): void
    {
        foreach (glob(\dirname(__DIR__, 2).'/public/interactifs/*/navinum.json') ?: [] as $fichier) {
            $manifeste = json_decode((string) file_get_contents($fichier), true);
            $this->importer->import((string) file_get_contents($fichier), null, true, \dirname($fichier)); // simulation : aucune donnée laissée aux autres tests
            $this->assertSame($manifeste['configSchema'], (new Interactif())->setVariable((string) json_encode($manifeste['configSchema']))->getConfigSchema(), $manifeste['libelle']);
        }
    }

    /**
     * #226 : un nouveau schéma que ne respectent plus les configurations réglées (interactif, étape d'un parcours) les
     * liste dans le rapport, sans les modifier ; une étape sans réglage propre n'est pas listée.
     */
    public function testConfigurationsDevenuesInvalidesSignalees(): void
    {
        $schema = fn (string $type, mixed $defaut) => ['type' => 'object', 'properties' => ['duree' => ['type' => $type, 'default' => $defaut]]];
        $interactif = (new Interactif())->setLibelle('Jeu '.$this->s)
            ->setVariable((string) json_encode($schema('integer', 30)))->setConfiguration(['duree' => 40]);
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->s);
        $parcours->addInteractif($interactif, ['duree' => 50]);
        $parcours->addInteractif($interactif); // sans réglage propre
        $this->em->persist($interactif);
        $this->em->persist($parcours);
        $this->em->flush();
        $this->em->clear(); // l'import relit l'interactif et ses étapes en base, comme dans une vraie requête

        $manifeste = ['libelle' => 'Jeu '.$this->s, 'configSchema' => $schema('integer', 60)];
        $this->assertSame([], $this->importer->import(json_encode($manifeste), null, true)[2]['configurationsInvalides'], 'schéma compatible');

        $manifeste['configSchema'] = $schema('string', 'courte');
        $simulation = $this->importer->import(json_encode($manifeste), null, true)[2]['configurationsInvalides'];
        [, , $rapport] = $this->importer->import(json_encode($manifeste));
        $this->assertSame($simulation, $rapport['configurationsInvalides']);
        $this->assertCount(2, $rapport['configurationsInvalides']);
        $this->assertStringStartsWith('configuration de l\'interactif : duree', $rapport['configurationsInvalides'][0]);
        $this->assertStringStartsWith('parcours « Parcours '.$this->s.' », étape 1 : duree', $rapport['configurationsInvalides'][1]);
        $this->em->clear();
        $recharge = $this->em->find(Interactif::class, $interactif->getId());
        $this->assertSame(['duree' => 40], $recharge->getConfiguration(), 'rien n\'est modifié');
        $this->assertSame(['duree' => 50], $recharge->getParcoursInteractifs()->first()->getConfig());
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

    /**
     * #570 : niveaux de difficulté (`x-navinum.difficultes`) contrôlés à l'import comme en simulation, avec une erreur
     * située ; le serveur lit ensuite les niveaux proposés par la configuration de l'interactif ou du placement.
     */
    public function testNiveauxDeDifficulteControlesPuisLus(): void
    {
        $manifeste = ['libelle' => 'Jeu '.$this->s, 'configSchema' => ['type' => 'object', 'x-navinum' => ['difficultes' => [
            'niveaux' => [['id' => 'balade', 'nom' => 'Balade'], ['id' => 'enquete', 'nom' => 'Enquête'], ['id' => 'expert', 'nom' => 'Expert']],
            'defaut' => 'maitre',
        ]]]];
        $fichier = tempnam(sys_get_temp_dir(), 'manifeste');
        file_put_contents($fichier, json_encode($manifeste));
        $commande = new CommandTester((new Application(self::$kernel))->find('app:interactif:import'));
        foreach ([['--dry-run' => true], []] as $options) {
            $this->assertNotSame(0, $commande->execute(['manifest' => $fichier] + $options));
            $this->assertStringContainsString('x-navinum.difficultes.defaut : le niveau par défaut', preg_replace('/[\s!]+/', ' ', $commande->getDisplay()));
        }
        unlink($fichier);

        $manifeste['configSchema']['x-navinum']['difficultes']['defaut'] = 'enquete';
        $conflit = $manifeste;
        $conflit['configSchema']['properties'] = ['niveauParDefaut' => ['type' => 'integer', 'title' => 'Niveau de départ']];
        try {
            $this->importer->import(json_encode($conflit));
            $this->fail('champ réservé employé pour autre chose : import refusé');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('x-navinum.difficultes.champs.defaut : le champ « niveauParDefaut » est réservé', $e->getMessage());
        }
        $this->assertNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu '.$this->s]), 'import refusé : rien n\'est enregistré');

        [$interactif] = $this->importer->import(json_encode($manifeste));
        $parcours = (new Parcours())->setLibelle('Parcours '.$this->s);
        $parcours->addInteractif($interactif, ['niveauxProposes' => ['expert', 'balade'], 'niveauParDefaut' => 'expert']);
        $lancement = new LaunchToken($interactif, $parcours->getParcoursInteractifs()->first());
        $sansNiveaux = (new Interactif())->setLibelle('Sans niveaux '.$this->s)->setVariable('{"type":"object"}');
        array_map($this->em->persist(...), [$parcours, $lancement, $sansNiveaux]);
        $this->em->flush();

        $configuration = static::getContainer()->get(ConfigurationPartie::class);
        $this->assertSame(['proposes' => ['balade', 'enquete', 'expert'], 'defaut' => 'enquete'], $configuration->difficultes(['interactif' => $interactif->getId()->toRfc4122()]));
        $this->assertSame(['proposes' => ['balade', 'expert'], 'defaut' => 'expert'], $configuration->difficultes(['lancement' => $lancement->getId()->toRfc4122()]));
        $this->assertNull($configuration->difficultes(['interactif' => $sansNiveaux->getId()->toRfc4122()]));
        $this->assertNull($configuration->difficultes(null));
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

    /** #226 : la simulation (`--dry-run`) fait les contrôles des images (format, poids, dimensions) sans rien enregistrer. */
    public function testSimulationControleLesImages(): void
    {
        $dossier = $this->dossierInteractif();
        $avant = $this->em->getRepository(Media::class)->count([]);
        try {
            $this->importer->import($this->manifesteAvecImages('medailles/pas-une-image.jpg'), null, true, $dossier);
            $this->fail('image refusée par l\'import réel, acceptée par la simulation');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('Éclair '.$this->s.' » : image refusée', $e->getMessage());
        }
        $this->assertSame(['Éclair '.$this->s], $this->importer->import($this->manifesteAvecImages('medailles/eclair.jpg'), null, true, $dossier)[2]['imagesImportees']);
        $this->assertSame($avant, $this->em->getRepository(Media::class)->count([]), 'rien dans la médiathèque');
    }

    private function manifesteAvecLogo(mixed $logo): string
    {
        return json_encode(['libelle' => 'Jeu avec logo '.$this->s, 'logo' => $logo]);
    }

    /** Logo livré avec l'interactif : importé dans la médiathèque avec ses crédits, seulement s'il n'a pas de logo. */
    public function testLogoImporteDansLaMediathequeAvecSesCredits(): void
    {
        $dossier = $this->dossierInteractif();
        $logo = ['fichier' => 'medailles/eclair.jpg', 'texteAlternatif' => 'Un éclair', 'auteur' => 'Atelier Navinum',
            'source' => 'https://exemple.org/eclair', 'licence' => 'CC0', 'inconnu' => 'ignoré'];
        $avant = $this->em->getRepository(Media::class)->count([]);
        [, , $simulation] = $this->importer->import($this->manifesteAvecLogo($logo), null, true, $dossier);
        $this->assertSame(['Logo de l\'interactif'], $simulation['imagesImportees']);
        $this->assertSame($avant, $this->em->getRepository(Media::class)->count([]), 'simulation : rien dans la médiathèque');

        [$interactif, , $rapport] = $this->importer->import($this->manifesteAvecLogo($logo), null, false, $dossier);
        $this->assertSame(['Logo de l\'interactif'], $rapport['imagesImportees']);
        $media = $this->em->getRepository(Media::class)->findOneBy(['titre' => 'Logo Jeu avec logo '.$this->s]);
        $this->assertNotNull($media);
        $this->assertSame($media->getAdresse(), $interactif->getLogo());
        $this->assertSame(['Un éclair', 'Atelier Navinum', 'https://exemple.org/eclair', 'CC0'],
            [$media->getTexteAlternatif(), $media->getAuteur(), $media->getSource(), $media->getLicence()]);

        // Nouvel import : l'interactif a un logo (celui de l'import, ou choisi dans l'admin), jamais remplacé ni réimporté
        $interactif->setLogo('/medias/choisi-dans-l-admin.png');
        $this->em->flush();
        [, , $encore] = $this->importer->import($this->manifesteAvecLogo($logo), null, false, $dossier);
        $this->assertSame([], $encore['imagesImportees']);
        $this->assertSame('/medias/choisi-dans-l-admin.png', $interactif->getLogo());
        $this->assertSame($avant + 1, $this->em->getRepository(Media::class)->count([]));

        static::getContainer()->get(Mediatheque::class)->supprimer($media);
    }

    /** Logo hors du dossier, absent ou refusé par la médiathèque → import refusé (simulation comprise), rien d'enregistré. */
    public function testLogoInvalideRefuse(): void
    {
        $dossier = $this->dossierInteractif();
        $avant = $this->em->getRepository(Media::class)->count([]);
        foreach (['../../etc/passwd', 'absent.png', 'medailles/pas-une-image.jpg', ''] as $fichier) {
            foreach ([true, false] as $simulation) {
                try {
                    $this->importer->import($this->manifesteAvecLogo(['fichier' => $fichier]), null, $simulation, $dossier);
                    $this->fail("logo « $fichier » accepté");
                } catch (\InvalidArgumentException $e) {
                    $this->assertStringStartsWith('Logo', $e->getMessage());
                }
            }
        }
        $this->assertNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu avec logo '.$this->s]));
        $this->assertSame($avant, $this->em->getRepository(Media::class)->count([]));

        // Une adresse reste reprise telle quelle, sans import
        [$interactif] = $this->importer->import($this->manifesteAvecLogo('https://exemple.org/logo.png'), null, false, $dossier);
        $this->assertSame('https://exemple.org/logo.png', $interactif->getLogo());
        $this->assertSame($avant, $this->em->getRepository(Media::class)->count([]));
    }

    /** #597 : scène par défaut du portail ; ses images sont vérifiées dans le dossier du jeu, simulation comprise. */
    public function testSceneDuPortailControlee(): void
    {
        $dossier = $this->dossierInteractif();
        $image = imagecreatetruecolor(10, 10);
        imagepng($image, $dossier.'/objet.png');
        copy($dossier.'/medailles/eclair.jpg', $dossier.'/photo.png'); // une photo JPEG renommée
        $manifeste = fn (array $scene, array $plus = []): string => (string) json_encode($plus + ['libelle' => 'Jeu avec scène '.$this->s,
            'configSchema' => ['type' => 'object', 'properties' => new \stdClass(), 'x-navinum' => ['scene' => $scene]]]);
        $bonne = ['sol' => ['image' => 'medailles/eclair.jpg'], 'objets' => [['image' => 'objet.png', 'animation' => 'flotte']]];

        $refus = [
            'x-navinum.scene.objets[0].animation' => $manifeste(['objets' => [['image' => 'objet.png', 'animation' => 'explose']]]),
            'x-navinum.scene.objets[0].image : Image « absent.png » : fichier introuvable' => $manifeste(['objets' => [['image' => 'absent.png']]]),
            'x-navinum.scene.objets[0].image : Un objet est une image détourée' => $manifeste(['objets' => [['image' => 'photo.png']]]),
            'x-navinum.scene.objets[0].image : Image « ../a.png »' => $manifeste(['objets' => [['image' => '../a.png']]]),
            'x-navinum.scene.sol.image : Le fichier « medailles/pas-une-image.jpg »' => $manifeste(['sol' => ['image' => 'medailles/pas-une-image.jpg']] + $bonne),
            'n\'est pas hébergé par Navinum' => $manifeste($bonne, ['url' => 'https://jeu.exemple.org/']),
        ];
        foreach ($refus as $message => $json) {
            foreach ([true, false] as $simulation) {
                try {
                    $this->importer->import($json, null, $simulation, $dossier);
                    $this->fail("scène acceptée : $message");
                } catch (\InvalidArgumentException $e) {
                    $this->assertStringContainsString($message, $e->getMessage());
                }
            }
        }
        $this->assertNull(static::getContainer()->get(InteractifRepository::class)->findOneBy(['libelle' => 'Jeu avec scène '.$this->s]));

        [$interactif] = $this->importer->import($manifeste($bonne), null, false, $dossier);
        $this->assertSame($bonne, $interactif->getConfigSchema()['x-navinum']['scene'], 'images laissées dans le dossier du jeu');
    }
}
