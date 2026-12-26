<?php

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Repository\VisiteurRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Validator\Constraints as Assert;

#[ORM\Entity(repositoryClass: VisiteurRepository::class)]
#[ORM\HasLifecycleCallbacks]
// Lecture réservée à l'admin, écriture réservée à l'admin
#[ApiResource(
    operations: [
        new GetCollection(security: "is_granted('ROLE_ADMIN')"),
        new Get(security: "is_granted('ROLE_ADMIN')"),
        new Post(security: "is_granted('ROLE_ADMIN')"),
        new Patch(security: "is_granted('ROLE_ADMIN')"),
        new Delete(security: "is_granted('ROLE_ADMIN')"),
    ],
)]
#[ORM\Table(name: 'visiteur')]
#[ORM\UniqueConstraint(name: 'uniq_visiteur_email', columns: ['email'])]
#[UniqueEntity(fields: ['email'], message: 'Un visiteur utilise déjà cette adresse e-mail.')]
#[ORM\Index(name: 'idx_visiteur_password_son', columns: ['password_son'])]
#[ORM\Index(name: 'idx_visiteur_pseudo_son', columns: ['pseudo_son'])]
class Visiteur
{
    use EntityTrait;

    /** Genres proposés (#669) ; null : non précisé, valeur par défaut. */
    public const GENRES = ['femme', 'homme'];

    public function __construct()
    {
        $this->initializeEntity();
        $this->preferenceMedias = new ArrayCollection();
    }
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $password_son = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $email = null;

    /** Adresse vérifiée (lien envoyé par e-mail, #71). */
    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $emailVerifieAt = null;

    /** Acceptation des conditions d'utilisation à la création du compte (#91). */
    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $conditionsAccepteesAt = null;

    #[ORM\ManyToOne(targetEntity: Contexte::class)]
    #[ORM\JoinColumn(name: 'contexte_creation_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?Contexte $contexteCreation = null;

    #[ORM\ManyToOne(targetEntity: Langue::class)]
    #[ORM\JoinColumn(name: 'langue_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?Langue $langue = null;

    #[ORM\Column(length: 32)]
    private string $type = 'visiteur';

    #[ORM\Column(type: 'boolean', options: ['default' => 0])]
    private bool $has_photo = false;

    /** Genre facultatif (#669), une valeur de GENRES : lu et modifié par le visiteur seul (`ProfilVisiteur`), jamais montré aux autres. */
    #[Assert\Choice(choices: self::GENRES, message: 'Genre inconnu.')]
    #[ORM\Column(length: 10, nullable: true)]
    private ?string $genre = null;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $date_naissance = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $adresse = null;

    #[ORM\Column(length: 10, nullable: true)]
    private ?string $code_postal = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $ville = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $prenom = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $nom = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $pseudo_son = null;

    #[ORM\Column(type: 'boolean', nullable: true)]
    private ?bool $has_newsletter = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_avatar = null;

    /** Réglages de l'avatar dessiné (#404) : JSON versionné, valeurs du catalogue seulement (`App\Service\AvatarReglages`). */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $avatar_reglages = null;

    /**
     * « Me montrer aux autres visiteurs » (#400) : pseudo et avatar visibles des visiteurs connectés dans « En ce moment ».
     * Décochée par défaut ; un compte seulement (un invité ne compte que dans les nombres).
     */
    #[ORM\Column(options: ['default' => false])]
    private bool $montrer_aux_autres = false;

    #[ORM\Column(length: 64, nullable: true)]
    private ?string $num_mobile = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $facebook_id = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $google_id = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $twitter_id = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $flickr_id = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $dailymotion_id = null;

    #[ORM\Column(type: 'boolean', nullable: true)]
    private ?bool $is_anonyme = null;

    #[ORM\ManyToOne(targetEntity: Csp::class)]
    #[ORM\JoinColumn(name: 'csp_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?Csp $csp = null;

    #[ORM\Column(type: 'boolean', options: ['default' => 1])]
    private bool $is_active = true;

    #[ORM\Column(type: 'boolean', options: ['default' => 1])]
    private bool $is_tosync = true;

    #[ORM\ManyToMany(targetEntity: PreferenceMedia::class, inversedBy: 'visiteurs')]
    #[ORM\JoinTable(name: 'preferencemedia_visiteur')]
    #[ORM\JoinColumn(name: 'visiteur_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    #[ORM\InverseJoinColumn(name: 'preference_media_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    private Collection $preferenceMedias;

    public function getPasswordSon(): ?string { return $this->password_son; }
    public function setPasswordSon(?string $p): self { $this->password_son = $p; return $this; }

    public function getEmail(): ?string { return $this->email; }
    /** Adresse enregistrée en minuscules (unicité insensible à la casse). */
    public function setEmail(?string $e): self { $this->email = null === $e ? null : mb_strtolower(trim($e)); return $this; }
    public function getEmailVerifieAt(): ?\DateTimeImmutable { return $this->emailVerifieAt; }
    public function getConditionsAccepteesAt(): ?\DateTimeImmutable { return $this->conditionsAccepteesAt; }
    public function setConditionsAccepteesAt(?\DateTimeImmutable $d): self { $this->conditionsAccepteesAt = $d; return $this; }
    public function setEmailVerifieAt(?\DateTimeImmutable $d): self { $this->emailVerifieAt = $d; return $this; }

