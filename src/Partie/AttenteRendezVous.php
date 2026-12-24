<?php

namespace App\Partie;

/**
 * Partie d'un rendez-vous programmé (#501, `App\Entity\RendezVous`) : ouverte par le serveur **sans hôte**, elle attend
 * des joueurs. Le premier arrivé en devient l'hôte ; s'il repart avant la fin de l'attente, elle attend de nouveau.
 * Personne DELAI secondes après l'heure du rendez-vous : elle est close comme une partie abandonnée ({@see Abandons}).
 *
 * La partie porte `rendezVous: { id, titre, heure }` (heure en secondes). Fonctions pures, génériques : aucun jeu.
 */
final class AttenteRendezVous
{
    /** Attente sans joueur après l'heure du rendez-vous (secondes). */
    public const DELAI = 15 * 60;

    /** Cette partie est-elle le lobby d'un rendez-vous dont l'attente n'est pas finie (avec ou sans joueur) ? */
    public static function enAttente(array $session, int $maintenant): bool
    {
        return 'lobby' === ($session['status'] ?? null) && \is_int($session['rendezVous']['heure'] ?? null)
            && $maintenant < $session['rendezVous']['heure'] + self::DELAI;
    }

    /** Le rendez-vous attend-il encore son premier joueur ? */
    public static function sansHote(array $session, int $maintenant): bool
    {
        return [] === ($session['players'] ?? null) && self::enAttente($session, $maintenant);
    }

    /**
     * Ce que voient les joueurs et la liste des parties ouvertes : titre et heure, ou null.
     *
     * @return array{titre: string, heure: int}|null
     */
    public static function publique(array $session): ?array
    {
        $rendezVous = $session['rendezVous'] ?? null;

        return \is_array($rendezVous) ? ['titre' => (string) $rendezVous['titre'], 'heure' => (int) $rendezVous['heure']] : null;
    }
}
