<?php

namespace App\Partie;

/**
 * Retour d'un joueur dans une partie déjà lancée (#276), après un rechargement ou une fermeture de la page.
 *
 * Le départ envoyé à la fermeture de la page (`leave` avec `revenir: true`, librairie : `quitterEnPartant`) ne retire
 * pas le joueur d'une partie en cours : il y reste, marqué `parti` (date du départ, secondes), avec son libellé, son
 * score et son rang (donc son avatar). Le même visiteur (même jeton) peut revenir pendant le délai ; passé ce délai, il
 * est refusé comme un nouveau venu (`PARTIE_EN_COURS`). Rien ne tourne en tâche de fond : le délai est comparé à la date
 * de départ à chaque demande.
 *
 * Délai réglé par l'interactif à la racine de son `configSchema` : `"x-navinum": { "retour": { "delai": 120 } }`
 * (secondes, défaut DELAI_DEFAUT, 0 : pas de retour), borné à DELAI_MAX (au-delà, la partie serait de toute façon
 * abandonnée faute d'activité). Le départ volontaire (`partie.quitter()`) retire le joueur comme avant.
 */
final class Retour
{
    /** Délai de retour par défaut (secondes) : de quoi recharger la page ou revenir d'une autre application. */
    public const DELAI_DEFAUT = 120;

    /** Délai maximal (secondes) : celui d'abandon d'une partie sans activité. */
    public const DELAI_MAX = 15 * 60;

    /** Délai déclaré par le `configSchema` d'un interactif (`x-navinum.retour.delai`), ou null. */
    public static function delaiDeclare(?array $schema): ?int
    {
        $valeur = $schema['x-navinum']['retour']['delai'] ?? null;

        return \is_int($valeur) && $valeur >= 0 ? $valeur : null;
    }

    /** Délai appliqué (secondes) : celui de la configuration (ou le défaut), borné à 0..DELAI_MAX. */
    public static function delai(mixed $configure): int
    {
        $delai = \is_int($configure) && $configure >= 0 ? $configure : self::DELAI_DEFAUT;

        return min(self::DELAI_MAX, $delai);
    }

    /** Délai de retour d'une partie (enregistré à l'ouverture du lobby). */
    public static function delaiPartie(array $session): int
    {
        return self::delai($session['retour']['delai'] ?? null);
    }

    /** Le joueur est-il parti (page fermée) en gardant sa place ? */
    public static function parti(array $joueur): bool
    {
        return \is_int($joueur['parti'] ?? null);
    }

    /** Le joueur parti peut-il encore revenir à l'heure `$maintenant` (secondes) ? Un joueur présent : oui. */
    public static function peutRevenir(array $session, array $joueur, int $maintenant): bool
    {
        return !self::parti($joueur) || $maintenant - $joueur['parti'] <= self::delaiPartie($session);
    }

    /** Rangs des joueurs présents (pas partis). @return list<int> */
    public static function presents(array $session): array
    {
        return array_keys(array_filter($session['players'] ?? [], static fn (array $j): bool => !self::parti($j)));
    }

    /** Reste-t-il un joueur présent, ou un joueur parti qui peut encore revenir ? */
    public static function occupee(array $session, int $maintenant): bool
    {
        foreach ($session['players'] ?? [] as $joueur) {
            if (self::peutRevenir($session, $joueur, $maintenant)) {
                return true;
            }
        }

        return false;
    }

    /** Départ en gardant la place : date de départ, et l'hôte passe au premier joueur présent s'il en reste un. */
    public static function partir(array $session, int $index, int $maintenant): array
    {
        $session['players'][$index]['parti'] = $maintenant;
        $presents = self::presents($session);
        if (($session['leader'] ?? null) === $session['players'][$index]['name'] && [] !== $presents) {
            $session['leader'] = $session['players'][$presents[0]]['name'];
            foreach ($session['players'] as $i => $joueur) {
                $session['players'][$i]['isLeader'] = $i === $presents[0];
            }
        }

        return $session;
    }

    /**
     * Retour du joueur : il reprend sa place (libellé, score, rang inchangés). Si l'hôte est parti (tout le monde
     * l'était), le joueur qui revient le devient.
     */
    public static function revenir(array $session, int $index): array
    {
        unset($session['players'][$index]['parti']);
        $hote = null;
        foreach ($session['players'] as $i => $joueur) {
            if (($session['leader'] ?? null) === $joueur['name']) {
                $hote = $i;
            }
        }
        if (null === $hote || self::parti($session['players'][$hote])) {
            $session['leader'] = $session['players'][$index]['name'];
            foreach ($session['players'] as $i => $joueur) {
                $session['players'][$i]['isLeader'] = $i === $index;
            }
        }

        return $session;
    }
}
