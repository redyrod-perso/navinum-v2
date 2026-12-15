<?php

namespace App\Partie;

/**
 * Invitations nominatives d'une partie (#426) : le créateur choisit des joueurs présents qui se montrent aux autres
 * (présence du portail, #400) ; chacun reçoit une invitation à accepter ou refuser.
 *
 * Règles (porteur, 12/12) : une invitation vaut DUREE secondes, puis elle est annulée et sa place libérée ; tant
 * qu'elle attend, elle **réserve une place** (personne d'autre ne la prend par le code) ; les invitations sans réponse
 * sont annulées au lancement de la partie.
 *
 * Gardées dans l'état de la partie (`invitations` : `[{ id, visiteur, pseudo, expire }]`, expire en secondes) ; jamais
 * l'identifiant du visiteur dans l'état publié ({@see publiques()}). Fonctions pures, sans appel.
 */
final class InvitationsNominatives
{
    /** Durée de validité d'une invitation (secondes). */
    public const DUREE = 600;

    /** Invitations envoyées au plus par partie à la fois (en plus des places, garde-fou). */
    public const MAX = 20;

    /**
     * Clé d'un joueur visible, propre à celui qui regarde : elle désigne le joueur à inviter sans révéler son
     * identifiant, et ne sert à rien à un autre visiteur.
     */
    public static function cle(string $secret, string $demandeur, string $visiteur): string
    {
        return substr(hash_hmac('sha256', 'invitation|'.$demandeur.'|'.$visiteur, $secret), 0, 32);
    }

    /**
     * Invitations encore valables à l'instant `$maintenant`.
     *
     * @return list<array{id: string, visiteur: string, pseudo: string, expire: int}>
     */
    public static function enAttente(array $session, int $maintenant): array
    {
        $valables = [];
        foreach (\is_array($session['invitations'] ?? null) ? $session['invitations'] : [] as $invitation) {
            if (\is_array($invitation) && \is_string($invitation['id'] ?? null) && \is_string($invitation['visiteur'] ?? null)
                && \is_int($invitation['expire'] ?? null) && $invitation['expire'] > $maintenant) {
                $valables[] = $invitation;
            }
        }

        return $valables;
    }

    /** Retire les invitations expirées. */
    public static function purger(array $session, int $maintenant): array
    {
        if (!isset($session['invitations'])) {
            return $session;
        }
        $session['invitations'] = self::enAttente($session, $maintenant);

        return $session;
    }

    /** Places prises : joueurs (bots non compris) et invitations en attente. */
    public static function placesPrises(array $session, int $maintenant): int
    {
        return \count($session['players'] ?? []) + \count(self::enAttente($session, $maintenant));
    }

    /** Invitation en attente de ce visiteur dans la partie, ou null. */
    public static function de(array $session, string $visiteur, int $maintenant): ?array
    {
        foreach (self::enAttente($session, $maintenant) as $invitation) {
            if ($invitation['visiteur'] === $visiteur) {
                return $invitation;
            }
        }

        return null;
    }

    /** Invitation en attente d'identifiant `$id`, ou null. */
    public static function parId(array $session, string $id, int $maintenant): ?array
    {
        foreach (self::enAttente($session, $maintenant) as $invitation) {
            if (hash_equals($invitation['id'], $id)) {
                return $invitation;
            }
        }

        return null;
    }

    /** Ajoute une invitation (valable DUREE secondes) ; rend la partie et l'invitation. */
    public static function ajouter(array $session, string $visiteur, string $pseudo, int $maintenant): array
    {
        $invitation = ['id' => bin2hex(random_bytes(16)), 'visiteur' => $visiteur, 'pseudo' => $pseudo, 'expire' => $maintenant + self::DUREE];
        $session = self::purger($session, $maintenant);
        $session['invitations'][] = $invitation;

        return [$session, $invitation];
    }

    /** Retire l'invitation `$id` (acceptée, refusée). */
    public static function retirer(array $session, string $id): array
    {
        $session['invitations'] = array_values(array_filter(
            \is_array($session['invitations'] ?? null) ? $session['invitations'] : [],
            static fn ($i) => !\is_array($i) || ($i['id'] ?? null) !== $id,
        ));

        return $session;
    }

    /**
     * Annule toutes les invitations (lancement) ; rend la partie et les invitations annulées encore valables.
     *
     * @return array{0: array, 1: list<array{id: string, visiteur: string, pseudo: string, expire: int}>}
     */
    public static function annuler(array $session, int $maintenant): array
    {
        $annulees = self::enAttente($session, $maintenant);
        unset($session['invitations']);

        return [$session, $annulees];
    }

    /**
     * Invitations telles que les voient les joueurs : pseudo et secondes restantes, jamais le visiteur ni l'identifiant
     * (qui sert à l'invité seul pour répondre).
     *
     * @return list<array{pseudo: string, expireDans: int}>
     */
    public static function publiques(array $session, int $maintenant): array
    {
        return array_map(static fn (array $i) => ['pseudo' => $i['pseudo'], 'expireDans' => $i['expire'] - $maintenant], self::enAttente($session, $maintenant));
    }

    /** Topic Mercure privé des invitations reçues par un visiteur (hachage : aucun identifiant dans le topic). */
    public static function topic(string $visiteur): string
    {
        return '/navinum/invitations/'.hash('sha256', 'invitations|'.$visiteur);
    }
}
