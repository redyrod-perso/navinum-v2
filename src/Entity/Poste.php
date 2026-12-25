<?php

namespace App\Entity;

use App\Portail\Portail;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Context\ExecutionContextInterface;

/**
 * Poste (#128) : un écran du musée, rattaché à une exposition dont il prend le mode (#313), et ce qu'il ouvre.
 *
 * Il est reconnu par un secret, comme une clé d'intégration ({@see CleIntegration}) : montré une fois, seule son
 * empreinte SHA-256 est gardée ({@see \App\Service\Postes}). Pas de ressource API : un poste ne se lit que dans l'admin.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'poste')]
class Poste
{
    use EntityTrait;

    public const PORTAIL = 'portail';
    public const EXPOSITION = 'exposition';
    public const ETAPE = 'etape';
    public const DESTINATIONS = [
        self::PORTAIL => 'Portail',
        self::EXPOSITION => 'Page de l\'exposition',
        self::ETAPE => 'Une étape de l\'exposition',
    ];

    #[Assert\NotBlank(message: 'Le nom est obligatoire.')]
    #[Assert\Length(max: 120, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 120)]
    private string $nom = '';

    /** Supprimée, elle emporte ses postes : ils redeviennent des écrans ordinaires. */
    #[Assert\NotNull(message: 'Choisissez l\'exposition du poste.')]
    #[ORM\ManyToOne(targetEntity: Exposition::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?Exposition $exposition = null;

    #[Assert\NotNull(message: 'Choisissez ce que le poste ouvre.')]
    #[Assert\Choice(choices: [self::PORTAIL, self::EXPOSITION, self::ETAPE], message: 'Destination inconnue.')]
    #[ORM\Column(length: 20)]
    private ?string $destination = self::EXPOSITION;

    /** Pour la destination `etape` seulement ; null si l'étape a été supprimée depuis ({@see getEtapeOuverte()}). */
    #[ORM\ManyToOne(targetEntity: ParcoursInteractif::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?ParcoursInteractif $etape = null;

    /** Empreinte SHA-256 du secret ; null tant qu'il n'en a pas reçu. */
    #[ORM\Column(length: 64, unique: true, nullable: true)]
    private ?string $secretHash = null;

    /** Empreinte SHA-256 du lien d'enregistrement en cours ; null une fois qu'il a servi. */
    #[ORM\Column(length: 64, unique: true, nullable: true)]
    private ?string $lienHash = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $lienExpireAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dernierContact = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $revokedAt = null;

    /** Badge sans joueur passé sur cet écran (#5) : il attend le pseudo de son futur joueur, jusqu'à l'échéance. */
    #[ORM\ManyToOne(targetEntity: Rfid::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Rfid $badgeEnAttente = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $attenteExpireAt = null;

    /** Secondes sans action avant « Toujours là ? ». */
    #[Assert\NotNull(message: 'Indiquez une durée.')]
    #[Assert\Range(notInRangeMessage: 'Entre {{ min }} et {{ max }} secondes.', min: 20, max: 600)]
    #[ORM\Column(options: ['default' => 45])]
    private ?int $delaiPresence = 45;

    /** Secondes entre « Toujours là ? » et la fermeture de la session. */
    #[Assert\NotNull(message: 'Indiquez une durée.')]
    #[Assert\Range(notInRangeMessage: 'Entre {{ min }} et {{ max }} secondes.', min: 10, max: 60)]
    #[ORM\Column(options: ['default' => 15])]
    private ?int $delaiFermeture = 15;

    #[ORM\Column(options: ['default' => true])]
    private bool $lecteurBadge = true;

    /** Un joueur est en place ; posé par la liste de l'admin ({@see \App\Service\SessionsDePoste::occupes()}), non enregistré. */
    private bool $occupe = false;

    public function __construct()
    {
        $this->initializeEntity();
    }

    #[Assert\Callback]
    public function verifierEtape(ExecutionContextInterface $contexte): void
    {
        if (self::ETAPE !== $this->destination || null === $this->exposition) {
            return;
        }
        if (null === $this->etape) {
            $contexte->buildViolation('Choisissez l\'étape que le poste ouvre.')->atPath('etape')->addViolation();
        } elseif (null === $this->getEtapeOuverte()) {
            $contexte->buildViolation('Cette étape n\'est pas dans l\'exposition choisie.')->atPath('etape')->addViolation();
        }
    }

    /**
     * Étape que le poste ouvre. Null pour une autre destination, et si l'étape a été supprimée ou n'est plus dans
     * l'exposition : le poste ouvre alors la page de l'exposition.
     */
    public function getEtapeOuverte(): ?ParcoursInteractif
    {
        return self::ETAPE === $this->destination && null !== $this->exposition
            && true === $this->etape?->getParcours()->getExpositions()->contains($this->exposition) ? $this->etape : null;
    }

    // --- Textes de l'admin ---------------------------------------------------------

    public function getDestinationTexte(): string
    {
        if (self::ETAPE !== $this->destination) {
            return self::DESTINATIONS[$this->destination] ?? '';
        }
        $etape = $this->getEtapeOuverte();

        return null === $etape ? 'Page de l\'exposition (étape retirée)' : 'Étape : '.Portail::titre($etape);
    }

    /** Dernier contact, en mots : « jamais », « à l'instant », « il y a 5 min »… */
    public function getVuTexte(?\DateTimeImmutable $maintenant = null): string
    {
        if (null === $this->dernierContact) {
            return 'jamais';
        }
        $minutes = intdiv(max(0, ($maintenant ?? new \DateTimeImmutable())->getTimestamp() - $this->dernierContact->getTimestamp()), 60);

        return match (true) {
            $minutes < 1 => 'à l\'instant',
            $minutes < 60 => "il y a $minutes min",
            $minutes < 24 * 60 => 'il y a '.intdiv($minutes, 60).' h',
            $minutes < 48 * 60 => 'il y a 1 jour',
            default => 'il y a '.intdiv($minutes, 24 * 60).' jours',
        };
    }

    public function getEtat(): string
    {
        return $this->isRevoked() ? 'Révoqué' : 'En service';
    }

    /** Jamais le nom du joueur : la liste se lit par-dessus l'épaule. */
    public function getJoueurTexte(): string
    {
        return match (true) {
            $this->isRevoked() => '—',
            $this->occupe => 'Un joueur en place',
            default => 'Libre',
        };
    }

    public function isOccupe(): bool
    {
        return $this->occupe;
    }

    public function setOccupe(bool $occupe): self
    {
        $this->occupe = $occupe;

        return $this;
    }

    // --- Accès -----------------------------------------------------------------------

    public function getNom(): string
    {
        return $this->nom;
    }

    public function setNom(string $nom): self
    {
        $this->nom = trim($nom);

        return $this;
    }

    public function getExposition(): ?Exposition
    {
        return $this->exposition;
    }

    public function setExposition(?Exposition $exposition): self
    {
        $this->exposition = $exposition;

        return $this;
    }

    public function getDestination(): ?string
    {
        return $this->destination;
    }

    public function setDestination(?string $destination): self
    {
        $this->destination = $destination;

        return $this;
    }

    public function getEtape(): ?ParcoursInteractif
    {
        return $this->etape;
    }

    public function setEtape(?ParcoursInteractif $etape): self
    {
        $this->etape = $etape;

        return $this;
    }

    public function getSecretHash(): ?string
    {
        return $this->secretHash;
    }

    public function setSecretHash(string $secretHash): self
    {
        $this->secretHash = $secretHash;

        return $this;
    }

    public function getLienHash(): ?string
    {
        return $this->lienHash;
    }

    public function getLienExpireAt(): ?\DateTimeImmutable
    {
        return $this->lienExpireAt;
    }

    /** Nouveau lien d'enregistrement : il remplace le précédent. */
    public function setLien(string $lienHash, \DateTimeImmutable $expireAt): self
    {
        $this->lienHash = $lienHash;
        $this->lienExpireAt = $expireAt;

        return $this;
    }

    public function getDernierContact(): ?\DateTimeImmutable
    {
        return $this->dernierContact;
    }

    public function setDernierContact(?\DateTimeImmutable $dernierContact): self
    {
        $this->dernierContact = $dernierContact;

        return $this;
    }

    public function getRevokedAt(): ?\DateTimeImmutable
    {
        return $this->revokedAt;
    }

    public function isRevoked(): bool
    {
        return null !== $this->revokedAt;
    }

    public function revoquer(\DateTimeImmutable $now): void
    {
        $this->revokedAt ??= $now;
        $this->lienHash = null;
        $this->lienExpireAt = null;
        $this->oublierAttente();
    }

    /** Badge en attente d'un pseudo ; null aussi une fois l'échéance passée. */
    public function getBadgeEnAttente(\DateTimeImmutable $maintenant): ?Rfid
    {
        return $this->attenteExpireAt > $maintenant ? $this->badgeEnAttente : null;
    }

    public function attendrePseudo(Rfid $badge, \DateTimeImmutable $expireAt): void
    {
        $this->badgeEnAttente = $badge;
        $this->attenteExpireAt = $expireAt;
    }

    public function oublierAttente(): void
    {
        $this->badgeEnAttente = null;
        $this->attenteExpireAt = null;
    }

    public function getDelaiPresence(): ?int
    {
        return $this->delaiPresence;
    }

    public function setDelaiPresence(?int $delaiPresence): self
    {
        $this->delaiPresence = $delaiPresence;

        return $this;
    }

    public function getDelaiFermeture(): ?int
    {
        return $this->delaiFermeture;
    }

    public function setDelaiFermeture(?int $delaiFermeture): self
    {
        $this->delaiFermeture = $delaiFermeture;

        return $this;
    }

    public function hasLecteurBadge(): bool
    {
        return $this->lecteurBadge;
    }

    public function setLecteurBadge(bool $lecteurBadge): self
    {
        $this->lecteurBadge = $lecteurBadge;

        return $this;
    }
}
