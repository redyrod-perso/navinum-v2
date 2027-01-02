/*
 * Traverse les passages couverts d'une ville sans 3D (#864) : le joueur suit le chemin que Lou montrerait, aller et retour, et l'on relève à chaque image
 * la caméra, Lou et un coéquipier qui suit. Repris par tests/passage.test.js.
 *
 *     node outils/mesure/passages.mjs <ville>        (terrains déjà écrits dans ressources/terrains)
 */
import { existsSync, readFileSync } from 'node:fs';
import { creerCadre } from '../../src/logique/cadre.js';
import { HAUTEUR_VISEE, TANGAGE_JOUEUR, distanceObstacle, obstaclesPourCamera } from '../../src/logique/camera.js';
import { nouveauCompagnon, pasCompagnon } from '../../src/logique/compagnon.js';
import { avecCouloirs } from '../../src/logique/couloirs.js';
import { libre, obstaclesAuSol, pasPersonnage } from '../../src/logique/deplacement.js';
import { indexer, obstaclesDuSegment } from '../../src/logique/grille.js';
import { creerCadrePassage, creerSuiviPassage } from '../../src/logique/passage.js';
import { allureDeSuite, creerSuite } from '../../src/logique/suite.js';
import { fusionnerReliefs, hauteurAffichee, lireTerrain } from '../../src/logique/terrain.js';
import { chemin, ligneLibre } from '../../src/logique/trajet.js';

const DT = 1 / 30;
const scenes = new URL('../../src/scenes/', import.meta.url);
const lire = (nom) => JSON.parse(readFileSync(new URL(nom, scenes), 'utf8'));

/** Ville prête à parcourir : { plan, pieds, camera, sol }. `terrains` : octets de chaque quartier. */
export function chargerVille(ville, terrains) {
    const brut = lire(`${ville}/plan.json`);
    const plan = existsSync(new URL(`${ville}/passages.json`, scenes)) ? avecCouloirs(brut, lire(`${ville}/passages.json`)) : brut;
    const lus = terrains.map((t) => lireTerrain(t));
    const relief = fusionnerReliefs(lus.map((t) => t.relief));
    const sol = (x, z) => hauteurAffichee(relief, x, z);
    const obstacles = lus.flatMap((t) => t.obstacles);
    return { plan, sol, pieds: indexer(obstaclesAuSol(obstacles)), camera: indexer(obstaclesPourCamera(obstacles, sol)) };
}

/** Chemin passant par des points donnés ; lève une erreur s'il n'y en a pas. */
export function relier(points, { plan, pieds }) {
    const etapes = [];
    for (let k = 1; k < points.length; k += 1) {
        const suite = chemin(etapes.at(-1) ?? points[0], points[k], { obstacles: pieds, limites: plan.limites, portee: 1 });
        if (!suite) throw new Error(`aucun chemin vers ${points[k].x}, ${points[k].z}`);
        etapes.push(...suite);
    }
    return etapes;
}

/**
 * Parcourt `etapes` depuis `depart`. `doigt` : le joueur tourne lui-même la vue dans le sens de la marche ; sinon il ne touche qu'au joystick.
 * `dansLesPas: false` : Lou garde son suivi habituel.
 */
export function rejouer({ plan, pieds, camera, sol }, depart, etapes, { doigt = true, course = false, reduit = false, dansLesPas = true } = {}) {
    const ctx = { obstacles: pieds, limites: plan.limites };
    const cadre = creerCadrePassage(creerCadre(6), plan.couloirs);
    const suivi = creerSuiviPassage(plan.couloirs);
    const suite = creerSuite();
    const cap = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
    let lacet = cap(depart, etapes[0]);
    let moi = { ...depart, angle: lacet, allure: 'repos', vitesse: 0 };
    let ami = { x: moi.x, z: moi.z, angle: lacet };
    const lou = nouveauCompagnon(moi, { ...ctx, visible: () => false, voisins: [] });
    const r = { images: [], fini: false, dansUnMur: false, louSauts: 0, amiSauts: 0, louLoin: 0, amiLoin: 0 };
    for (let i = 0, n = 0; i < 30 * 180; i += 1) {
        const t = i * DT * 1000;
        while (n < etapes.length && Math.hypot(etapes[n].x - moi.x, etapes[n].z - moi.z) < 0.35) n += 1;
        if (n >= etapes.length) { r.fini = true; break; }
        const vers = cap(moi, etapes[n]);
        if (doigt) {
            const ecart = Math.atan2(Math.sin(vers - lacet), Math.cos(vers - lacet));
            lacet += Math.max(-1.8 * DT, Math.min(1.8 * DT, ecart * 4 * DT));
        }
        const commande = { x: -Math.sin(vers - lacet), y: -Math.cos(vers - lacet), intensite: 1 };
        moi = { ...moi, ...pasPersonnage(moi, commande, { lacet, course, dt: DT, ...ctx }) };
        const avant = { x: lou.x, z: lou.z };
        if (!(dansLesPas && suivi.pas(lou, moi, { dt: DT, lacet, ...ctx }))) {
            pasCompagnon(lou, moi, { dt: DT, maintenant: t, ...ctx, visible: () => false, voisins: [], lacet, mobiles: [], fleche: null });
        }
        if (Math.hypot(lou.x - avant.x, lou.z - avant.z) > 1) r.louSauts += 1;
        const s = suite.pas({ moi: ami, lead: moi, rang: 1, maintenant: t, occupe: false, degage: (a, b) => ligneLibre(a, b, pieds, plan.limites, 0) });
        if (s.rejoindre) {
            r.amiSauts += 1;
            ami = { ...ami, x: moi.x, z: moi.z };
        } else {
            const a = allureDeSuite(s);
            ami = { ...ami, ...pasPersonnage(ami, a.commande, { lacet: a.lacet, course: a.course, elan: a.elan, dt: DT, ...ctx }) };
        }
        r.louLoin = Math.max(r.louLoin, Math.hypot(lou.x - moi.x, lou.z - moi.z));
        r.amiLoin = Math.max(r.amiLoin, Math.hypot(ami.x - moi.x, ami.z - moi.z));
        r.dansUnMur ||= !libre(moi.x, moi.z, 0.34, pieds) || !libre(lou.x, lou.z, 0.24, pieds);
        const vise = { x: moi.x, y: sol(moi.x, moi.z), z: moi.z };
        const c = cadre.pas({ vise, vue: { lacet, tangage: TANGAGE_JOUEUR }, plane: { distance: 6, regard: 0.15 }, sol, obstacles: camera, dt: DT, reduit });
        r.images.push({ t: t / 1000, part: c.part, recul: c.recul, tangage: c.tangage, lacet, x: moi.x, z: moi.z, position: c.position, masque: masque(c, vise, camera) });
    }
    return r;
}

