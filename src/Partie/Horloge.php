<?php

namespace App\Partie;

use Psr\Clock\ClockInterface;

/** Heure du serveur, commune à tous les joueurs d'une partie (#95). */
final class Horloge
{
    public function __construct(private readonly ClockInterface $clock)
    {
    }

    /** Heure du serveur en millisecondes (horloge commune, #95). */
    public function maintenant(): int
    {
        return (int) $this->clock->now()->format('Uv');
    }
}
