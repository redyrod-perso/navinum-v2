<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * Page légale du portail (#92) : conditions d'utilisation, politique de confidentialité. Texte en Markdown, rédigé
 * par le musée dans l'admin (Réglages › Pages légales) ; le HTML saisi est échappé à l'affichage.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'page_legale')]
class PageLegale
{
    use EntityTrait;

    public const CONDITIONS = 'conditions';
    public const CONFIDENTIALITE = 'confidentialite';
    public const PAGES = [
        self::CONDITIONS => 'Conditions d\'utilisation',
        self::CONFIDENTIALITE => 'Politique de confidentialité',
    ];

    #[ORM\Column(length: 40, unique: true)]
    private string $code;

    #[ORM\Column(type: 'text')]
    private string $contenu = '';

    public function __construct(string $code)
    {
        $this->initializeEntity();
        $this->code = $code;
    }

    public function getCode(): string { return $this->code; }
    public function getTitre(): string { return self::PAGES[$this->code] ?? $this->code; }
    public function getContenu(): string { return $this->contenu; }
    public function setContenu(string $contenu): self { $this->contenu = $contenu; return $this; }
}
