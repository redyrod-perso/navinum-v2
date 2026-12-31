/*
 * Le compagnon de voyage (#484) : un personnage du jeu (pas un bot Navinum) qui suit le joueur, lui montre où
 * aller et parle dans une bulle. Il guide sans jamais jouer : il ne ramasse rien, ne répond jamais et ne connaît pas
 * les solutions (elles restent sur le serveur). Sans DOM ni moteur 3D (testé par `npm test`) : états et décisions ;
 * l'affichage est dans src/scene/monde.js (modèle) et src/ecrans/compagnon.js (bouton, bulle, panneau).
 *
 * Repère du jeu : voir deplacement.js. Le compagnon n'est jamais un obstacle pour le joueur (il n'est pas dans ses
 * obstacles) ; lui contourne les obstacles de la scène (trajet.js), les passants, les attelages et le joueur (mobiles.js, #784).
 */
import { VITESSE_COURSE, VITESSE_MARCHE, allure, avancer, ecartAngle, tournerVers } from './deplacement.js';
import { avancerParmi, ecarter, mobileJoueur, mobilesPres, toucheMobile } from './mobiles.js';
import { PORTEE, angleVers, distance } from './proximite.js';
import { chercherChemin, commandeVers, ligneLibre, nouveauTrajet, poursuivre, suivreTrajet } from './trajet.js';

/** Configuration par défaut (`compagnon` à la racine de la configuration, outils/schema.js). */
export const COMPAGNON_PAR_DEFAUT = { actif: true, nom: 'Lou' };
export const NOM_MAX = 20;

/** Distances (m) et délais (ms) du compagnon. */
export const SUIVI = {
    /** Il s'arrête à `pres` m du joueur, repart au-delà de `loin` m. */
    pres: 1.5,
    loin: 3,
    /** Au-delà de `perdu` m, ou coincé `coince` ms, il réapparaît derrière le joueur. */
    perdu: 15,
    coince: 3000,
    /**
     * En montrant le chemin, il attend le joueur resté à plus de `attente` m, et repart quand il est revenu à `reprise` m
     * (sans cet écart, il s'arrêtait et repartait sans cesse autour de 6 m, #673).
     */
    attente: 6,
    reprise: 4,
    /**
     * En montrant le chemin, elle reste à l'écran : hors du cadre depuis `horsVue` ms, elle revient à côté du joueur et montre de quel côté
     * aller, jusqu'à ce que l'endroit `devant` m plus loin sur le chemin soit à l'écran ; un pas de `pas` m qui l'en ferait sortir attend.
     */
    horsVue: 500,
    devant: 4,
    pas: 1,
    /** Il court quand le joueur court, ou quand il est à plus de `rattraper` m. */
    rattraper: 6,
    /** Distance de réapparition derrière le joueur. */
    reapparition: 2.5,
    /** À plusieurs (#691) : arrêté à moins de `gene` m d'un coéquipier arrêté, il se pousse à `ecart` m de lui. */
    gene: 0.7,
    ecart: 1.1,
};
/**
 * Sa place à côté du joueur, vue de la caméra (#713) : de côté et un peu devant (m), pour rester entier à l'écran, debout comme couché.
 * À l'arrêt, plus de `derriere` m derrière lui pendant `delai` ms, il y revient ; après `coince` ms sans pouvoir y aller, il y réapparaît.
 * Caché par le joueur (derrière lui vu de la caméra, à moins de `cache` m de côté) : il y revient presque aussitôt (`delaiCache` ms).
 */
export const A_COTE = { cote: 1, devant: 0.5, derriere: 0.6, delai: 600, coince: 1500, arrive: 0.2, cache: 0.5, delaiCache: 150 };
/** Il est plus mince que le joueur : pour s'y tenir, il lui faut 30 cm autour de lui (ligneLibre(), `marge`). */
const MARGE_PLACE = -0.05;
/** Ses places, [de côté, devant] (m), de la meilleure à la plus serrée : dans un angle de mur, il se range à la hauteur du joueur. */
const PLACES = [[A_COTE.cote, A_COTE.devant], [A_COTE.cote, 0], [A_COTE.cote, -0.5], [0.7, -0.5]];
/** Cercle du compagnon au sol (m), plus petit que celui du joueur. */
export const RAYON = 0.25;
/** Vitesses (m/s) : un peu plus vite que le joueur, pour le rattraper quand il marche ou court. */
export const VITESSE = { marche: VITESSE_MARCHE * 1.2, course: VITESSE_COURSE * 1.1 };
/** Hauteur de sa tête (m) : la bulle se place au-dessus. */
export const HAUTEUR_TETE = 1.35;

/** Durée (ms) des gestes, comme les animations de Lou (outils/blender/humains.py, src/personnages.json). */
export const GESTES = { saut: 800, non: 1000, oui: 700, signe: 1200, danse: 2000 };
/** Mouvements réduits : pas de saut ni de danse, un signe de tête. */
const SANS_MOUVEMENT = { saut: 'oui', danse: 'oui' };

/** Une parole spontanée toutes les `CADENCE` ms au plus ; une réponse à une demande passe toujours. */
export const CADENCE = 20000;
/** Montrer le chemin : une parole (« Je t'attends ! », « C'est à gauche ! ») toutes les `CADENCE_GUIDE` ms au plus. */
export const CADENCE_GUIDE = 45000;
/** Rien d'autre dans les `ANNONCE` ms qui suivent « Suis-moi ! ». */
const ANNONCE = 5000;
/** Erreurs à une même étape après lesquelles il propose un indice (« Tu veux un indice ? »). */
export const ERREURS_AVANT_INDICE = 2;
/** Joueur immobile hors d'un panneau pendant `IMMOBILE` ms : « Je te montre le chemin ? ». */
export const IMMOBILE = 45000;

/**
 * `compagnon` de la configuration, revérifié : `actif` (booléen, vrai par défaut), `nom` (1 à 20 caractères, « Lou »
 * par défaut). Une valeur invalide prend la valeur par défaut (signalée).
 */
