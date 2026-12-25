<?php

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use App\Repository\RfidRepository;
use App\Service\VisiteurToken;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Serializer\Attribute\Ignore;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Badge du musée (#5), prêté à un visiteur pour sa visite puis remis à zéro ({@see \App\Service\Badges}).
 *
 * Le numéro lu n'est jamais gardé : seulement son empreinte à clé. Un badge est rattaché à un visiteur au plus (invité ou
 * compte), et un visiteur à un badge au plus (contrainte unique) ; un badge désactivé n'est rattaché à personne.
 */
#[ORM\Entity(repositoryClass: RfidRepository::class)]
#[ORM\HasLifecycleCallbacks]
// Lecture et suppression réservées à l'admin. Pas d'écriture : le numéro d'un badge passe par App\Service\Badges.
#[ApiResource(
    operations: [
        new GetCollection(security: "is_granted('ROLE_ADMIN')"),
        new Get(security: "is_granted('ROLE_ADMIN')"),
        new Delete(security: "is_granted('ROLE_ADMIN')"),
    ],
)]
#[ORM\Table(name: 'rfid')]
#[ORM\Index(name: 'idx_rfid_is_resettable', columns: ['is_resettable'])]
#[ORM\UniqueConstraint(name: 'uniq_rfid_empreinte', columns: ['empreinte'])]
#[ORM\UniqueConstraint(name: 'uniq_rfid_visiteur', columns: ['visiteur_id'])]
#[ORM\UniqueConstraint(name: 'uniq_rfid_identifiant', columns: ['identifiant_hash'])]
class Rfid
{
    use EntityTrait;

    public const TYPE_VISITEUR = 'visiteur';
    public const TYPE_ANIMATEUR = 'animateur';
    public const TYPE_ADMIN = 'admin';
    public const TYPES = [self::TYPE_VISITEUR, self::TYPE_ANIMATEUR, self::TYPE_ADMIN];

    public function __construct()
    {
        $this->initializeEntity();
    }

    #[ORM\ManyToOne(targetEntity: RfidGroupe::class, inversedBy: 'badges')]
    #[ORM\JoinColumn(name: 'groupe_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?RfidGroupe $groupe = null;

    #[Assert\NotBlank(message: 'Le type du badge est obligatoire.')]
    #[Assert\Choice(choices: self::TYPES, message: 'Type de badge inconnu.')]
    #[ORM\Column(length: 64, options: ['default' => self::TYPE_VISITEUR])]
    private string $type = self::TYPE_VISITEUR;

    /** Repère pour l'accueil (« Badge 12 ») : le numéro du badge n'est jamais affiché. */
    #[Assert\Length(max: 100, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 100, nullable: true)]
    private ?string $libelle = null;

    /** Empreinte à clé du numéro (HMAC, clé BADGE_CLE) ; null : numéro à saisir de nouveau (ancien badge en double). */
    #[Ignore]
    #[ORM\Column(length: 64, nullable: true)]
    private ?string $empreinte = null;

    /** Joueur qui a le badge en ce moment (invité ou compte). */
    #[Ignore]
    #[ORM\OneToOne(targetEntity: Visiteur::class)]
    #[ORM\JoinColumn(name: 'visiteur_id', referencedColumnName: 'id', nullable: true, unique: true, onDelete: 'SET NULL')]
    private ?Visiteur $visiteur = null;

    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $attribueAt = null;

    /**
     * Empreinte de l'identifiant aléatoire à écrire sur le badge (Web NFC), propre à chaque prêt : celui d'un ancien
     * joueur ne vaut plus rien.
     */
    #[Ignore]
    #[ORM\Column(name: 'identifiant_hash', length: 64, nullable: true)]
    private ?string $identifiantHash = null;

    #[ORM\Column(type: 'boolean', options: ['default' => 1])]
    private bool $isActive = true;

    #[ORM\Column(type: 'boolean', name: 'is_resettable', options: ['default' => 1])]
    private bool $isResettable = true;

    #[ORM\Column(type: 'boolean', options: ['default' => 1])]
    private bool $isTosync = true;

    public function getGroupe(): ?RfidGroupe { return $this->groupe; }
    public function setGroupe(?RfidGroupe $groupe): self { $this->groupe = $groupe; return $this; }

    public function getType(): string { return $this->type; }
    public function setType(?string $type): self { $this->type = (string) $type; return $this; }

    public function getLibelle(): ?string { return $this->libelle; }
    public function setLibelle(?string $libelle): self { $this->libelle = $libelle; return $this; }

    public function getEmpreinte(): ?string { return $this->empreinte; }
    public function setEmpreinte(?string $empreinte): self { $this->empreinte = $empreinte; return $this; }

    public function getVisiteur(): ?Visiteur { return $this->visiteur; }

    /** Date du prêt ; aucune sans joueur (un joueur supprimé est détaché par la base, qui laisse la date). */
    public function getAttribueAt(): ?\DateTimeImmutable
    {
        return null === $this->visiteur ? null : $this->attribueAt;
    }

    public function getIdentifiantHash(): ?string { return $this->identifiantHash; }

    /** Pseudo du joueur qui a le badge, pour les listes de l'admin. */
    #[Ignore]
    public function getJoueur(): ?string
    {
        return null === $this->visiteur ? null : VisiteurToken::pseudo($this->visiteur);
    }

    #[Ignore]
    public function getNomGroupe(): ?string
    {
        return $this->groupe?->getNom();
    }

    public function attribuer(Visiteur $visiteur, string $identifiantHash, \DateTimeImmutable $maintenant): self
    {
        $this->visiteur = $visiteur;
        $this->identifiantHash = $identifiantHash;
        $this->attribueAt = $maintenant;

        return $this;
    }

    /** Remise à zéro : le joueur garde son compte et ses gains, le badge peut servir à quelqu'un d'autre. */
    public function detacher(): self
    {
        $this->visiteur = null;
        $this->identifiantHash = null;
        $this->attribueAt = null;

        return $this;
    }

    /** Remis à zéro avec son groupe et chaque nuit : jamais un badge du personnel, ni un badge marqué à garder. */
    public function isReinitialisable(): bool
    {
        return $this->isResettable && self::TYPE_VISITEUR === $this->type;
    }

    public function isActive(): bool { return $this->isActive; }

    /** Un badge désactivé (perdu, volé) est aussi retiré à son joueur, qui peut en recevoir un autre. */
    public function setIsActive(bool $b): self
    {
        $this->isActive = $b;

        return $b ? $this : $this->detacher();
    }

    public function isResettable(): bool { return $this->isResettable; }
    public function setIsResettable(bool $b): self { $this->isResettable = $b; return $this; }

    public function isTosync(): bool { return $this->isTosync; }
    public function setIsTosync(bool $b): self { $this->isTosync = $b; return $this; }
}
