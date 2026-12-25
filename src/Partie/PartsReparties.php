<?php

namespace App\Partie;

use App\TempsReel\Presence;

/**
 * Suites d'un changement des parts d'une partie (#257, {@see Repartition}) : `partie.part` → `{ joueurs }` prévient les
 * joueurs concernés, sans aucun contenu. À appeler sous le verrou de la partie ({@see Parties::sousVerrou()}).
 */
final class PartsReparties
{
    public function __construct(
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
        private readonly Presence $presence,
        private readonly Horloge $horloge,
    ) {
    }

    /** Prévient les joueurs dont la part a changé (#257) : leurs noms seulement, jamais le contenu. */
    public function prevenir(string $sessionId, array $session, array $visiteurs): void
    {
        $noms = [];
        foreach ($visiteurs as $visiteur) {
            $index = LecturePartie::indexJoueur($session, $visiteur);
            if (null !== $index) {
                $noms[] = (string) $session['players'][$index]['name'];
            }
        }
        if ([] !== $noms) {
            $this->canal->publier($sessionId, $session, 'partie.part', ['joueurs' => $noms]);
        }
    }

    /**
     * Présence constatée par le serveur (hub) : absences tenues à jour, part des absents redistribuée. Enregistre et
     * prévient si quelque chose change. Hub muet : rien ne change.
     */
    public function constaterPresence(string $sessionId, array $session): array
    {
        $abonnes = $this->presence->abonnes(CanalPartie::sessionTopic($sessionId));
        if (null === $abonnes) {
            return $session;
        }
        $noms = array_filter(array_map(static fn (array $p): mixed => $p['joueur'] ?? null, $abonnes), 'is_string');
        $presents = [];
        foreach ($session['players'] as $joueur) {
            if (\in_array($joueur['name'], $noms, true)) {
                $presents[] = $joueur['visiteur'];
            }
        }
        $avant = $session['repartition'];
        $r = Repartition::redistribuer($avant, array_column($session['players'], 'visiteur'), $presents, $this->horloge->maintenant());
        if ($r['repartition'] != $avant) {
            $session['repartition'] = $r['repartition'];
            $session = $this->enregistrement->enregistrer($sessionId, $session);
            $this->prevenir($sessionId, $session, $r['changes']);
        }

        return $session;
    }
}
