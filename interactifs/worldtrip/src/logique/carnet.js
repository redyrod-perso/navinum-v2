/*
 * Carnet de voyage et réglages du joueur, gardés par `api.memoire` (un objet JSON de 4 Ko au plus, propre au joueur et
 * à l'interactif). Sans DOM (testé par `npm test`). La mémoire lue vient de Navinum : tout est revérifié, une valeur
 * inconnue ou abîmée est ignorée.
 *
 * Mémoire, version 2 (#387) : { version: 2, destination: 1, carnet: { lieux: ['0/marche'],
 * objets: ['0/marche/devant-citrons'] }, options: { … } }. Un lieu est une destination (rang/scène), un objet est
 * identifié par sa destination et son emplacement : un objet ou une destination qui ne sont plus dans la configuration
 * sont ignorés. `destination` : rang de la destination où le joueur s'est arrêté (reprise).
 * Version 3 (#392) : la même, plus `missions` (src/logique/missions.js : missions réussies, explications découvertes,
 * mission en cours), bornée à 4 Ko (les plus vieilles explications cèdent la place). La version 2 est relue telle
 * quelle (aucune mission).
 * Version 4 (#484) : la même, plus `options.parleSeul` (le compagnon parle de lui-même, vrai par défaut). La version 3
 * est relue telle quelle (réglage par défaut).
 * Version 1 (lot 1, #373) relue : { version: 1, carnet: { lieux: ['marche'], objets: ['objet1', 'objet2'] } }.
 */
import { borner, lireSuivi, suiviAEcrire } from './missions.js';
import { REGLAGES } from './qualite.js';

export const VERSION = 4;
/** Taille gardée sous la limite de Navinum (4 096 octets de JSON). */
export const TAILLE_MEMOIRE = 4000;
/** Version 1 : le marché et ses deux objets, aux emplacements du lot 1. */
const LOT1 = { lieu: 'marche', objets: { objet1: 'devant-citrons', objet2: 'pres-fontaine' } };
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
    /** Le compagnon de voyage parle de lui-même (#484) ; faux : seulement quand on le lui demande. */
    parleSeul: true,
};

/** Clé d'une destination du voyage (lieu du carnet) et d'un objet de cette destination. */
export const cleLieu = (destination) => `${destination.rang}/${destination.scene.id}`;
export const cleObjet = (destination, emplacement) => `${cleLieu(destination)}/${emplacement}`;

/** Tous les lieux et objets du voyage, dans l'ordre du jeu. */
export function clesDuVoyage(voyage) {
    return {
        lieux: voyage.map(cleLieu),
        objets: voyage.flatMap((d) => d.points.filter((p) => p.type === 'objet').map((p) => cleObjet(d, p.id))),
    };
}

const listeConnue = (valeur, connus) => (Array.isArray(valeur) ? connus.filter((id) => valeur.includes(id)) : []);

/** Carnet de la version 1 → clés de la version 2 (le marché en première destination). */
function carnetLot1(carnet, voyage) {
    const premiere = voyage[0];
    if (!premiere || premiere.scene.id !== LOT1.lieu || !carnet || typeof carnet !== 'object') return { lieux: [], objets: [] };
    const lieux = Array.isArray(carnet.lieux) && carnet.lieux.includes(LOT1.lieu) ? [cleLieu(premiere)] : [];
    const objets = (Array.isArray(carnet.objets) ? carnet.objets : [])
        .filter((id) => Object.hasOwn(LOT1.objets, id)).map((id) => cleObjet(premiere, LOT1.objets[id]));
    return { lieux, objets };
}

/** Mémoire lue (ou null) et voyage de la configuration → { carnet, destination, options, missions } sûrs. */
export function lireMemoire(memoire, voyage) {
    const m = memoire && typeof memoire === 'object' ? memoire : {};
    const o = m.options && typeof m.options === 'object' ? m.options : {};
    const connus = clesDuVoyage(voyage);
    const recente = [2, 3, VERSION].includes(m.version);
    const lu = recente ? (m.carnet && typeof m.carnet === 'object' ? m.carnet : {}) : carnetLot1(m.carnet, voyage);
    const destination = recente && Number.isInteger(m.destination) && m.destination >= 0 && m.destination < voyage.length
        ? m.destination : 0;
    return {
        missions: lireSuivi(m.version === 3 || m.version === VERSION ? m.missions : null, voyage),
        carnet: { lieux: listeConnue(lu.lieux, connus.lieux), objets: listeConnue(lu.objets, connus.objets) },
        destination,
        options: {
            qualite: REGLAGES.includes(o.qualite) ? o.qualite : OPTIONS_PAR_DEFAUT.qualite,
            sensibilite: SENSIBILITES.includes(o.sensibilite) ? o.sensibilite : OPTIONS_PAR_DEFAUT.sensibilite,
            inverser: o.inverser === true,
            reduit: typeof o.reduit === 'boolean' ? o.reduit : null,
            couleur: Number.isInteger(o.couleur) && o.couleur >= 1 && o.couleur <= 6 ? o.couleur : OPTIONS_PAR_DEFAUT.couleur,
            parleSeul: o.parleSeul !== false,
        },
    };
}

/** { carnet, destination, options, missions } → objet à écrire par api.memoire.ecrire(), sous TAILLE_MEMOIRE. */
export function memoireAEcrire({ carnet, destination, options, missions }) {
    return borner({
        version: VERSION,
        destination,
        carnet: { lieux: [...carnet.lieux], objets: [...carnet.objets] },
        options: { ...options },
        missions: suiviAEcrire(missions ?? { reussies: [], enCours: null }),
    }, TAILLE_MEMOIRE);
}

/** Ajoute un lieu visité ou un objet ramassé (sans doublon, dans l'ordre du voyage). Rend un nouveau carnet. */
export function visiter(carnet, destination, voyage) {
    const cle = cleLieu(destination);
    return { ...carnet, lieux: clesDuVoyage(voyage).lieux.filter((id) => id === cle || carnet.lieux.includes(id)) };
}
export function ramasser(carnet, destination, emplacement, voyage) {
    const cle = cleObjet(destination, emplacement);
    return { ...carnet, objets: clesDuVoyage(voyage).objets.filter((id) => id === cle || carnet.objets.includes(id)) };
}

/** Objets de `destination` déjà dans le carnet : leurs identifiants de points (emplacements). */
export function ramassesDe(carnet, destination) {
    const prefixe = `${cleLieu(destination)}/`;
    return carnet.objets.filter((id) => id.startsWith(prefixe)).map((id) => id.slice(prefixe.length));
}

/** Compteur du HUD pour une destination : « 1/2 ». */
export function compteObjets(carnet, destination) {
    const total = destination.points.filter((p) => p.type === 'objet').length;
    return `${ramassesDe(carnet, destination).length}/${total}`;
}

/** Mouvements réduits en vigueur : le choix du joueur, sinon celui de l'appareil. */
export function mouvementsReduits(options, appareil) {
    return options.reduit ?? appareil;
}

/** Sensibilité 1 à 5 → radians par pixel de glissement (3 = 0,005, la valeur de camera.orbiter()). */
export function radiansParPixel(sensibilite) {
    return 0.005 * 1.5 ** (sensibilite - 3);
}
