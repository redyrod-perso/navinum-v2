<?php

namespace App\Arbre;

/** Action de l'arbre du musée refusée (#774) : message pour l'écran, code du catalogue des erreurs, statut HTTP. Rien n'est modifié. */
final class ActionRefusee extends \RuntimeException
{
    /** @param array<string, mixed> $details joints à la réponse */
    private function __construct(string $message, public readonly string $codeErreur, public readonly int $statut, public readonly array $details = [])
    {
        parent::__construct($message);
    }

    /** @param array<string, mixed> $details */
    public static function regle(string $message, array $details = []): self
    {
        return new self($message, 'VALIDATION', 422, $details);
    }

    public static function droit(string $message = 'Tu n\'as pas le droit de faire cette action.'): self
    {
        return new self($message, 'NON_AUTORISE', 403);
    }

    /** Quelqu'un d'autre a changé l'élément ou sa place : l'arbre à jour est renvoyé avec la réponse. */
    public static function conflit(string $message = 'L\'arbre a changé : quelqu\'un d\'autre vient de le modifier. Vérifie, puis recommence.'): self
    {
        return new self($message, 'CONFLIT', 409);
    }
}
