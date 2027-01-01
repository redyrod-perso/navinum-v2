/*
 * La conversation continue dans la même fenêtre (#712), sans DOM ni moteur 3D (testé par `npm test`) : tant que la suite se passe au même
 * endroit, le joueur n'a pas à retoucher le personnage ou l'objet. Rien à régler par ville ni par mission : tout vient de l'état réel,
 * par marquesDeMission(), la source de la ligne « À faire » et de Lou (#708).
 */
import { marquesDeMission, missionAuPoint } from './missions.js';

/**
 * L'étape en cours, si elle se joue au point `point` et maintenant (rien à trouver ni à voir avant) : { mission, etape }, ou null.
 * `carnet` : { ramasses, decouverts } de la destination, et `equipe`, les trouvailles de l'équipe (ou null) ; pour suiteApresEtape(), `recus` :
 * de même, mais seulement ce qui vaut à toutes les étapes (objets reçus de l'équipe, #770).
 */
export function etapeIci(destination, point, suivi, { ramasses = [], decouverts = [], equipe = null } = {}) {
    if (!suivi.enCours || marquesDeMission(destination, suivi, ramasses, decouverts, equipe).cible !== point.id) return null;
    return { mission: destination.missions.find((m) => m.id === suivi.enCours.id), etape: suivi.enCours.etape };
}

/**
 * Après l'étape `rang` de `mission`, réussie au point `point` : { type } = 'etape' (la suivante, ici : `mission`, `etape`), 'fiche'
 * (l'objet devant lequel elle se jouait reste à ramasser), 'fin' (la mission est finie) ou 'bouger' (la suite est ailleurs).
 * `fini` : l'équipe a fini la mission entre-temps. À plusieurs, le verdict peut arriver avant l'état de la partie : `suivi` est
 * alors encore à l'étape `rang`, et ce que l'équipe a trouvé pour elle ne vaut pas pour la suivante.
 */
export function suiteApresEtape(destination, point, { mission, rang }, suivi, { fini = false, ...carnet } = {}) {
    const finie = fini || rang === mission.etapes.length - 1;
    const { enCours } = suivi;
    const enRetard = enCours?.id === mission.id && enCours.etape <= rang;
    const ici = finie ? null : enRetard
        ? etapeIci(destination, point, { ...suivi, enCours: { ...enCours, etape: rang + 1, essais: [] } }, { ...carnet, equipe: carnet.recus ?? null })
        : etapeIci(destination, point, suivi, carnet);
    if (ici) return { type: 'etape', ...ici };
    if (point.type === 'objet' && !(carnet.ramasses ?? []).includes(point.id)) return { type: 'fiche' };
    return { type: finie ? 'fin' : 'bouger' };
}

/** Bouton qui mène à cette suite. */
export function texteDeLaSuite({ type, mission, etape }) {
    if (type === 'etape') return ['collecte', 'mini-jeu'].includes(mission.etapes[etape].type) ? 'Continuer' : 'Question suivante';
    return { fiche: 'Voir l’objet', fin: 'Terminer la mission', bouger: 'J’y vais' }[type];
}

/** Mission finie au point `point` : celle que ce personnage a encore à confier, ou null. `suivi` : suiviDesOffres(). */
export const autreMissionIci = (destination, point, suivi, ramasses = []) => (suivi.enCours ? null : missionAuPoint(destination, point, suivi, ramasses)?.offre ?? null);
