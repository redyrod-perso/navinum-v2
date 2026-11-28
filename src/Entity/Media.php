<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Image de la médiathèque (#83) : médailles, interactifs, expositions, œuvres.
 *
 * Le fichier est stocké sous `public/medias/` (hors du dépôt git, persistant sur le serveur) et servi tel quel ;
 * les entités qui l'utilisent gardent son adresse (`/medias/…`). Source et licence sont obligatoires à connaître
 * pour les œuvres (domaine public, collection du musée…).
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'media')]
class Media
{
    use EntityTrait;

    public const DOSSIER_PUBLIC = '/medias/';

    /** Chemin relatif au dossier des médias, ex. `2026/11/0193….webp`. */
    #[ORM\Column(length: 255, unique: true)]
    private string $fichier;

    /** Miniature (480 px de large au plus), même dossier ; null si inutile (petite image, SVG). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $miniature = null;

    #[ORM\Column(length: 255)]
    private string $nomOriginal;

    #[ORM\Column(length: 60)]
    private string $typeMime;

    /** Poids en octets. */
    #[ORM\Column]
    private int $taille;

    #[ORM\Column(nullable: true)]
    private ?int $largeur = null;

    #[ORM\Column(nullable: true)]
    private ?int $hauteur = null;

    /** Titre affiché dans la médiathèque. */
    #[ORM\Column(length: 255)]
    private string $titre;

    /** Texte alternatif (accessibilité) : ce que montre l'image. */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $texteAlternatif = null;

    /** Auteur de l'œuvre ou de l'image (ex. « Claude Monet »). */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $auteur = null;

    /** D'où vient l'image (adresse ou description, ex. « Wikimedia Commons »). */
    #[ORM\Column(length: 500, nullable: true)]
    private ?string $source = null;

    /** Licence (ex. « Domaine public », « CC BY-SA 4.0 », « Collection du musée »). */
    #[ORM\Column(length: 120, nullable: true)]
    private ?string $licence = null;

    public function __construct()
    {
        $this->initializeEntity();
    }

    public function getAdresse(): string
    {
        return self::DOSSIER_PUBLIC.$this->fichier;
    }

    /** Adresse de la miniature, sinon de l'image elle-même. */
    public function getAdresseMiniature(): string
    {
        return self::DOSSIER_PUBLIC.($this->miniature ?? $this->fichier);
    }

    public function getFichier(): string { return $this->fichier; }
    public function setFichier(string $fichier): self { $this->fichier = $fichier; return $this; }
    public function getMiniature(): ?string { return $this->miniature; }
    public function setMiniature(?string $miniature): self { $this->miniature = $miniature; return $this; }
    public function getNomOriginal(): string { return $this->nomOriginal; }
    public function setNomOriginal(string $nom): self { $this->nomOriginal = mb_substr($nom, 0, 255); return $this; }
    public function getTypeMime(): string { return $this->typeMime; }
    public function setTypeMime(string $typeMime): self { $this->typeMime = $typeMime; return $this; }
    public function getTaille(): int { return $this->taille; }
    public function setTaille(int $taille): self { $this->taille = $taille; return $this; }
    public function getLargeur(): ?int { return $this->largeur; }
    public function setLargeur(?int $largeur): self { $this->largeur = $largeur; return $this; }
    public function getHauteur(): ?int { return $this->hauteur; }
    public function setHauteur(?int $hauteur): self { $this->hauteur = $hauteur; return $this; }
    public function getTitre(): string { return $this->titre; }
    public function setTitre(string $titre): self { $this->titre = mb_substr(trim($titre), 0, 255); return $this; }
    public function getTexteAlternatif(): ?string { return $this->texteAlternatif; }
    public function setTexteAlternatif(?string $texte): self { $this->texteAlternatif = $texte; return $this; }
    public function getAuteur(): ?string { return $this->auteur; }
    public function setAuteur(?string $auteur): self { $this->auteur = $auteur; return $this; }
    public function getSource(): ?string { return $this->source; }
    public function setSource(?string $source): self { $this->source = $source; return $this; }
    public function getLicence(): ?string { return $this->licence; }
    public function setLicence(?string $licence): self { $this->licence = $licence; return $this; }

    public function __toString(): string
    {
        return $this->titre;
    }
}
