<?php

namespace App\Partie;

/**
 * Ce qui finit la partie d'un joueur (#855) : sa visite est close (`end_at`), le portail montre le jeu « Exploré » et ne
 * propose plus de la reprendre. Trois façons de le dire, pour un interactif :
 *
 * - un type d'événement finissant par `.completed` ou `.ended` ;
 * - l'événement `partie.terminee` ;
 * - un type à lui, déclaré à la racine de son `configSchema` : `"x-navinum": { "finDePartie": ["epreuve.reussie"] }`.
 *
 * `mission.terminee` ou `niveau.termine` ne suffisent pas sans déclaration : dans un jeu qui en enchaîne plusieurs, la
 * partie continue.
 */
final class FinDePartie
{
    /** @param array<string, mixed>|null $schema `configSchema` de l'interactif */
    public static function est(string $type, ?array $schema): bool
    {
        if (1 === preg_match('/(\.(completed|ended)|^partie\.terminee)$/D', $type)) {
            return true;
        }
        $types = \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum']['finDePartie'] ?? null : null;

        return \is_array($types) && \in_array($type, $types, true);
    }

    /**
     * Erreurs de la déclaration `x-navinum.finDePartie` (import du manifeste, champ « Configuration » de l'admin).
     *
     * @param array<string, mixed> $schema
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('finDePartie', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $types = $schema['x-navinum']['finDePartie'];
        $valide = static fn (mixed $type): bool => \is_string($type) && 1 === preg_match('/^[a-z0-9_.-]{1,64}$/iD', $type);
        if (!\is_array($types) || !array_is_list($types) || array_filter($types, $valide) !== $types) {
            return ['x-navinum.finDePartie : une liste de types d\'événements est attendue (lettres, chiffres, « . _ - », 64 au plus, sans joker).'];
        }

        return [];
    }
}
