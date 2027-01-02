<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * Suivi des jeux de données (#84) : chaque ligne relie un élément d'un jeu (`exposition:impressionnistes`, `etape:lumiere/accueil`) à
 * l'entité qu'il a créée. Le chargement ne modifie que ces entités, et le retrait les supprime toutes, rien d'autre.
 * Exception : `scene:…` (#870) désigne une exposition ou une étape créée dans l'admin, dont le jeu ne règle que la scène.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'jeu_donnees_element')]
#[ORM\UniqueConstraint(name: 'uniq_jeu_donnees_element', columns: ['jeu', 'cle'])]
class JeuDonneesElement
{
    use EntityTrait;

    /**
     * Nom, ordre, adresse et expositions que le fichier donnait au dernier chargement (#778). Une valeur différente en base a
     * été changée dans l'admin : le rechargement la garde. Pour `scene:…` : l'adresse visée et la scène posée. Null : élément sans rangement, ou chargé avant ce suivi.
     *
     * @var array<string, mixed>|null
     */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $rangement = null;

    public function __construct(
        #[ORM\Column(length: 60)]
        private string $jeu,
        /** Type et clé de l'élément dans le jeu, ex. `exposition:impressionnistes`. */
        #[ORM\Column(length: 160)]
        private string $cle,
        /** @var class-string */
        #[ORM\Column(length: 160)]
        private string $classe,
        #[ORM\Column(type: 'uuid')]
        private Uuid $entiteId,
    ) {
        $this->initializeEntity();
    }

    public function getJeu(): string { return $this->jeu; }
    public function getCle(): string { return $this->cle; }
    /** @return class-string */
    public function getClasse(): string { return $this->classe; }
    public function getEntiteId(): Uuid { return $this->entiteId; }

    /** @return array<string, mixed>|null */
    public function getRangement(): ?array { return $this->rangement; }

    /** @param array<string, mixed>|null $rangement */
    public function setRangement(?array $rangement): self
    {
        $this->rangement = $rangement;

        return $this;
    }
}
