<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Partie\Epreuve\Regles;
use App\Service\ManifestImporter;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * Modèle de départ des interactifs (#101) : son manifeste doit rester valide et montrer le bon usage (épreuve secrète,
 * médaille déclarée dans le manifeste), puisque chaque nouveau jeu en est une copie (bin/nouvel-interactif).
 */
class ModeleInteractifTest extends KernelTestCase
{
    private const DOSSIER = '/public/interactifs/fd9e9d66-cccc-46d9-b387-1a90f0d3022a';

    public function testLeManifesteDuModeleSImporteEtGardeSesSolutionsSecretes(): void
    {
        self::bootKernel();
        $racine = (string) static::getContainer()->getParameter('kernel.project_dir');
        $source = (string) file_get_contents($racine.'/interactifs/modele/public/navinum.json');
        $this->assertSame($source, file_get_contents($racine.self::DOSSIER.'/navinum.json'), 'build du modèle à jour');

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $manifeste = json_decode($source, true);
        $manifeste['libelle'] .= ' '.bin2hex(random_bytes(3)); // ne pas toucher un modèle déjà importé
        $manifeste['id'] = '01a1ff1a-0000-7000-8000-'.bin2hex(random_bytes(6));
        $manifeste['gamification']['medailles'][0]['libelle'] .= ' '.bin2hex(random_bytes(3));
        [$interactif, $cree, $rapport] = static::getContainer()->get(ManifestImporter::class)->import((string) json_encode($manifeste), null, false, $racine.self::DOSSIER);
        try {
            $this->assertTrue($cree);
            $this->assertCount(1, $rapport['medaillesCreees'], 'médaille déclarée dans le manifeste');

            $public = json_encode($interactif->configurationPublique($interactif->getConfigurationEffective()), \JSON_UNESCAPED_UNICODE);
            $this->assertStringContainsString('Qui suis-je', $public);
            $this->assertStringNotContainsString('peigne', $public, 'solutions jamais envoyées au navigateur');

            $epreuve = Regles::resoudre($interactif->getConfigSchema(), $interactif->getConfigurationEffective(), '/enigmes');
            $this->assertNotNull($epreuve, 'épreuve vérifiable');
            $this->assertSame(['partage' => false, 'essais' => 3, 'nombre' => 3, 'mode' => 'course', 'duree' => 0, 'requiert' => [], 'conjoint' => null, 'indices' => null, 'tirage' => null, 'passer' => false], $epreuve['regles']);
        } finally {
            foreach ($em->getRepository(Medaille::class)->findBy(['interactif' => $interactif]) as $medaille) {
                $em->remove($medaille);
            }
            $em->remove($em->find(Interactif::class, $interactif->getId()));
            $em->flush();
        }
    }
}
