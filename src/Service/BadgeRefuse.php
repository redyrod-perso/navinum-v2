<?php

namespace App\Service;

/** Badge refusé (illisible, désactivé, réservé, déjà utilisé…) ; `codeMetier` est un code d'erreur stable de l'API. */
final class BadgeRefuse extends \RuntimeException
{
    public function __construct(public readonly string $codeMetier, string $message)
    {
        parent::__construct($message);
    }

    public function statut(): int
    {
        return match ($this->codeMetier) {
            'VALIDATION' => 400,
            'POSTE_REQUIS' => 403,
            'BADGE_INCONNU' => 404,
            'TROP_DE_TENTATIVES' => 429,
            default => 409,
        };
    }
}
