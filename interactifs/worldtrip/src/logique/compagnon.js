/*
 * Le compagnon de voyage (#484) : un personnage du jeu (pas un bot Navinum) qui suit le joueur seul, lui montre où
 * aller et parle dans une bulle. Il guide sans jamais jouer : il ne ramasse rien, ne répond jamais et ne connaît pas
 * les solutions (elles restent sur le serveur). Sans DOM ni moteur 3D (testé par `npm test`) : états et décisions ;
 * l'affichage est dans src/scene/monde.js (modèle) et src/ecrans/compagnon.js (bouton, bulle, panneau).
 *
 * Repère du jeu : voir deplacement.js. Le compagnon n'est jamais un obstacle pour le joueur (il n'est pas dans ses
 * obstacles) ; lui contourne les obstacles de la scène (trajet.js).
 */
import { VITESSE_COURSE, VITESSE_MARCHE, allure, avancer, tournerVers } from './deplacement.js';
import { PORTEE, angleVers, distance } from './proximite.js';
import { chemin, commandeVers, ligneLibre, nouveauTrajet, suivreTrajet } from './trajet.js';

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
    /** Il court quand le joueur court, ou quand il est à plus de `rattraper` m. */
    rattraper: 6,
    /** Distance de réapparition derrière le joueur. */
    reapparition: 2.5,
};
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

/** Le compagnon est là : réglé actif, et le joueur voyage seul (à plusieurs, l'équipe s'entraide). */
export function compagnonPresent(reglage, { aPlusieurs }) {
    return Boolean(reglage?.actif) && !aPlusieurs;
}

/* ------------------------------------------------------------------------------------------------------------
 * Déplacement : suivre, réapparaître, montrer le chemin
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Endroit où réapparaître : à SUIVI.reapparition m du joueur, sur un cercle de 16 directions, libre (obstacles,
 * limites), de préférence hors du champ de la caméra (`visible(point)` : faux hors de l'écran) et derrière le joueur
 * (à l'opposé de sa direction de marche ; `direction` : angle préféré, vu du joueur). Rend { x, z }, ou la position
 * du joueur si rien n'est libre.
 */
export function pointDeReapparition(joueur, { obstacles, limites, visible = () => false, direction = joueur.angle + Math.PI }) {
    const candidats = [];
    for (const rayon of [SUIVI.reapparition, SUIVI.pres, SUIVI.loin]) {
        for (let k = 0; k < 16; k++) {
            const a = joueur.angle + Math.PI + (k * Math.PI) / 8;
            const p = { x: joueur.x + Math.sin(a) * rayon, z: joueur.z + Math.cos(a) * rayon };
            // Libre, et rejoignable à pied depuis le joueur (pas derrière un mur)
            if (!ligneLibre(joueur, p, obstacles, limites)) continue;
            const derriere = Math.cos(a - direction); // 1 : dans la direction préférée
            candidats.push({ p, score: (visible(p) ? 0 : 10) + derriere + (rayon === SUIVI.reapparition ? 1 : 0) });
        }
    }
    if (!candidats.length) return { x: joueur.x, z: joueur.z };
    candidats.sort((a, b) => b.score - a.score);
    return candidats[0].p;
}

/**
 * Nouveau compagnon, en retrait à droite du joueur `joueur` { x, z, angle } (visible à l'arrivée, sans cacher le
 * joueur à la caméra placée derrière lui).
 */
