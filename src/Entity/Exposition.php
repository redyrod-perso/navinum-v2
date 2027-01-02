<?php

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Portail\Slugs;
use App\Repository\ExpositionRepository;
use App\Validator\AffichagePossible;
use App\Validator\BientotValide;
use App\Validator\SceneValide;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Serializer\Attribute\Ignore;

#[ORM\Entity(repositoryClass: ExpositionRepository::class)]
#[ORM\HasLifecycleCallbacks]
// Lecture publique (catalogue), écriture réservée à l'admin
#[ApiResource(
    operations: [
        new GetCollection(),
        new Get(),
        new Post(security: "is_granted('ROLE_ADMIN')"),
        new Patch(security: "is_granted('ROLE_ADMIN')"),
        new Delete(security: "is_granted('ROLE_ADMIN')"),
    ],
)]
#[ORM\Table(name: 'exposition')]
#[ORM\UniqueConstraint(name: 'uniq_exposition_libelle', columns: ['libelle'])]
#[UniqueEntity(fields: ['libelle'], message: 'Une exposition porte déjà ce libellé.')]
#[ORM\UniqueConstraint(name: 'uniq_exposition_slug', columns: ['slug'])]
#[UniqueEntity(fields: ['slug'], message: 'Une exposition a déjà cette adresse.')]
#[AffichagePossible]
class Exposition
{
    use EntityTrait;

    /** Parcours au plus par exposition (#598) : au-delà, le portail animé ne peut plus tous les dessiner. */
    public const PARCOURS_MAX = 5;
    /** De même quand elle est montrée sur une carte (#875). */
    public const PARCOURS_MAX_CARTE = 20;

    /** Façons de la montrer dans le portail (#875). */
    public const CHEMIN = 'chemin';
    public const CARTE = 'carte';

    #[Assert\NotBlank(message: 'Le libellé est obligatoire.')]
    #[Assert\Length(max: 255, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 255)]
    private string $libelle;

    /** Adresse lisible dans le portail (#399), unique : calculée à la création, stable ensuite (`App\Portail\Slugs`). */
    #[Assert\Regex(pattern: '/^'.Slugs::FORMAT.'$/', message: 'Minuscules sans accent, chiffres et tirets simples entre les mots (ex. « jardin-des-sculptures »).')]
    #[Assert\Length(max: Slugs::LONGUEUR, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 80)]
    private ?string $slug = null;

    /** Place dans le portail (#598), de la plus petite à la plus grande ; sans ordre : après les autres, par date. */
    #[Assert\Range(min: 0, max: 9999, notInRangeMessage: 'L\'ordre est un nombre entier de {{ min }} à {{ max }}.')]
    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $ordre = null;

    /**
     * Mode de visite (#313), dans les mots du portail : `ReglagesPortail::EN_LIGNE` ou `SUR_PLACE`. Null jusqu'à
     * l'enregistrement si personne ne l'a choisi : il devient alors celui du portail ({@see \App\Portail\ModeDesExpositions}).
     */
    #[Assert\Choice(choices: ReglagesPortail::MODES, message: 'Mode inconnu.')]
    #[ORM\Column(length: 20)]
    private ?string $mode = null;

    /** En préparation (#818) : visible dans l'admin seulement, ni elle ni ses jeux ne sont montrés aux visiteurs. */
    #[ORM\Column(name: 'en_preparation', type: 'boolean', options: ['default' => false])]
    private bool $enPreparation = false;

    /** Dans le portail : un chemin, ou une carte en relief où chaque parcours est un lieu (#874). */
    #[Assert\Choice(choices: [self::CHEMIN, self::CARTE], message: 'Affichage inconnu : « chemin » ou « carte ».')]
    #[ORM\Column(length: 20, options: ['default' => self::CHEMIN])]
    private string $affichage = self::CHEMIN;

    /** Fond de la carte : un dossier de `public/cartes/fonds` ({@see \App\Portail\Cartes}) ; gardé si elle repasse en chemin. */
    #[ORM\Column(name: 'fond_carte', length: 60, nullable: true)]
    private ?string $fondCarte = null;

    /**
     * Prochain lieu de la carte, annoncé au bout du tour sans rien ouvrir (#877) ; gardé si elle repasse en chemin.
     *
     * @var array{nom: string, latitude: float, longitude: float, phrase?: string, repere?: string}|null
     */
    #[BientotValide]
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $bientot = null;

    #[ORM\ManyToOne(targetEntity: Contexte::class)]
    #[ORM\JoinColumn(name: 'contexte_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?Contexte $contexte = null;

    #[ORM\ManyToOne(targetEntity: Organisateur::class)]
    #[ORM\JoinColumn(name: 'organisateur_editeur_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?Organisateur $organisateurEditeur = null;

