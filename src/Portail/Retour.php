<?php

namespace App\Portail;

/**
 * Adresse de retour après une connexion ou un nouveau mot de passe (#89, #90) : seulement un chemin de ce site
 * (`/interactifs/<id>/index.html?nv=…`), jamais une adresse extérieure (pas de redirection ouverte).
 */
final class Retour
{
    public static function nettoyer(mixed $retour): ?string
    {
        if (!\is_string($retour) || '' === $retour || \strlen($retour) > 500) {
            return null;
        }
        // Une adresse absolue de ce site est ramenée à son chemin par l'appelant ; ici, chemins seulement
        if (!str_starts_with($retour, '/') || str_starts_with($retour, '//') || str_contains($retour, '\\') || preg_match('/[\x00-\x1f]/', $retour)) {
            return null;
        }

        return $retour;
    }
}