export function lireCompagnon(valeur, signaler = () => {}) {
    const reglage = { ...COMPAGNON_PAR_DEFAUT };
    if (valeur === undefined || valeur === null) return reglage;
    if (typeof valeur !== 'object' || Array.isArray(valeur)) {
        signaler('compagnon : un objet est attendu');
        return reglage;
    }
    if (typeof valeur.actif === 'boolean') reglage.actif = valeur.actif;
    else if (valeur.actif !== undefined) signaler('compagnon.actif : un booléen est attendu');
    const nom = typeof valeur.nom === 'string' ? valeur.nom.trim() : '';
    if (nom && nom.length <= NOM_MAX) reglage.nom = nom;
    else if (valeur.nom !== undefined) signaler(`compagnon.nom : 1 à ${NOM_MAX} caractères`);
    return reglage;
}

/** Le compagnon est là : réglé actif. À plusieurs (#691), chacun a le sien, sur son écran seulement : rien n'en est envoyé aux autres. */
export const compagnonPresent = (reglage) => Boolean(reglage?.actif);

/* ------------------------------------------------------------------------------------------------------------
 * Déplacement : suivre, réapparaître, montrer le chemin
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Endroit où réapparaître : à SUIVI.reapparition m du joueur, sur un cercle de 16 directions, libre (obstacles,
 * limites), de préférence hors du champ de la caméra (`visible(point)` : faux hors de l'écran) et derrière le joueur
 * (à l'opposé de sa direction de marche ; `direction` : angle préféré, vu du joueur), et pas sur un coéquipier (`voisins`). Rend { x, z }, ou la position
 * du joueur si rien n'est libre.
 */
export function pointDeReapparition(joueur, { obstacles, limites, visible = () => false, voisins = [], direction = joueur.angle + Math.PI }) {
    const candidats = [];
    for (const rayon of [SUIVI.reapparition, SUIVI.pres, SUIVI.loin]) {
        for (let k = 0; k < 16; k++) {
            const a = joueur.angle + Math.PI + (k * Math.PI) / 8;
            const p = { x: joueur.x + Math.sin(a) * rayon, z: joueur.z + Math.cos(a) * rayon };
            // Libre, et rejoignable à pied depuis le joueur (pas derrière un mur)
            if (!ligneLibre(joueur, p, obstacles, limites)) continue;
            const derriere = Math.cos(a - direction); // 1 : dans la direction préférée
            const libre = voisins.every((v) => distance(v, p) >= SUIVI.gene);
            candidats.push({ p, score: (libre ? 20 : 0) + (visible(p) ? 0 : 10) + derriere + (rayon === SUIVI.reapparition ? 1 : 0) });
        }
    }
    if (!candidats.length) return { x: joueur.x, z: joueur.z };
    candidats.sort((a, b) => b.score - a.score);
    return candidats[0].p;
}

/**
 * Place { x, z, cote } à côté du joueur (A_COTE), pour une caméra tournée vers `lacet` : du côté `cote` (1 : à droite de l'écran), sinon de
 * l'autre, sinon plus près de lui (PLACES) ; null si des murs, des coéquipiers ou des passants immobiles prennent tout.
 */
export function placeACote(joueur, lacet, { obstacles, limites, voisins = [], mobiles = [], cote = 1 }) {
    for (const [large, devant] of PLACES) for (const c of [cote, -cote]) {
        const p = {
            x: joueur.x - Math.cos(lacet) * c * large + Math.sin(lacet) * devant,
            z: joueur.z + Math.sin(lacet) * c * large + Math.cos(lacet) * devant,
            cote: c,
        };
        // Un passant qui passe ne l'en chasse pas ; un passant immobile (mouvements réduits) garde sa place
        if (mobiles.some((m) => !m.vitesse && !m.joueur && toucheMobile(m, p.x, p.z, RAYON))) continue;
        if (voisins.every((v) => distance(v, p) >= SUIVI.gene) && ligneLibre(joueur, p, obstacles, limites, MARGE_PLACE)) return p;
    }
    return null;
}

/** Nouveau compagnon, à côté du joueur `joueur` { x, z, angle } (placeACote()), sinon en retrait : visible à l'arrivée, sans le cacher. */
export function nouveauCompagnon(joueur, contexte) {
    const p = placeACote(joueur, joueur.angle, contexte) ?? pointDeReapparition(joueur, { ...contexte, direction: joueur.angle - Math.PI * 0.6 });
    return {
        x: p.x,
        z: p.z,
        angle: joueur.angle,
        allure: 'repos',
        /** 'suivre' ou 'guider' (« Où aller ? ») */
        mode: 'suivre',
        /** Il marche vers le joueur (entre SUIVI.pres et SUIVI.loin, il garde son état : pas d'à-coups). */
        enMarche: false,
        /** Côté où il se tient (1 : à droite de l'écran), et depuis quand il est resté derrière le joueur arrêté (ms), ou null (#713). */
        cote: p.cote ?? 1,
        derriere: null,
        /** Depuis quand le joueur le cache à la caméra (ms), ou null. */
        cache: null,
        /** Trajet en cours (trajet.js), vers le joueur ou la cible ; `vers` : point visé quand il a été calculé. */
        trajet: null,
        vers: null,
        /** Dernière position où il a avancé, pour savoir s'il est coincé : { x, z, depuis }. */
        progres: null,
        /** Chemin en cours de calcul (#731) : { suite, vers, fini }, ou null ; `refus` : heure avant laquelle ne pas en chercher d'autre. */
        recherche: null,
        refus: 0,
        /** Guide en cours : { cible, attend, arrive } */
        guide: null,
        /** Dernier « attend » émis (ms) : pas deux paroles d'attente à moins de CADENCE_GUIDE ms (#673). */
        attenteDite: -Infinity,
        /** Parmi les passants (#784) : l'un d'eux le gêne, côté par où il le contourne, côtés où il s'en écarte (ecarter()), sa vitesse { x, z } à l'image d'avant (m/s). */
        gene: false,
        tour: null,
        cotes: undefined,
        allant: { x: 0, z: 0 },
        /** Geste en cours : { nom, jusqua } */
        geste: null,
        /** Point où il se pousse, pour ne pas rester sur un coéquipier (#691) : { x, z, jusqua } */
        ecart: null,
        /** Point qu'il montre en annonçant l'objectif (#690) : { x, z, jusqua } */
        regard: null,
    };
}