    #[ORM\ManyToOne(targetEntity: Organisateur::class)]
    #[ORM\JoinColumn(name: 'organisateur_diffuseur_id', referencedColumnName: 'id', nullable: true, onDelete: 'SET NULL')]
    private ?Organisateur $organisateurDiffuseur = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $synopsis = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $description = null;

    /** Petite surprise posée sur le chemin du portail avant l'exposition (#598) : texte simple, jamais sans sa réponse. */
    #[Assert\Length(max: 150, maxMessage: 'La question est trop longue ({{ limit }} caractères au plus).')]
    #[Assert\Expression('value !== null or this.getReponse() === null', message: 'Écrivez la question qui va avec cette réponse, ou videz les deux champs.')]
    #[ORM\Column(length: 150, nullable: true)]
    private ?string $question = null;

    #[Assert\Length(max: 400, maxMessage: 'La réponse est trop longue ({{ limit }} caractères au plus).')]
    #[Assert\Expression('value !== null or this.getQuestion() === null', message: 'Écrivez la réponse à cette question, ou videz les deux champs.')]
    #[ORM\Column(length: 400, nullable: true)]
    private ?string $reponse = null;

    #[ORM\Column(length: 128, nullable: true)]
    private ?string $logo = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $publics = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $langues = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_illustration = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_studio = null;

    /**
     * Scène du portail (#597), format décrit par `App\Portail\Scenes`. Null : scène automatique (l'image, sinon scène neutre).
     *
     * @var array<string, mixed>|null
     */
    #[SceneValide]
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $scene = null;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $start_at = null;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $end_at = null;

    // Exclu de l'API : Parcours n'est pas une ressource et référence ses expositions (référence circulaire)
    #[ORM\ManyToMany(targetEntity: Parcours::class, mappedBy: 'expositions')]
    #[Ignore]
    private Collection $parcours;

    public function __construct()
    {
        $this->initializeEntity();
        $this->parcours = new ArrayCollection();
    }

    public function getLibelle(): string
    {
        return $this->libelle;
    }

    public function setLibelle(string $libelle): self
    {
        $this->libelle = $libelle;
        return $this;
    }

    public function getSlug(): ?string
    {
        return $this->slug;
    }

    /** Vide : recalculé depuis le libellé à l'enregistrement. */
    public function setSlug(?string $slug): self
    {
        $this->slug = null === $slug || '' === trim($slug) ? null : trim($slug);

        return $this;
    }

    public function getOrdre(): ?int
    {
        return $this->ordre;
    }

    public function setOrdre(?int $ordre): self
    {
        $this->ordre = $ordre;

        return $this;
    }

    public function getMode(): ?string
    {
        return $this->mode;
    }

    /** Null : celui du portail, à l'enregistrement. */
    public function setMode(?string $mode): self
    {
        $this->mode = $mode;

        return $this;
    }

    /** Visitée sur les écrans partagés du musée : ses jeux s'ouvrent en mode borne ({@see \App\Service\ModeBorne}). */
    public function estSurPlace(): bool
    {
        return ReglagesPortail::SUR_PLACE === $this->mode;
    }

    public function isEnPreparation(): bool
    {
        return $this->enPreparation;
    }

    public function setEnPreparation(bool $enPreparation): self
    {
        $this->enPreparation = $enPreparation;

        return $this;
    }

    public function getAffichage(): string
    {
        return $this->affichage;
    }

    public function setAffichage(string $affichage): self
    {
        $this->affichage = $affichage;

        return $this;
    }

    public function getFondCarte(): ?string
    {
        return $this->fondCarte;
    }

    public function setFondCarte(?string $fondCarte): self
    {
        $this->fondCarte = '' === $fondCarte ? null : $fondCarte;

        return $this;
    }

    /**
     * Hors de l'API des expositions : le catalogue du portail ne le donne que pour une carte.
     *
     * @return array<string, mixed>|null
     */
    #[Ignore]
    public function getBientot(): ?array
    {
        return $this->bientot;
    }

    /** @param array<string, mixed>|null $bientot champs vides retirés ; tous vides : aucun lieu */
    public function setBientot(?array $bientot): self
    {
        $textes = array_map(static fn (mixed $v): mixed => \is_string($v) ? trim((string) preg_replace('/\s+/u', ' ', $v)) : $v, $bientot ?? []);
        $this->bientot = array_filter($textes, static fn (mixed $v): bool => null !== $v && '' !== $v) ?: null;

        return $this;
    }

    public function estEnCarte(): bool
    {
        return self::CARTE === $this->affichage;
    }

    /** Parcours au plus, selon la façon dont elle est montrée. */
    public function parcoursMax(): int
    {
        return $this->estEnCarte() ? self::PARCOURS_MAX_CARTE : self::PARCOURS_MAX;
    }

    public function getContexte(): ?Contexte
    {
        return $this->contexte;
    }

