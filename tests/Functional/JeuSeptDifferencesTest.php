<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Le jeu de données « 7 différences » (#100) : interactif importé de son manifeste, scènes et différences secrètes,
 * trois médailles illustrées ; le manifeste public ne contient aucune position.
 */
class JeuSeptDifferencesTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const ID = '01a2240c-0aaa-7209-9a74-ca602ee32fd1';

    public function testJeuChargeSansFuiteDesSecrets(): void
    {
        $client = static::createClient();
        $this->chargerJeu('sept-differences');
        try {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $jeu = $em->find(Interactif::class, self::ID);
            $this->assertSame('7 différences', $jeu->getLibelle());
            $scenes = $jeu->getConfiguration()['scenes'];
            $this->assertSame(['cabinet', 'atelier'], array_column($scenes, 'id'));
            $this->assertSame([7, 7], array_map(fn ($s) => \count($s['differences']), $scenes));

            foreach (['Œil de lynx', 'Éclair', 'Esprit d\'équipe'] as $nom) {
                $medaille = $em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom]);
                $this->assertNotNull($medaille, $nom);
                $this->assertStringStartsWith('/medias/', (string) $medaille->getImage(), "$nom : image de la médiathèque");
            }

            $client->request('GET', '/api/interactifs/'.self::ID.'/configuration');
            $this->assertResponseIsSuccessful();
            $public = $client->getResponse()->getContent();
            $this->assertStringContainsString('scenes\\/cabinet-original.jpg', $public);
            $this->assertStringNotContainsString('anecdote', $public, 'différences jamais envoyées');

            $manifeste = (string) file_get_contents(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/navinum.json');
            $this->assertStringNotContainsString('Huygens', $manifeste, 'manifeste public sans différences');
            $this->assertStringContainsString('Huygens', json_encode($scenes, \JSON_UNESCAPED_UNICODE), 'elles sont dans la configuration (serveur)');
        } finally {
            $this->retirerJeu('sept-differences');
        }
    }

    public function testImportRefuseUnSecretAvecValeurParDefaut(): void
    {
        static::createClient();
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/navinum.json'), true);
        $manifeste['id'] = '01a2240c-0aaa-7209-9a74-000000000000';
        $manifeste['libelle'] = 'Copie '.bin2hex(random_bytes(3));
        $manifeste['configSchema']['properties']['scenes']['items']['properties']['differences']['default'] = [['x' => 1, 'y' => 1, 'r' => 9, 'libelle' => 'fuite']];
        $this->expectExceptionMessage('un champ secret ne peut pas avoir de valeur par défaut');
        static::getContainer()->get(ManifestImporter::class)->import((string) json_encode($manifeste), simulation: true);
    }
}
