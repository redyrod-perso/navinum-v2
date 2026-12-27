/*
 * Caméra qui suit le personnage, sans DOM ni moteur 3D (testé par `npm test`) : dès qu'il court (#675), elle vient derrière
 * lui, dans la direction où il va. Pendant la super course (elan.js), plan de drone : si la vue est dégagée, elle recule, monte
 * et regarde au loin, puis revient.
 * À bord d'un véhicule (#670), même plan du départ à l'arrivée, derrière le passager dans le sens de la marche. À l'arrivée
 * dans une ville (#670), creerTour() fait un tour complet autour du personnage.
 *
 * La direction du personnage dépend de l'endroit où regarde la caméra. Pendant qu'elle tourne seule, le **cap** est donc
 * gardé : la touche ou le joystick tenus veulent toujours dire la même direction, jusqu'à ce que le joueur en change. S'il
 * tourne lui-même la caméra, elle lui obéit : elle ne repasse derrière lui qu'à la course ou à la super course suivante.
 */
import { DISTANCE_MIN, PART_RECUL, RECUL_COURT, TANGAGE_MAX, TANGAGE_MIN, TANGAGE_PAR_DESSUS, directionRecul, reculLibre, regardJoueur, visee } from './camera.js';
import { ecartAngle } from './deplacement.js';
import { avancement } from './ferry.js';
import { estCache } from './vue.js';

/** Recul (m), hauteur (tangage) et regard relevé (radians) du plan de drone : les toits et le ciel, le joueur entier en bas (#713). */
export const RECUL_DRONE = 14;
export const TANGAGE_DRONE = 0.35;
export const REGARD_DRONE = 0.32;
/** Regard moins relevé à bord : le joueur et son véhicule restent au-dessus du panneau du trajet. */
export const REGARD_A_BORD = 0.2;
/** Vue dégagée : aucun bâtiment sur la ligne de la caméra à un point à HORIZON m devant, HAUTEUR_HORIZON m au-dessus du sol. */
export const HORIZON = 60;
const HAUTEUR_HORIZON = 4;
/** Durées (s) de l'envol et du retour ; il ne s'envole pas si la super course finit trop tôt. */
const ENVOL = 1;
const RETOUR = 1.4;
const RESTE_MIN = 1.5;
/** Rotation vers le dos du personnage : part de l'écart par seconde, et vitesse au plus (radians par seconde). */
const SUIVI = 3;
const ROTATION_MAX = 2.5;
/** En course normale, la rotation change de vitesse peu à peu (radians par seconde, par seconde). */
const DEPART_ROTATION = 8;
/** Sans courir pendant ce temps (s), la course est finie : un coin de mur frôlé ou un pas plus lent n'en font pas une nouvelle. */
export const FIN_COURSE = 0.5;
/** Écart (radians) entre deux commandes au-delà duquel le joueur a changé de direction. */
const AUTRE_DIRECTION = 0.6;

/** Tour d'arrivée (s) : image fixe, tour, retour derrière le personnage (il commence avant la fin du tour), retour d'un geste. */
const PAUSE_TOUR = 0.4;
export const DUREE_TOUR = 13;
const AVANT_LA_FIN = 0.9;
const RETOUR_TOUR = 1.5;
export const RETOUR_GESTE = 0.7;
/** Part du tour où la rotation accélère, et où elle ralentit. */
const ELAN_TOUR = 0.2;
/** Hauteur (m) gardée au-dessus du sol sous la caméra pendant le tour. */
const GARDE_TOUR = 1.5;
/** Saut du personnage (m) que la caméra rattrape en douceur (monter, descendre d'un véhicule) ; plus loin, elle coupe. Durée (s). */
export const RACCORD_MAX = 26;
export const DUREE_RACCORD = 1.2;

const douce = (t) => t * t * (3 - 2 * t);
const borner = (v, min, max) => Math.max(min, Math.min(max, v));
const angleDe = (c) => Math.atan2(c.x, c.y);

/** La vue est-elle dégagée pour un plan de drone, derrière (place du recul) et devant (au loin) ? */
export function vueDegagee(personnage, obstacles, recul = RECUL_DRONE) {
    const depuis = visee(personnage);
    const d = directionRecul({ lacet: personnage.angle, tangage: TANGAGE_DRONE });
    if (recul <= RECUL_COURT || reculLibre(depuis, d, recul, obstacles) < recul - 0.01) return false;
    const oeil = { x: depuis.x + d.x * recul, y: depuis.y + d.y * recul, z: depuis.z + d.z * recul };
    const loin = {
        x: personnage.x + Math.sin(personnage.angle) * HORIZON, y: (personnage.y ?? 0) + HAUTEUR_HORIZON,
        z: personnage.z + Math.cos(personnage.angle) * HORIZON,
    };
    return !estCache(oeil, loin, obstacles);
}

/** Vue { distance, tangage, regard } entre celle du joueur (`part` 0) et celle du plan de drone `plan` { distance, tangage, regard } (1). */
export function versLeDrone(vue, distance, plan, part) {
    const regard = regardJoueur(distance);
    if (part <= 0) return { distance, tangage: vue.tangage, regard };
    return {
        distance: distance + (plan.distance - distance) * part,
        tangage: vue.tangage + (plan.tangage - vue.tangage) * part,
        regard: regard + ((plan.regard ?? REGARD_DRONE) - regard) * part,
    };
}

