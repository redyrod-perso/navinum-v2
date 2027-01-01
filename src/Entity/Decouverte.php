<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Découverte déjà comptée (#587) : un visiteur, une partie (ou un lancement, ou un jour), un événement et l'élément découvert. La
 * clé porte sur les quatre : la base refuse un second enregistrement, même envoyé au même instant.
 * Lue et écrite par App\Gamification\Decouvertes (requêtes directes) ; effacée après `Decouvertes::CONSERVATION`.
 */
#[ORM\Entity]
#[ORM\Table(name: 'decouverte')]
#[ORM\Index(name: 'idx_decouverte_creee', columns: ['creee_le'])]
class Decouverte
{
    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: Visiteur::class)]
    #[ORM\JoinColumn(name: 'visiteur_id', referencedColumnName: 'id', onDelete: 'CASCADE')]
    private Visiteur $visiteur;

    /** Où la découverte compte une fois : `partie:<clé>:<début en ms>`, `lancement:<id>` ou `jour:<AAAA-MM-JJ>:<interactif>`. */
    #[ORM\Id]
    #[ORM\Column(length: 100)]
    private string $portee;

    /** Type de l'événement (ex. `element.vu`). */
    #[ORM\Id]
    #[ORM\Column(length: 64)]
    private string $evenement;

    /** Identifiant de l'élément découvert, pris dans la configuration de l'interactif. */
    #[ORM\Id]
    #[ORM\Column(length: 255)]
    private string $element;

    #[ORM\Column(name: 'creee_le', type: 'datetime_immutable')]
    private \DateTimeImmutable $creeeLe;

    public function __construct(Visiteur $visiteur, string $portee, string $evenement, string $element)
    {
        $this->visiteur = $visiteur;
        $this->portee = $portee;
        $this->evenement = $evenement;
        $this->element = $element;
        $this->creeeLe = new \DateTimeImmutable();
    }

    public function getVisiteur(): Visiteur { return $this->visiteur; }
    public function getPortee(): string { return $this->portee; }
    public function getEvenement(): string { return $this->evenement; }
    public function getElement(): string { return $this->element; }
    public function getCreeeLe(): \DateTimeImmutable { return $this->creeeLe; }
}
