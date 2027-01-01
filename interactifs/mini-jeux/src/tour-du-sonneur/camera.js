/*
 * La tour pivote d'un quart de tour quand le joueur approche d'un angle ; `theta` en degrés. Mouvements réduits : elle change de face d'un
 * coup, sans tourner.
 */
import { COTE, MARCHE, ecart, modulo } from './parcours.js';
import { PASSAGE } from './regles.js';

/** Distance à l'angle où la tour pivote, et temps entre deux quarts de tour. */
const ANGLE = 13;
const PAUSE = 0.28;

export function creerCamera(reduit) {
    let cible = 0;
    let depuis = 9;
    let attente = 0;
    const camera = {
        theta: 0,
        alt: 0,
        face: 0,
        suivre(dt, { u, vu, vy, alt, porte }) {
            depuis += dt;
            const mur = Math.floor(modulo(u) / COTE) % 4;
            const place = ecart(u, (camera.face + 0.5) * COTE);
            const tourner = (quarts) => { camera.face = (camera.face + quarts + 4) % 4; cible += quarts * 90; depuis = 0; };
            if (porte) {
                if (porte.temps > PASSAGE.milieu && mur !== camera.face) tourner(quartsVers(mur, camera.face));
            } else if (depuis > PAUSE) {
                if (place > MARCHE - ANGLE && vu > 5) tourner(1);
                else if (place < ANGLE - MARCHE && vu < -5) tourner(-1);
                else if (Math.abs(place) > MARCHE + 20) tourner(quartsVers(mur, camera.face));
            }
            camera.theta += (cible - camera.theta) * (reduit ? 1 : Math.min(1, dt * 11));
            camera.alt += (alt - camera.alt) * Math.min(1, dt * (vy < -160 ? 9 : 5));
        },
        /** Carte de départ : on fait le tour de la tour. */
        flaner(dt, hauteur) {
            attente += dt;
            camera.theta = (attente * 9) % 360;
            camera.alt = Math.max(0, hauteur * 0.24 + Math.sin(attente * 0.25) * hauteur * 0.18);
        },
    };
    return camera;
}

/** De la face `avant` à `mur` par le plus court : -1, 0, 1 ou 2 quarts de tour. */
function quartsVers(mur, avant) {
    const quarts = (mur - avant + 4) % 4;
    return quarts === 3 ? -1 : quarts;
}
