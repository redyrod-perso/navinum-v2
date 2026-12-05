<?php

namespace App\Tests\Unit\Entity;

use App\Entity\User;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Uid\Uuid;

/**
 * Compte d'administration gardé en session : seule l'identité est sérialisée, et une session écrite avant un changement
 * de l'entité reste lisible (erreur 500 sur l'admin après le passage à DBAL 4 : `updatedAt` en DateTime dans la session,
 * propriété devenue DateTimeImmutable).
 */
final class UserSessionTest extends TestCase
{
    private static function compte(): User
    {
        return (new User())->setEmail('admin@exemple.fr')->setRoles([User::ROLE_ADMIN])->setPassword('$2y$13$empreinte');
    }

    public function testLaSessionNeGardeQueLIdentiteEtUneEmpreinteDuMotDePasse(): void
    {
        $compte = self::compte();
        $serialise = serialize($compte);

        $this->assertStringNotContainsString('empreinte', $serialise, 'jamais le hash du mot de passe en session');
        $this->assertStringNotContainsString('DateTime', $serialise);

        $relu = unserialize($serialise);
        $this->assertInstanceOf(User::class, $relu);
        $this->assertTrue($compte->getId()->equals($relu->getId()));
        $this->assertSame('admin@exemple.fr', $relu->getUserIdentifier());
        $this->assertContains(User::ROLE_ADMIN, $relu->getRoles());
        $this->assertSame(hash('crc32c', '$2y$13$empreinte'), $relu->getPassword(), 'empreinte comparée par le pare-feu');
    }

    public function testUneSessionEcriteAvantLeChangementDeTypesResteLisible(): void
    {
        $id = Uuid::v7();
        $prive = static fn (string $nom): string => "\0".User::class."\0".$nom;
        $champs = [
            $prive('id') => $id,
            $prive('createdAt') => new \DateTime('2026-11-01'),
            $prive('updatedAt') => new \DateTime('2026-12-01'),
            $prive('email') => 'admin@exemple.fr',
            $prive('roles') => [User::ROLE_ADMIN],
            $prive('password') => '$2y$13$empreinte',
            $prive('isActive') => true,
        ];
        // Format de PHP sans __serialize : O:<longueur>:"<classe>":<nombre>:{<clé><valeur>…}
        $corps = '';
        foreach ($champs as $cle => $valeur) {
            $corps .= serialize($cle).serialize($valeur);
        }
        $ancien = \sprintf('O:%d:"%s":%d:{%s}', \strlen(User::class), User::class, \count($champs), $corps);

        $relu = unserialize($ancien);

        $this->assertInstanceOf(User::class, $relu);
        $this->assertTrue($id->equals($relu->getId()));
        $this->assertSame('admin@exemple.fr', $relu->getUserIdentifier());
        $this->assertSame('$2y$13$empreinte', $relu->getPassword());
    }
}
