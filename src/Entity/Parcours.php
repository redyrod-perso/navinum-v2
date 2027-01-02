<?php

namespace App\Entity;

use App\Portail\Slugs;
use App\Repository\ParcoursRepository;
use App\Validator\ExpositionsNonPleines;
use App\Validator\LieuValide;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;

#[ORM\Entity(repositoryClass: ParcoursRepository::class)]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'parcours')]
#[ORM\UniqueConstraint(name: 'uniq_parcours_libelle', columns: ['libelle'])]
#[UniqueEntity(fields: ['libelle'], message: 'Un parcours porte déjà ce libellé.')]
#[ORM\UniqueConstraint(name: 'uniq_parcours_slug', columns: ['slug'])]
#[UniqueEntity(fields: ['slug'], message: 'Un parcours a déjà cette adresse.')]
#[ExpositionsNonPleines]
#[LieuValide]
class Parcours
{
    use EntityTrait;

    #[Assert\NotBlank(message: 'Le libellé est obligatoire.')]
    #[Assert\Length(max: 255, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 255)]
    private string $libelle;

    /**
     * Adresse lisible dans le portail (#399), unique comme le libellé (un parcours peut être dans plusieurs
     * expositions) : calculée à la création, stable ensuite (`App\Portail\Slugs`).
     */
    #[Assert\Regex(pattern: '/^'.Slugs::FORMAT.'$/', message: 'Minuscules sans accent, chiffres et tirets simples entre les mots (ex. « jardin-des-sculptures »).')]
    #[Assert\Length(max: Slugs::LONGUEUR, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[Assert\NotEqualTo(value: 'parcours', message: '« parcours » est réservé : c\'est l\'adresse de la liste des parcours.')]
    #[ORM\Column(length: 80)]
    private ?string $slug = null;

    /** Image du parcours dans le portail (adresse de la médiathèque, comme le logo d'une exposition) */
    #[Assert\Length(max: 255, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $image = null;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $ordre = null;

    /** Jeux ouverts l'un après l'autre (#818, {@see \App\Portail\OuvertureDesJeux}) ; faux : tous ouverts, « Libre ». */
    #[ORM\Column(type: 'boolean', options: ['default' => false])]
    private bool $successif = false;

    /** Place sur la carte d'une exposition montrée en carte (#875), en degrés : les deux ou aucune. */
    #[ORM\Column(type: 'float', nullable: true)]
    private ?float $latitude = null;

    #[ORM\Column(type: 'float', nullable: true)]
    private ?float $longitude = null;

    /** Phrase courte, sous le nom du lieu. */
    #[Assert\Length(max: 120, maxMessage: 'La phrase est trop longue ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $phrase = null;

    /** Petit monument posé sur la carte : un fichier de `public/cartes/reperes` ({@see \App\Portail\Cartes}) ; null : des maisons. */
    #[ORM\Column(length: 60, nullable: true)]
    private ?string $repere = null;

    #[ORM\ManyToMany(targetEntity: Exposition::class, inversedBy: 'parcours')]
    #[ORM\JoinTable(name: 'exposition_parcours')]
    #[ORM\JoinColumn(name: 'parcours_id', referencedColumnName: 'id')]
    #[ORM\InverseJoinColumn(name: 'exposition_id', referencedColumnName: 'id')]
    private Collection $expositions;

    /** @var Collection<int, ParcoursInteractif> */
    #[ORM\OneToMany(targetEntity: ParcoursInteractif::class, mappedBy: 'parcours', cascade: ['persist', 'remove'], orphanRemoval: true)]
    #[ORM\OrderBy(['ordre' => \SortDirection::Ascending])]
    private Collection $parcoursInteractifs;

