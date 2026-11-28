<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Service\LaunchService;
use App\Service\ManifestImporter;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Uid\Uuid;

/**
 * #116 : interactifs hébergés dans public/interactifs/<id>/ (même identifiant dans tous les environnements, porté par
 * le manifeste) ou externes ; le lien de lancement (?nv=) suit l'emplacement.
 */
final class InteractifEmplacementTest extends KernelTestCase
{
    private const QUIZ = '01a1ff1a-e2c7-7a84-a105-14bce90f8e06';

    private ManifestImporter $importer;
    private EntityManagerInterface $em;
    private LaunchService $lancement;

    protected function setUp(): void
    {
        self::bootKernel();
        $this->importer = static::getContainer()->get(ManifestImporter::class);
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->lancement = static::getContainer()->get(LaunchService::class);
    }

    private function lien(Interactif $interactif): ?string
    {
        return $this->lancement->launchUrl(new LaunchToken($interactif));
    }

    public function testLeQuizEstRangeDansLeDossierDeSonIdentifiant(): void
    {
        $dossier = static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/'.self::QUIZ;
        $manifeste = json_decode((string) file_get_contents($dossier.'/navinum.json'), true);

        $this->assertSame(self::QUIZ, $manifeste['id'], 'le manifeste porte l\'identifiant du dossier');
        $this->assertArrayNotHasKey('url', $manifeste, 'le quiz est hébergé, pas externe');
        $this->assertFileExists($dossier.'/'.$manifeste['pointEntree']);
        $this->assertDirectoryDoesNotExist(\dirname($dossier, 2).'/quiz', 'l\'ancienne adresse /quiz/ est supprimée');
    }

    public function testImportAvecIdentifiantCreeLInteractifAvecCetIdentifiantPuisLeRetrouve(): void
    {
        $id = Uuid::v7()->toRfc4122();
        $manifeste = ['id' => $id, 'libelle' => 'Hébergé '.$id, 'pointEntree' => 'jeu.html?mode=musee'];

        [$interactif, $cree] = $this->importer->import((string) json_encode($manifeste));
        $this->assertTrue($cree);
        $this->assertSame($id, $interactif->getId()->toRfc4122());
        $this->assertTrue($interactif->isHeberge());
        $this->assertSame("/interactifs/$id/jeu.html?mode=musee", $interactif->getAdresseLancement());
        $this->assertMatchesRegularExpression('#^'.preg_quote(rtrim($_SERVER['INTERACTIFS_URL'], '/'), '#')."/interactifs/$id/jeu\\.html\\?mode=musee&nv=[a-f0-9]{48}$#", $this->lien($interactif));

        // Réimport (autre environnement, nouvelle version) : même interactif, même libellé ou non
        $this->em->clear();
        [$retrouve, $cree] = $this->importer->import((string) json_encode(['libelle' => 'Renommé '.$id] + $manifeste));
        $this->assertFalse($cree);
        $this->assertSame($id, $retrouve->getId()->toRfc4122());
        $this->assertSame('Renommé '.$id, $retrouve->getLibelle());
    }

    public function testUnAutreIdentifiantPourUnLibelleExistantEstRefuse(): void
    {
        $libelle = 'Existant '.bin2hex(random_bytes(3));
        $this->importer->import((string) json_encode(['libelle' => $libelle]));

        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('existe déjà avec un autre identifiant');
        $this->importer->import((string) json_encode(['id' => Uuid::v7()->toRfc4122(), 'libelle' => $libelle]));
    }

    public function testManifesteExterneEtPointsDEntreeInvalides(): void
    {
        [$externe] = $this->importer->import((string) json_encode([
            'id' => Uuid::v7()->toRfc4122(), 'libelle' => 'Externe '.bin2hex(random_bytes(3)), 'url' => 'https://jeu.exemple.test/?salle=2',
        ]));
        $this->assertFalse($externe->isHeberge());
        $this->assertMatchesRegularExpression('#^https://jeu\.exemple\.test/\?salle=2&nv=[a-f0-9]{48}$#', $this->lien($externe));

        foreach (['../admin/index.html', 'https://ailleurs.test/', 'jeu/../../admin.html'] as $invalide) {
            try {
                $this->importer->import((string) json_encode(['id' => Uuid::v7()->toRfc4122(), 'libelle' => 'X '.$invalide, 'pointEntree' => $invalide]));
                $this->fail("pointEntree « $invalide » accepté");
            } catch (\InvalidArgumentException $e) {
                $this->assertStringContainsString('pointEntree', $e->getMessage());
            }
        }
        try {
            $this->importer->import((string) json_encode(['id' => 'pas-un-uuid', 'libelle' => 'Y']));
            $this->fail('id invalide accepté');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('UUID', $e->getMessage());
        }
    }

    public function testUnInteractifExterneSansAdresseNEstPasLancable(): void
    {
        $this->assertNull((new Interactif())->getAdresseLancement());
        $this->assertNull($this->lien(new Interactif()));
        $heberge = (new Interactif())->setEmplacement(Interactif::EMPLACEMENT_NAVINUM);
        $this->assertSame($heberge->getDossier().'index.html', $heberge->getAdresseLancement(), 'index.html par défaut');
    }
}
