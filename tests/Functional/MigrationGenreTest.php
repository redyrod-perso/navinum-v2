<?php

namespace App\Tests\Functional;

use App\Entity\Visiteur;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\ORM\EntityManagerInterface;
use DoctrineMigrations\Version20261226110000;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/** #669 : les genres en texte libre sont repris s'ils sont sans ambiguïté, vidés sinon. */
final class MigrationGenreTest extends KernelTestCase
{
    public function testTextesLibresReprisOuVides(): void
    {
        self::bootKernel();
        require_once \dirname(__DIR__, 2).'/migrations/Version20261226110000.php';
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $attendus = [
            ['femme', 'femme'], [' Femme ', 'femme'], ['F', 'femme'], ['Féminin', 'femme'], ['FÉMININ', 'femme'], ['Mme', 'femme'],
            ['homme', 'homme'], ['H', 'homme'], ['M', 'homme'], ['M.', 'homme'], ['Masculin', 'homme'], ['garçon', 'homme'],
            ['autre', null], ['F/H', null], ['?', null], ['', null], [null, null],
        ];
        $cas = [];
        foreach ($attendus as [$avant, $apres]) {
            $em->persist($visiteur = (new Visiteur())->setPseudoSon('Genre')->setGenre($avant));
            $cas[] = [$visiteur, $avant, $apres];
        }
        $em->flush();

        try {
            $migration = new Version20261226110000($em->getConnection(), new NullLogger());
            $migration->up(new Schema());
            foreach ($migration->getSql() as $requete) {
                $em->getConnection()->executeStatement($requete->getStatement(), $requete->getParameters());
            }
            foreach ($cas as [$visiteur, $avant, $apres]) {
                $em->refresh($visiteur);
                $this->assertSame($apres, $visiteur->getGenre(), json_encode($avant));
            }
        } finally {
            foreach ($cas as [$visiteur]) {
                $em->remove($visiteur);
            }
            $em->flush();
        }
    }
}
