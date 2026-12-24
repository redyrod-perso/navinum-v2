<?php

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Repository\InteractifRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\DBAL\Types\Types;
use App\Service\ConfigSchema;
use App\Service\TextesConfiguration;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Bridge\Doctrine\Validator\Constraints\UniqueEntity;
use Symfony\Component\Serializer\Attribute\Ignore;
use Symfony\Component\Uid\Uuid;

#[ORM\Entity(repositoryClass: InteractifRepository::class)]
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
#[ORM\Table(name: 'interactif')]
#[ORM\UniqueConstraint(name: 'uniq_interactif_libelle', columns: ['libelle'])]
#[UniqueEntity(fields: ['libelle'], message: 'Un interactif porte déjà ce libellé.')]
class Interactif
{
    use EntityTrait;

    #[Assert\NotBlank(message: 'Le libellé est obligatoire.')]
    #[Assert\Length(max: 255, maxMessage: 'Ce champ est trop long ({{ limit }} caractères au plus).')]
    #[ORM\Column(length: 255)]
    private string $libelle;

    /** @var Collection<int, ParcoursInteractif> */
    #[ORM\OneToMany(targetEntity: ParcoursInteractif::class, mappedBy: 'interactif')]
    #[Ignore]
    private Collection $parcoursInteractifs;

    #[ORM\Column(length: 32, nullable: true)]
    private ?string $source_type = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $synopsis = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $description = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $logo = null;

    #[ORM\Column(length: 128, nullable: true)]
    private ?string $categorie = null;

    #[ORM\Column(length: 32, nullable: true)]
    private ?string $version = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $editeur = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $publics = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $markets = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_market_ios = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_market_android = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_market_windows = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $langues = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $image1 = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $image2 = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $image3 = null;

    #[ORM\Column(type: 'date_immutable', nullable: true)]
    private ?\DateTimeImmutable $date_diff = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $explications_resultats = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $score = null;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $variable = null;

    /**
     * Configuration propre à l'interactif (#97), modifiée dans l'admin : appliquée sur les défauts du schéma, puis
     * complétée par la configuration de chaque placement. Jamais écrasée par un nouvel import du manifeste.
     */
    #[ORM\Column(type: 'json', nullable: true)]
    #[Ignore]
    private ?array $configuration = null;

    /**
     * Règles de gamification (XP, médailles) évaluées à chaque événement de l'interactif.
     * Format : voir App\Gamification\RulesSchema. Éditées dans l'admin (formulaire généré).
     */
    #[ORM\Column(type: 'json', nullable: true)]
    #[Ignore]
    private ?array $gamification = null;

    /**
     * Crédits des œuvres livrées avec l'interactif (#447) : clé `credits` du manifeste, seule source, remplacés à chaque
     * import. Format : App\Portail\Credits.
     *
     * @var list<array<string, string>>|null
     */
    #[ORM\Column(type: 'json', nullable: true)]
    #[Ignore]
    private ?array $credits = null;

    #[ORM\Column(length: 128, nullable: true)]
    private ?string $url_scheme = null;

    /** Adresse de lancement d'un interactif externe (emplacement `externe`). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_fichier_interactif = null;

    /**
     * Où vit l'interactif (#116) : `navinum` = hébergé dans `public/interactifs/<id>/`, `externe` = à l'adresse
     * `url_fichier_interactif`.
     */
    #[ORM\Column(length: 10, options: ['default' => self::EMPLACEMENT_EXTERNE])]
    private string $emplacement = self::EMPLACEMENT_EXTERNE;

