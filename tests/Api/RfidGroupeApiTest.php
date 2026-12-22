<?php

namespace App\Tests\Api;

use ApiPlatform\Symfony\Bundle\Test\ApiTestCase;
use ApiPlatform\Symfony\Bundle\Test\Client;
use App\Entity\RfidGroupe;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * Groupes de visiteurs (`/api/rfid_groupes`) : fermés par défaut (#476). Les jeux entrent en partie par l'API des
 * parties (code ou nom du groupe) ; ni un anonyme ni un visiteur ne liste, ne lit ni ne crée un groupe.
 */
class RfidGroupeApiTest extends ApiTestCase
{
    // Comportement explicite (défaut futur d'API Platform 5) : le noyau démarre avec chaque client de test
    protected static ?bool $alwaysBootKernel = true;

    protected function setUp(): void
    {
        parent::setUp();
        // Repartir d'une table vide : les noms de groupe sont uniques
        static::getContainer()->get('doctrine')->getManager()->getConnection()
            ->executeStatement('TRUNCATE TABLE rfid_groupe CASCADE');
    }

    public function testListeLectureEtCreationRefuseesSansJeton(): void
    {
        $client = static::createClient();
        $id = $this->groupe('Classe 4B');

        foreach ($this->appels($id) as [$methode, $url, $options]) {
            $client->request($methode, $url, $options);
            $this->assertResponseStatusCodeSame(401, $methode.' '.$url);
            $this->assertStringNotContainsString('Classe 4B', $client->getResponse()->getContent(false), $methode.' '.$url);
        }
        $this->assertSame(1, $this->nombre(), 'aucun groupe créé');
    }

    public function testListeLectureEtCreationRefuseesAUnVisiteur(): void
    {
        $client = static::createClient();
        $id = $this->groupe('Classe 4B');
        $jeton = $this->invite($client);

        foreach ($this->appels($id) as [$methode, $url, $options]) {
            $options['headers']['Authorization'] = 'Bearer '.$jeton;
            $client->request($methode, $url, $options);
            $this->assertResponseStatusCodeSame(403, $methode.' '.$url);
            $this->assertStringNotContainsString('Classe 4B', $client->getResponse()->getContent(false), $methode.' '.$url);
        }
        $this->assertSame(1, $this->nombre(), 'aucun groupe créé');
    }

    public function testRechercheParNomRefuseeAUnVisiteur(): void
    {
        $client = static::createClient();
        $this->groupe('Scolaire A');
        $client->request('GET', '/api/rfid_groupes?nom=Scol', ['headers' => ['Authorization' => 'Bearer '.$this->invite($client)]]);
        $this->assertResponseStatusCodeSame(403);
    }

    public function testValidationDuNom(): void
    {
        static::createClient();
        $this->groupe('Existant');
        $validator = static::getContainer()->get(ValidatorInterface::class);
        $groupes = ['Default', 'rfid_groupe:create'];

        $this->assertCount(0, $validator->validate((new RfidGroupe())->setNom('Classe 4B'), groups: $groupes));
        $this->assertSame('Le nom ne peut pas être vide.', $validator->validate((new RfidGroupe())->setNom(''), groups: $groupes)[0]->getMessage());
        $this->assertSame('Le nom ne peut pas dépasser 255 caractères.', $validator->validate((new RfidGroupe())->setNom(str_repeat('a', 256)), groups: $groupes)[0]->getMessage());
        $this->assertSame('Un groupe avec ce nom existe déjà.', $validator->validate((new RfidGroupe())->setNom('Existant'), groups: $groupes)[0]->getMessage());
    }

    /** @return list<array{string, string, array<string, mixed>}> */
    private function appels(string $id): array
    {
        return [
            ['GET', '/api/rfid_groupes', ['headers' => ['Accept' => 'application/ld+json']]],
            ['GET', '/api/rfid_groupes/'.$id, ['headers' => ['Accept' => 'application/ld+json']]],
            ['POST', '/api/rfid_groupes', ['headers' => ['Content-Type' => 'application/ld+json'], 'json' => ['nom' => 'Pirate']]],
        ];
    }

    private function groupe(string $nom): string
    {
        $em = static::getContainer()->get('doctrine')->getManager();
        $groupe = (new RfidGroupe())->setNom($nom);
        $em->persist($groupe);
        $em->flush();

        return $groupe->getId()->toRfc4122();
    }

    private function invite(Client $client): string
    {
        return $client->request('POST', '/api/visiteur/invite', ['json' => ['pseudo' => 'Tom']])->toArray()['token'];
    }

    private function nombre(): int
    {
        return (int) static::getContainer()->get('doctrine')->getManager()->getConnection()
            ->fetchOne('SELECT COUNT(*) FROM rfid_groupe');
    }
}
