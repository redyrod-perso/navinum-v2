/*
 * Carnet de voyage et réglages du joueur, gardés par `api.memoire` (un objet JSON de 4 Ko au plus, propre au joueur et
 * à l'interactif). Sans DOM (testé par `npm test`). La mémoire lue vient de Navinum : tout est revérifié, une valeur
 * inconnue ou abîmée est ignorée.
 *
 * Mémoire : { version: 1, carnet: { lieux: ['marche'], objets: ['objet1'] }, options: { … } }
 */
import { REGLAGES } from './qualite.js';

export const VERSION = 1;
/** Lot 1 : une seule destination et deux objets. */
export const LIEUX = ['marche'];
export const OBJETS = ['objet1', 'objet2'];
export const SENSIBILITES = [1, 2, 3, 4, 5];

export const OPTIONS_PAR_DEFAUT = {
    qualite: 'auto',
    /** Vitesse de la caméra, de 1 (lente) à 5 (rapide). */
    sensibilite: 3,
    inverser: false,
    /** Mouvements réduits : null = suivre l'appareil (prefers-reduced-motion). */
    reduit: null,
    /** Couleur du personnage : n de --nv-joueur-n (1 à 6). */
    couleur: 3,
};

const listeConnue = (valeur, connus) => (Array.isArray(valeur) ? connus.filter((id) => valeur.includes(id)) : []);

/** Mémoire lue (ou null) → { carnet, options } sûrs. */
export function lireMemoire(memoire) {
    const m = memoire && typeof memoire === 'object' ? memoire : {};
    const o = m.options && typeof m.options === 'object' ? m.options : {};
    return {
        carnet: { lieux: listeConnue(m.carnet?.lieux, LIEUX), objets: listeConnue(m.carnet?.objets, OBJETS) },
        options: {
            qualite: REGLAGES.includes(o.qualite) ? o.qualite : OPTIONS_PAR_DEFAUT.qualite,
            sensibilite: SENSIBILITES.includes(o.sensibilite) ? o.sensibilite : OPTIONS_PAR_DEFAUT.sensibilite,
            inverser: o.inverser === true,
            reduit: typeof o.reduit === 'boolean' ? o.reduit : null,
            couleur: Number.isInteger(o.couleur) && o.couleur >= 1 && o.couleur <= 6 ? o.couleur : OPTIONS_PAR_DEFAUT.couleur,
        },
    };
}

/** { carnet, options } → objet à écrire par api.memoire.ecrire(). */
export function memoireAEcrire({ carnet, options }) {
    return { version: VERSION, carnet: { lieux: [...carnet.lieux], objets: [...carnet.objets] }, options: { ...options } };
}

/** Ajoute un lieu visité ou un objet ramassé (sans doublon, dans l'ordre du jeu). Rend un nouveau carnet. */
export function visiter(carnet, lieu) {
    return { ...carnet, lieux: LIEUX.filter((id) => id === lieu || carnet.lieux.includes(id)) };
}
export function ramasser(carnet, objet) {
    return { ...carnet, objets: OBJETS.filter((id) => id === objet || carnet.objets.includes(id)) };
}

/** Compteur du HUD : « 1/2 ». */
export function compteObjets(carnet) {
    return `${carnet.objets.length}/${OBJETS.length}`;
}

/** Mouvements réduits en vigueur : le choix du joueur, sinon celui de l'appareil. */
export function mouvementsReduits(options, appareil) {
    return options.reduit ?? appareil;
}

/** Sensibilité 1 à 5 → radians par pixel de glissement (3 = 0,005, la valeur de camera.orbiter()). */
export function radiansParPixel(sensibilite) {
    return 0.005 * 1.5 ** (sensibilite - 3);
}
