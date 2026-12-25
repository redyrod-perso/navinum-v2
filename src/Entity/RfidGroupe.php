<?php

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\DateFilter;
use ApiPlatform\Doctrine\Orm\Filter\PartialSearchFilter;
use ApiPlatform\Doctrine\Orm\Filter\ExactFilter;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use ApiPlatform\Metadata\Put;
use ApiPlatform\Metadata\QueryParameter;
use App\Dto\RfidGroupeOutput;
use App\Repository\RfidGroupeRepository;
use App\State\Provider\RfidGroupeProvider;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Validator\Constraints as Assert;

#[ORM\Entity(repositoryClass: RfidGroupeRepository::class)]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'rfid_groupe')]
#[ORM\UniqueConstraint(name: 'uniq_rfid_groupe_nom', columns: ['nom'])]
#[UniqueEntity(
    fields: ['nom'],
    message: 'Un groupe avec ce nom existe déjà.'
)]
#[ApiResource(
    operations: [
        // Fermé par défaut : les jeux entrent en partie par l'API des parties (code ou nom du groupe), sans ce
        // catalogue. Plus de liste, de lecture ni de création publiques (#476).
        // Filtres de la liste (API Platform 4.4 : `parameters` au lieu de #[ApiFilter]) : ?id=, ?nom= (partiel,
        // sensible à la casse), ?createdAt[after]= / [before]=, idem updatedAt
        new GetCollection(security: "is_granted('ROLE_ADMIN')", parameters: [
            'id' => new QueryParameter(filter: new ExactFilter(), property: 'id'),
            'nom' => new QueryParameter(filter: new PartialSearchFilter(caseSensitive: true), property: 'nom'),
            'createdAt' => new QueryParameter(filter: new DateFilter(), property: 'createdAt'),
            'updatedAt' => new QueryParameter(filter: new DateFilter(), property: 'updatedAt'),
        ]),
        new Get(security: "is_granted('ROLE_ADMIN')"),
        new Post(
            security: "is_granted('ROLE_ADMIN')",
            validationContext: ['groups' => ['Default', 'rfid_groupe:create']],
        ),
        new Put(security: "is_granted('ROLE_ADMIN')"),
        new Delete(security: "is_granted('ROLE_ADMIN')"),
    ],
    normalizationContext: ['groups' => ['rfid_groupe:read']],
    denormalizationContext: ['groups' => ['rfid_groupe:write']],
    paginationEnabled: true,
    paginationItemsPerPage: 30
)]
class RfidGroupe
{
    use EntityTrait;

    public function __construct()
    {
        $this->initializeEntity();
        $this->badges = new ArrayCollection();
    }

    #[ORM\Column(length: 255, nullable: false)]
    #[Assert\NotBlank(message: 'Le nom ne peut pas être vide.', groups: ['Default', 'rfid_groupe:create'])]
    #[Assert\Length(
        max: 255,
        maxMessage: 'Le nom ne peut pas dépasser {{ limit }} caractères.'
    )]
    #[Groups(['rfid_groupe:read', 'rfid_groupe:write'])]
    private ?string $nom = null;

    #[ORM\Column(type: 'boolean', options: ['default' => 1])]
    #[Groups(['rfid_groupe:write'])]
    private bool $isTosync = true;

    /** @var Collection<int, Rfid> Badges du groupe (comptés sans les charger). */
    #[ORM\OneToMany(targetEntity: Rfid::class, mappedBy: 'groupe', fetch: 'EXTRA_LAZY')]
    private Collection $badges;

    public function getNom(): ?string
    {
        return $this->nom;
    }

    public function setNom(?string $nom): self
    {
        $this->nom = $nom;
        return $this;
    }

    public function isTosync(): bool
    {
        return $this->isTosync;
    }

    public function setIsTosync(bool $isTosync): self
    {
        $this->isTosync = $isTosync;
        return $this;
    }

    /** @return Collection<int, Rfid> */
    public function getBadges(): Collection
    {
        return $this->badges;
    }

    public function getNombreBadges(): int
    {
        return $this->badges->count();
    }
}