    public function __construct()
    {
        $this->initializeEntity();
        $this->expositions = new ArrayCollection();
        $this->parcoursInteractifs = new ArrayCollection();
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

    public function getImage(): ?string
    {
        return $this->image;
    }

    public function setImage(?string $image): self
    {
        $this->image = null === $image || '' === trim($image) ? null : trim($image);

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

    public function isSuccessif(): bool
    {
        return $this->successif;
    }

    public function setSuccessif(bool $successif): self
    {
        $this->successif = $successif;

        return $this;
    }

    public function getLatitude(): ?float
    {
        return $this->latitude;
    }

    public function setLatitude(?float $latitude): self
    {
        $this->latitude = $latitude;

        return $this;
    }

    public function getLongitude(): ?float
    {
        return $this->longitude;
    }

    public function setLongitude(?float $longitude): self
    {
        $this->longitude = $longitude;

        return $this;
    }

    public function getPhrase(): ?string
    {
        return $this->phrase;
    }

    public function setPhrase(?string $phrase): self
    {
        $phrase = trim(preg_replace('/\s+/u', ' ', $phrase ?? '') ?? '');
        $this->phrase = '' === $phrase ? null : $phrase;

        return $this;
    }

    public function getRepere(): ?string
    {
        return $this->repere;
    }

    public function setRepere(?string $repere): self
    {
        $this->repere = '' === $repere ? null : $repere;

        return $this;
    }

    /**
     * @return Collection<int, Exposition>
     */
    public function getExpositions(): Collection
    {
        return $this->expositions;
    }

    /**
     * Expositions dans l'ordre du portail (ordre, #598, puis date de début, puis libellé) : la première donne l'adresse
     * des QR codes des étapes (#399), sauf choix d'une autre sur la planche.
     *
     * @return list<Exposition>
     */
    public function getExpositionsTriees(): array
    {
        $expositions = $this->expositions->toArray();
        usort($expositions, static fn (Exposition $a, Exposition $b) => [$a->getOrdre() ?? \PHP_INT_MAX, null === $a->getStartAt(), $a->getStartAt(), $a->getLibelle()] <=> [$b->getOrdre() ?? \PHP_INT_MAX, null === $b->getStartAt(), $b->getStartAt(), $b->getLibelle()]);

        return $expositions;
    }

    /**
     * Exposition où se joue ce parcours, qui peut être dans plusieurs (#611) : celle demandée si elle le contient et n'est
     * pas terminée ; sinon la première qui n'est pas terminée, dans l'ordre du portail ; à défaut, la première. Null s'il
     * n'est dans aucune. Une exposition en préparation (#818) seulement s'il n'est que dans celles-là : l'admin l'essaie.
     */
    public function expositionPour(?Exposition $demandee = null): ?Exposition
    {
        $toutes = $this->getExpositionsTriees();
        $toutes = array_values(array_filter($toutes, static fn (Exposition $e) => !$e->isEnPreparation())) ?: $toutes;
        $ouvertes = array_values(array_filter($toutes, static fn (Exposition $e) => !$e->estTerminee()));

        return \in_array($demandee, $ouvertes, true) ? $demandee : $ouvertes[0] ?? $toutes[0] ?? null;
    }

    /** Seulement dans des expositions en préparation (#818) : ses jeux ne s'ouvrent pas aux visiteurs. */
    public function estEnPreparation(): bool
    {
        return !$this->expositions->isEmpty() && $this->expositions->forAll(static fn (int|string $i, Exposition $e): bool => $e->isEnPreparation());
    }

    public function addExposition(Exposition $exposition): self
    {
        if (!$this->expositions->contains($exposition)) {
            $this->expositions->add($exposition);
        }

        return $this;
    }

    public function removeExposition(Exposition $exposition): self
    {
        $this->expositions->removeElement($exposition);

        return $this;
    }

    /** Sans jeu, il n'est pas proposé aux visiteurs (#775). */
    public function aDesJeux(): bool
    {
        return !$this->parcoursInteractifs->isEmpty();
    }

    /**
     * Interactifs du parcours, triés par ordre, avec leur configuration.
     *
     * @return Collection<int, ParcoursInteractif>
     */
    public function getParcoursInteractifs(): Collection
    {
        return $this->parcoursInteractifs;
    }

    /**
     * Étapes dans l'ordre du portail.
     *
     * @return list<ParcoursInteractif>
     */
    public function getEtapesTriees(): array
    {
        $etapes = $this->parcoursInteractifs->toArray();
        usort($etapes, static fn (ParcoursInteractif $a, ParcoursInteractif $b): int => [$a->getOrdre(), $a->getId()->toRfc4122()] <=> [$b->getOrdre(), $b->getId()->toRfc4122()]);

        return $etapes;
    }

    /** Ajoute un interactif en fin de parcours et renvoie le placement créé. */
    public function addInteractif(Interactif $interactif, ?array $config = null): ParcoursInteractif
    {
        $max = -1;
        foreach ($this->parcoursInteractifs as $pi) {
            $max = max($max, $pi->getOrdre());
        }
        $placement = (new ParcoursInteractif($this, $interactif))
            ->setOrdre($max + 1)
            ->setConfig($config);
        $this->parcoursInteractifs->add($placement);

        return $placement;
    }

    public function removeParcoursInteractif(ParcoursInteractif $placement): self
    {
        $this->parcoursInteractifs->removeElement($placement);

        return $this;
    }

    /** @return list<Interactif> */
    public function getInteractifs(): array
    {
        return array_values(array_map(
            static fn (ParcoursInteractif $pi) => $pi->getInteractif(),
            $this->parcoursInteractifs->toArray(),
        ));
    }
}
