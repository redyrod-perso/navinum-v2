<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Partie multijoueur d'un groupe (#96) : état complet de la partie (joueurs, scores, statut…) en JSON, tel que le
 * rend l'API des sessions. Clé : hachage SHA-256 de interactif + nom du groupe (#146, `QuizSessions::id()`) ; `groupe` = nom affiché.
 * Lue et écrite par App\Service\QuizSessions (requêtes directes, verrou par partie).
 */
#[ORM\Entity]
#[ORM\Table(name: 'partie')]
#[ORM\Index(name: 'idx_partie_maj', columns: ['maj_le'])]
class Partie
{
    #[ORM\Id]
    #[ORM\Column(length: 64)]
    private string $cle;

    #[ORM\Column(length: 100)]
    private string $groupe;

    /** @var array<string, mixed> */
    #[ORM\Column(type: 'json')]
    private array $donnees = [];

    #[ORM\Column(name: 'maj_le', type: 'datetime_immutable')]
    private \DateTimeImmutable $majLe;

    public function __construct(string $cle, string $groupe)
    {
        $this->cle = $cle;
        $this->groupe = $groupe;
        $this->majLe = new \DateTimeImmutable();
    }

    public function getCle(): string { return $this->cle; }
    public function getGroupe(): string { return $this->groupe; }
    /** @return array<string, mixed> */
    public function getDonnees(): array { return $this->donnees; }
    public function getMajLe(): \DateTimeImmutable { return $this->majLe; }
}
