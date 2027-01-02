/*
 * Trajet de chaque niveau d'une ville, calculé sur son vrai terrain (#750) : missions dans l'ordre conseillé, puis monuments restants.
 *
 *     node outils/ign/trajets.mjs <ville> [--points <fichier.json>]
 *
 * Lit outils/ign/<ville>/niveaux.json ({ niveaux : [{ id, titre, depart, mots, etapes : [{ vers, fait, bateau? }] }] }, `vers` : un emplacement
 * du plan), src/scenes/<ville>/plan.json et ressources/terrains/. Le chemin est celui que Lou prendrait (chemin()). Affiche la longueur, la
 * durée estimée, la part déjà parcourue (dans le niveau et aux niveaux d'avant) et le plus long retour sur ses pas. Fonctions pures,
 * reprises par tests/<ville>.test.js.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { avecCouloirs } from '../../src/logique/couloirs.js';
import { obstaclesAuSol } from '../../src/logique/deplacement.js';
import { indexer } from '../../src/logique/grille.js';
import { fusionnerReliefs, lireRampes, lireTerrain } from '../../src/logique/terrain.js';
import { chemin } from '../../src/logique/trajet.js';

/** Écart (m) sous lequel on repasse au même endroit : la largeur d'une rue ordinaire. */
export const MEME_ENDROIT = 6;
/** Pas (m) entre deux points contrôlés, et longueur (m) de trajet juste derrière soi qui ne compte pas comme un retour. */
const PAS = 2;
const DERRIERE = 24;
/** Durée : vitesse moyenne (m/s, entre marche et course), détours, mots lus par minute, secondes par étape, mots lus par monument. */
const RYTHME = { vitesse: 3.4, detours: 1.1, lecture: 190, etape: 33, monument: 38 };

/** Plan d'une ville comme dans le jeu : avec ses passages couverts s'il y en a (#864). */
export function lirePlan(ville) {
    const lire = (f) => JSON.parse(readFileSync(f, 'utf8'));
    const passages = new URL(`../../src/scenes/${ville}/passages.json`, import.meta.url);
    const plan = lire(new URL(`../../src/scenes/${ville}/plan.json`, import.meta.url));
    return existsSync(passages) ? avecCouloirs(plan, lire(passages)) : plan;
}

/** Terrain d'une ville pour marcher : { obstacles, limites }. `terrains` : octets de chaque quartier. */
export function terrainDeMarche(plan, terrains) {
    const lus = terrains.map((t) => lireTerrain(t));
    const relief = { ...fusionnerReliefs(lus.map((t) => t.relief)), rampes: lireRampes(plan.rampes) };
    return { obstacles: indexer(obstaclesAuSol([...plan.obstacles, ...lus.flatMap((t) => t.obstacles), { nom: 'mer', mer: relief }])), limites: plan.limites, relief };
}

/** Points tous les PAS m le long d'une ligne brisée. */
function decouper(ligne) {
    const res = [];
    for (let i = 1; i < ligne.length; i += 1) {
        const [a, b] = [ligne[i - 1], ligne[i]];
        const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / PAS));
        for (let k = 0; k < n; k += 1) res.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    return res;
}

/** Trajets de tous les niveaux : [{ id, metres, minutes, dejaIci, dejaAvant, retour, points, etapes }] ; lève une erreur si un lieu ne s'atteint pas. */
export function trajetsDesNiveaux({ niveaux }, plan, terrain) {
    const la = (id) => plan.emplacements.find((e) => e.id === id) ?? (() => { throw new Error(`emplacement inconnu : ${id}`); })();
    const avant = [];
    return niveaux.map((niveau) => {
        let ou = niveau.depart;
        const points = [];
        const etapes = [];
        for (const etape of niveau.etapes) {
            const cible = la(etape.vers);
            if (!etape.bateau) {
                const suite = chemin(ou, cible, { obstacles: terrain.obstacles, limites: terrain.limites, portee: 2 });
                if (!suite) throw new Error(`${niveau.id} : aucun chemin vers ${etape.vers}`);
                const troncon = decouper([ou, ...suite]);
                points.push(...troncon);
                etapes.push({ ...etape, metres: troncon.length * PAS });
                ou = suite.at(-1) ?? ou;
            } else ou = { x: cible.x, z: cible.z };
        }
        const proche = (p, liste) => liste.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < MEME_ENDROIT);
        let [ici, dejaAvant, suite, retour] = [0, 0, 0, 0];
        points.forEach((p, i) => {
            const repasse = proche(p, points.slice(0, Math.max(0, i - DERRIERE / PAS)));
            suite = repasse ? suite + PAS : 0;
            retour = Math.max(retour, suite);
            ici += repasse;
            dejaAvant += proche(p, avant);
        });
        avant.push(...points);
        const metres = points.length * PAS;
        const n = niveau.etapes.filter((e) => e.fait === 'etape').length;
        const monuments = niveau.etapes.filter((e) => e.fait === 'monument').length;
        const minutes = (metres * RYTHME.detours) / RYTHME.vitesse / 60 + ((niveau.mots ?? 0) + monuments * RYTHME.monument) / RYTHME.lecture + (n * RYTHME.etape) / 60
            + niveau.etapes.reduce((t, e) => t + (e.bateau ?? 0), 0) / 60;
        return { id: niveau.id, metres, minutes, dejaIci: ici / points.length, dejaAvant: dejaAvant / points.length, retour, points, etapes };
    });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
    const ville = process.argv[2];
    const jeu = new URL('../../', import.meta.url);
    const lire = (f) => JSON.parse(readFileSync(new URL(f, jeu), 'utf8'));
    const plan = lirePlan(ville);
    const terrain = terrainDeMarche(plan, plan.quartiers.map((q) => readFileSync(new URL(`ressources/${q.terrain}`, jeu))));
    const res = trajetsDesNiveaux(lire(`outils/ign/${ville}/niveaux.json`), plan, terrain);
    for (const r of res) {
        console.log(`${r.id} : ${r.metres} m, ${r.minutes.toFixed(0)} min ; déjà parcouru : ${Math.round(r.dejaIci * 100)} % ici, ${Math.round(r.dejaAvant * 100)} % aux niveaux d'avant ; plus long retour : ${r.retour} m`);
        for (const e of r.etapes) console.log(`    ${e.vers} (${e.fait}) : ${e.metres} m`);
    }
    const i = process.argv.indexOf('--points');
    if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(res.map((r) => r.points.map((p) => [Math.round(p.x), Math.round(p.z)]))));
}