    /** Page d'entrée d'un interactif hébergé, relative à son dossier (défaut `index.html`). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $point_entree = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_pierre_de_rosette = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_illustration = null;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $url_interactif_type = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_interactif_choice = null;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $url_visiteur_type = null;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $url_start_at = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_start_at_type = null;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $url_end_at = null;

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $url_end_at_type = null;

    #[ORM\Column(type: 'boolean', options: ['default' => 0])]
    private bool $refresh_deploiement = false;

    #[ORM\Column(type: 'boolean', options: ['default' => 0])]
    private bool $is_visiteur_needed = false;

    #[ORM\Column(type: 'boolean', options: ['default' => 0])]
    private bool $is_logvisite_needed = false;

    #[ORM\Column(type: 'boolean', options: ['default' => 0])]
    private bool $is_logvisite_verbose_needed = false;

    #[ORM\Column(type: 'boolean', options: ['default' => 0])]
    private bool $is_parcours_needed = false;

    #[ORM\Column(type: 'integer', nullable: true)]
    private ?int $ordre = null;

    #[ORM\Column(type: 'boolean', options: ['default' => 1])]
    private bool $is_tosync = true;

    public const EMPLACEMENT_NAVINUM = 'navinum';
    public const EMPLACEMENT_EXTERNE = 'externe';
    /** Dossier public des interactifs hébergés par Navinum. */
    public const DOSSIER_HEBERGES = '/interactifs';

    /**
     * @param Uuid|null $id identifiant imposé (manifeste `id`) : le même dans tous les environnements, il nomme le
     *                      dossier d'un interactif hébergé
     */
    public function __construct(?Uuid $id = null)
    {
        $this->initializeEntity();
        if (null !== $id) {
            $this->id = $id;
        }
        $this->parcoursInteractifs = new ArrayCollection();
    }

    public function getLibelle(): ?string
    {
        return $this->libelle;
    }

    public function setLibelle(string $libelle): static
    {
        $this->libelle = $libelle;

        return $this;
    }

    public function isVisiteurNeeded(): ?bool
    {
        return $this->is_visiteur_needed;
    }

    public function setIsVisiteurNeeded(bool $is_visiteur_needed): static
    {
        $this->is_visiteur_needed = $is_visiteur_needed;

        return $this;
    }

    public function isLogvisiteNeeded(): ?bool
    {
        return $this->is_logvisite_needed;
    }

    public function setIsLogvisiteNeeded(bool $is_logvisite_needed): static
    {
        $this->is_logvisite_needed = $is_logvisite_needed;

        return $this;
    }

    public function isParcoursNeeded(): ?bool
    {
        return $this->is_parcours_needed;
    }

    public function setIsParcoursNeeded(bool $is_parcours_needed): static
    {
        $this->is_parcours_needed = $is_parcours_needed;

        return $this;
    }

    public function isTosync(): ?bool
    {
        return $this->is_tosync;
    }

    public function setIsTosync(bool $is_tosync): static
    {
        $this->is_tosync = $is_tosync;

        return $this;
    }

    /**
     * Placements de cet interactif dans des parcours (avec leur config).
     *
     * @return Collection<int, ParcoursInteractif>
     */
    #[Ignore]
    public function getParcoursInteractifs(): Collection
    {
        return $this->parcoursInteractifs;
    }

    /**
     * Contenu décodé de `variable` : un JSON Schema avec valeurs `default`
     * (ou, à défaut, un JSON de configuration simple). Null si vide ou invalide.
     */
    #[Ignore]
    public function getConfigSchema(): ?array
    {
        if (null === $this->variable || '' === trim($this->variable)) {
            return null;
        }
        $decoded = json_decode($this->variable, true);

        return \is_array($decoded) ? $decoded : null;
    }

    /**
     * Une configuration de cet interactif sans ses champs secrets (`x-navinum.secret`, #98) : ce qui peut partir vers
     * le navigateur.
     */
    public function configurationPublique(array $config): array
    {
        $schema = $this->getConfigSchema();
        if (null === $schema || !ConfigSchema::isSchema($schema)) {
            return $config;
        }
        $publique = ConfigSchema::sansSecrets($schema, $config);

        return \is_array($publique) ? $publique : [];
    }

    /** L'interactif déclare-t-il un schéma de configuration ? */
    #[Ignore]
    public function isConfigurable(): bool
    {
        $schema = $this->getConfigSchema();

        return null !== $schema && ConfigSchema::isSchema($schema);
    }