/**
 * Vue { distance, tangage, regard } pour une `part` du plan de drone (0 à 1). Un joueur déjà plus loin garde sa vue.
 * `reglage` (à bord, où le plan dure) : { avant, joueur, max }, réglages de la caméra { distance, tangage } en montant et
 * maintenant, recul maximal : ce que le joueur a zoomé ou incliné depuis s'applique au plan.
 */
export function vueDeDrone(vue, distance, part, recul = RECUL_DRONE, reglage = null) {
    if ((reglage?.avant.distance ?? distance) >= recul) return versLeDrone(vue, distance, null, 0);
    const plan = { distance: recul, tangage: TANGAGE_DRONE, regard: REGARD_DRONE };
    if (reglage) {
        const { avant, joueur, max } = reglage;
        plan.distance = borner((recul * joueur.distance) / avant.distance, DISTANCE_MIN, max);
        plan.regard = REGARD_A_BORD;
        plan.tangage = borner(TANGAGE_DRONE + joueur.tangage - avant.tangage, TANGAGE_MIN, TANGAGE_MAX);
    }
    return versLeDrone(vue, distance, plan, part);
}

/**
 * Cercle du tour d'arrivée autour du `personnage` : { distance, tangage }, les mêmes sur les 360° (la caméra ne bute donc sur
 * rien en tournant). Le plus bas qui laisse assez de recul sans toucher ni mur, ni toit, ni sol (`sol(x, z)` : altitude) ;
 * sinon celui qui en laisse le plus : la caméra monte, puis se rapproche.
 */
export function cercleDuTour(personnage, obstacles, { recul = RECUL_DRONE, sol = () => -Infinity } = {}) {
    const depuis = visee(personnage);
    let meilleur = null;
    for (let tangage = TANGAGE_DRONE; tangage <= TANGAGE_PAR_DESSUS + 1e-9; tangage += 0.08) {
        let distance = recul;
        for (let k = 0; k < 72 && distance > DISTANCE_MIN; k++) {
            const d = directionRecul({ lacet: personnage.angle + (k * Math.PI) / 36, tangage });
            distance = reculLibre(depuis, d, distance, obstacles);
            while (distance > DISTANCE_MIN && depuis.y + d.y * distance < sol(depuis.x + d.x * distance, depuis.z + d.z * distance) + GARDE_TOUR) distance -= 0.5;
        }
        if (!meilleur || distance > meilleur.distance + 0.05) meilleur = { distance, tangage };
        if (distance >= recul * PART_RECUL) break;
    }
    return { ...meilleur, distance: Math.max(DISTANCE_MIN, meilleur.distance) };
}

/**
 * Faut-il faire le tour en entrant dans la ville `ville` (#713) ? Un seul par arrivée. `vue` : dernière ville où le joueur est entré
 * depuis l'ouverture de la page (null : il en est reparti ou l'a recommencée ; undefined : aucune encore, `reprise` dit alors s'il
 * vient de la quitter) ; `replace` : il est remis là où il était ; `duDebut` : il a choisi de repartir du début.
 */
export function tourAFaire({ ville, vue, reprise = false, replace = false, duDebut = false }) {
    if (replace) return false;
    return duDebut || (vue === undefined ? !reprise : vue !== ville);
}

/**
 * Tour d'arrivée (#670). `pas({ dt, libre, geste, reduit })` rend { ecart, part, fini } : `ecart` (radians) s'ajoute au lacet du
 * joueur, qui ne change pas : les commandes veulent toujours dire la même direction, et la caméra finit derrière lui.
 * Il attend `libre` (aucun écran devant, ville affichée) ; un `geste`, ou un écran qui s'ouvre, le passe : la caméra revient
 * par le plus court. Mouvements réduits : pas de tour.
 */
export function creerTour() {
    let etape = 'attente';
    let t = 0;
    let depart = { ecart: 0, part: 1 };
    let vu = { ecart: 0, part: 1 };
    const finir = () => {
        etape = 'fini';
        vu = { ecart: 0, part: 0 };
    };
    return {
        pas({ dt, libre = true, geste = false, reduit = false }) {
            if (reduit) finir();
            if (etape === 'attente' && libre) etape = 'tour';
            if (etape === 'tour' && (geste || !libre)) {
                etape = 'retour';
                t = 0;
                depart = { ecart: ecartAngle(0, vu.ecart), part: vu.part };
            }
            if (etape === 'tour') {
                t += dt;
                const s = t - PAUSE_TOUR;
                const retour = borner((s - DUREE_TOUR + AVANT_LA_FIN) / RETOUR_TOUR, 0, 1);
                vu = { ecart: 2 * Math.PI * avancement(borner(s / DUREE_TOUR, 0, 1), ELAN_TOUR), part: 1 - douce(retour) };
                if (retour === 1) finir();
            } else if (etape === 'retour') {
                t += dt;
                const reste = 1 - douce(borner(t / RETOUR_GESTE, 0, 1));
                vu = { ecart: depart.ecart * reste, part: depart.part * reste };
                if (t >= RETOUR_GESTE) finir();
            }
            return { ...vu, fini: etape === 'fini' };
        },
    };
}