/** Fait jouer le geste `nom` (GESTES) ; mouvements réduits : saut et danse deviennent un signe de tête. */
export function faireGeste(c, nom, maintenant, { reduit = false } = {}) {
    const joue = reduit ? (SANS_MOUVEMENT[nom] ?? nom) : nom;
    if (!GESTES[joue]) return;
    c.geste = { nom: joue, jusqua: maintenant + GESTES[joue] };
}

/** Le compagnon reprend la position `p` (réapparition) : trajet et progrès oubliés. */
function teleporter(c, p, joueur) {
    c.x = p.x;
    c.z = p.z;
    c.angle = angleVers(c, joueur);
    c.trajet = null;
    c.vers = null;
    c.progres = null;
    c.refus = 0;
    if (c.mode !== 'guider') c.recherche = null; // vers le joueur : de là où il était, elle ne sert plus
}

/** Temps de calcul d'un chemin (ms) par image, au plus : une image de téléphone en dure 33. */
export const CALCUL = 6;
/** Sans chemin (ms) : délai avant d'en chercher un autre, au lieu de recommencer à chaque image (#731). */
export const REESSAI = 500;
/** Première étape si proche (m) qu'il la rejoint même collé à un mur (trajet.js, départ d'un chemin). */
const REPRISE = 1.6;

/**
 * Trajet vers `cible` : en ligne droite si elle est libre, sinon par la recherche de trajet.js jusqu'à `portee` m. Rend
 * le trajet, null si la cible est inaccessible, ou undefined tant que la recherche continue (`c.recherche`, #731) : elle avance de
 * CALCUL ms par image, pour que l'image ne se fige pas. Après un refus, pas de nouvelle recherche avant REESSAI ms.
 */
function trajetVers(c, cible, portee, { obstacles, limites, calcul }, maintenant) {
    if (distance(c, cible) <= portee || ligneLibre(c, cible, obstacles, limites)) {
        c.recherche = null;
        c.vers = { x: cible.x, z: cible.z };
        if (distance(c, cible) <= portee) return nouveauTrajet([], maintenant);
        const d = distance(c, cible);
        const t = (d - portee + 0.2) / d;
        return nouveauTrajet([{ x: c.x + (cible.x - c.x) * t, z: c.z + (cible.z - c.z) * t }], maintenant);
    }
    if (maintenant < c.refus) return null;
    c.recherche ??= { suite: chercherChemin(c, cible, { obstacles, limites, portee }), vers: { x: cible.x, z: cible.z }, fini: null };
    avancerRecherche(c, calcul);
    if (!c.recherche.fini) return undefined;
    const { fini: { etapes }, vers } = c.recherche;
    c.recherche = null;
    if (etapes === null) {
        c.refus = maintenant + REESSAI;
        return null;
    }
    c.vers = vers;
    // Il a pu bouger pendant la recherche : il reprend le chemin à l'étape la plus avancée qu'il atteint tout droit ; à défaut, il recommence
    let n = etapes.length - 1;
    while (n >= 0 && !ligneLibre(c, etapes[n], obstacles, limites)) n -= 1;
    if (n < 0 && etapes.length && distance(c, etapes[0]) > REPRISE) return undefined;
    return nouveauTrajet(etapes.slice(Math.max(n, 0)), maintenant);
}

/** La recherche en cours, s'il y en a une, avance de CALCUL ms. */
function avancerRecherche(c, calcul = CALCUL) {
    if (c.recherche && !c.recherche.fini) c.recherche.fini = poursuivre(c.recherche.suite, calcul);
}

/** Un pas vers `etape` à `vitesse` m/s : avance (collisions, rayon du compagnon) et se tourne. */
function marcherVers(c, etape, vitesse, dt, { obstacles, limites, mobiles = [] }) {
    const commande = commandeVers(c, etape);
    if (!commande.intensite) return 0;
    const ux = -commande.x;
    const uz = -commande.y;
    const pas = { x: ux * vitesse * dt, z: uz * vitesse * dt };
    const arrivee = mobiles.length ? avancerParmi(c, pas, { mobiles, obstacles, limites, rayon: RAYON, dt }, c.cotes, c.tour) : avancer(c, pas, obstacles, limites, RAYON);
    c.gene = Boolean(arrivee.gene);
    c.tour = arrivee.tour ?? null;
    const v = dt > 0 ? Math.hypot(arrivee.x - c.x, arrivee.z - c.z) / dt : 0;
    c.x = arrivee.x;
    c.z = arrivee.z;
    c.angle = tournerVers(c.angle, Math.atan2(ux, uz), dt);
    return v;
}

/**
 * Suit le trajet en cours vers `vers` (recalculé si `vers` a bougé de plus de 1 m) ; rend la vitesse (m/s), ou null
 * si le trajet est fini (arrivé ou coincé : `c.trajet` vaut alors null).
 */
function avancerSurTrajet(c, vers, portee, vitesse, { dt, maintenant, obstacles, limites, calcul, mobiles = [] }) {
    if (!c.trajet || !c.vers || distance(c.vers, vers) > 1) {
        const trajet = trajetVers(c, vers, portee, { obstacles, limites, calcul }, maintenant);
        if (trajet !== undefined) c.trajet = trajet;
        else if (!c.trajet) return 0; // il cherche encore : il attend sur place
        if (!c.trajet) return null;
    }
    const suite = suivreTrajet(c.trajet, c, maintenant, { mobiles, obstacles, limites, rayon: RAYON, gene: c.gene });
    if (!suite.etape) {
        c.trajet = null;
        return null;
    }
    return marcherVers(c, suite.etape, vitesse, dt, { obstacles, limites, mobiles });
}

/** Le joueur, arrêté, l'a dans son dos (vu de la caméra, où l'écran le coupe) depuis `delai` ms ? */
function resteDerriere(c, joueur, lacet, maintenant, delai) {
    const retard = (joueur.x - c.x) * Math.sin(lacet) + (joueur.z - c.z) * Math.cos(lacet);
    c.derriere = !(joueur.vitesse > 0.2) && retard > A_COTE.derriere ? c.derriere ?? maintenant : null;
    return c.derriere !== null && maintenant - c.derriere >= delai;
}

