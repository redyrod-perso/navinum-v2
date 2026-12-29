<?php

namespace App\Entity;

use App\Repository\AncienneAdresseRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * Adresse du portail qu'un élément a quittée (#773) : un QR code imprimé ou un lien partagé y mène encore. Elle désigne
 * l'élément (une seule des trois relations), jamais sa nouvelle adresse, et part avec lui. Écrite par
 * `App\Portail\AnciennesAdresses` ; l'identifiant (UUID v7) donne l'ordre des départs.
 */
#[ORM\Entity(repositoryClass: AncienneAdresseRepository::class, readOnly: true)]
#[ORM\Table(name: 'ancienne_adresse')]
#[ORM\Index(name: 'idx_ancienne_adresse_chemin', columns: ['chemin'])]
class AncienneAdresse
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid', unique: true)]
    private Uuid $id;

    /** Sans `/expositions/` : `exposition`, `exposition/parcours` ou `exposition/parcours/etape`. */
    #[ORM\Column(length: 255)]
    private string $chemin;

    #[ORM\ManyToOne(targetEntity: Exposition::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?Exposition $exposition = null;

    #[ORM\ManyToOne(targetEntity: Parcours::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?Parcours $parcours = null;

    #[ORM\ManyToOne(targetEntity: ParcoursInteractif::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?ParcoursInteractif $etape = null;
}