/**
 * Le personnage change de place d'un coup (il monte, il descend) : la caméra le rejoint en DUREE_RACCORD s.
 * `sauter(avant, apres)` : positions { x, y, z } ; `pas(dt)` rend l'écart { x, y, z } à ajouter à celle qu'elle suit.
 */
export function creerRaccord() {
    let ecart = { x: 0, y: 0, z: 0 };
    let t = DUREE_RACCORD;
    const reste = () => 1 - douce(Math.min(1, t / DUREE_RACCORD));
    return {
        sauter(avant, apres) {
            const k = reste();
            const e = { x: avant.x - apres.x + ecart.x * k, y: avant.y - apres.y + ecart.y * k, z: avant.z - apres.z + ecart.z * k };
            const loin = Math.hypot(e.x, e.y, e.z) > RACCORD_MAX;
            ecart = loin ? { x: 0, y: 0, z: 0 } : e;
            t = loin ? DUREE_RACCORD : 0;
        },
        pas(dt) {
            t = Math.min(DUREE_RACCORD, t + dt);
            const k = reste();
            return { x: ecart.x * k, y: ecart.y * k, z: ecart.z * k };
        },
    };
}

export function creerDrone() {
    /** Commande tenue pendant que la caméra tourne seule : { x, y, lacet } (lacet pour lequel elle a été donnée), ou null. */
    let cap = null;
    /** Lacet laissé à l'image d'avant : un autre veut dire que le joueur a tourné la caméra. */
    let attendu = null;
    /** Ce qui tourne la caméra : 'course', 'elan', 'vehicule', ou null. */
    let mode = null;
    /** Temps (s) sans que rien ne la tourne, et vitesse de sa rotation (radians par seconde). */
    let arret = FIN_COURSE;
    let vitesse = 0;
    let main = false;
    let envole = false;
    let avance = 0;
    return {
        /** Lacet pour lequel comprendre `commande` ({ x, y, intensite }) ; `lacet` : celui de la caméra. */
        lacetDeCourse(commande, lacet) {
            if (attendu !== null && lacet !== attendu) {
                if (cap) cap.lacet += lacet - attendu;
                main = true;
            }
            attendu = lacet;
            if (!(commande.intensite > 0)) cap = null;
            else if (cap && Math.abs(ecartAngle(angleDe(cap), angleDe(commande))) > AUTRE_DIRECTION) cap = null;
            if (!cap && (mode === 'elan' || mode === 'course') && commande.intensite > 0) cap = { x: commande.x, y: commande.y, lacet };
            return cap ? cap.lacet : lacet;
        },
        /**
         * Après le pas : `reste` (s de super course), `court` (il court vraiment), `aBord` (d'un véhicule), `angle` du personnage, `commande`, `degagee()`
         * (vueDegagee()). Rend { lacet (de la caméra), part (0 à 1, adoucie) }. Mouvements réduits : la caméra ne bouge pas.
         * À bord, le plan ne demande pas de vue dégagée : dans une rue étroite, la caméra monte (camera.js monteeVoulue()).
         */
        pas({ reste, court = false, aBord = false, commande, lacet, angle, dt, reduit = false, degagee }) {
            const voulu = reduit ? null : aBord ? 'vehicule' : reste > 0 ? 'elan' : court ? 'course' : null;
            const actif = voulu !== null;
            if (attendu !== null && lacet !== attendu) main = true; // à bord, aucune commande ne passe par lacetDeCourse()
            if (actif && voulu !== mode) {
                // La course qui suit une super course, ou un arrêt très court, est la même : la caméra reste au joueur
                if (voulu !== 'course' || arret >= FIN_COURSE) main = false;
                envole = false;
                if (voulu !== 'vehicule') cap ??= { x: commande.x, y: commande.y, lacet };
            }
            arret = actif ? 0 : arret + dt;
            if (aBord) cap = null;
            mode = voulu;
            if (!actif || voulu === 'course') envole = false;
            else if (aBord) envole = true;
            else if (envole) envole = degagee();
            else if (avance === 0 && reste >= RESTE_MIN) envole = degagee();
            avance = reduit ? 0 : Math.max(0, Math.min(1, avance + (envole ? dt / ENVOL : -dt / RETOUR)));
            let suite = lacet;
            if (actif && !main) {
                const ecart = ecartAngle(lacet, angle);
                const max = ROTATION_MAX * dt;
                suite = lacet + borner(ecart * Math.min(1, SUIVI * dt), -max, max);
                if (voulu === 'course' && dt > 0) {
                    const v = (suite - lacet) / dt;
                    suite = lacet + borner(v, vitesse - DEPART_ROTATION * dt, vitesse + DEPART_ROTATION * dt) * dt;
                }
            }
            vitesse = dt > 0 ? (suite - lacet) / dt : 0;
            attendu = suite;
            return { lacet: suite, part: douce(avance) };
        },
    };
}
