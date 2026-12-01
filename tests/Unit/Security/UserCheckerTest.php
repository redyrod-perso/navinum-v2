<?php

namespace App\Tests\Unit\Security;

use App\Entity\Organisateur;
use App\Entity\User;
use App\Security\UserChecker;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Security\Core\Exception\CustomUserMessageAccountStatusException;

final class UserCheckerTest extends TestCase
{
    private function compte(string $role, ?Organisateur $organisateur, bool $actif = true): User
    {
        return (new User())->setEmail('compte@test.local')->setRoles([$role])->setOrganisateur($organisateur)
            ->setPassword('x')->setIsActive($actif);
    }

    public function testOrganisateurRattacheEtAdminAcceptes(): void
    {
        $checker = new UserChecker();
        $checker->checkPreAuth($this->compte(User::ROLE_ORGANISATEUR, new Organisateur()));
        $checker->checkPreAuth($this->compte(User::ROLE_ADMIN, null));
        $this->addToAssertionCount(2);
    }

    public function testOrganisateurSansOrganisateurRefuse(): void
    {
        $this->expectException(CustomUserMessageAccountStatusException::class);
        (new UserChecker())->checkPreAuth($this->compte(User::ROLE_ORGANISATEUR, null));
    }

    public function testCompteDesactiveRefuse(): void
    {
        $this->expectException(CustomUserMessageAccountStatusException::class);
        (new UserChecker())->checkPreAuth($this->compte(User::ROLE_ADMIN, null, false));
    }
}