/** La caméra a tourné autour du joueur arrêté (tour d'arrivée, regard du joueur) : il est entre elle et lui, depuis A_COTE.delaiCache ms ? */
function resteCache(c, joueur, lacet, maintenant) {
    const [dx, dz] = [c.x - joueur.x, c.z - joueur.z];
    const devant = dx * Math.sin(lacet) + dz * Math.cos(lacet);
    const large = Math.abs(dx * Math.cos(lacet) - dz * Math.sin(lacet));
    c.cache = !(joueur.vitesse > 0.2) && devant > 0 && large < A_COTE.cache ? c.cache ?? maintenant : null;
    return c.cache !== null && maintenant - c.cache >= A_COTE.delaiCache;
}

/**
 * Rejoint sa place `place` à côté du joueur (#713), ou l'y accompagne : il vise un peu devant et règle son pas sur le sien. Rend sa vitesse,
 * ou null s'il n'a pas à bouger.
 */
function rejoindreSaPlace(c, joueur, place, lacet, contexte) {
    const { maintenant, dt } = contexte;
    const ecart = distance(c, place);
    const allant = joueur.vitesse > 0.2;
    const malPlace = [resteDerriere(c, joueur, lacet, maintenant, A_COTE.delai), resteCache(c, joueur, lacet, maintenant)];
    if (allant || distance(c, joueur) > SUIVI.loin || malPlace.includes(true)) c.enMarche = true;
    if (!allant && ecart <= A_COTE.arrive) c.enMarche = false;
    if (!c.enMarche) return null;
    c.cote = place.cote;
    const vite = (joueur.allure === 'course' || ecart > SUIVI.loin ? VITESSE.course : VITESSE.marche) * (joueur.elan ?? 1);
    if (!allant) return marcherVers(c, place, Math.min(vite, ecart / Math.max(dt, 1e-3)), dt, contexte);
    const [ux, uz] = [Math.sin(joueur.angle), Math.cos(joueur.angle)];
    const avance = (place.x - c.x) * ux + (place.z - c.z) * uz;
    const vitesse = Math.min(vite, Math.max(0, joueur.vitesse + 2 * avance));
    return marcherVers(c, { x: place.x + ux * 1.5, z: place.z + uz * 1.5 }, vitesse, dt, contexte);
}

/** Coincé : il veut avancer mais n'a pas fait 30 cm depuis SUIVI.coince ms. */
function coince(c, maintenant) {
    if (!c.progres || distance(c, c.progres) > 0.3) {
        c.progres = { x: c.x, z: c.z, depuis: maintenant };
        return false;
    }
    return maintenant - c.progres.depuis > SUIVI.coince;
}

/**
 * Où se pousser quand un coéquipier est arrêté sur lui (#691) : le point libre le plus proche, à SUIVI.ecart m de tous et sans quitter
 * le joueur ; null : personne ne le gêne, ou pas de place (il reste là).
 */
function pointEcarte(c, joueur, { voisins = [], obstacles, limites, maintenant }) {
    if (!voisins.some((v) => distance(v, c) < SUIVI.gene)) return null;
    const points = [];
    for (const rayon of [0.7, 1.2, 1.8]) {
        for (let k = 0; k < 12; k++) {
            const a = (k * Math.PI) / 6;
            points.push({ x: c.x + Math.sin(a) * rayon, z: c.z + Math.cos(a) * rayon });
        }
    }
    const bon = points.find((p) => voisins.every((v) => distance(v, p) >= SUIVI.ecart) && distance(joueur, p) >= SUIVI.gene
        && distance(joueur, p) < SUIVI.loin - 0.2 && ligneLibre(c, p, obstacles, limites));
    return bon ? { ...bon, jusqua: maintenant + 2500 } : null;
}

/** Une place libre à côté du joueur, où il peut aller tout droit ? Elle est notée dans `c.place`. Sans `lacet` (caméra), il suit derrière. */
function aSaPlace(c, joueur, contexte) {
    const { lacet, obstacles, limites } = contexte;
    c.place = lacet === undefined ? null : placeACote(joueur, lacet, { ...contexte, cote: c.cote });
    return Boolean(c.place) && ligneLibre(c, c.place, obstacles, limites, MARGE_PLACE);
}

/**
 * Une image du compagnon qui suit le joueur : à sa place à côté de lui, sinon derrière. `contexte` : celui de pasCompagnon() ; ajoute
 * 'reapparu' à `evenements`. Rend sa vitesse (m/s).
 */
function suivre(c, joueur, contexte, evenements) {
    const { maintenant, dt, obstacles, limites } = contexte;
    const d = distance(c, joueur);
    let vitesse = 0;
    if (aSaPlace(c, joueur, contexte)) {
        c.trajet = null;
        c.recherche = null;
        c.ecart = null;
        c.progres = null;
        vitesse = rejoindreSaPlace(c, joueur, c.place, contexte.lacet, contexte) ?? 0;
        if (!c.enMarche) {
            c.angle = tournerVers(c.angle, angleVers(c, c.regard && maintenant < c.regard.jusqua ? c.regard : joueur), dt * (c.regard ? 1 : 0.4));
        }
    } else if (c.place && resteDerriere(c, joueur, contexte.lacet, maintenant, A_COTE.coince)) {
        // Un angle de mur le sépare de sa place : il y réapparaît
        teleporter(c, c.place, joueur);
        c.enMarche = false;
        evenements.push('reapparu');
    } else {
        // Suivre : il repart au-delà de SUIVI.loin m, s'arrête à SUIVI.pres m
        const allant = joueur.vitesse > 0.2;
        if (d > SUIVI.loin) c.enMarche = true;
        if (d <= SUIVI.pres) c.enMarche = false;
        if (c.enMarche && allant && ligneLibre(c, joueur, obstacles, limites, MARGE_PLACE)) {
            // Derrière le joueur qui avance (rue étroite) : elle règle son pas sur le sien, au lieu de courir, s'arrêter et repartir
            c.ecart = null;
            c.trajet = null;
            c.recherche = null;
            c.progres = null;
            const vite = (joueur.allure === 'course' || d > SUIVI.rattraper ? VITESSE.course : VITESSE.marche) * (joueur.elan ?? 1);
            vitesse = marcherVers(c, joueur, Math.min(vite, Math.max(0, joueur.vitesse + 2 * (d - SUIVI.pres - 0.5))), dt, contexte);
        } else if (c.enMarche) {
            c.ecart = null;
            const court = joueur.allure === 'course' || d > SUIVI.rattraper;
            vitesse = avancerSurTrajet(c, joueur, SUIVI.pres, court ? VITESSE.course * (joueur.elan ?? 1) : VITESSE.marche, contexte) ?? 0;
            if (distance(c, joueur) <= SUIVI.pres + 0.3) c.enMarche = false;
            if (c.enMarche && coince(c, maintenant)) {
                teleporter(c, pointDeReapparition(joueur, contexte), joueur);
                c.enMarche = false;
                evenements.push('reapparu');
            }
        } else {
            c.progres = null;
            c.trajet = null;
            c.recherche = null;
            c.ecart = c.ecart && maintenant < c.ecart.jusqua && distance(c, c.ecart) > 0.1 ? c.ecart : pointEcarte(c, joueur, contexte);
            if (c.ecart) vitesse = marcherVers(c, c.ecart, VITESSE.marche * 0.6, dt, contexte);
            else if (c.regard && maintenant < c.regard.jusqua) c.angle = tournerVers(c.angle, angleVers(c, c.regard), dt);
            else if (d > 0.01) c.angle = tournerVers(c.angle, angleVers(c, joueur), dt * 0.4);
        }
    }
    return vitesse;
}

