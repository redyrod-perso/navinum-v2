<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\ORM\EntityManagerInterface;
use DoctrineMigrations\Version20261215220000;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * #464 : la migration reprend `config.titre` d'une étape dans la colonne `titre` et le retire de la configuration,
 * sauf si le schéma de l'interactif déclare lui-même un champ `titre` (la malle).
 */
final class MigrationTitreEtapeTest extends KernelTestCase
{
    private EntityManagerInterface $em;

    protected function setUp(): void
    {
        self::bootKernel();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        require_once \dirname(__DIR__, 2).'/migrations/Version20261215220000.php';
    }

    public function testConfigTitreDeplaceSaufReglageDeclareParLeJeu(): void
    {
        $s = bin2hex(random_bytes(3));
        $quiz = (new Interactif())->setLibelle("Quiz $s")->setVariable((string) json_encode(['type' => 'object', 'properties' => ['mode' => ['type' => 'string']]]));
        $malle = (new Interactif())->setLibelle("Malle $s")->setVariable((string) json_encode(['type' => 'object', 'properties' => ['titre' => ['type' => 'string']]]));
        $parcours = (new Parcours())->setLibelle("Parcours $s");
        $avecReste = $parcours->addInteractif($quiz, ['titre' => 'La course', 'mode' => 'course']);
        $seul = $parcours->addInteractif($quiz, ['titre' => 'Seul']);
        $reglage = $parcours->addInteractif($malle, ['titre' => 'Ma malle']);
        $sans = $parcours->addInteractif($quiz, ['mode' => 'x']);
        foreach ([$quiz, $malle, $parcours] as $entite) {
            $this->em->persist($entite);
        }
        $this->em->flush();

        try {
            $migration = new Version20261215220000($this->em->getConnection(), new NullLogger());
            $migration->up(new Schema());
            $requetes = $migration->getSql();
            $this->assertStringContainsString('ADD titre', $requetes[0]->getStatement());
            foreach (\array_slice($requetes, 1) as $requete) { // la colonne existe déjà dans la base de test
                $this->em->getConnection()->executeStatement($requete->getStatement(), $requete->getParameters());
            }
            $this->em->clear();

            $lire = fn (ParcoursInteractif $pi): array => [($e = $this->em->find(ParcoursInteractif::class, $pi->getId()))->getTitre(), $e->getConfig()];
            $this->assertSame(['La course', ['mode' => 'course']], $lire($avecReste));
            $this->assertSame(['Seul', null], $lire($seul), 'configuration vide ensuite');
            $this->assertSame([null, ['titre' => 'Ma malle']], $lire($reglage), 'réglage de la malle laissé');
            $this->assertSame([null, ['mode' => 'x']], $lire($sans));
        } finally {
            $this->em->clear();
            foreach ([Parcours::class => "Parcours $s", Interactif::class => "Quiz $s"] as $classe => $libelle) {
                $this->em->remove($this->em->getRepository($classe)->findOneBy(['libelle' => $libelle]));
            }
            $this->em->remove($this->em->getRepository(Interactif::class)->findOneBy(['libelle' => "Malle $s"]));
            $this->em->flush();
        }
    }
}
