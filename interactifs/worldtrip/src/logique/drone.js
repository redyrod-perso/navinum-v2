/*
 * Plan de drone pendant la super course (elan.js), sans DOM ni moteur 3D (testé par `npm test`) : la caméra vient derrière
 * le personnage, dans la direction où il court ; si la vue est dégagée, elle recule, monte et regarde au loin, puis revient.
 *
 * La direction du personnage dépend de l'endroit où regarde la caméra. Pendant qu'elle tourne seule, le **cap** est donc
 * gardé : la touche ou le joystick tenus veulent toujours dire la même direction, jusqu'à ce que le joueur en change. S'il
 * tourne lui-même la caméra, elle lui obéit : le plan ne la reprend qu'à la super course suivante.
 */
import { RECUL_COURT, directionRecul, reculLibre, visee } from './camera.js';
import { ecartAngle } from './deplacement.js';
import { estCache } from './vue.js';

/** Recul (m), hauteur (tangage) et regard relevé (radians) du plan de drone : l'horizon est dans le haut de l'image. */
export const RECUL_DRONE = 14;
export const TANGAGE_DRONE = 0.42;
export const REGARD_DRONE = 0.3;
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
/** Écart (radians) entre deux commandes au-delà duquel le joueur a changé de direction. */
const AUTRE_DIRECTION = 0.6;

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

/** Vue { distance, tangage, regard } pour une `part` du plan de drone (0 à 1). Un joueur déjà plus loin garde sa vue. */
export function vueDeDrone(vue, distance, part, recul = RECUL_DRONE) {
    if (part <= 0 || distance >= recul) return { distance, tangage: vue.tangage, regard: 0 };
    return {
        distance: distance + (recul - distance) * part,
        tangage: vue.tangage + (TANGAGE_DRONE - vue.tangage) * part,
        regard: REGARD_DRONE * part,
    };
}

export function creerDrone() {
    /** Commande tenue pendant que la caméra tourne seule : { x, y, lacet } (lacet pour lequel elle a été donnée), ou null. */
    let cap = null;
    /** Lacet laissé à l'image d'avant : un autre veut dire que le joueur a tourné la caméra. */
    let attendu = null;
    let enElan = false;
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
            if (!cap && enElan && commande.intensite > 0) cap = { x: commande.x, y: commande.y, lacet };
            return cap ? cap.lacet : lacet;
        },
        /**
         * Après le pas : `reste` (s de super course), `angle` du personnage, `commande`, `degagee()` (vueDegagee()). Rend
         * { lacet (de la caméra), part (0 à 1, adoucie) }. Mouvements réduits : la caméra ne bouge pas.
         */
        pas({ reste, commande, lacet, angle, dt, reduit = false, degagee }) {
            const actif = reste > 0 && !reduit;
            if (actif && !enElan) {
                main = false;
                envole = false;
                cap ??= { x: commande.x, y: commande.y, lacet };
            }
            enElan = actif;
            if (!actif) envole = false;
            else if (envole) envole = degagee();
            else if (avance === 0 && reste >= RESTE_MIN) envole = degagee();
            avance = reduit ? 0 : Math.max(0, Math.min(1, avance + (envole ? dt / ENVOL : -dt / RETOUR)));
            let suite = lacet;
            if (actif && !main) {
                const ecart = ecartAngle(lacet, angle);
                const max = ROTATION_MAX * dt;
                suite = lacet + Math.max(-max, Math.min(max, ecart * Math.min(1, SUIVI * dt)));
            }
            attendu = suite;
            return { lacet: suite, part: avance * avance * (3 - 2 * avance) };
        },
    };
}