/** Un mur vu de face, donc dessiné, et au-delà du plan proche, est-il entre la caméra et la tête du joueur ? */
function masque(c, vise, camera) {
    const v = { x: vise.x - c.position.x, y: vise.y + HAUTEUR_VISEE - c.position.y, z: vise.z - c.position.z };
    const l = Math.hypot(v.x, v.y, v.z);
    if (l < 0.3) return false;
    const u = { x: v.x / l, y: v.y / l, z: v.z / l };
    const mur = obstaclesDuSegment(camera, c.position, vise).filter((o) => !o.petit).reduce((m, o) => Math.min(m, distanceObstacle(c.position, u, o, l)), Infinity);
    return mur < l - 0.05 && mur > c.proche + 0.05;
}

/** Chiffres d'une traversée. */
export function resumer({ images, fini, dansUnMur, louSauts, amiSauts, louLoin, amiLoin }) {
    const dedans = images.filter((i) => i.part > 0.95);
    const f = (x) => Math.round(x * 100) / 100;
    const vite = (cle) => images.reduce((m, i, k) => Math.max(m, k ? Math.abs(i[cle] - images[k - 1][cle]) / DT : 0), 0);
    const part = (test) => `${f((100 * images.filter(test).length) / images.length)} %`;
    return {
        fini, duree: f(images.at(-1).t), dedans: f(dedans.length * DT), reculMoyen: f(dedans.reduce((s, i) => s + i.recul, 0) / dedans.length), reculMin: f(Math.min(...dedans.map((i) => i.recul))),
        masque: part((i) => i.masque), 'hauteur °/s': f((vite('tangage') * 180) / Math.PI), 'recul m/s': f(vite('recul')), louLoin: f(louLoin), louSauts, amiLoin: f(amiLoin), amiSauts, dansUnMur,
    };
}

/** Un point dehors devant chaque bout d'un passage, et l'aller-retour entre eux ; cul-de-sac : jusqu'à la cour. */
export const TRAVERSEES = {
    lyon: {
        'longue-allee': [{ x: 11, z: -150 }, { x: -26.5, z: -168.5 }, { x: -61.5, z: -178 }],
        'cour-de-la-galerie': [{ x: 2, z: -528 }, { x: -16, z: -526.5 }],
        'passage-des-terreaux': [{ x: 346, z: -725 }, { x: 426, z: -746 }],
    },
};
export const allerRetour = (points) => [...points, ...points.slice(0, -1).reverse()];
export const FACONS = { 'vue tournée au doigt': {}, 'joystick seul': { doigt: false }, 'en courant, joystick seul': { doigt: false, course: true } };

if (process.argv[1] === new URL(import.meta.url).pathname) {
    const ville = process.argv[2] ?? 'lyon';
    const { quartiers } = lire(`${ville}/plan.json`);
    const v = chargerVille(ville, quartiers.map((q) => readFileSync(new URL(`../../ressources/terrains/${ville}-${q.id}.bin`, import.meta.url))));
    for (const [id, points] of Object.entries(TRAVERSEES[ville])) {
        const tour = allerRetour(points);
        const etapes = relier(tour, v);
        console.log(`\n${id}`);
        console.table(Object.fromEntries(Object.entries(FACONS).map(([nom, o]) => [nom, resumer(rejouer(v, tour[0], etapes, o))])));
    }
}