    /**
     * Configuration par défaut de l'interactif, issue des `default` du schéma.
     * Si `variable` est un JSON simple (pas un schéma), il est renvoyé tel quel.
     */
    #[Ignore]
    public function getDefaultConfig(): array
    {
        $schema = $this->getConfigSchema();
        if (null === $schema) {
            return [];
        }
        if (!ConfigSchema::isSchema($schema)) {
            return $schema;
        }
        $defaults = ConfigSchema::defaults($schema);

        return \is_array($defaults) ? $defaults : [];
    }

    public function getSourceType(): ?string
    {
        return $this->source_type;
    }

    public function setSourceType(?string $source_type): static
    {
        $this->source_type = $source_type;

        return $this;
    }

    public function getSynopsis(): ?string
    {
        return $this->synopsis;
    }

    public function setSynopsis(?string $synopsis): static
    {
        $this->synopsis = $synopsis;

        return $this;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): static
    {
        $this->description = $description;

        return $this;
    }

    public function getLogo(): ?string
    {
        return $this->logo;
    }

    public function setLogo(?string $logo): static
    {
        $this->logo = $logo;

        return $this;
    }

    public function getCategorie(): ?string
    {
        return $this->categorie;
    }

    public function setCategorie(?string $categorie): static
    {
        $this->categorie = $categorie;

        return $this;
    }

    public function getVersion(): ?string
    {
        return $this->version;
    }

    public function setVersion(?string $version): static
    {
        $this->version = $version;

        return $this;
    }

    public function getEditeur(): ?string
    {
        return $this->editeur;
    }

    public function setEditeur(?string $editeur): static
    {
        $this->editeur = $editeur;

        return $this;
    }

    public function getPublics(): ?string
    {
        return $this->publics;
    }

    public function setPublics(?string $publics): static
    {
        $this->publics = $publics;

        return $this;
    }

    public function getMarkets(): ?string
    {
        return $this->markets;
    }

    public function setMarkets(?string $markets): static
    {
        $this->markets = $markets;

        return $this;
    }

    public function getUrlMarketIos(): ?string
    {
        return $this->url_market_ios;
    }

    public function setUrlMarketIos(?string $url_market_ios): static
    {
        $this->url_market_ios = $url_market_ios;

        return $this;
    }

    public function getUrlMarketAndroid(): ?string
    {
        return $this->url_market_android;
    }

    public function setUrlMarketAndroid(?string $url_market_android): static
    {
        $this->url_market_android = $url_market_android;

        return $this;
    }

    public function getUrlMarketWindows(): ?string
    {
        return $this->url_market_windows;
    }

    public function setUrlMarketWindows(?string $url_market_windows): static
    {
        $this->url_market_windows = $url_market_windows;

        return $this;
    }

    public function getLangues(): ?string
    {
        return $this->langues;
    }

    public function setLangues(?string $langues): static
    {
        $this->langues = $langues;

        return $this;
    }

    public function getImage1(): ?string
    {
        return $this->image1;
    }

    public function setImage1(?string $image1): static
    {
        $this->image1 = $image1;

        return $this;
    }

    public function getImage2(): ?string
    {
        return $this->image2;
    }

    public function setImage2(?string $image2): static
    {
        $this->image2 = $image2;

        return $this;
    }

    public function getImage3(): ?string
    {
        return $this->image3;
    }

    public function setImage3(?string $image3): static
    {
        $this->image3 = $image3;

        return $this;
    }

    public function getDateDiff(): ?\DateTimeInterface
    {
        return $this->date_diff;
    }

    public function setDateDiff(?\DateTimeInterface $date_diff): static
    {
        $this->date_diff = null === $date_diff ? null : \DateTimeImmutable::createFromInterface($date_diff);

        return $this;
    }

    public function getExplicationsResultats(): ?string
    {
        return $this->explications_resultats;
    }

    public function setExplicationsResultats(?string $explications_resultats): static
    {
        $this->explications_resultats = $explications_resultats;

        return $this;
    }

    public function getScore(): ?string
    {
        return $this->score;
    }

    public function setScore(?string $score): static
    {
        $this->score = $score;

        return $this;
    }

    public function getVariable(): ?string
    {
        return $this->variable;
    }

