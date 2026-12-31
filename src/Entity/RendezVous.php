<?php

namespace App\Entity;

use App\Partie\AttenteRendezVous;
use App\Portail\Portail;
use App\Repository\RendezVousRepository;
use App\Schedule;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Context\ExecutionContextInterface;

/**
 * Rendez-vous programmé (#501) : à l'heure dite, une partie ouverte d'une étape attend les visiteurs. Réglé dans l'admin ;
 * la tâche planifiée ({@see \App\Partie\RendezVousProgrammes}) ouvre la partie `ouverture` minutes avant l'heure.
 *
 * Jours et heures sont ceux de Paris ({@see Schedule::FUSEAU}). Un rendez-vous n'a lieu que les jours où une exposition
 * qui contient l'étape est en cours : c'est le sens de « chaque jour d'ouverture » (Navinum ne connaît pas les jours de
 * fermeture du musée : pour les éviter, choisir « certains jours »).
 */
#[ORM\Entity(repositoryClass: RendezVousRepository::class)]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'rendez_vous')]
#[ORM\Index(name: 'idx_rendez_vous_etape', columns: ['etape_id'])]
class RendezVous
{
    use EntityTrait;

    public const UNE_FOIS = 'une_fois';
    public const CHAQUE_JOUR = 'chaque_jour';
    public const CERTAINS_JOURS = 'certains_jours';

    /** Jours de la semaine, numérotés comme `date('N')`. */
    public const JOURS = [1 => 'lundi', 2 => 'mardi', 3 => 'mercredi', 4 => 'jeudi', 5 => 'vendredi', 6 => 'samedi', 7 => 'dimanche'];

    /** Ouverture de la partie avant l'heure, au plus (minutes). */
    public const OUVERTURE_MAX = 60;

    /** Prochaine date cherchée au plus loin (jours). */
    private const HORIZON = 366;

    #[Assert\NotBlank(message: 'Le titre est obligatoire.')]
    #[Assert\Length(max: 100, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 100)]
    private string $titre = '';

    #[Assert\NotNull(message: 'Choisissez le jeu du rendez-vous.')]
    #[ORM\ManyToOne(targetEntity: ParcoursInteractif::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ?ParcoursInteractif $etape = null;

    /** Heure du rendez-vous, à Paris (seules l'heure et les minutes comptent). */
    #[Assert\NotNull(message: 'L\'heure est obligatoire.')]
    #[ORM\Column(type: Types::TIME_IMMUTABLE)]
    private ?\DateTimeImmutable $heure = null;

    #[Assert\Choice(choices: [self::UNE_FOIS, self::CHAQUE_JOUR, self::CERTAINS_JOURS], message: 'Répétition inconnue.')]
    #[ORM\Column(length: 20)]
    private string $repetition = self::CHAQUE_JOUR;

    /** Jour du rendez-vous, pour « une fois ». */
    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $jour = null;

    /** @var list<int> jours de la semaine (1 = lundi), pour « certains jours » */
    #[Assert\Choice(choices: [1, 2, 3, 4, 5, 6, 7], multiple: true, multipleMessage: 'Jour inconnu.')]
    #[ORM\Column(type: Types::JSON)]
    private array $jours = [];

