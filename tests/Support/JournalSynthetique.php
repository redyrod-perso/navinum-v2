<?php

namespace App\Tests\Support;

/** Gros journal `temps_reel` inventé (#768) : 16 Mo de lignes d'autres parties, et trois de la partie demandée. */
final class JournalSynthetique
{
    private const TAILLE = 16 * 1024 * 1024;

    public static function ecrire(string $chemin, string $code, string $cle): void
    {
        $flux = fopen($chemin, 'w');
        // Écrite avant la ligne qui relie la clé au code
        fwrite($flux, self::ligne(0, ['evenement' => 'abonnement', 'cle' => $cle, 'emetteur' => 'Joueur 1', 'connexion' => 'appareil-1']));
        for ($i = 1, $taille = 0; $taille < self::TAILLE; ++$i) {
            if (1000 === $i || 20000 === $i) {
                fwrite($flux, self::ligne($i, ['evenement' => 'publication', 'type' => 'partie.etat', 'cle' => $cle, 'partie' => $code, 'emetteur' => 'Joueur 2', 'ok' => true]));
            }
            $taille += fwrite($flux, self::ligne($i, ['evenement' => 'publication', 'type' => 'partie.etat-partage', 'cle' => hash('sha256', 'autre partie '.($i % 100)),
                'partie' => 'AUTRE'.($i % 100), 'emetteur' => 'Joueur '.($i % 6), 'connexion' => 'appareil-'.($i % 600), 'taille' => 812, 'duree_ms' => 4.2,
                'id' => \sprintf('urn:uuid:00000000-0000-7000-8000-%012d', $i), 'ok' => true, 'route' => 'api_session_etat_partage']));
        }
        fclose($flux);
    }

    private static function ligne(int $i, array $contexte): string
    {
        return json_encode(['message' => $contexte['evenement'], 'context' => $contexte, 'level' => 200, 'level_name' => 'INFO', 'channel' => 'temps_reel',
            'datetime' => \sprintf('2026-01-01T10:%02d:%02d.%06d+00:00', intdiv($i, 6000) % 60, intdiv($i, 100) % 60, $i % 100), 'extra' => []])."\n";
    }
}
