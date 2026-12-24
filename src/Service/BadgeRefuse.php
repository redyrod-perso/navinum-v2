<?php

namespace App\Service;

/** Badge refusé (illisible, désactivé, réservé, déjà utilisé…) ; `codeMetier` est un code d'erreur stable de l'API. */
final class BadgeRefuse extends \RuntimeException
{
    public function __construct(public readonly string $codeMetier, string $message)
    {
        parent::__construct($message);
    }
}