/**
 * Prochain endroit du chemin que montre le compagnon : la première étape à plus de 1 m de `depuis`, sinon la cible. Au joueur, jamais un point
 * de retour (trajet.js) : il est souvent derrière.
 */
const suiteDuChemin = (c, depuis) => c.guide.chemin?.etapes.find((e) => (depuis === c || !e.retour) && distance(depuis, e) > 1) ?? c.guide.cible;

/** Le chemin de la flèche (`contexte.fleche`), s'il mène à la cible du guide ; sinon null : la flèche vise autre chose, ou n'a pas de chemin. */
const flecheVers = (fleche, cible) => (fleche?.etat === 'chemin' && fleche.but.x === cible.x && fleche.but.z === cible.z ? fleche : null);

/** Point à `metres` m de `depuis` en allant vers `vers`. */
function vers(depuis, but, metres) {
    const d = distance(depuis, but);
    const t = d > 0 ? Math.min(1, metres / d) : 0;
    return { x: depuis.x + (but.x - depuis.x) * t, z: depuis.z + (but.z - depuis.z) * t };
}

/** Elle part sur le chemin de la flèche, si elle en atteint tout droit la première étape ; sinon rend faux. */
function reprendreLaFleche(c, { etapes }, { maintenant, obstacles, limites }) {
    if (!etapes.length || !ligneLibre(c, etapes[0], obstacles, limites, MARGE_PLACE)) return false;
    c.trajet = nouveauTrajet(etapes, maintenant);
    c.vers = { x: c.guide.cible.x, z: c.guide.cible.z };
    c.guide.chemin = c.trajet;
    return true;
}

/**
 * Le joueur ne regarde pas du côté du chemin, elle marcherait derrière la caméra : elle se tient à côté de lui, tournée vers le chemin, et le
 * dit. Rend vrai tant que c'est le cas. Tant que le chemin se calcule (#731), le côté n'est pas connu : rien à montrer.
 * À côté du joueur, son propre chemin n'avance plus et vieillit : elle montre le prochain point de la flèche, et repart sur ce chemin (#792).
 */
function montrerLeCote(c, joueur, { maintenant, visible, lacet, fleche, obstacles, limites }, evenements) {
    const g = c.guide;
    if (!visible || lacet === undefined || !g.chemin) return false;
    const enVue = (p) => visible(p) && (p.x - joueur.x) * Math.sin(lacet) + (p.z - joueur.z) * Math.cos(lacet) > -A_COTE.derriere; // pas entre la caméra et lui
    const guide = flecheVers(fleche, g.cible);
    const sienne = suiteDuChemin(c, joueur);
    const suite = guide?.prochain ?? sienne;
    const revient = g.aCote;
    if (!g.aCote) {
        g.horsVue = enVue(c) ? null : g.horsVue ?? maintenant;
        const perdue = g.horsVue !== null && maintenant - g.horsVue >= SUIVI.horsVue;
        const depart = !g.partie && !enVue(vers(joueur, suite, SUIVI.devant));
        g.partie = true;
        if (!perdue && !depart) return false;
        Object.assign(g, { aCote: true, attend: false, chemin: c.trajet ?? g.chemin });
        c.recherche = null; // à côté du joueur, il en cherche un vers lui
        faireGeste(c, 'signe', maintenant);
    }
    if (enVue(vers(joueur, suite, SUIVI.devant))) {
        // Il regarde du bon côté : elle repart devant, sur le chemin de la flèche, ou en cherche un si un mur l'en sépare. Sortie de l'écran un
        // instant, en avance sur ce même chemin, elle continue le sien, sans revenir sur ses pas ; trop loin de lui, elle en cherche un autre
        Object.assign(g, { aCote: false, horsVue: null });
        c.recherche = null;
        const reprise = guide && (revient || !enVue(vers(joueur, sienne, SUIVI.devant))) && reprendreLaFleche(c, guide, { maintenant, obstacles, limites });
        if (!reprise && guide && revient) c.trajet = c.vers = g.chemin = null; // oublié : un vieux chemin l'arrêterait au bord de l'écran
        else if (!reprise) c.trajet = g.chemin && distance(c, sienne) < SUIVI.perdu ? { ...g.chemin, progres: { distance: Infinity, depuis: maintenant } } : null;
        c.regard = null;
        return false;
    }
    c.regard = { x: suite.x, z: suite.z, jusqua: maintenant + 1000 };
    if (maintenant - c.attenteDite >= CADENCE_GUIDE) {
        c.attenteDite = maintenant;
        evenements.push('tourne');
    }
    return true;
}

/**
 * Une image du compagnon `c` (modifié). `joueur` : { x, z, angle, allure, elan? (super course : il suit au même rythme) } ; `contexte` : { dt (s), maintenant (ms),
 * obstacles, limites, calcul (ms de recherche de chemin par image, CALCUL par défaut), visible(point), voisins (coéquipiers arrêtés, [{ x, z }]), mobiles (passants et attelages affichés, mobiles.js ; absent : il ne s'écarte pas non plus du joueur), lacet (de la caméra : il se tient à côté du joueur, #713), fleche (le guide de l'image d'avant, guidage.js, ou null : ce que montre la flèche, #792) }. Rend les événements de l'image : 'reapparu', 'attend' (il attend le joueur
 * resté loin, en montrant le chemin : une fois toutes les CADENCE_GUIDE ms au plus, son geste suffit entre-temps), 'tourne' (le chemin n'est pas du
 * côté que regarde le joueur : il le lui dit, resté à côté de lui), 'arrive' (devant la cible), 'fin' (le joueur est arrivé à la cible : le guide
 * est fini), 'perdu' (cible devenue inaccessible).
 */