    /** Minutes avant l'heure où la partie s'ouvre. */
    #[Assert\NotNull(message: 'Ce nombre est obligatoire.')]
    #[Assert\Range(min: 0, max: self::OUVERTURE_MAX, notInRangeMessage: 'Entre {{ min }} et {{ max }} minutes.')]
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 10])]
    private ?int $ouverture = 10;

    /** Places de la partie ; null : le maximum du jeu dans cette étape. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $places = null;

    /** Le portail montre-t-il un compte à rebours avant l'heure ? */
    #[ORM\Column(name: 'compte_a_rebours', type: Types::BOOLEAN, options: ['default' => true])]
    private bool $compteARebours = true;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => true])]
    private bool $actif = true;

    /**
     * Dernier rendez-vous dont la partie a été ouverte : une seule partie par date. Écrit par la tâche planifiée
     * seulement ({@see RendezVousRepository::reserver()}).
     */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $derniereOuverture = null;

    public function __construct()
    {
        $this->initializeEntity();
    }

    // --- Dates ---------------------------------------------------------------

    /**
     * Rendez-vous dont la partie doit être ouverte à l'instant `$maintenant` : de `ouverture` minutes avant l'heure à la
     * fin de l'attente ({@see AttenteRendezVous::DELAI}). La veille et le lendemain comptent aussi (autour de minuit).
     */
    public function aOuvrir(\DateTimeImmutable $maintenant): ?\DateTimeImmutable
    {
        foreach (['-1 day', 'today', '+1 day'] as $decalage) {
            $heure = $this->leJour(self::aParis($maintenant)->modify($decalage));
            if (null !== $heure && $maintenant->getTimestamp() >= $heure->getTimestamp() - 60 * (int) $this->ouverture
                && $maintenant->getTimestamp() < $heure->getTimestamp() + AttenteRendezVous::DELAI) {
                return $heure;
            }
        }

        return null;
    }

    /** Prochain rendez-vous à partir de `$maintenant`, ou null (passé, inactif, aucune exposition). */
    public function prochain(?\DateTimeImmutable $maintenant = null): ?\DateTimeImmutable
    {
        $maintenant ??= new \DateTimeImmutable();
        if (!$this->actif || null === $this->etape || $this->etape->getParcours()->getExpositions()->isEmpty() || $this->etape->getParcours()->estEnPreparation()) {
            return null;
        }
        if (self::UNE_FOIS === $this->repetition) {
            $heure = null === $this->jour ? null : $this->leJour($this->jour);

            return null !== $heure && $heure >= $maintenant ? $heure : null;
        }
        $jour = self::aParis($maintenant);
        for ($n = 0; $n <= self::HORIZON; ++$n) {
            $heure = $this->leJour($jour->modify("+$n days"));
            if (null !== $heure && $heure >= $maintenant) {
                return $heure;
            }
        }

        return null;
    }

    /** Y a-t-il toujours un rendez-vous à cet instant précis (il a pu être modifié depuis) ? */
    public function aLieu(int $instant): bool
    {
        return $this->actif && $this->leJour(self::aParis(new \DateTimeImmutable('@'.$instant)))?->getTimestamp() === $instant;
    }

    /**
     * Exposition en cours ce jour-là qui contient l'étape, la première dans l'ordre du portail, ou null. En préparation (#818), elle
     * ne compte pas : rien n'est annoncé ni ouvert, mais le rendez-vous se prépare (`$avecPreparation`, pour la saisie).
     */
    public function expositionLe(\DateTimeInterface $jour, bool $avecPreparation = false): ?Exposition
    {
        $jour = $jour->format('Y-m-d');
        foreach ($this->etape?->getParcours()->getExpositionsTriees() ?? [] as $exposition) {
            if (($avecPreparation || !$exposition->isEnPreparation()) && (null === $exposition->getStartAt() || $exposition->getStartAt()->format('Y-m-d') <= $jour)
                && (null === $exposition->getEndAt() || $exposition->getEndAt()->format('Y-m-d') >= $jour)) {
                return $exposition;
            }
        }

        return null;
    }

    /** Heure du rendez-vous ce jour-là (la date de `$jour`, telle qu'elle est écrite), ou null s'il n'a pas lieu. */
    private function leJour(\DateTimeImmutable $jour): ?\DateTimeImmutable
    {
        $prevu = match ($this->repetition) {
            self::UNE_FOIS => $this->jour?->format('Y-m-d') === $jour->format('Y-m-d'),
            self::CERTAINS_JOURS => \in_array((int) $jour->format('N'), $this->jours, true),
            default => true,
        };

        return $prevu && null !== $this->heure && null !== $this->expositionLe($jour)
            ? new \DateTimeImmutable($jour->format('Y-m-d').' '.$this->heure->format('H:i'), new \DateTimeZone(Schedule::FUSEAU))
            : null;
    }

    private static function aParis(\DateTimeImmutable $instant): \DateTimeImmutable
    {
        return $instant->setTimezone(new \DateTimeZone(Schedule::FUSEAU));
    }

    // --- Règles de saisie ------------------------------------------------------

    #[Assert\Callback]
    public function verifier(ExecutionContextInterface $contexte): void
    {
        $refuser = static fn (string $champ, string $message) => $contexte->buildViolation($message)->atPath($champ)->addViolation();
        if (self::UNE_FOIS === $this->repetition) {
            if (null === $this->jour) {
                $refuser('jour', 'Choisissez le jour du rendez-vous.');
            } elseif (null !== $this->etape && null === $this->expositionLe($this->jour, true)) {
                $refuser('jour', 'Aucune exposition avec ce jeu n\'est en cours ce jour-là.');
            }
        }
        if (self::CERTAINS_JOURS === $this->repetition && [] === $this->jours) {
            $refuser('jours', 'Choisissez au moins un jour.');
        }
        if (null === $this->etape) {
            return;
        }
        $max = self::maximum($this->etape);
        if ($max < 2) {
            $refuser('etape', 'Ce jeu ne se joue pas à plusieurs.');
        } elseif (null !== $this->places && ($this->places < 2 || $this->places > $max)) {
            $refuser('places', "Entre 2 et $max places pour ce jeu.");
        }
    }

    /** Joueurs d'une partie de cette étape, au plus (1 : le jeu ne dit pas qu'il se joue à plusieurs). */
    public static function maximum(ParcoursInteractif $etape): int
    {
        return Portail::joueurs($etape)['max'] ?? 1;
    }

    // --- Textes de la liste de l'admin -------------------------------------------

    /** « Le 24/12/2026 à 15:00 », « Chaque jour d'ouverture à 15:00 », « Mercredi, samedi à 15:00 ». */
    public function getQuand(): string
    {
        $jours = match ($this->repetition) {
            self::UNE_FOIS => 'Le '.($this->jour?->format('d/m/Y') ?? '?'),
            self::CERTAINS_JOURS => mb_ucfirst(implode(', ', array_map(static fn (int $j): string => self::JOURS[$j] ?? '?', $this->jours))),
            default => 'Chaque jour d\'ouverture',
        };

        return $jours.' à '.($this->heure?->format('H:i') ?? '?');
    }

    /** Date et heure du prochain rendez-vous (Paris), ou null. */
    public function getProchainTexte(): ?string
    {
        return $this->prochain()?->format('d/m/Y H:i');
    }

    /** Titre de l'étape et son parcours. */
    public function getJeu(): ?string
    {
        return null === $this->etape ? null : Portail::titre($this->etape).' ('.$this->etape->getParcours()->getLibelle().')';
    }

    // --- Accès -------------------------------------------------------------------

    public function getTitre(): string { return $this->titre; }
    public function setTitre(string $titre): self { $this->titre = trim($titre); return $this; }

    public function getEtape(): ?ParcoursInteractif { return $this->etape; }
    public function setEtape(?ParcoursInteractif $etape): self { $this->etape = $etape; return $this; }

    public function getHeure(): ?\DateTimeImmutable { return $this->heure; }
    public function setHeure(?\DateTimeImmutable $heure): self { $this->heure = $heure; return $this; }

    public function getRepetition(): string { return $this->repetition; }
    public function setRepetition(string $repetition): self { $this->repetition = $repetition; return $this; }

    public function getJour(): ?\DateTimeImmutable { return $this->jour; }
    public function setJour(?\DateTimeImmutable $jour): self { $this->jour = $jour; return $this; }

    /** @return list<int> */
    public function getJours(): array { return $this->jours; }

    /** @param array<int> $jours */
    public function setJours(array $jours): self
    {
        $jours = array_values(array_unique($jours));
        sort($jours);
        $this->jours = $jours;

        return $this;
    }

    public function getOuverture(): ?int { return $this->ouverture; }
    public function setOuverture(?int $ouverture): self { $this->ouverture = $ouverture; return $this; }

    public function getPlaces(): ?int { return $this->places; }
    public function setPlaces(?int $places): self { $this->places = $places; return $this; }

    public function isCompteARebours(): bool { return $this->compteARebours; }
    public function setCompteARebours(bool $compteARebours): self { $this->compteARebours = $compteARebours; return $this; }

    public function isActif(): bool { return $this->actif; }
    public function setActif(bool $actif): self { $this->actif = $actif; return $this; }

    public function getDerniereOuverture(): ?\DateTimeImmutable { return $this->derniereOuverture; }
}
