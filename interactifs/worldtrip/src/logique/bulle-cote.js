/*
 * Une bulle du compagnon qui dit un côté (« C'est à droite ! ») reste 5 s à l'écran ; en course, le joueur a pris le virage en 1 à 2 s et le suivant part
 * parfois de l'autre côté (#828). La phrase était juste quand il l'a dite : elle s'efface dès qu'elle ne l'est plus. Sans DOM (testé par `npm test`).
 */
import { ecartAngle } from './deplacement.js';
import { angleVers } from './proximite.js';

/** Écart (radians) à partir duquel la flèche montre nettement un côté : la caméra qui finit de tourner n'en est pas là. */
const NET = (20 * Math.PI) / 180;

/** Le `cote` dit (direCote(), compagnon.js) est-il le contraire de ce que montre la flèche vers `vers`, vu de la caméra (`lacet`) ? */
export function coteContraire(cote, { position, lacet, vers }) {
    const ecart = ecartAngle(lacet, angleVers(position, vers)); // positif : à gauche
    const [travers, devant] = [Math.sin(ecart), Math.cos(ecart)];
    if (cote === 'à gauche') return travers < -Math.sin(NET);
    if (cote === 'à droite') return travers > Math.sin(NET);
    if (cote === 'devant nous') return devant < -Math.SQRT1_2;
    if (cote === 'derrière nous') return devant > Math.SQRT1_2;
    return false;
}