export function pasCompagnon(c, joueur, contexte) {
    if (!contexte.mobiles) return unPas(c, joueur, contexte);
    const dt = Math.min(Math.max(contexte.dt ?? 0, 0), 0.1);
    const depart = { x: c.x, z: c.z };
    // Le joueur ne le contourne jamais : c'est lui qui s'écarte du joueur, comme d'un passant
    const mobiles = [...mobilesPres(contexte.mobiles, c), { ...mobileJoueur(joueur), joueur: true }];
    const { x, z, cotes } = ecarter(c, { mobiles, obstacles: contexte.obstacles, limites: contexte.limites, rayon: RAYON, dt, allant: c.allant });
    Object.assign(c, { x, z, cotes });
    const pousse = dt > 0 ? Math.hypot(x - depart.x, z - depart.z) / dt : 0;
    const evenements = unPas(c, joueur, { ...contexte, mobiles });
    const reapparu = evenements.includes('reapparu');
    c.allant = dt > 0 && !reapparu ? { x: (c.x - depart.x) / dt, z: (c.z - depart.z) / dt } : { x: 0, z: 0 };
    if (pousse > 0.2 && !reapparu && !['marche', 'course'].includes(c.allure)) c.allure = allure(pousse);
    return evenements;
}

function unPas(c, joueur, contexte) {
    const { maintenant } = contexte;
    const dt = Math.min(Math.max(contexte.dt ?? 0, 0), 0.1);
    const evenements = [];
    const d = distance(c, joueur);
    let vitesse = 0;

    // Trop loin (téléportation du joueur, destination quittée…) : il réapparaît derrière le joueur
    if (d > SUIVI.perdu) {
        teleporter(c, pointDeReapparition(joueur, contexte), joueur);
        evenements.push('reapparu');
    } else if (c.mode === 'guider') {
        const g = c.guide;
        if (distance(joueur, g.cible) <= PORTEE) {
            // Le joueur est arrivé : le guide est fini, il revient le suivre
            c.mode = 'suivre';
            c.guide = null;
            c.trajet = null;
            c.recherche = null;
            c.progres = null;
            evenements.push('fin');
        } else if (montrerLeCote(c, joueur, contexte, evenements)) {
            vitesse = suivre(c, joueur, { ...contexte, dt }, evenements);
        } else if (g.arrive) {
            c.angle = tournerVers(c.angle, angleVers(c, joueur), dt);
        } else if (d > (g.attend ? SUIVI.reprise : SUIVI.attente)) {
            avancerRecherche(c, contexte.calcul);
            // Le joueur traîne : il l'attend, tourné vers lui (le suivi de « coincé » repart à sa reprise)
            if (!g.attend) {
                faireGeste(c, 'signe', maintenant);
                g.dite = false;
            }
            if (!g.dite && maintenant - c.attenteDite >= CADENCE_GUIDE) {
                g.dite = true;
                c.attenteDite = maintenant;
                evenements.push('attend');
            }
            g.attend = true;
            c.progres = null;
            c.angle = tournerVers(c.angle, angleVers(c, joueur), dt);
        } else if (g.chemin && contexte.visible?.(c) && !contexte.visible(vers(c, suiteDuChemin(c, c), SUIVI.pas))) {
            // Un pas de plus et elle sort de l'écran (coin de rue) : elle attend là, tournée vers le joueur
            g.attend = false;
            c.progres = null;
            if (c.trajet) c.trajet.progres = { distance: Infinity, depuis: maintenant };
            c.angle = tournerVers(c.angle, angleVers(c, joueur), dt);
        } else {
            g.attend = false;
            vitesse = avancerSurTrajet(c, g.cible, PORTEE - 1, joueur.allure === 'course' ? VITESSE.course * (joueur.elan ?? 1) : VITESSE.marche, { ...contexte, dt });
            if (c.trajet) g.chemin = c.trajet;
            if (vitesse === null && !c.trajet && distance(c, g.cible) > PORTEE) {
                // Coincé en chemin : il réessaie une fois depuis derrière le joueur ; jamais parti : la cible est inaccessible, il le dit tout de suite
                if ((g.chemin || g.partie) && !g.reessai) {
                    g.reessai = true;
                    teleporter(c, pointDeReapparition(joueur, contexte), joueur);
                    evenements.push('reapparu');
                } else {
                    c.mode = 'suivre';
                    c.guide = null;
                    evenements.push('perdu');
                }
                vitesse = 0;
            } else if (vitesse === null) {
                g.arrive = true;
                vitesse = 0;
                faireGeste(c, 'signe', maintenant);
                evenements.push('arrive');
            }
        }
    } else {
        vitesse = suivre(c, joueur, { ...contexte, dt }, evenements);
    }

    // Animation : marche ou course selon la vitesse réelle ; immobile, le geste en cours, sinon le repos
    const enMouvement = dt > 0 && vitesse > 0.2;
    if (enMouvement) c.geste = null;
    if (c.geste && maintenant >= c.geste.jusqua) c.geste = null;
    c.allure = enMouvement ? allure(vitesse) : (c.geste?.nom ?? 'repos');
    return evenements;
}

/**
 * « Où aller ? » : Lou montre le chemin jusqu'à `cible` (un point d'intérêt { x, z }). Rend faux si elle est
 * inaccessible (rien ne change) ; si la recherche dure, il part dès qu'elle aboutit, sinon 'perdu' le dira (pasCompagnon()). Le joueur garde toujours la main : il n'est jamais déplacé.
 */
export function guider(c, cible, { obstacles, limites, maintenant, calcul }) {
    Object.assign(c, { recherche: null, refus: 0 });
    const trajet = trajetVers(c, cible, PORTEE - 1, { obstacles, limites, calcul }, maintenant);
    if (trajet === null) return false;
    c.mode = 'guider';
    c.guide = { cible, attend: false, arrive: false, reessai: false, chemin: trajet ?? null, aCote: false, horsVue: null, partie: false };
    c.attenteDite = maintenant - CADENCE_GUIDE + ANNONCE; // il vient de dire où il va
    c.trajet = trajet ?? null;
    c.progres = null;
    c.enMarche = false;
    return true;
}