    public function getContexteCreation(): ?Contexte { return $this->contexteCreation; }
    public function setContexteCreation(?Contexte $c): self { $this->contexteCreation = $c; return $this; }

    public function getLangue(): ?Langue { return $this->langue; }
    public function setLangue(?Langue $l): self { $this->langue = $l; return $this; }

    public function getType(): string { return $this->type; }
    public function setType(string $t): self { $this->type = $t; return $this; }

    public function hasPhoto(): bool { return $this->has_photo; }
    public function setHasPhoto(bool $b): self { $this->has_photo = $b; return $this; }

    public function getGenre(): ?string { return $this->genre; }
    public function setGenre(?string $g): self { $this->genre = $g; return $this; }

    public function getDateNaissance(): ?\DateTimeInterface { return $this->date_naissance; }
    public function setDateNaissance(?\DateTimeInterface $d): self { $this->date_naissance = null === $d ? null : \DateTimeImmutable::createFromInterface($d); return $this; }

    public function getAdresse(): ?string { return $this->adresse; }
    public function setAdresse(?string $a): self { $this->adresse = $a; return $this; }

    public function getCodePostal(): ?string { return $this->code_postal; }
    public function setCodePostal(?string $c): self { $this->code_postal = $c; return $this; }

    public function getVille(): ?string { return $this->ville; }
    public function setVille(?string $v): self { $this->ville = $v; return $this; }

    public function getPrenom(): ?string { return $this->prenom; }
    public function setPrenom(?string $p): self { $this->prenom = $p; return $this; }

    public function getNom(): ?string { return $this->nom; }
    public function setNom(?string $n): self { $this->nom = $n; return $this; }

    public function getPseudoSon(): ?string { return $this->pseudo_son; }
    public function setPseudoSon(?string $p): self { $this->pseudo_son = $p; return $this; }

    public function getHasNewsletter(): ?bool { return $this->has_newsletter; }
    public function setHasNewsletter(?bool $b): self { $this->has_newsletter = $b; return $this; }

    public function getUrlAvatar(): ?string { return $this->url_avatar; }
    public function setUrlAvatar(?string $u): self { $this->url_avatar = $u; return $this; }

    public function getAvatarReglages(): ?array { return $this->avatar_reglages; }
    public function setAvatarReglages(?array $r): self { $this->avatar_reglages = $r; return $this; }

    public function isMontrerAuxAutres(): bool { return $this->montrer_aux_autres; }
    public function setMontrerAuxAutres(bool $m): self { $this->montrer_aux_autres = $m; return $this; }

    public function getNumMobile(): ?string { return $this->num_mobile; }
    public function setNumMobile(?string $n): self { $this->num_mobile = $n; return $this; }

    public function getFacebookId(): ?string { return $this->facebook_id; }
    public function setFacebookId(?string $f): self { $this->facebook_id = $f; return $this; }

    public function getGoogleId(): ?string { return $this->google_id; }
    public function setGoogleId(?string $g): self { $this->google_id = $g; return $this; }

    public function getTwitterId(): ?string { return $this->twitter_id; }
    public function setTwitterId(?string $t): self { $this->twitter_id = $t; return $this; }

    public function getFlickrId(): ?string { return $this->flickr_id; }
    public function setFlickrId(?string $f): self { $this->flickr_id = $f; return $this; }

    public function getDailymotionId(): ?string { return $this->dailymotion_id; }
    public function setDailymotionId(?string $d): self { $this->dailymotion_id = $d; return $this; }

    public function isAnonyme(): ?bool { return $this->is_anonyme; }
    public function setIsAnonyme(?bool $b): self { $this->is_anonyme = $b; return $this; }

    public function getCsp(): ?Csp { return $this->csp; }
    public function setCsp(?Csp $c): self { $this->csp = $c; return $this; }

    public function isActive(): bool { return $this->is_active; }
    public function setIsActive(bool $b): self { $this->is_active = $b; return $this; }

    public function isTosync(): bool { return $this->is_tosync; }
    public function setIsTosync(bool $b): self { $this->is_tosync = $b; return $this; }

    /**
     * @return Collection<int, PreferenceMedia>
     */
    public function getPreferenceMedias(): Collection
    {
        return $this->preferenceMedias;
    }

    public function addPreferenceMedia(PreferenceMedia $preferenceMedia): self
    {
        if (!$this->preferenceMedias->contains($preferenceMedia)) {
            $this->preferenceMedias->add($preferenceMedia);
        }

        return $this;
    }

    public function removePreferenceMedia(PreferenceMedia $preferenceMedia): self
    {
        $this->preferenceMedias->removeElement($preferenceMedia);
        return $this;
    }
}
