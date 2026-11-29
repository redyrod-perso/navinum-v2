<?php

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Mémoire du joueur pour un interactif (#176) : petit état JSON libre (dernier niveau atteint, record personnel…),
 * propre à un visiteur et à un interactif, gardé par le serveur. Générique : Navinum ne lit pas son contenu.
 * Exportée et effacée avec les données du visiteur (RGPD, `DonneesPersonnelles`).
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'memoire_joueur')]
#[ORM\UniqueConstraint(name: 'memoire_joueur_unique', columns: ['visiteur_id', 'interactif_id'])]
class MemoireJoueur
{
    use EntityTrait;

    #[ORM\ManyToOne(targetEntity: Visiteur::class)]
    #[ORM\JoinColumn(name: 'visiteur_id', referencedColumnName: 'id', nullable: false, onDelete: 'CASCADE')]
    private Visiteur $visiteur;

    #[ORM\ManyToOne(targetEntity: Interactif::class)]
    #[ORM\JoinColumn(name: 'interactif_id', referencedColumnName: 'id', nullable: false, onDelete: 'CASCADE')]
    private Interactif $interactif;

    /** @var array<mixed> */
    #[ORM\Column(type: Types::JSON)]
    private array $etat = [];

    public function __construct(Visiteur $visiteur, Interactif $interactif)
    {
        $this->initializeEntity();
        $this->visiteur = $visiteur;
        $this->interactif = $interactif;
    }

    public function getVisiteur(): Visiteur
    {
        return $this->visiteur;
    }

    public function getInteractif(): Interactif
    {
        return $this->interactif;
    }

    /** @return array<mixed> */
    public function getEtat(): array
    {
        return $this->etat;
    }

    /** @param array<mixed> $etat */
    public function setEtat(array $etat): self
    {
        $this->etat = $etat;
        $this->updatedAt = new \DateTimeImmutable(); // même si Doctrine ne voit pas le changement du tableau

        return $this;
    }
}
