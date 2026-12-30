<?php

namespace App\Partie;

use App\Partie\Epreuve\Conjoint;
use App\Partie\Epreuve\Cooperation;
use App\Partie\Epreuve\Dependances;

/**
 * Lecture de l'état d'une partie, sans rien changer : qui y joue, est-elle finie, ce que ses joueurs en voient.
 * Fonctions statiques sur le tableau de la partie ({@see Parties}).
 */
final class LecturePartie
{
    /** Une partie sans activité depuis ce délai est considérée comme abandonnée (le groupe est libéré). */
    public const ABANDON_DELAY = 15 * 60;

    /** Un lobby sans activité depuis ce délai est abandonné : le joueur qui arrive en ouvre un nouveau (#105). */
    public const LOBBY_ABANDON = 60 * 60;

    /** Rang du joueur `$visiteur` dans la partie, ou null. */
    public static function indexJoueur(array $session, ?string $visiteur): ?int
    {
        if (null === $visiteur) {
            return null;
        }
        foreach ($session['players'] ?? [] as $i => $player) {
            if (($player['visiteur'] ?? null) === $visiteur) {
                return $i;
            }
        }

        return null;
    }

    /** Pseudo du joueur d'index `$index` dans la partie (journal temps réel). */
    public static function nomDuJoueur(array $session, int $index): ?string
    {
        $nom = $session['players'][$index]['name'] ?? null;

        return \is_string($nom) ? $nom : null;
    }

    /**
     * Partie terminée ou abandonnée : plus en lobby, et soit plus aucun joueur, soit plus d'activité depuis
     * ABANDON_DELAY ; ou lobby sans activité depuis LOBBY_ABANDON (joueurs partis sans prévenir). Le groupe peut alors
     * repartir sur un nouveau lobby.
     */
    public static function estFinie(array $session): bool
    {
        if (AttenteRendezVous::sansHote($session, time())) {
            return false; // rendez-vous qui attend son premier joueur (#501)
        }
        if ('lobby' === ($session['status'] ?? null)) {
            // Lobby dont tous les joueurs sont partis depuis plus que le délai de retour (#480) : abandonné aussi
            return !Retour::occupee($session, time()) || (time() - ($session['lastUpdate'] ?? time())) > self::LOBBY_ABANDON;
        }
        if ('finished' === ($session['status'] ?? null)) {
            return true; // épreuve terminée (tout réglé ou échéance) : le groupe peut rejouer
        }

        // Partie d'un seul joueur (#809) : rien à libérer pour d'autres, elle l'attend pendant tout son délai de retour
        $inactive = Retour::gardeeSeul($session) ? max(self::ABANDON_DELAY, Retour::delaiPartie($session)) : self::ABANDON_DELAY;

        // Plus personne, ni présent ni parti depuis moins du délai de retour (#276)
        return !Retour::occupee($session, time()) || (time() - ($session['lastUpdate'] ?? 0)) > $inactive;
    }

    /** État d'une partie tel que le voient les joueurs : sans l'identifiant des visiteurs. */
    public static function publique(?array $session): ?array
    {
        if (null === $session) {
            return null;
        }
        $dependances = isset($session['epreuve']['requiert']);
        // Suivi de l'abandon (#532), épreuves figées (#481), réponses aux résultats reçus (#563, #587) : internes au serveur
        unset($session['personneDepuis'], $session['epreuvesRecentes'], $session['epreuve']['recus'], $session['recus']);
        unset($session['epreuve']['aCrediter']); // résultats gardés jusqu'à la fin (#609)
        unset($session['epreuve']['tolerance']); // #586 : le jeu ne connaît que la durée (`epreuve.limite`)
        if (isset($session['epreuve']['attentes'])) {
            $session['epreuve']['attentes'] = Conjoint::attentesPubliques($session); // #628 : rang, jamais le visiteur
        }
        if (isset($session['bots'])) {
            $session['bots'] = Bots::publics($session); // #332 : jamais le visiteur qui pilote le bot
        }
        foreach ($session['players'] ?? [] as $i => $player) {
            unset($session['players'][$i]['visiteur'], $session['players'][$i]['ecran'], $session['players'][$i]['sorti'], $session['players'][$i]['debuts'], $session['players'][$i]['horsDelai']); // débuts (#566) : rendus au seul joueur
            if (Retour::parti($player)) {
                $session['players'][$i]['parti'] = true; // parti en gardant sa place (#276) : il peut revenir
            }
            if ($dependances) {
                $session['players'][$i]['verrouilles'] = Dependances::verrouilles($session, $i);
            }
            if (isset($session['epreuve'])) {
                $session['players'][$i]['cooperation'] = Cooperation::cooperation($session, $i); // #283
            }
        }
        // Invitations nominatives (#426) : pseudo et temps restant, jamais le visiteur invité ni l'identifiant
        if (isset($session['invitations'])) {
            $session['invitations'] = InvitationsNominatives::publiques($session, time());
        }
        // L'état partagé a son propre appel et sa propre publication (#256) : hors de l'état de la partie
        unset($session['exclus'], $session['etatPartage'], $session['ouverteAnnoncee']);
        if (isset($session['rendezVous'])) {
            $session['rendezVous'] = AttenteRendezVous::publique($session); // #501 : titre et heure
        }
        // Informations réparties (#257) : jamais l'attribution (qui détient quoi), seulement les éléments partagés
        if (isset($session['repartition']) && \is_array($session['repartition'])) {
            $session['repartition'] = Repartition::publique($session['repartition']);
        }

        return $session;
    }
}