/**
 * Le guide passe à une autre `cible` en route (#792 : la flèche montre un autre monument), sans rien dire de plus : la cadence de ses paroles
 * continue. Rend faux si elle est inaccessible : il ne guide plus, surtout pas vers l'ancienne.
 */
export function rediriger(c, cible, options) {
    const { attenteDite } = c;
    if (!guider(c, cible, options)) {
        arreterGuide(c);
        return false;
    }
    c.attenteDite = attenteDite;
    return true;
}

/** Fin du guide sans arriver (« Ne me guide plus », panneau de mission, autre destination). */
export function arreterGuide(c) {
    if (c.mode !== 'guider') return;
    c.mode = 'suivre';
    c.guide = null;
    c.trajet = null;
    c.recherche = null;
    c.progres = null;
}

/**
 * Cible de « Où aller ? » : celle de l'objectif courant (`objectif`, src/logique/objectif.js : la même que la ligne « À faire », le
 * repère et la carte, #690) ; sinon le plus proche des objets pas encore trouvés et des points d'intérêt pas encore vus (`vus` : ids
 * des points déjà venus à portée). `points` : points présents (objets ramassés retirés). Rend { point, raison: le type de l'objectif
 * ou 'decouverte' }, ou null (« On a tout vu ici ! ») ; `point` est null quand l'objet demandé reste à trouver sans qu'on sache où.
 */
export function choisirCible({ position, points, objectif = null, vus = new Set() }) {
    if (objectif?.cible || objectif?.type === 'recherche') return { point: objectif.cible, raison: objectif.vehicule ? 'vehicule' : objectif.type };
    const [decouverte] = points.filter((p) => p.type === 'objet' || !vus.has(p.id)).sort((a, b) => distance(position, a) - distance(position, b));
    return decouverte ? { point: decouverte, raison: 'decouverte' } : null;
}

/** Durée (ms) pendant laquelle il regarde vers l'objectif qu'il annonce. */
export const DUREE_REGARD = 2500;

/** Il annonce l'objectif : tourné vers `cible`, avec un signe (#690). Sans effet s'il montre déjà le chemin. */
export function montrerDirection(c, cible, maintenant, options) {
    if (c.mode === 'guider') return;
    c.regard = { x: cible.x, z: cible.z, jusqua: maintenant + DUREE_REGARD };
    faireGeste(c, 'signe', maintenant, options);
}

/** De quel côté aller vers `point`, vu de la caméra (`lacet`), pour une phrase « c'est … » ; tout près du `but` où mène ce point du chemin (#779), « juste ici ». */
export function direCote(position, lacet, point, but = point) {
    if (distance(position, but) <= 2 * PORTEE) return 'juste ici';
    const ecart = ecartAngle(lacet, angleVers(position, point));
    if (Math.abs(ecart) <= Math.PI / 4) return 'devant nous';
    if (Math.abs(ecart) >= (3 * Math.PI) / 4) return 'derrière nous';
    return ecart > 0 ? 'à gauche' : 'à droite'; // la droite de l'écran est à −90° de la vue (deplacement.js directionMonde())
}

/** Distance (m) à laquelle on reconnaît un personnage ou un objet devant soi. */
export const EN_VUE = 40;

/**
 * Côté à dire pour aller au `but`, par le point `prochain` de son chemin (#779), et vers où regarder : { cote, vers }. But en vue devant le
 * joueur (#783) : « devant nous », même si le chemin commence par un pas de côté (le long d'un mur, il part d'abord au large).
 * `cache(but)` : un bâtiment le cache-t-il à la caméra ?
 */
export function coteDuBut({ position, lacet, prochain, but, cache }) {
    const enVue = distance(position, but) <= EN_VUE && Math.abs(ecartAngle(lacet, angleVers(position, but))) <= Math.PI / 4 && !cache(but);
    const vers = enVue ? but : prochain;
    return { cote: direCote(position, lacet, vers, but), vers };
}

/* ------------------------------------------------------------------------------------------------------------
 * Paroles : cadence et bulle
 * ---------------------------------------------------------------------------------------------------------- */

/** Temps d'affichage d'une bulle (ms) : 4 s, plus 50 ms par caractère. */
export function dureeBulle(texte) {
    return 4000 + 50 * String(texte ?? '').length;
}

/**
 * Cadence des paroles : une parole spontanée (`spontanee`) toutes les CADENCE ms au plus, et jamais si le joueur l'a
 * coupée (`parleSeul` faux : réglage du menu) ; une réponse à une demande passe toujours. Rend { peutDire(maintenant,
 * { spontanee, parleSeul }), dite(maintenant, { spontanee }) }.
 */
export function cadenceParoles() {
    let derniere = -Infinity;
    return {
        peutDire(maintenant, { spontanee = false, parleSeul = true } = {}) {
            if (!spontanee) return true;
            return parleSeul && maintenant - derniere >= CADENCE;
        },
        dite(maintenant, { spontanee = false } = {}) {
            // Une réponse repousse aussi la parole spontanée suivante : pas deux bulles d'affilée
            if (spontanee || maintenant - derniere >= CADENCE) derniere = maintenant;
        },
    };
}

/**
 * Place la bulle : `projection` = { x, y, derriere } (position de la tête à l'écran, en pixels CSS ; `derriere` : le
 * compagnon est derrière la caméra), `ecran` = { largeur, hauteur, marge }. Dans l'écran : au-dessus de sa tête
 * ({ x, y, bord: null }). Hors champ : collée au bord le plus proche, avec l'angle (radians, 0 = vers la droite, sens
 * des aiguilles d'une montre) de la flèche qui pointe vers lui ({ x, y, bord, angle }).
 */
