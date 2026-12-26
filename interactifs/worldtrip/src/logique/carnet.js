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
 * mission en cours), bornée à TAILLE_MEMOIRE (les plus vieilles explications cèdent la place). La version 2 est relue telle
 * quelle (aucune mission).
 * Version 4 (#484) : la même, plus `options.parleSeul` (le compagnon parle de lui-même, vrai par défaut). La version 3
 * est relue telle quelle (réglage par défaut). `options.touchesVues` (#513, sans changer de version) : le rappel des
 * touches a déjà été montré déplié (absent : faux) ; `options.conseils` (#582, de même) : bulles du tutoriel (absent : vrai).
 * Version 5 (#492) : la même, plus `carnet.decouverts` : lieux nommés d'une grande scène découverts à pied (plan,
 * `lieux` ; src/logique/carte.js), destinations possibles du voyage rapide. En mémoire, un masque de bits par
 * destination, dans l'ordre du voyage (bit i : i-ième lieu de sa scène ; 13 lieux sur Marseille tiennent en 2 octets
 * au lieu de 250) : `decouverts: [8191, 0]`. Dans le jeu, des clés « rang/lieu » ('0/hotel-de-ville'). Les lieux d'une
 * scène ne se réordonnent donc pas (on en ajoute à la fin ; au plus MAX_LIEUX). La version 4 est relue telle quelle
 * (aucun lieu découvert). `carnet.nouveaux` (#685, sans changer de version) : ceux dont la page de monument n'a pas encore été
 * ouverte, même masque ; absent : aucun.
 * Version 6 (#574) : la même, plus `niveau` : dernier niveau de difficulté joué seul (coché à la reprise), ou null. Une
 * mémoire d'avant vient d'un voyage où tout était là : `niveauAvant` (le niveau le plus complet) dès qu'un lieu est
 * visité. Le carnet et les missions de tous les niveaux y sont ensemble : la lire et l'écrire avec le voyage de tous les
 * niveaux (src/logique/choix-niveau.js, voyageComplet()).
 * Version 1 (lot 1, #373) relue : { version: 1, carnet: { lieux: ['marche'], objets: ['objet1', 'objet2'] } }.
 */
import { borner, lireSuivi, suiviAEcrire } from './missions.js';
import { REGLAGES } from './qualite.js';

export const VERSION = 6;
/** Versions relues comme la dernière (ce qui leur manque prend sa valeur par défaut). */
const RECENTES = [2, 3, 4, 5, VERSION];
/**
 * Taille gardée sous la limite de Navinum (4 096 octets de JSON) : 1 Ko reste aux écrans déjà vus (`api.dejaVu`, #581),
 * sinon un joueur au carnet bien rempli reverrait le tutoriel à chaque visite.
 */
export const TAILLE_MEMOIRE = 3000;
/** Version 1 : le marché et ses deux objets, aux emplacements du lot 1. */
const LOT1 = { lieu: 'marche', objets: { objet1: 'devant-citrons', objet2: 'pres-fontaine' } };
export const SENSIBILITES = [1, 2, 3, 4, 5];
/** Lieux nommés d'une scène gardés dans le masque de bits de la mémoire (version 5). */
export const MAX_LIEUX = 30;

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
    /** Rappel des touches déjà montré (#513) : déplié au premier lancement seulement, replié ensuite. */
    touchesVues: false,
    /** Conseils dans le jeu (#582) : bulles de la première fois ; faux : coupées par « Plus de conseils » ou le menu. */
    conseils: true,
    /** Sons du jeu (super course). */
    sons: true,
};

/** Clé d'une destination du voyage (lieu du carnet) et d'un objet de cette destination. */
export const cleLieu = (destination) => `${destination.rang}/${destination.scene.id}`;
export const cleObjet = (destination, emplacement) => `${cleLieu(destination)}/${emplacement}`;
/** Clé d'un lieu nommé découvert (#492) : rang de la destination et identifiant du lieu de sa scène. */
export const cleDecouvert = (destination, lieu) => `${destination.rang}/${lieu}`;

/** Tous les lieux et objets du voyage, dans l'ordre du jeu. */
export function clesDuVoyage(voyage) {
    return {
        lieux: voyage.map(cleLieu),
        objets: voyage.flatMap((d) => d.points.filter((p) => p.type === 'objet').map((p) => cleObjet(d, p.id))),
        decouverts: voyage.flatMap((d) => lieuxDe(d).map((l) => cleDecouvert(d, l.id))),
    };
}

/** Lieux nommés de la scène d'une destination gardés en mémoire (les MAX_LIEUX premiers). */
const lieuxDe = (d) => (Array.isArray(d.scene.lieux) ? d.scene.lieux : []).slice(0, MAX_LIEUX);

/** Masques de bits de la mémoire → clés « rang/lieu » ; une valeur abîmée ne découvre rien. */
function lireDecouverts(masques, voyage) {
    if (!Array.isArray(masques)) return [];
    return voyage.flatMap((d, rang) => {
        const m = masques[rang];
        if (!Number.isInteger(m) || m < 0) return [];
        return lieuxDe(d).filter((_, i) => Math.floor(m / 2 ** i) % 2 === 1).map((l) => cleDecouvert(d, l.id));
    });
}

/** Clés « rang/lieu » → un masque de bits par destination du voyage. */
function masquesDecouverts(cles, voyage) {
    return voyage.map((d) => lieuxDe(d).reduce((m, l, i) => (cles.includes(cleDecouvert(d, l.id)) ? m + 2 ** i : m), 0));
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

/**
 * Mémoire lue (ou null) et voyage de la configuration → { carnet, destination, options, missions, dernierNiveau } sûrs.
 * `dernierNiveau` n'est pas comparé aux niveaux proposés (niveauDeDepart() s'en charge) ; `niveauAvant` : celui d'une
 * mémoire d'avant la version 6.
 */
export function lireMemoire(memoire, voyage, { niveauAvant = null } = {}) {
    const m = memoire && typeof memoire === 'object' ? memoire : {};
    const o = m.options && typeof m.options === 'object' ? m.options : {};
    const connus = clesDuVoyage(voyage);
    const recente = RECENTES.includes(m.version);
    const lu = recente ? (m.carnet && typeof m.carnet === 'object' ? m.carnet : {}) : carnetLot1(m.carnet, voyage);
    const destination = recente && Number.isInteger(m.destination) && m.destination >= 0 && m.destination < voyage.length
        ? m.destination : 0;
    const lieux = listeConnue(lu.lieux, connus.lieux);
    const niveau = typeof m.niveau === 'string' && m.niveau ? m.niveau : null;
    return {
        missions: lireSuivi(recente && m.version >= 3 ? m.missions : null, voyage),
        dernierNiveau: m.version === VERSION ? niveau : lieux.length ? niveauAvant : null,
        carnet: {
            lieux,
            objets: listeConnue(lu.objets, connus.objets),
            decouverts: recente && m.version >= 5 ? lireDecouverts(lu.decouverts, voyage) : [],
            ...avecNouveaux(recente ? lireDecouverts(lu.nouveaux, voyage) : []),
        },
        destination,
        options: {
            qualite: REGLAGES.includes(o.qualite) ? o.qualite : OPTIONS_PAR_DEFAUT.qualite,
            sensibilite: SENSIBILITES.includes(o.sensibilite) ? o.sensibilite : OPTIONS_PAR_DEFAUT.sensibilite,
            inverser: o.inverser === true,
            reduit: typeof o.reduit === 'boolean' ? o.reduit : null,
            couleur: Number.isInteger(o.couleur) && o.couleur >= 1 && o.couleur <= 6 ? o.couleur : OPTIONS_PAR_DEFAUT.couleur,
            parleSeul: o.parleSeul !== false,
            touchesVues: o.touchesVues === true,
            conseils: o.conseils !== false,
            sons: o.sons !== false,
        },
    };
}

/** Durée (min) pendant laquelle rouvrir le jeu dans une ville déjà visitée est une reprise (page rechargée, réseau coupé, #670). */
export const DUREE_REPRISE = 10;
const enMinutes = (ms) => Math.floor(ms / 60000);

/** La mémoire lue a-t-elle été écrite il y a moins de DUREE_REPRISE min ? `maintenant` : Date.now(). */
export function estRecente(memoire, maintenant) {
    const age = enMinutes(maintenant) - (Number.isInteger(memoire?.quand) ? memoire.quand : -Infinity);
    return age >= 0 && age < DUREE_REPRISE;
}

/**
 * { carnet, destination, options, missions, voyage, dernierNiveau } → objet à écrire par api.memoire.ecrire(), sous TAILLE_MEMOIRE.
 * `voyage` (#492) : pour les masques des lieux découverts (sans lui, aucun n'est écrit). `maintenant` (Date.now()) : date
 * l'écriture (estRecente()).
 */
export function memoireAEcrire({ carnet, destination, options, missions, voyage = [], dernierNiveau = null }, maintenant = null) {
    return borner({
        version: VERSION,
        destination,
        carnet: {
            lieux: [...carnet.lieux], objets: [...carnet.objets], decouverts: masquesDecouverts(carnet.decouverts ?? [], voyage),
            ...(carnet.nouveaux?.length ? { nouveaux: masquesDecouverts(carnet.nouveaux, voyage) } : {}),
        },
        options: { ...options },
        missions: suiviAEcrire(missions ?? { reussies: [], enCours: null }),
        niveau: dernierNiveau,
        ...(maintenant === null ? {} : { quand: enMinutes(maintenant) }),
    }, TAILLE_MEMOIRE);
}

/**
 * Voyage commencé sans joueur (`visite`) réuni à celui du joueur qui arrive (`joueur`), tous deux lus par lireMemoire() (#677).
 * Rien ne se perd dans le carnet ; missions et réglages sont ceux du joueur. Destination : la sienne, sauf si `memeVille` (il
 * revient de la connexion demandée ici), et jamais aux dépens d'une mission en cours, qui se joue dans sa ville.
 */
export function reunir(joueur, visite, voyage, { memeVille = false } = {}) {
    const connus = clesDuVoyage(voyage);
    const ensemble = (cle) => connus[cle].filter((c) => joueur.carnet[cle].includes(c) || visite.carnet[cle].includes(c));
    const ici = memeVille && !joueur.missions.enCours;
    return {
        ...joueur,
        carnet: {
            lieux: ensemble('lieux'), objets: ensemble('objets'), decouverts: ensemble('decouverts'),
            ...avecNouveaux(connus.decouverts.filter((c) => [joueur, visite].some((v) => v.carnet.nouveaux?.includes(c)))),
        },
        destination: ici ? visite.destination : joueur.destination,
        dernierNiveau: (ici ? visite.dernierNiveau : null) ?? joueur.dernierNiveau ?? visite.dernierNiveau,
    };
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

/** Lieux nommés `ids` de `destination` découverts (#492, sans doublon, dans l'ordre du voyage). Rend un nouveau carnet. */
export function decouvrir(carnet, destination, ids, voyage) {
    const cles = ids.map((id) => cleDecouvert(destination, id));
    const deja = carnet.decouverts ?? [];
    return { ...carnet, decouverts: clesDuVoyage(voyage).decouverts.filter((c) => cles.includes(c) || deja.includes(c)) };
}

/** `nouveaux` (#685) : absent du carnet quand il n'y a rien de nouveau. */
const avecNouveaux = (cles) => (cles.length ? { nouveaux: cles } : {});

/** Lieux `ids` de `destination` dont la page vient d'arriver, pas encore ouverte (pastille du carnet). Rend un nouveau carnet. */
export const marquerNouveaux = (carnet, destination, ids) => ({
    ...carnet, ...avecNouveaux([...new Set([...(carnet.nouveaux ?? []), ...ids.map((id) => cleDecouvert(destination, id))])]),
});

/** Page ouverte : ses lieux `ids` ne sont plus nouveaux. Le même carnet s'ils ne l'étaient pas. */
export function marquerLus(carnet, rang, ids) {
    const lues = ids.map((id) => `${rang}/${id}`);
    if (!carnet.nouveaux?.some((c) => lues.includes(c))) return carnet;
    const { nouveaux, ...reste } = carnet;
    return { ...reste, ...avecNouveaux(nouveaux.filter((c) => !lues.includes(c))) };
}

/** Lieux nommés de `destination` déjà découverts : leurs identifiants (plan, `lieux`). */
export function decouvertsDe(carnet, destination) {
    const prefixe = `${destination.rang}/`;
    return (carnet.decouverts ?? []).filter((c) => c.startsWith(prefixe)).map((c) => c.slice(prefixe.length));
}

/** Objets de `destination` déjà dans le carnet : leurs identifiants de points (emplacements). */
export function ramassesDe(carnet, destination) {
    const prefixe = `${cleLieu(destination)}/`;
    return carnet.objets.filter((id) => id.startsWith(prefixe)).map((id) => id.slice(prefixe.length));
}

/**
 * Objets de `destination` : { faites (ramassés), total } (capsule des compteurs du HUD, #513). Ceux d'un autre niveau de
 * difficulté, gardés dans le carnet, ne comptent pas (#574).
 */
export function objetsDe(carnet, destination) {
    const ramasses = ramassesDe(carnet, destination);
    const objets = destination.points.filter((p) => p.type === 'objet');
    return { faites: objets.filter((p) => ramasses.includes(p.id)).length, total: objets.length };
}

/** Compte des objets d'une destination en texte : « 1/2 ». */
export function compteObjets(carnet, destination) {
    const { faites, total } = objetsDe(carnet, destination);
    return `${faites}/${total}`;
}

/** Mouvements réduits en vigueur : le choix du joueur, sinon celui de l'appareil. */
export function mouvementsReduits(options, appareil) {
    return options.reduit ?? appareil;
}

/** Sensibilité 1 à 5 → radians par pixel de glissement (3 = 0,005, la valeur de camera.orbiter()). */
export function radiansParPixel(sensibilite) {
    return 0.005 * 1.5 ** (sensibilite - 3);
}