    /**
     * Les textes mis en forme (#578) des valeurs par défaut sont nettoyés, ainsi que ceux des configurations déjà
     * enregistrées (un champ peut devenir `navinum-texte` dans une nouvelle version du manifeste).
     */
    public function setVariable(?string $variable): static
    {
        $this->variable = $variable;
        if (null !== ($schema = $this->schemaAvecTextes())) {
            $nettoye = TextesConfiguration::nettoyerDefauts($schema);
            if ($nettoye !== $schema) {
                $this->variable = json_encode($nettoye, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES | \JSON_THROW_ON_ERROR);
            }
            $this->setConfiguration($this->configuration);
            foreach ($this->parcoursInteractifs as $placement) {
                $placement->setConfig($placement->getConfig());
            }
        }

        return $this;
    }

    /** Une configuration de cet interactif, ses textes mis en forme (`navinum-texte`, #578) nettoyés. */
    public function nettoyerTextes(array $config): array
    {
        $schema = $this->schemaAvecTextes();

        return null === $schema ? $config : TextesConfiguration::nettoyer($schema, $config);
    }

    /** Le schéma s'il déclare au moins un texte mis en forme, sinon null. */
    private function schemaAvecTextes(): ?array
    {
        // Cherché dans le schéma décodé : en JSON, « navinum-texte » peut s'écrire avec des échappements (\u002d)
        $schema = $this->getConfigSchema();

        return null !== $schema && ConfigSchema::isSchema($schema) && TextesConfiguration::present($schema) ? $schema : null;
    }

    /** @return list<array<string, string>>|null */
    #[Ignore]
    public function getCredits(): ?array
    {
        return $this->credits;
    }

    /** @param list<array<string, string>>|null $credits */
    public function setCredits(?array $credits): static
    {
        $this->credits = $credits;

        return $this;
    }

    #[Ignore]
    public function getConfiguration(): ?array
    {
        return $this->configuration;
    }

    public function setConfiguration(?array $configuration): static
    {
        $this->configuration = null === $configuration || [] === $configuration ? null : $this->nettoyerTextes($configuration);

        return $this;
    }

    /** Configuration de l'interactif hors parcours : défauts du schéma ⊕ configuration de l'interactif (#97). */
    #[Ignore]
    public function getConfigurationEffective(): array
    {
        return ConfigSchema::merge($this->getDefaultConfig(), $this->configuration ?? []);
    }

    #[Ignore]
    public function getGamification(): ?array
    {
        return $this->gamification;
    }

    public function setGamification(?array $gamification): static
    {
        $this->gamification = $gamification;

        return $this;
    }

    public function getUrlScheme(): ?string
    {
        return $this->url_scheme;
    }

    public function setUrlScheme(?string $url_scheme): static
    {
        $this->url_scheme = $url_scheme;

        return $this;
    }

    public function getUrlFichierInteractif(): ?string
    {
        return $this->url_fichier_interactif;
    }

    public function setUrlFichierInteractif(?string $url_fichier_interactif): static
    {
        $this->url_fichier_interactif = $url_fichier_interactif;

        return $this;
    }

    public function getEmplacement(): string
    {
        return $this->emplacement;
    }

    public function setEmplacement(string $emplacement): static
    {
        if (!\in_array($emplacement, [self::EMPLACEMENT_NAVINUM, self::EMPLACEMENT_EXTERNE], true)) {
            throw new \InvalidArgumentException(\sprintf('Emplacement inconnu : « %s ».', $emplacement));
        }
        $this->emplacement = $emplacement;

        return $this;
    }

    public function isHeberge(): bool
    {
        return self::EMPLACEMENT_NAVINUM === $this->emplacement;
    }

    public function getPointEntree(): ?string
    {
        return $this->point_entree;
    }

    public function setPointEntree(?string $point_entree): static
    {
        $point_entree = null === $point_entree ? null : ltrim(trim($point_entree), '/');
        $this->point_entree = '' === $point_entree ? null : $point_entree;

        return $this;
    }