export function nouveauCompagnon(joueur, contexte) {
    const p = pointDeReapparition(joueur, { ...contexte, direction: joueur.angle - Math.PI * 0.6 });
    return {
        x: p.x,
        z: p.z,
        angle: joueur.angle,
        allure: 'repos',
        /** 'suivre' ou 'guider' (« Où aller ? ») */
        mode: 'suivre',
        /** Il marche vers le joueur (entre SUIVI.pres et SUIVI.loin, il garde son état : pas d'à-coups). */
        enMarche: false,
        /** Trajet en cours (trajet.js), vers le joueur ou la cible ; `vers` : point visé quand il a été calculé. */
        trajet: null,
        vers: null,
        /** Dernière position où il a avancé, pour savoir s'il est coincé : { x, z, depuis }. */
        progres: null,
        /** Guide en cours : { cible, attend, arrive } */
        guide: null,
        /** Dernier « attend » émis (ms) : pas deux paroles d'attente à moins de CADENCE ms (#673). */
        attenteDite: -Infinity,
        /** Geste en cours : { nom, jusqua } */
        geste: null,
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
}

/**
 * Trajet vers `cible` : en ligne droite si elle est libre, sinon par chemin() (trajet.js) jusqu'à `portee` m. Rend
 * le trajet, ou null si la cible est inaccessible.
 */
function trajetVers(c, cible, portee, { obstacles, limites }, maintenant) {
    if (distance(c, cible) <= portee) return nouveauTrajet([], maintenant);
    if (ligneLibre(c, cible, obstacles, limites)) {
        const d = distance(c, cible);
        const t = (d - portee + 0.2) / d;
        return nouveauTrajet([{ x: c.x + (cible.x - c.x) * t, z: c.z + (cible.z - c.z) * t }], maintenant);
    }
    const etapes = chemin(c, cible, { obstacles, limites, portee });
    return etapes === null ? null : nouveauTrajet(etapes, maintenant);
}

/** Un pas vers `etape` à `vitesse` m/s : avance (collisions, rayon du compagnon) et se tourne. */
function marcherVers(c, etape, vitesse, dt, { obstacles, limites }) {
    const commande = commandeVers(c, etape);
    if (!commande.intensite) return 0;
    const ux = -commande.x;
    const uz = -commande.y;
    const arrivee = avancer(c, { x: ux * vitesse * dt, z: uz * vitesse * dt }, obstacles, limites, RAYON);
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
function avancerSurTrajet(c, vers, portee, vitesse, { dt, maintenant, obstacles, limites }) {
    if (!c.trajet || !c.vers || distance(c.vers, vers) > 1) {
        c.trajet = trajetVers(c, vers, portee, { obstacles, limites }, maintenant);
        c.vers = { x: vers.x, z: vers.z };
        if (!c.trajet) return null;
    }
    const suite = suivreTrajet(c.trajet, c, maintenant);
    if (!suite.etape) {
        c.trajet = null;
        return null;
    }
    return marcherVers(c, suite.etape, vitesse, dt, { obstacles, limites });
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
 * Une image du compagnon `c` (modifié). `joueur` : { x, z, angle, allure, elan? (super course : il suit au même rythme) } ; `contexte` : { dt (s), maintenant (ms),
 * obstacles, limites, visible(point) }. Rend les événements de l'image : 'reapparu', 'attend' (il attend le joueur
 * resté loin, en montrant le chemin : une fois toutes les CADENCE ms au plus, son geste suffit entre-temps), 'arrive' (devant la cible), 'fin' (le joueur est arrivé à la cible : le guide
 * est fini), 'perdu' (cible devenue inaccessible).
 */
export function pasCompagnon(c, joueur, contexte) {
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
            c.progres = null;
            evenements.push('fin');
        } else if (g.arrive) {
            c.angle = tournerVers(c.angle, angleVers(c, joueur), dt);
        } else if (d > (g.attend ? SUIVI.reprise : SUIVI.attente)) {
            // Le joueur traîne : il l'attend, tourné vers lui (le suivi de « coincé » repart à sa reprise)
            if (!g.attend) {
                faireGeste(c, 'signe', maintenant);
                if (maintenant - c.attenteDite >= CADENCE) {
                    c.attenteDite = maintenant;
                    evenements.push('attend');
                }
            }
            g.attend = true;
            c.progres = null;
            c.angle = tournerVers(c.angle, angleVers(c, joueur), dt);
        } else {
            g.attend = false;
            vitesse = avancerSurTrajet(c, g.cible, PORTEE - 1, joueur.allure === 'course' ? VITESSE.course * (joueur.elan ?? 1) : VITESSE.marche, { ...contexte, dt });
            if (vitesse === null && !c.trajet && distance(c, g.cible) > PORTEE) {
                // Coincé en chemin ou cible inaccessible : il réessaie une fois depuis derrière le joueur
                if (!g.reessai) {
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
        // Suivre : il repart au-delà de SUIVI.loin m, s'arrête à SUIVI.pres m
        if (d > SUIVI.loin) c.enMarche = true;
        if (d <= SUIVI.pres) c.enMarche = false;
        if (c.enMarche) {
            const court = joueur.allure === 'course' || d > SUIVI.rattraper;
            vitesse = avancerSurTrajet(c, joueur, SUIVI.pres, court ? VITESSE.course * (joueur.elan ?? 1) : VITESSE.marche, { ...contexte, dt }) ?? 0;
            if (distance(c, joueur) <= SUIVI.pres + 0.3) c.enMarche = false;
            if (c.enMarche && coince(c, maintenant)) {
                teleporter(c, pointDeReapparition(joueur, contexte), joueur);
                c.enMarche = false;
                evenements.push('reapparu');
            }
        } else {
            c.progres = null;
            c.trajet = null;
            if (d > 0.01) c.angle = tournerVers(c.angle, angleVers(c, joueur), dt * 0.4);
        }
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
 * inaccessible (rien ne change). Le joueur garde toujours la main : il n'est jamais déplacé.
 */
export function guider(c, cible, { obstacles, limites, maintenant }) {
    const trajet = trajetVers(c, cible, PORTEE - 1, { obstacles, limites }, maintenant);
    if (!trajet) return false;
    c.mode = 'guider';
    c.guide = { cible, attend: false, arrive: false, reessai: false };
    c.trajet = trajet;
    c.vers = { x: cible.x, z: cible.z };
    c.progres = null;
    c.enMarche = false;
    return true;
}

/** Fin du guide sans arriver (« Rien, merci », panneau de mission, autre destination). */
export function arreterGuide(c) {
    if (c.mode !== 'guider') return;
    c.mode = 'suivre';
    c.guide = null;
    c.trajet = null;
    c.progres = null;
}

/**
 * Cible de « Où aller ? », dans l'ordre : l'endroit où chercher l'objet demandé (`marques.recherche`, #673 : son `lieu`, ou
 * null si la configuration ne le dit pas), le lieu de l'étape en cours (`marques.cible`, repère de mission), le plus
 * proche des PNJ qui ont une mission à confier (`marques.offres`), puis le plus proche des objets pas encore trouvés
 * et des points d'intérêt pas encore vus (`vus` : ids des points déjà venus à portée). `points` : points présents
 * (objets ramassés retirés). Rend { point, raison: 'recherche' | 'etape' | 'offre' | 'decouverte' }, ou null (« On a tout
 * vu ici ! ») ; `point` est null quand l'objet reste à trouver sans qu'on sache où.
 */
export function choisirCible({ position, points, marques = { offres: new Set(), cible: null }, vus = new Set() }) {
    const proche = (liste) => liste.reduce((meilleur, p) => (!meilleur || distance(position, p) < distance(position, meilleur) ? p : meilleur), null);
    if (marques.recherche) return { point: marques.recherche.lieu, raison: 'recherche' };
    const etape = marques.cible ? points.find((p) => p.id === marques.cible) : null;
    if (etape) return { point: etape, raison: 'etape' };
    const offre = proche(points.filter((p) => marques.offres?.has(p.id)));
    if (offre) return { point: offre, raison: 'offre' };
    const decouverte = proche(points.filter((p) => p.type === 'objet' || !vus.has(p.id)));
    return decouverte ? { point: decouverte, raison: 'decouverte' } : null;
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
 * inconnu, rien n'a encore été demandé). Rend { geste, situation } (src/logique/repliques.js) : étape juste → saut ;
 * erreur → hochement (non), et à la ERREURS_AVANT_INDICE-ième s'il reste peut-être un indice, il en propose un.
 */
export function reactionAuVerdict({ juste, erreurs = 0, resteIndices = null }) {
    if (juste) return { geste: 'saut', situation: 'etapeJuste' };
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
