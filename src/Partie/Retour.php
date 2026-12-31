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
 * abandonnée faute d'activité). Le départ volontaire (`partie.quitter()`) retire le joueur comme avant, sauf s'il a fini sa
 * part d'une épreuve que d'autres jouent encore (#609) : il reste au classement, marqué `sorti` en plus, sans retour possible.
 *
 * Partie lancée par un seul joueur (#809) : elle n'attend personne d'autre et ne bloque personne. Avec
 * `"retour": { "seul": 86400 }` (secondes, borné à DELAI_SEUL_MAX), elle est gardée tout ce temps, même sans activité : un
 * téléphone resté des heures en veille retrouve la partie telle que le serveur l'a jugée ({@see lancer()}). Rien sans cette
 * déclaration, ni sur un écran du musée, où le joueur suivant n'est pas le même.
 *
 * Place gardée plus longtemps à plusieurs (#842) : avec `"retour": { "equipe": 7200 }` (secondes, borné à DELAI_EQUIPE_MAX), un
 * joueur parti d'une partie en cours peut y revenir pendant ce délai tant qu'un autre joueur est encore là ({@see peutRevenir()}).
 * Sa place seule en dépend : la fermeture d'une partie vide, le nom d'un groupe public et l'attente du dernier joueur d'une
 * épreuve gardent le délai de retour. Jamais pour un joueur sur un écran du musée. Rien sans cette déclaration.
 *
 * Abandon (#532) : une page fermée sans `pagehide` (téléphone) ne prévient pas. La tâche planifiée `app:parties:abandons`
 * ({@see Abandons}) relit la présence du hub : quand plus aucun joueur humain n'est là (ni abonné au canal de la partie,
 * ni présent sans être parti), la partie note `personneDepuis` ; passé le délai de retour, elle est close (supprimée,
 * plus comptée nulle part). Un joueur revenu entre-temps (abonné, ou `join` avec reprise : {@see revenir()}) efface la
 * note ; une partie finie n'est pas suivie.
 */
final class Retour
{
    /** Délai de retour par défaut (secondes) : de quoi recharger la page ou revenir d'une autre application. */
    public const DELAI_DEFAUT = 120;

    /** Délai maximal (secondes) : celui d'abandon d'une partie sans activité. */
    public const DELAI_MAX = 15 * 60;

    /**
     * Salle d'attente où plus personne n'est abonné sans qu'aucun départ soit noté (secondes, #609) : gardée plus longtemps
     * qu'une partie en cours. L'hôte dont le téléphone dort, ou qui envoie le code par une autre application, la retrouve.
     */
    public const DELAI_LOBBY = 15 * 60;

    /** Délai maximal d'une partie lancée par un seul joueur (secondes, #809) : close par le suivi avant la fin de {@see Parties::CONSERVATION}. */
    public const DELAI_SEUL_MAX = 47 * 3600;

    /** Délai maximal de la place gardée tant qu'un autre joueur est là (secondes, #842). */
    public const DELAI_EQUIPE_MAX = 4 * 3600;

    /** Délai déclaré par le `configSchema` d'un interactif (`x-navinum.retour.delai`), ou null. */
    public static function delaiDeclare(?array $schema): ?int
    {
        $valeur = $schema['x-navinum']['retour']['delai'] ?? null;

        return \is_int($valeur) && $valeur >= 0 ? $valeur : null;
    }

    /** Délai déclaré pour une partie lancée par un seul joueur (#809, `x-navinum.retour.seul`), borné à DELAI_SEUL_MAX, ou null. */
    public static function delaiSeulDeclare(?array $schema): ?int
    {
        $valeur = $schema['x-navinum']['retour']['seul'] ?? null;

        return \is_int($valeur) && $valeur > 0 ? min(self::DELAI_SEUL_MAX, $valeur) : null;
    }

    /** Délai de la place gardée tant qu'un autre joueur est là (#842, `x-navinum.retour.equipe`), borné à DELAI_EQUIPE_MAX, ou null. */
    public static function delaiEquipeDeclare(?array $schema): ?int
    {
        $valeur = $schema['x-navinum']['retour']['equipe'] ?? null;

        return \is_int($valeur) && $valeur > 0 ? min(self::DELAI_EQUIPE_MAX, $valeur) : null;
    }

    /**
     * Lancement de la partie : le délai de retour devient celui d'une partie à un seul joueur (`retour.seul`, connu du
     * joueur) s'il est déclaré, que le joueur est bien seul et qu'il n'est pas sur un écran du musée. Jamais plus court.
     */
    public static function lancer(array $session): array
    {
        $seul = $session['retour']['delaiSeul'] ?? null;
        unset($session['retour']['delaiSeul']);
        $joueurs = array_values($session['players'] ?? []);
        if (\count($joueurs) < 2) {
            unset($session['retour']['equipe']); // #842 : personne d'autre n'entrera, il n'y aura pas d'équipe
        }
        if (\is_int($seul) && 1 === \count($joueurs) && !isset($joueurs[0]['ecran'])) {
            $session['retour'] = ['delai' => max($seul, self::delaiPartie($session)), 'seul' => true];
        }

        return $session;
    }

    /** Partie lancée par un seul joueur, gardée plus longtemps (#809) ? */
    public static function gardeeSeul(array $session): bool
    {
        return true === ($session['retour']['seul'] ?? null);
    }

    /** Délai appliqué (secondes) : celui de la configuration (ou le défaut), borné à 0..DELAI_MAX. */
    public static function delai(mixed $configure): int
    {
        $delai = \is_int($configure) && $configure >= 0 ? $configure : self::DELAI_DEFAUT;

        return min(self::DELAI_MAX, $delai);
    }

    /** Délai de retour d'une partie (enregistré à l'ouverture du lobby, puis au lancement : {@see lancer()}). */
    public static function delaiPartie(array $session): int
    {
        $delai = $session['retour']['delai'] ?? null;

        return self::gardeeSeul($session) && \is_int($delai) ? min(self::DELAI_SEUL_MAX, $delai) : self::delai($delai);
    }

    /** Le joueur est-il parti (page fermée) en gardant sa place ? */
    public static function parti(array $joueur): bool
    {
        return \is_int($joueur['parti'] ?? null);
    }

    /**
     * Le joueur parti peut-il encore revenir à l'heure `$maintenant` (secondes) ? Un joueur présent : oui ; sorti pour de bon
     * (#609) : non. Passé le délai de retour, sa place est encore gardée tant qu'un autre joueur est là (#842).
     */
    public static function peutRevenir(array $session, array $joueur, int $maintenant): bool
    {
        return self::attendu($session, $joueur, $maintenant) || self::gardeeParLEquipe($session, $joueur, $maintenant);
    }

    /**
     * Joueur présent, ou parti depuis moins du délai de retour : la partie et ses épreuves l'attendent. Au-delà, sa place peut
     * être encore gardée ({@see peutRevenir()}), mais il ne fait plus attendre personne.
     */
    public static function attendu(array $session, array $joueur, int $maintenant): bool
    {
        if (true === ($joueur['sorti'] ?? null)) {
            return false;
        }

        return !self::parti($joueur) || $maintenant - $joueur['parti'] <= self::delaiPartie($session);
    }

    /**
     * Place gardée au-delà du délai de retour (#842) : partie en cours qui le déclare, et un autre joueur encore là. « Là » se
     * lit dans la partie, pas dans la présence du hub : un téléphone à l'écran éteint n'y est plus abonné (#441), son joueur
     * n'est pas parti pour autant. Un coéquipier qui recharge sa page (parti, mais attendu) compte aussi.
     */
    private static function gardeeParLEquipe(array $session, array $joueur, int $maintenant): bool
    {
        $delai = $session['retour']['equipe'] ?? null;
        if (!\is_int($delai) || 0 === self::delaiPartie($session) || 'playing' !== ($session['status'] ?? null)
            || !self::parti($joueur) || isset($joueur['ecran']) || true === ($joueur['sorti'] ?? null)
            || $maintenant - $joueur['parti'] > min(self::DELAI_EQUIPE_MAX, $delai)) {
            return false;
        }
        foreach ($session['players'] ?? [] as $autre) {
            if (($autre['visiteur'] ?? null) !== ($joueur['visiteur'] ?? null) && self::attendu($session, $autre, $maintenant)) {
                return true;
            }
        }

        return false;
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
            if (self::attendu($session, $joueur, $maintenant)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Départ en gardant la place : date de départ, et l'hôte passe au premier joueur présent s'il en reste un. `$definitif`
     * (#609) : la place reste au classement, mais le joueur ne peut plus revenir.
     */
    public static function partir(array $session, int $index, int $maintenant, bool $definitif = false): array
    {
        $session['players'][$index]['parti'] = $maintenant;
        if ($definitif) {
            $session['players'][$index]['sorti'] = true;
        }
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
        unset($session['players'][$index]['parti'], $session['personneDepuis']); // #532 : plus abandonnée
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

    /** Décisions de {@see suivreAbandon()}. */
    public const RIEN = 'rien';
    public const NOTER = 'noter';
    public const CLORE = 'clore';

    /**
     * Joueurs humains encore là (#532) : ni partis (page fermée), ni absents du canal de la partie quand le hub répond.
     *
     * @param list<string>|null $abonnes noms des joueurs abonnés au canal de la partie (null : hub muet)
     *
     * @return list<int> rangs
     */
    public static function la(array $session, ?array $abonnes): array
    {
        $la = [];
        foreach ($session['players'] ?? [] as $i => $joueur) {
            if (!self::parti($joueur) && (null === $abonnes || \in_array($joueur['name'] ?? null, $abonnes, true))) {
                $la[] = $i;
            }
        }

        return $la;
    }

    /**
     * Suivi de l'abandon d'une partie (#532), à chaque passage de la tâche planifiée : rend la partie (avec ou sans la
     * note `personneDepuis`) et la décision, RIEN, NOTER (partie à enregistrer : note posée ou effacée) ou CLORE (plus
     * personne depuis plus que le délai de retour ; DELAI_LOBBY au moins dans une salle d'attente sans départ noté). La
     * note part du dernier départ connu si tous sont partis, et jamais d'avant la dernière activité enregistrée (#609 : un
     * joueur dont le réseau bloque le temps réel n'est pas abonné, mais il joue).
     *
     * @param list<string>|null $abonnes noms des joueurs abonnés au canal de la partie (null : hub muet)
     *
     * @return array{0: array<string, mixed>, 1: string}
     */
    public static function suivreAbandon(array $session, ?array $abonnes, int $maintenant): array
    {
        if ('finished' === ($session['status'] ?? null)) {
            return [$session, self::RIEN]; // partie finie : gardée (écran de fin), conservation ordinaire
        }
        if ([] === ($session['players'] ?? [])) {
            return [$session, self::CLORE];
        }
        if ([] !== self::la($session, $abonnes)) {
            if (!isset($session['personneDepuis'])) {
                return [$session, self::RIEN];
            }
            unset($session['personneDepuis']);

            return [$session, self::NOTER];
        }
        $departs = array_filter(array_map(static fn (array $j): mixed => $j['parti'] ?? null, $session['players']), 'is_int');
        $tousPartis = \count($departs) === \count($session['players']);
        $depuis = $session['personneDepuis'] ?? null;
        if (!\is_int($depuis)) {
            $depuis = $tousPartis ? max($departs) : $maintenant;
        }
        $depuis = max($depuis, \is_int($session['lastUpdate'] ?? null) ? $session['lastUpdate'] : 0);
        $delai = self::delaiPartie($session);
        // Sauf rendez-vous (#501) : la partie n'est pas perdue, elle attend de nouveau et d'autres peuvent y entrer
        if ('lobby' === ($session['status'] ?? null) && !$tousPartis && !AttenteRendezVous::enAttente($session, $maintenant)) {
            $delai = max($delai, self::DELAI_LOBBY);
        }
        if ($maintenant - $depuis > $delai) {
            return [$session, self::CLORE];
        }
        if (($session['personneDepuis'] ?? null) === $depuis) {
            return [$session, self::RIEN];
        }
        $session['personneDepuis'] = $depuis;

        return [$session, self::NOTER];
    }
}