    /** Un point d'entrée reste dans le dossier de l'interactif : chemin relatif, sans `..` ni adresse. */
    public static function pointEntreeValide(?string $point_entree): bool
    {
        return null === $point_entree || 1 === preg_match('#^[A-Za-z0-9._/-]+(\?[^\s]*)?$#', $point_entree)
            && !str_contains($point_entree, '..') && !str_contains($point_entree, '//');
    }

    /** Dossier public d'un interactif hébergé : `/interactifs/<id>/`. */
    public function getDossier(): string
    {
        return self::DOSSIER_HEBERGES.'/'.$this->getId()->toRfc4122().'/';
    }

    /**
     * Adresse à ouvrir (sans jeton) : la page d'entrée du dossier pour un interactif hébergé, l'adresse saisie pour
     * un interactif externe. Null si l'interactif n'est pas lançable.
     */
    public function getAdresseLancement(): ?string
    {
        if ($this->isHeberge()) {
            return $this->getDossier().($this->point_entree ?? 'index.html');
        }
        $url = trim((string) $this->url_fichier_interactif);

        return '' === $url ? null : $url;
    }

    public function getUrlPierreDeRosette(): ?string
    {
        return $this->url_pierre_de_rosette;
    }

    public function setUrlPierreDeRosette(?string $url_pierre_de_rosette): static
    {
        $this->url_pierre_de_rosette = $url_pierre_de_rosette;

        return $this;
    }

    public function getUrlIllustration(): ?string
    {
        return $this->url_illustration;
    }

    public function setUrlIllustration(?string $url_illustration): static
    {
        $this->url_illustration = $url_illustration;

        return $this;
    }

    public function getUrlInteractifType(): ?int
    {
        return $this->url_interactif_type;
    }

    public function setUrlInteractifType(?int $url_interactif_type): static
    {
        $this->url_interactif_type = $url_interactif_type;

        return $this;
    }

    public function getUrlInteractifChoice(): ?string
    {
        return $this->url_interactif_choice;
    }

    public function setUrlInteractifChoice(?string $url_interactif_choice): static
    {
        $this->url_interactif_choice = $url_interactif_choice;

        return $this;
    }

    public function getUrlVisiteurType(): ?int
    {
        return $this->url_visiteur_type;
    }

    public function setUrlVisiteurType(?int $url_visiteur_type): static
    {
        $this->url_visiteur_type = $url_visiteur_type;

        return $this;
    }

    public function getUrlStartAt(): ?int
    {
        return $this->url_start_at;
    }

    public function setUrlStartAt(?int $url_start_at): static
    {
        $this->url_start_at = $url_start_at;

        return $this;
    }

    public function getUrlStartAtType(): ?string
    {
        return $this->url_start_at_type;
    }

    public function setUrlStartAtType(?string $url_start_at_type): static
    {
        $this->url_start_at_type = $url_start_at_type;

        return $this;
    }

    public function getUrlEndAt(): ?int
    {
        return $this->url_end_at;
    }

    public function setUrlEndAt(?int $url_end_at): static
    {
        $this->url_end_at = $url_end_at;

        return $this;
    }

    public function getUrlEndAtType(): ?string
    {
        return $this->url_end_at_type;
    }

    public function setUrlEndAtType(?string $url_end_at_type): static
    {
        $this->url_end_at_type = $url_end_at_type;

        return $this;
    }

    public function isRefreshDeploiement(): ?bool
    {
        return $this->refresh_deploiement;
    }

    public function setRefreshDeploiement(bool $refresh_deploiement): static
    {
        $this->refresh_deploiement = $refresh_deploiement;

        return $this;
    }

    public function isLogvisiteVerboseNeeded(): ?bool
    {
        return $this->is_logvisite_verbose_needed;
    }

    public function setIsLogvisiteVerboseNeeded(bool $is_logvisite_verbose_needed): static
    {
        $this->is_logvisite_verbose_needed = $is_logvisite_verbose_needed;

        return $this;
    }

    public function getOrdre(): ?int
    {
        return $this->ordre;
    }

    public function setOrdre(?int $ordre): static
    {
        $this->ordre = $ordre;

        return $this;
    }
}
