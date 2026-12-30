<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Partie multijoueur d'un groupe (#96) : état complet de la partie (joueurs, scores, statut…) en JSON, tel que le
 * rend l'API des sessions. Clé : hachage SHA-256 de interactif + nom du groupe (#146, `Parties::id()`) ; `groupe` = nom affiché.
 * Lue et écrite par App\Partie\Parties (requêtes directes, verrou par partie).
 */
#[ORM\Entity]
#[ORM\Table(name: 'partie')]
#[ORM\Index(name: 'idx_partie_maj', columns: ['maj_le'])]
#[ORM\Index(name: 'idx_partie_reglages', columns: ['reglages_cle'])]
#[ORM\UniqueConstraint(name: 'uniq_partie_code', columns: ['code'])]
class Partie
{
    #[ORM\Id]
    #[ORM\Column(length: 64)]
    private string $cle;

    #[ORM\Column(length: 100)]
    private string $groupe;

    /** Code d'invitation (#105), unique : rejoindre le groupe sans connaître son nom. */
    #[ORM\Column(length: 8, nullable: true)]
    private ?string $code = null;

    /** @var array<string, mixed> */
    #[ORM\Column(type: 'json')]
    private array $donnees = [];

    /**
     * Réglages du jeu au départ de la partie (#821) : `{ schema, config }`, secrets compris, jamais publiés. À part de `donnees`,
     * lues et réécrites à chaque geste ; effacés avec la partie.
     *
     * @var array{schema: array<string, mixed>, config: array<string, mixed>}|null
     */
    #[ORM\Column(type: 'json', nullable: true)]
    private ?array $reglages = null;

    /** Clé de ces réglages, tirée au hasard, connue des seuls joueurs (`donnees.reglages`). */
    #[ORM\Column(name: 'reglages_cle', length: 32, nullable: true)]
    private ?string $reglagesCle = null;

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
    public function getCode(): ?string { return $this->code; }
    /** @return array<string, mixed> */
    public function getDonnees(): array { return $this->donnees; }
    /** @return array{schema: array<string, mixed>, config: array<string, mixed>}|null */
    public function getReglages(): ?array { return $this->reglages; }
    public function getReglagesCle(): ?string { return $this->reglagesCle; }
    public function getMajLe(): \DateTimeImmutable { return $this->majLe; }
}
