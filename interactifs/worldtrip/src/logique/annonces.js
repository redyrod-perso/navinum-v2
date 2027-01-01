/*
 * Temps forts d'une mission (#769), sans DOM (testé par `npm test`) : ce que disent l'écran de la mission réussie, la carte de la mission
 * proposée et les notifications d'équipe. Leur file d'attente, dans l'ordre, est celle des avis (src/logique/avis.js). Affichage :
 * src/ecrans/annonces.js et src/ecrans/missions.js. Rien de propre à une ville : tout vient de la configuration.
 */
import { apportDeLaNouvelle, dansLaPhrase } from './objectif.js';

/** Temps d'affichage du bandeau « Nouvelle mission » (ms). */
export const DUREE_BANDEAU = 4000;

/** « vous deux », ou « toute l’équipe ». */
const tous = (presents) => (presents === 2 ? 'vous deux' : 'toute l’équipe');

/** « Mathurin, pêcheur breton ». */
const nomEtMetier = ({ nom, metier }) => [nom, metier].filter(Boolean).join(', ');

/**
 * « Et maintenant ? » de l'écran de la mission réussie : { etiquette, titre, texte }. `objectif` : objectifCourant(), la mission comptée ;
 * `derniere` : elle termine le niveau, `photo` : la ville a une photo souvenir.
 */
export function suiteDeLaMission(objectif, { derniere = false, photo = false } = {}) {
    const lieu = objectif.texte.slice(objectif.action.length); // « · Cours Richard », ou rien
    // L'équipe a commencé la suivante pendant que ce joueur était occupé
    if (objectif.rang !== undefined) return { etiquette: 'Mission déjà commencée', titre: objectif.mission.titre, texte: objectif.texte };
    if (derniere) {
        return { etiquette: 'Et maintenant ?', titre: photo ? 'La photo souvenir' : 'Le bilan du niveau', texte: 'Toutes les missions de ce niveau sont réussies.' };
    }
    if (objectif.type === 'offre') {
        return { etiquette: 'Prochaine mission', titre: objectif.mission.titre, texte: `Va voir ${nomEtMetier((objectif.but ?? objectif.cible).donnees)}${lieu}` };
    }
    if (objectif.pour) { // un monument à découvrir en allant voir le personnage suivant (#759)
        const { mission, pnj } = objectif.pour;
        return { etiquette: 'Prochaine mission', titre: mission.titre, texte: `Va voir ${nomEtMetier(pnj)}. En chemin : ${dansLaPhrase(objectif.cible.donnees.nom)}` };
    }
    return { etiquette: 'Et maintenant ?', titre: objectif.action, texte: lieu.replace(' · ', '') };
}

/** « Avec Armand, pilote · 4 étapes ». `pnj` : le point du personnage. */
export function resumeDeLaMission(mission, pnj, { metier = true } = {}) {
    const n = mission.etapes.length;
    const qui = pnj ? `Avec ${metier ? nomEtMetier(pnj.donnees) : pnj.donnees.nom} · ` : '';
    return `${qui}${n} étape${n > 1 ? 's' : ''}`;
}

/** Textes de la carte d'une mission proposée. `p` : propositionALEquipe(). Rend { qui, suite } : `suite`, ce que fait le bouton, ou qui l'on attend. */
export function textesDeLaProposition({ par, moi, lancer, leader, presents }) {
    const qui = moi ? 'Tu proposes cette mission' : `${par} propose une mission à l’équipe`;
    if (lancer) return { qui, suite: `C’est toi qui décides : elle commencera pour ${tous(presents)}.` };
    return { qui, suite: leader ? `${leader} la lance pour ${tous(presents)}` : 'En attente du leader' };
}

/**
 * Avancée d'un coéquipier ({ type: 'etape' | 'objet' | 'lieu', joueur }) en notification : { titre, detail }, ou null (rien qui compte pour
 * l'étape). `m` : missionDuGroupe(), déjà à l'étape suivante pour une étape réussie.
 */
export function notificationDe(nouvelle, m, presents) {
    const apport = apportDeLaNouvelle(nouvelle, { mission: m.mission, rang: m.etape });
    if (!apport) return null;
    const fait = { etape: `a ${nouvelle.passee ? 'passé' : 'réussi'} l’étape ${m.etape}`, objet: `a trouvé ${apport.quoi}`, lieu: `a vu ${apport.quoi}` }[nouvelle.type];
    return { titre: `${nouvelle.joueur} ${fait} !`, detail: `Ça compte pour ${tous(presents)}.` };
}
