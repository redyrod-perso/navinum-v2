<?php

namespace App\Entity;

use App\Portail\Fiches;
use App\Portail\Slugs;
use App\Repository\ParcoursInteractifRepository;
use App\Service\ConfigSchema;
use App\Service\ModeBorne;
use App\Validator\SceneValide;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Validator\Constraints as Assert;

/**
 * Un interactif placé dans un parcours, avec sa position et SA configuration.
 *
 * Le même interactif peut figurer dans plusieurs parcours (musées) avec des réglages différents :
 * la config effective = valeurs par défaut du schéma de l'interactif, surchargées par `config`.
 */
#[ORM\Entity(repositoryClass: ParcoursInteractifRepository::class)]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'parcours_interactif')]
#[ORM\Index(name: 'idx_parcours_interactif_parcours', columns: ['parcours_id'])]
#[ORM\UniqueConstraint(name: 'uniq_parcours_interactif_slug', columns: ['parcours_id', 'slug'])]
#[UniqueEntity(fields: ['parcours', 'slug'], message: 'Une autre étape de ce parcours a déjà cette adresse.', errorPath: 'slug')]
class ParcoursInteractif
{
    use EntityTrait;

    public const MINUTES_MAX = 240;

    #[ORM\ManyToOne(targetEntity: Parcours::class, inversedBy: 'parcoursInteractifs')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Parcours $parcours;

    #[ORM\ManyToOne(targetEntity: Interactif::class, inversedBy: 'parcoursInteractifs')]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Interactif $interactif;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $ordre = 0;

    /**
     * Titre de l'étape vu par le visiteur (#464) : un champ de l'étape, pas un réglage du jeu. Vide : nom de l'élément
     * unique, sinon libellé de l'interactif (`App\Portail\Portail::titre`).
     */
    #[Assert\Length(max: 255, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $titre = null;

    /** Image de l'étape dans le portail (#650), adresse de la médiathèque. Null : celle de l'interactif. */
    #[Assert\Length(max: 255, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $image = null;

    /** Durée moyenne d'une partie, en minutes (#819) : montrée au visiteur, comptée dans la durée du parcours. Null : pas indiquée. */
    #[Assert\Range(min: 1, max: self::MINUTES_MAX, notInRangeMessage: 'Indique une durée de {{ min }} à {{ max }} minutes.')]
    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $minutes = null;

    /** Valeurs saisies pour ce parcours (surcharge des valeurs par défaut). */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $config = null;

    /**
     * Scène du portail (#597), format décrit par `App\Portail\Scenes`. Null : l'image de l'étape, sinon la scène de
     * l'interactif, sinon son image.
     *
     * @var array<string, mixed>|null
     */
    #[SceneValide]
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $scene = null;

    /**
     * Fiche du portail réglée par le musée (#705), champ par champ, format décrit par `App\Portail\Fiches`. Un champ absent
     * suit la fiche livrée par le jeu ; null : elle entière.
     *
     * @var array<string, mixed>|null
     */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $fiche = null;

    /**
     * Adresse lisible dans le portail (#399), unique dans son parcours : calculée depuis le titre de
     * l'étape à la création, stable ensuite (`App\Portail\Slugs`).
     */
    #[Assert\Regex(pattern: '/^'.Slugs::FORMAT.'$/', message: 'Minuscules sans accent, chiffres et tirets simples entre les mots (ex. « jardin-des-sculptures »).')]
    #[Assert\Length(max: Slugs::LONGUEUR, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 80)]
    private ?string $slug = null;

    public function __construct(Parcours $parcours, Interactif $interactif)
    {
        $this->initializeEntity();
        $this->parcours = $parcours;
        $this->interactif = $interactif;
    }

    public function getParcours(): Parcours
    {
        return $this->parcours;
    }

    /**
     * Déplace l'étape, qui garde son identifiant et ses réglages (#773). Adresse déjà prise à l'arrivée : `-2`, `-3`… ;
     * l'ancienne reste valable (`App\Portail\AnciennesAdresses`).
     */
    public function deplacerVers(Parcours $parcours): self
    {
        if ($parcours === $this->parcours) {
            return $this;
        }
        $pris = [];
        foreach ($parcours->getParcoursInteractifs() as $autre) {
            $pris[] = (string) $autre->getSlug();
        }
        if (null !== $this->slug) {
            $this->slug = Slugs::unique($this->slug, $pris);
        }
        $this->parcours->removeParcoursInteractif($this);
        $this->parcours = $parcours;
        // Après le retrait : l'ajout annule la suppression prévue par `orphanRemoval`
        $parcours->getParcoursInteractifs()->add($this);

        return $this;
    }

    public function getInteractif(): Interactif
    {
        return $this->interactif;
    }

    public function getOrdre(): int
    {
        return $this->ordre;
    }

    public function setOrdre(int $ordre): self
    {
        $this->ordre = $ordre;

        return $this;
    }

    public function getTitre(): ?string
    {
        return $this->titre;
    }

    public function setTitre(?string $titre): self
    {
        $this->titre = null === $titre || '' === trim($titre) ? null : trim($titre);

        return $this;
    }

    public function getImage(): ?string
    {
        return $this->image;
    }

    public function setImage(?string $image): self
    {
        $this->image = null === $image || '' === trim($image) ? null : trim($image);

        return $this;
    }

    /** Image montrée au visiteur : celle de l'étape, sinon celle de l'interactif. */
    public function getImageMontree(): ?string
    {
        return $this->image ?? $this->interactif->getLogo();
    }

    public function getMinutes(): ?int
    {
        return $this->minutes;
    }

    public function setMinutes(?int $minutes): self
    {
        $this->minutes = $minutes;

        return $this;
    }

    public function getConfig(): ?array
    {
        return $this->config;
    }

    public function setConfig(?array $config): self
    {
        $this->config = null === $config ? null : $this->interactif->nettoyerTextes($config);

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

    /** @return array<string, mixed>|null */
    public function getFiche(): ?array
    {
        return $this->fiche;
    }

    /** @param array<string, mixed>|null $fiche contrôlée par `Fiches::erreurs()` ; ses champs vides sont retirés */
    public function setFiche(?array $fiche): self
    {
        $this->fiche = Fiches::nettoyer($fiche);

        return $this;
    }

    public function getSlug(): ?string
    {
        return $this->slug;
    }

    /** Vide : recalculé depuis le titre de l'étape à l'enregistrement. */
    public function setSlug(?string $slug): self
    {
        $this->slug = null === $slug || '' === trim($slug) ? null : trim($slug);

        return $this;
    }

    /** Configuration injectée dans l'interactif au lancement ; le mode borne vient de l'exposition, jamais de l'étape (#313). */
    public function getEffectiveConfig(): array
    {
        return ConfigSchema::merge($this->interactif->getConfigurationEffective(), ModeBorne::sans($this->config ?? []));
    }
}
