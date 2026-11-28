<?php

namespace App\Portail;

/**
 * Niveaux du joueur d'après son total d'XP (#88) : paliers de plus en plus espacés. Affichés par le portail (jauge
 * vers le niveau suivant). À rendre configurables par musée plus tard (marque blanche).
 */
final class Niveaux
{
    /** XP nécessaires pour atteindre chaque niveau (niveau 1 = 0 XP). */
    public const PALIERS = [0, 50, 150, 300, 500, 800, 1200, 1700, 2300, 3000, 4000, 5500, 7500, 10000];

    /**
     * @return array{numero: int, xpNiveau: int, xpSuivant: ?int, pourcentage: int}
     */
    public static function pour(int $xp): array
    {
        $xp = max(0, $xp);
        $numero = 1;
        foreach (self::PALIERS as $i => $seuil) {
            if ($xp >= $seuil) {
                $numero = $i + 1;
            }
        }
        $debut = self::PALIERS[$numero - 1];
        $suivant = self::PALIERS[$numero] ?? null;

        return [
            'numero' => $numero,
            'xpNiveau' => $debut,
            'xpSuivant' => $suivant,
            'pourcentage' => null === $suivant ? 100 : (int) floor(100 * ($xp - $debut) / ($suivant - $debut)),
        ];
    }
}
