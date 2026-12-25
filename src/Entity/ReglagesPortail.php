<?php

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Context\ExecutionContextInterface;

/**
 * Réglages du portail (#504) : pages communes et nouvelles expositions (chaque exposition a son mode, #313). Une seule ligne, créée au premier enregistrement (Admin › Réglages ›
 * Portail). Lus par {@see \App\Portail\Reglages}, qui complète les textes vides.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'reglages_portail')]
class ReglagesPortail
{
    use EntityTrait;

    /** Identifiant de la seule ligne de la table. */
    public const ID = '01a1ff1a-0504-7000-8000-000000000001';

    /** Au musée, sur ses écrans partagés (bornes). */
    public const SUR_PLACE = 'sur_place';
    /** Chacun sur son appareil. */
    public const EN_LIGNE = 'en_ligne';
    /** Modes du portail et d'une exposition (#313). */
    public const MODES = [self::EN_LIGNE, self::SUR_PLACE];

    /** Lieux dont le portail dit le nombre de joueurs. */
    public const LIEUX = ['musee', 'exposition', 'interactif'];
    public const NOMBRES = ['un', 'plusieurs'];

    /** Longueur d'un texte de présence : il tient sur une ligne ou deux d'un téléphone. */
    public const TEXTE_MAX = 40;

    #[Assert\NotNull(message: 'Choisissez le mode du portail.')]
    #[Assert\Choice(choices: self::MODES, message: 'Mode inconnu.')]
    #[ORM\Column(length: 20)]
    private ?string $mode = self::EN_LIGNE;

    /** @var array<string, array<string, string>> textes du musée, par lieu puis `un` ou `plusieurs` ; absent : celui du mode */
    #[ORM\Column(type: Types::JSON)]
    private array $presence = [];

    public function __construct()
    {
        $this->initializeEntity();
        $this->id = Uuid::fromString(self::ID);
    }

    public function getMode(): ?string { return $this->mode; }
    public function setMode(?string $mode): self { $this->mode = $mode; return $this; }

    /** @return array<string, array<string, string>> */
    public function getPresence(): array { return $this->presence; }

    /** @param array<string, array<string, ?string>> $presence textes vides et clés inconnues retirés */
    public function setPresence(array $presence): self
    {
        $this->presence = [];
        foreach (self::LIEUX as $lieu) {
            foreach (self::NOMBRES as $nombre) {
                $texte = trim((string) ($presence[$lieu][$nombre] ?? ''));
                if ('' !== $texte) {
                    $this->presence[$lieu][$nombre] = $texte;
                }
            }
        }

        return $this;
    }

    #[Assert\Callback]
    public function validerPresence(ExecutionContextInterface $contexte): void
    {
        foreach ($this->presence as $lieu => $textes) {
            foreach ($textes as $nombre => $texte) {
                $erreur = match (true) {
                    mb_strlen($texte) > self::TEXTE_MAX => \sprintf('Ce texte est trop long (%d caractères au plus).', self::TEXTE_MAX),
                    !str_contains($texte, '{n}') => 'Écrivez {n} à la place du nombre.',
                    default => null,
                };
                if (null !== $erreur) {
                    $contexte->buildViolation($erreur)->atPath("presence[$lieu][$nombre]")->addViolation();
                }
            }
        }
    }
}