    public function setContexte(?Contexte $contexte): self
    {
        $this->contexte = $contexte;
        return $this;
    }

    public function getOrganisateurEditeur(): ?Organisateur
    {
        return $this->organisateurEditeur;
    }

    public function setOrganisateurEditeur(?Organisateur $organisateur): self
    {
        $this->organisateurEditeur = $organisateur;
        return $this;
    }

    public function getOrganisateurDiffuseur(): ?Organisateur
    {
        return $this->organisateurDiffuseur;
    }

    public function setOrganisateurDiffuseur(?Organisateur $organisateur): self
    {
        $this->organisateurDiffuseur = $organisateur;
        return $this;
    }

    public function getSynopsis(): ?string
    {
        return $this->synopsis;
    }

    public function setSynopsis(?string $synopsis): self
    {
        $this->synopsis = $synopsis;
        return $this;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): self
    {
        $this->description = $description;
        return $this;
    }

    public function getQuestion(): ?string
    {
        return $this->question;
    }

    public function setQuestion(?string $question): self
    {
        $this->question = self::texteSimple($question);

        return $this;
    }

    public function getReponse(): ?string
    {
        return $this->reponse;
    }

    public function setReponse(?string $reponse): self
    {
        $this->reponse = self::texteSimple($reponse);

        return $this;
    }

    /** Vide : null. Un retour à la ligne compte pour un caractère, comme dans le compteur du navigateur. */
    private static function texteSimple(?string $texte): ?string
    {
        $texte = trim(str_replace(["\r\n", "\r"], "\n", $texte ?? ''));

        return '' === $texte ? null : $texte;
    }

    public function getLogo(): ?string
    {
        return $this->logo;
    }

    public function setLogo(?string $logo): self
    {
        $this->logo = $logo;
        return $this;
    }

    public function getPublics(): ?string
    {
        return $this->publics;
    }

    public function setPublics(?string $publics): self
    {
        $this->publics = $publics;
        return $this;
    }

    public function getLangues(): ?string
    {
        return $this->langues;
    }

    public function setLangues(?string $langues): self
    {
        $this->langues = $langues;
        return $this;
    }

    public function getUrlIllustration(): ?string
    {
        return $this->url_illustration;
    }

    public function setUrlIllustration(?string $url): self
    {
        $this->url_illustration = $url;
        return $this;
    }

    public function getUrlStudio(): ?string
    {
        return $this->url_studio;
    }

    public function setUrlStudio(?string $url): self
    {
        $this->url_studio = $url;
        return $this;
    }

    /** @return array<string, mixed>|null */
    public function getScene(): ?array
    {
        return $this->scene;
    }

    /** @param array<string, mixed>|null $scene null ou vide : scène automatique */
    public function setScene(?array $scene): self
    {
        $this->scene = [] === $scene ? null : $scene;

        return $this;
    }

    public function getStartAt(): ?\DateTimeInterface
    {
        return $this->start_at;
    }

    public function setStartAt(?\DateTimeInterface $date): self
    {
        $this->start_at = null === $date ? null : \DateTimeImmutable::createFromInterface($date);
        return $this;
    }

    public function getEndAt(): ?\DateTimeInterface
    {
        return $this->end_at;
    }

    public function setEndAt(?\DateTimeInterface $date): self
    {
        $this->end_at = null === $date ? null : \DateTimeImmutable::createFromInterface($date);
        return $this;
    }

    /** Terminée : son dernier jour est passé. Elle n'est plus sur le portail. */
    public function estTerminee(\DateTimeInterface $aujourdhui = new \DateTimeImmutable('today')): bool
    {
        return null !== $this->end_at && $this->end_at < $aujourdhui;
    }

    /** Au moins un jeu dans un de ses parcours (#775) : sans jeu, elle n'est pas montrée aux visiteurs. */
    public function aDesJeux(): bool
    {
        return $this->parcours->exists(static fn (int|string $i, Parcours $p): bool => $p->aDesJeux());
    }

    /** Montrée aux visiteurs : ni terminée, ni en préparation, ni sans jeu. Même règle en base : `ExpositionRepository::montree()`. */
    public function estDansLePortail(): bool
    {
        return !$this->estTerminee() && !$this->enPreparation && $this->aDesJeux();
    }

    /**
     * @return Collection<int, Parcours>
     */
    #[Ignore]
    public function getParcours(): Collection
    {
        return $this->parcours;
    }

    public function addParcours(Parcours $parcours): self
    {
        if (!$this->parcours->contains($parcours)) {
            $this->parcours->add($parcours);
            $parcours->addExposition($this);
        }

        return $this;
    }

    public function removeParcours(Parcours $parcours): self
    {
        if ($this->parcours->removeElement($parcours)) {
            $parcours->removeExposition($this);
        }

        return $this;
    }
}
