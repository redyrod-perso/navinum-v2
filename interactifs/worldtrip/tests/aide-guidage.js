/* Aide aux tests du guide (#779) : une promenade qui suit la flèche, et ce que Lou en dit. */
import { VITESSE_COURSE } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { suiviChemin, suiviParoles } from '../src/logique/guidage.js';
import { angleVers, distance } from '../src/logique/proximite.js';

export const limites = { minX: -400, maxX: 400, minZ: -400, maxZ: 400 };
export const boite = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 3, z1] });
export const IMAGE = 1000 / 30;
/** Un bassin : le but est en face, à 60 m, et il faut en faire le tour. */
export const BASSIN = indexer([boite(-20, -200, 20, 60)]);
export const BUT = { id: 'pecheur', type: 'pnj', x: 30, z: 0 };
export const objectif = { cle: 'a', cible: BUT };

/** Marche du joueur : `diriger(t, guide, position)` rend la direction, ou null (arrêt). Rend ce que Lou a dit [{ situation, metres }]. */
export function promenade({ depart, cible = BUT, obstacles = BASSIN, duree = 200000, diriger = (t, g, p) => angleVers(p, g.prochain), calcul = Infinity, vitesse = VITESSE_COURSE, o = { ...objectif, cible }, image = () => {}, lim = limites }) {
    const [chemin, paroles] = [suiviChemin(), suiviParoles()];
    const p = { ...depart };
    const dites = [];
    for (let t = 0; t < duree; t += IMAGE) {
        const guide = chemin.pas({ position: p, cible, obstacles, limites: lim, maintenant: t, calcul });
        const situation = paroles.pas({ position: p, objectif: o, guide });
        if (situation) { paroles.dite(situation); dites.push({ situation, metres: guide.metres }); }
        image({ t, guide, p });
        if (distance(p, cible) <= 2.5) break;
        const angle = diriger(t, guide, p);
        if (angle === null) continue;
        p.x += (Math.sin(angle) * vitesse * IMAGE) / 1000;
        p.z += (Math.cos(angle) * vitesse * IMAGE) / 1000;
    }
    return { dites, p };
}
