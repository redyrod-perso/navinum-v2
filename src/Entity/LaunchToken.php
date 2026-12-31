<?php

namespace App\Entity;

use App\Repository\LaunchTokenRepository;
use App\Service\ModeBorne;
use Doctrine\ORM\Mapping as ORM;

/**
 * Jeton de lancement d'un interactif.
 *
 * Navinum ouvre `<url de l'interactif>?nv=<token>` ; l'interactif appelle
 * `GET /api/launch/{token}` pour récupérer sa config (et le visiteur s'il est identifié),
 * puis `POST /api/launch/{token}/events` pour remonter ses événements (score…).
 * Les événements sont consignés dans un LogVisite, point d'entrée de la gamification.
 */
#[ORM\Entity(repositoryClass: LaunchTokenRepository::class)]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'launch_token')]
class LaunchToken
{
    use EntityTrait;

    public const DEFAULT_TTL = '+12 hours';

    #[ORM\Column(length: 64, unique: true)]
    private string $token;

    #[ORM\ManyToOne(targetEntity: Interactif::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Interactif $interactif;

    /** Null quand l'interactif est lancé hors parcours (aperçu admin avec la config par défaut). */
    #[ORM\ManyToOne(targetEntity: ParcoursInteractif::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?ParcoursInteractif $parcoursInteractif = null;

    #[ORM\ManyToOne(targetEntity: Exposition::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Exposition $exposition = null;

    /** Null tant que le visiteur est anonyme. */
    #[ORM\ManyToOne(targetEntity: Visiteur::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Visiteur $visiteur = null;

    #[ORM\ManyToOne(targetEntity: LogVisite::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?LogVisite $logVisite = null;

    #[ORM\Column(type: 'datetime_immutable')]
    private \DateTimeImmutable $expiresAt;

    /**
     * Remise du joueur à l'interactif (#118) possible jusqu'à cette date, une seule fois : l'interactif, servi sur le
     * sous-domaine des interactifs, ne voit pas le joueur conservé par le navigateur sur le site principal.
     */
    #[ORM\Column(type: 'datetime_immutable', nullable: true)]
    private ?\DateTimeImmutable $remiseJoueurAvant = null;

    /** Ouvert par « Aperçu » dans l'admin (#619), jamais par un visiteur : la librairie y propose ses outils d'essai. */
    #[ORM\Column(options: ['default' => false])]
    private bool $apercu = false;

    /**
     * Essai de réglages pas encore enregistrés (#824), ouvert depuis l'admin : cette configuration remplace celle de l'étape, pour ce
     * lancement seulement. Rien n'y est compté, gagné ni noté au journal. Null : lancement ordinaire.
     *
     * @var array<string, mixed>|null
     */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $reglagesEssayes = null;

    /** Écran du musée d'où le jeu a été ouvert (#128), reconnu par le serveur ; null ailleurs. */
    #[ORM\ManyToOne(targetEntity: Poste::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Poste $poste = null;

    /** Reste vrai quand le poste est supprimé : le jeu continue, sans devenir celui d'un appareil ordinaire (#5). */
    #[ORM\Column(options: ['default' => false])]
    private bool $ouvertSurPoste = false;

    public function __construct(Interactif $interactif, ?ParcoursInteractif $parcoursInteractif = null, string $ttl = self::DEFAULT_TTL)
    {
        $this->initializeEntity();
        $this->token = bin2hex(random_bytes(24));
        $this->interactif = $interactif;
        $this->parcoursInteractif = $parcoursInteractif;
        $this->expiresAt = new \DateTimeImmutable($ttl);
    }

    public function getToken(): string
    {
        return $this->token;
    }

    public function getInteractif(): Interactif
    {
        return $this->interactif;
    }

    public function getParcoursInteractif(): ?ParcoursInteractif
    {
        return $this->parcoursInteractif;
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

    public function getVisiteur(): ?Visiteur
    {
        return $this->visiteur;
    }

    public function setVisiteur(?Visiteur $visiteur): self
    {
        $this->visiteur = $visiteur;

        return $this;
    }

    public function getLogVisite(): ?LogVisite
    {
        return $this->logVisite;
    }

    public function setLogVisite(?LogVisite $logVisite): self
    {
        $this->logVisite = $logVisite;

        return $this;
    }

    public function getRemiseJoueurAvant(): ?\DateTimeImmutable
    {
        return $this->remiseJoueurAvant;
    }

    public function setRemiseJoueurAvant(?\DateTimeImmutable $remiseJoueurAvant): self
    {
        $this->remiseJoueurAvant = $remiseJoueurAvant;

        return $this;
    }

    public function isApercu(): bool
    {
        return $this->apercu;
    }

    public function setApercu(bool $apercu): self
    {
        $this->apercu = $apercu;

        return $this;
    }

    public function estUnEssai(): bool
    {
        return null !== $this->reglagesEssayes;
    }

    /** @param array<string, mixed> $config configuration complète, déjà contrôlée */
    public function essayer(array $config): self
    {
        $this->reglagesEssayes = $config;

        return $this;
    }

    /** Null aussi si le poste a été révoqué depuis. */
    public function getPoste(): ?Poste
    {
        return true === $this->poste?->isRevoked() ? null : $this->poste;
    }

    public function setPoste(?Poste $poste): self
    {
        $this->poste = $poste;
        $this->ouvertSurPoste = null !== $poste;

        return $this;
    }

    public function getExpiresAt(): \DateTimeImmutable
    {
        return $this->expiresAt;
    }

    public function isExpired(?\DateTimeImmutable $now = null): bool
    {
        return ($now ?? new \DateTimeImmutable()) > $this->expiresAt;
    }

    /**
     * Config injectée : celle du placement dans le parcours, ou les défauts de l'interactif. L'exposition du lancement
     * décide du mode borne (#313, {@see ModeBorne}).
     */
    public function getConfig(): array
    {
        return ModeBorne::selon($this->exposition, $this->reglagesEssayes ?? $this->parcoursInteractif?->getEffectiveConfig() ?? $this->interactif->getConfigurationEffective(), $this->poste);
    }

    /** Lancé sur place ({@see ModeBorne::surPlace()}) ; vrai aussi sur un poste révoqué depuis : l'écran reste partagé. */
    public function estSurPlace(): bool
    {
        return true === ModeBorne::surPlace($this->exposition, $this->poste);
    }

    /** Ouvert depuis un écran du musée, même révoqué ou supprimé depuis. */
    public function vientDUnPoste(): bool
    {
        return $this->ouvertSurPoste;
    }

    /** Ouvert sur un appareil partagé du musée ? */
    public function estBorne(): bool
    {
        return ModeBorne::actif($this->getConfig());
    }
}
