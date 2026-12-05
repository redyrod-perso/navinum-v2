<?php

namespace App\Entity;

use App\Repository\UserRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Compte de l'espace d'administration.
 *
 * - ROLE_ADMIN        : gère tout (catalogue d'interactifs, comptes, matériel…)
 * - ROLE_ORGANISATEUR : gère les expositions et parcours de son organisateur
 *                       et configure les interactifs qui y sont placés.
 */
#[ORM\Entity(repositoryClass: UserRepository::class)]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'admin_user')]
#[UniqueEntity(fields: ['email'], message: 'Un compte existe déjà avec cet email')]
class User implements UserInterface, PasswordAuthenticatedUserInterface
{
    use EntityTrait;

    public const ROLE_ADMIN = 'ROLE_ADMIN';
    public const ROLE_ORGANISATEUR = 'ROLE_ORGANISATEUR';

    #[ORM\Column(length: 180, unique: true)]
    #[Assert\NotBlank]
    #[Assert\Email]
    private string $email = '';

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $nom = null;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON)]
    private array $roles = [];

    #[ORM\Column]
    private string $password = '';

    /** Organisateur dont l'utilisateur gère les expositions (pour ROLE_ORGANISATEUR). */
    #[ORM\ManyToOne(targetEntity: Organisateur::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Organisateur $organisateur = null;

    #[ORM\Column(options: ['default' => true])]
    private bool $isActive = true;

    public function __construct()
    {
        $this->initializeEntity();
    }

    public function getEmail(): string
    {
        return $this->email;
    }

    public function setEmail(string $email): self
    {
        $this->email = mb_strtolower(trim($email));

        return $this;
    }

    public function getNom(): ?string
    {
        return $this->nom;
    }

    public function setNom(?string $nom): self
    {
        $this->nom = $nom;

        return $this;
    }

    public function getUserIdentifier(): string
    {
        return $this->email;
    }

    public function getRoles(): array
    {
        return array_values(array_unique([...$this->roles, 'ROLE_USER']));
    }

    /** Rôles stockés (sans ROLE_USER implicite), pour les formulaires. */
    public function getStoredRoles(): array
    {
        return $this->roles;
    }

    /** @param list<string> $roles */
    public function setStoredRoles(array $roles): self
    {
        return $this->setRoles($roles);
    }

    /** @param list<string> $roles */
    public function setRoles(array $roles): self
    {
        $this->roles = array_values(array_diff($roles, ['ROLE_USER']));

        return $this;
    }

    public function isAdmin(): bool
    {
        return \in_array(self::ROLE_ADMIN, $this->roles, true);
    }

    public function getPassword(): string
    {
        return $this->password;
    }

    public function setPassword(string $hashedPassword): self
    {
        $this->password = $hashedPassword;

        return $this;
    }

    public function getOrganisateur(): ?Organisateur
    {
        return $this->organisateur;
    }

    public function setOrganisateur(?Organisateur $organisateur): self
    {
        $this->organisateur = $organisateur;

        return $this;
    }

    public function isActive(): bool
    {
        return $this->isActive;
    }

    public function setIsActive(bool $isActive): self
    {
        $this->isActive = $isActive;

        return $this;
    }

    public function eraseCredentials(): void
    {
    }

    /**
     * Ce qui est gardé en session : l'identité seule, pas toute l'entité. Le pare-feu recharge le compte depuis la base
     * à chaque requête ; le mot de passe n'est gardé que sous forme d'empreinte crc32c (déconnexion s'il change).
     * Ainsi une session survit aux changements de types de l'entité (dates passées en immuables avec DBAL 4).
     *
     * @return array{id: string, email: string, roles: list<string>, password: string}
     */
    public function __serialize(): array
    {
        return [
            'id' => $this->id->toRfc4122(),
            'email' => $this->email,
            'roles' => $this->roles,
            'password' => hash('crc32c', $this->password),
        ];
    }

    /**
     * Relit aussi les sessions écrites avant {@see __serialize()} (entité entière, propriétés privées préfixées) :
     * seuls l'identifiant, l'e-mail, les rôles et le mot de passe sont repris, le reste est ignoré.
     *
     * @param array<string, mixed> $data
     */
    public function __unserialize(array $data): void
    {
        $lire = static fn (string $cle): mixed => $data[$cle] ?? $data["\0".self::class."\0".$cle] ?? null;

        $id = $lire('id');
        $this->id = $id instanceof Uuid ? $id : Uuid::fromString((string) $id);
        $this->email = (string) $lire('email');
        $roles = $lire('roles');
        $this->roles = \is_array($roles) ? array_values(array_filter($roles, 'is_string')) : [];
        $this->password = (string) $lire('password');
    }

    public function __toString(): string
    {
        return $this->nom ?: $this->email;
    }
}