export function placerBulle(projection, { largeur, hauteur, marge = 24 }) {
    const cx = largeur / 2;
    const cy = hauteur / 2;
    let { x, y } = projection;
    if (projection.derriere) {
        // Derrière la caméra, la projection est inversée : on la retourne, et il est forcément en bas
        x = 2 * cx - x;
        y = Math.max(y, hauteur * 2);
    }
    const dedans = x >= marge && x <= largeur - marge && y >= marge && y <= hauteur - marge;
    if (dedans) return { x, y, bord: null, angle: null };
    const angle = Math.atan2(y - cy, x - cx);
    // Du centre vers lui, jusqu'au bord de l'écran (moins la marge)
    const dx = x - cx;
    const dy = y - cy;
    const t = Math.min(
        dx ? (cx - marge) / Math.abs(dx) : Infinity,
        dy ? (cy - marge) / Math.abs(dy) : Infinity,
    );
    const bx = cx + dx * t;
    const by = cy + dy * t;
    const bord = Math.abs(bx - marge) < 0.5 ? 'gauche' : Math.abs(bx - (largeur - marge)) < 0.5 ? 'droite'
        : Math.abs(by - marge) < 0.5 ? 'haut' : 'bas';
    return { x: bx, y: by, bord, angle };
}

/* ------------------------------------------------------------------------------------------------------------
 * Missions : réactions aux verdicts, joueur immobile (partie 2/2)
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Réaction du compagnon au verdict d'une étape (il ne connaît pas la solution : seulement le verdict du serveur).
 * `erreurs` : réponses fausses à cette étape, celle-ci comprise ; `resteIndices` : indices encore à demander (null :
 * inconnu, rien n'a encore été demandé) ; `sobre` : mission au ton sobre (#724), il fait oui de la tête au lieu de sauter. Rend { geste, situation } (src/logique/repliques.js) : étape juste → saut ;
 * erreur → hochement (non), et à la ERREURS_AVANT_INDICE-ième s'il reste peut-être un indice, il en propose un.
 */
export function reactionAuVerdict({ juste, erreurs = 0, resteIndices = null, sobre = false }) {
    if (juste) return { geste: sobre ? 'oui' : 'saut', situation: 'etapeJuste' };
    const proposer = erreurs === ERREURS_AVANT_INDICE && resteIndices !== 0;
    return { geste: 'non', situation: proposer ? 'proposeIndice' : 'erreur' };
}

/**
 * Veille du joueur immobile : `pas(position, maintenant, { occupe })` rend vrai, une seule fois, quand le joueur n'a pas
 * bougé de plus de 30 cm depuis IMMOBILE ms hors d'un panneau (`occupe` : panneau ouvert, guide en cours…) ; il faut
 * qu'il bouge (ou qu'un panneau s'ouvre) pour que la veille reparte.
 */
export function veilleImmobile() {
    let repere = null;
    let dit = false;
    return {
        pas(position, maintenant, { occupe = false } = {}) {
            if (occupe || !repere || distance(repere, position) > 0.3) {
                repere = { x: position.x, z: position.z, depuis: maintenant };
                dit = false;
                return false;
            }
            if (dit || maintenant - repere.depuis < IMMOBILE) return false;
            dit = true;
            return true;
        },
    };
}

/** Aide proposée au joueur qui se perd (#690) : temps (ms) entre deux propositions, doublé à chaque refus, `refusMax` fois au plus. */
export const AIDE = { entre: 60000, refusMax: 3 };

/**
 * Rythme des propositions d'aide (joueur immobile ou perdu) : une par minute au plus, et de moins en moins après un refus : « Rien,
 * merci », ou une proposition restée sans réponse. « Où aller ? » remet le rythme de départ.
 */
export function suiviAide() {
    let refus = 0;
    let derniere = -Infinity;
    let sansReponse = false;
    const refuser = () => { refus = Math.min(AIDE.refusMax, refus + 1); };
    return {
        peut: (maintenant) => maintenant - derniere >= AIDE.entre * 2 ** (refus + (sansReponse && refus < AIDE.refusMax ? 1 : 0)),
        proposee(maintenant) {
            if (sansReponse) refuser();
            derniere = maintenant;
            sansReponse = true;
        },
        acceptee() {
            refus = 0;
            sansReponse = false;
        },
        refusee(maintenant) {
            refuser();
            derniere = maintenant;
            sansReponse = false;
        },
    };
}

/** Autour d'un point de l'écran { x, y, derriere } à ne pas couvrir (#811) : son rectangle, ou null (rien, ou derrière la caméra). */
export const autourDuPoint = (p, marge = 24) => (p && !p.derriere ? { gauche: p.x - marge, haut: p.y - marge, droite: p.x + marge, bas: p.y + marge } : null);

/** Marge (px) entre la bulle et un bouton. */
const ECART_BULLE = 6;

/**
 * Décalage { dx, dy } (px) le plus court pour que la bulle ne couvre aucun `obstacles` (boutons, ligne « À faire »…) et reste dans
 * l'écran (#690). `bulle` et obstacles : rectangles { gauche, haut, droite, bas }. Pas de place libre : la moins couverte.
 */
export function ecarterBulle(bulle, obstacles, { largeur, hauteur, marge = 4 }) {
    const l = bulle.droite - bulle.gauche;
    const h = bulle.bas - bulle.haut;
    const couvert = (x, y) => obstacles.reduce((n, o) => n + Math.max(0, Math.min(x + l, o.droite) - Math.max(x, o.gauche))
        * Math.max(0, Math.min(y + h, o.bas) - Math.max(y, o.haut)), 0);
    if (!couvert(bulle.gauche, bulle.haut)) return { dx: 0, dy: 0 };
    const borner = (v, max) => Math.max(marge, Math.min(v, Math.max(marge, max - marge)));
    const xs = [bulle.gauche, ...obstacles.flatMap((o) => [o.gauche - l - ECART_BULLE, o.droite + ECART_BULLE])].map((x) => borner(x, largeur - l));
    const ys = [bulle.haut, ...obstacles.flatMap((o) => [o.haut - h - ECART_BULLE, o.bas + ECART_BULLE])].map((y) => borner(y, hauteur - h));
    let choix = null;
    for (const x of new Set(xs)) {
        for (const y of new Set(ys)) {
            const p = { dx: x - bulle.gauche, dy: y - bulle.haut, gene: couvert(x, y) };
            p.loin = Math.hypot(p.dx, p.dy);
            if (!choix || p.gene < choix.gene || (p.gene === choix.gene && p.loin < choix.loin)) choix = p;
        }
    }
    return { dx: choix.dx, dy: choix.dy };
}
