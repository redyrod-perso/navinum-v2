<?php

namespace App\Tests\Functional;

use App\Entity\User;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class CreateUserCommandTest extends KernelTestCase
{
    use DatabaseTestTrait;

    private function lancer(array $arguments): CommandTester
    {
        $testeur = new CommandTester((new Application(static::bootKernel()))->find('app:user:create'));
        $testeur->execute($arguments + ['--password' => 'secret-123'], ['interactive' => false]);

        return $testeur;
    }

    private function compte(string $email): ?User
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->clear();

        return $em->getRepository(User::class)->findOneBy(['email' => $email]);
    }

    public function testOrganisateurSansOrganisateurRefuse(): void
    {
        $email = 'orga-'.bin2hex(random_bytes(4)).'@test.local';

        $this->assertSame(Command::INVALID, $this->lancer(['email' => $email])->getStatusCode());
        $this->assertNull($this->compte($email), 'aucun compte créé');
    }

    public function testOrganisateurRattacheEtAdmin(): void
    {
        $orga = 'orga-'.bin2hex(random_bytes(4)).'@test.local';
        $admin = 'admin-'.bin2hex(random_bytes(4)).'@test.local';

        $this->assertSame(Command::SUCCESS, $this->lancer(['email' => $orga, '--organisateur' => 'Musée '.bin2hex(random_bytes(3))])->getStatusCode());
        $this->assertNotNull($this->compte($orga)?->getOrganisateur());
        $this->assertSame(Command::SUCCESS, $this->lancer(['email' => $admin, '--admin' => true])->getStatusCode());
        $this->assertTrue($this->compte($admin)->isAdmin());

        // Mise à jour d'un organisateur déjà rattaché : l'option n'est pas nécessaire
        $this->assertSame(Command::SUCCESS, $this->lancer(['email' => $orga])->getStatusCode());
    }
}
