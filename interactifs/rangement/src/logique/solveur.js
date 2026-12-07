/*
 * Solveur des entrepôts (section 7) : recherche en largeur sur les positions des caisses. Une transition = une poussée
 * possible (avec sa chute) depuis une case que le docker peut atteindre. On suppose deux dockers qui se suivent (il y a
 * toujours un bot si l'on est seul) : une caisse lourde se pousse comme une autre.
 *
 * Pour un plan, une caisse qui s'immobilise dans une zone y est fixée (n'importe quelle zone : le jeu pose ensuite les
 * étiquettes d'après la solution, `affectation`).
 */
import { caisseAppuyee, caisseEn, cleCaisses, dockerAppuye, estEchelle, estZone, HAUTEUR, LARGEUR, librePourCaisse, pas, pousser } from './monde.js';
import { erreursDeFormat, lirePlan, miroir } from './plan.js';

const SENS = ['gauche', 'droite', 'haut', 'bas'];
const DX = { gauche: -1, droite: 1 };
/** Nombre d'états au-delà duquel la recherche abandonne (plans de la bibliothèque : bien moins). */
export const ETATS_MAX = 200000;

const cle = (x, y) => `${x},${y}`;

/**
 * Cases que le docker atteint depuis (x, y) en marchant, grimpant, prenant les échelles et tombant, sans rien pousser,
 * et poussées possibles en chemin `[{ caisse, sens, depuis }]`.
 */
export function atteignables(monde, x, y) {
    const vues = new Map([[cle(x, y), { x, y }]]);
    const poussees = [];
    const file = [{ x, y }];
    while (file.length) {
        const p = file.shift();
        for (const sens of SENS) {
            const r = pas(monde, p.x, p.y, sens);
            if (!r) continue;
            if (r.type === 'poussee' || r.type === 'tentative') {
                poussees.push({ caisse: r.caisse.id, sens, depuis: p });
                continue;
            }
            const k = cle(r.x, r.y);
            if (!vues.has(k)) {
                vues.set(k, { x: r.x, y: r.y });
                file.push({ x: r.x, y: r.y });
            }
        }
    }
    return { cases: vues, poussees };
}

/** Fixe les caisses non fixées qui reposent dans une zone (règle du solveur pour un plan). */
function fixerDansLesZones(monde) {
    return { ...monde, caisses: monde.caisses.map(c => (!c.fixee && estZone(monde, c.x, c.y) ? { ...c, fixee: true } : c)) };
}

/**
 * Recherche en largeur.
 * - sans `seule` : toutes les caisses doivent finir fixées dans des zones (plan soluble) ;
 * - avec `seule` (id) : seule cette caisse bouge, les autres sont immobiles ; but : elle repose dans une zone libre.
 * Le docker part de `depart` (défaut : le premier docker du monde).
 *
 * @returns {{ soluble: boolean, poussees: (number|null), solution: Array<{caisse: number, sens: string}>, mondes: Object[], affectation: Object<number, number> }}
 *   `mondes` : monde après chaque poussée de la solution ; `affectation` : caisse → rang de la zone où elle finit.
 */
export function resoudre(monde, { seule = null, depart = null, etatsMax = ETATS_MAX } = {}) {
    const d = depart || monde.dockers[0];
    const initial = { ...monde, dockers: [{ id: 0, x: d.x, y: d.y }] };
    const but = (m) => (seule === null
        ? m.caisses.every(c => c.fixee)
        : m.caisses.some(c => c.id === seule && estZone(m, c.x, c.y)));
    const echec = { soluble: false, poussees: null, solution: [], mondes: [], affectation: {} };
    const depuis = new Map();
    const cleEtat = (m) => `${cleCaisses(m)}|${m.dockers[0].x},${m.dockers[0].y}`;
    const k0 = cleEtat(initial);
    depuis.set(k0, null);
    let file = [initial];
    while (file.length) {
        const suivante = [];
        for (const m of file) {
            if (but(m)) return reconstruire(m, depuis, cleEtat);
            const { poussees } = atteignables(m, m.dockers[0].x, m.dockers[0].y);
            for (const p of poussees) {
                if (seule !== null && p.caisse !== seule) continue;
                const avant = { ...m, dockers: [{ id: 0, x: p.depuis.x, y: p.depuis.y }] };
                let apres = pousser(avant, p.caisse, DX[p.sens], 0).monde;
                if (seule === null) apres = fixerDansLesZones(apres);
                const k = cleEtat(apres);
                if (depuis.has(k)) continue;
                depuis.set(k, { parent: m, coup: { caisse: p.caisse, sens: p.sens } });
                if (depuis.size > etatsMax) return echec;
                suivante.push(apres);
            }
        }
        file = suivante;
    }
    return echec;
}

function reconstruire(fin, depuis, cleEtat) {
    const solution = [];
    const mondes = [];
    let m = fin;
    let lien = depuis.get(cleEtat(m));
    while (lien) {
        solution.unshift(lien.coup);
        mondes.unshift(m);
        m = lien.parent;
        lien = depuis.get(cleEtat(m));
    }
    const affectation = {};
    for (const c of fin.caisses) {
        const zone = zonesDe(fin).findIndex(z => z.x === c.x && z.y === c.y);
        if (zone >= 0) affectation[c.id] = zone;
    }
    return { soluble: true, poussees: solution.length, solution, mondes, affectation };
}

/** Zones de la grille, dans l'ordre de lecture. */
export function zonesDe(monde) {
    const zones = [];
    monde.grille.forEach((ligne, y) => [...ligne].forEach((t, x) => { if (t === 'z') zones.push({ x, y }); }));
    return zones;
}

/**
 * La caisse `id` (non fixée) est-elle coincée : ne peut plus atteindre aucune zone libre en la déplaçant seule, les
 * autres caisses immobiles, depuis la position d'un des dockers ?
 */
export function coincee(monde, id) {
    const caisse = monde.caisses.find(c => c.id === id);
    if (!caisse || caisse.fixee) return false;
    return !monde.dockers.some(d => resoudre(monde, { seule: id, depart: d, etatsMax: 20000 }).soluble);
}

/**
 * Case où replacer la caisse `id` jugée fausse (section 3) : sa case de départ si elle est libre, sinon la case de
 * repos libre la plus proche de son départ (hors zone) d'où elle peut encore atteindre une zone libre. Null : aucune.
 */
export function replacement(monde, id) {
    const caisse = monde.caisses.find(c => c.id === id);
    const autres = { ...monde, caisses: monde.caisses.filter(c => c.id !== id) };
    const { x: dx, y: dy } = caisse.depart;
    if (librePourCaisse(autres, dx, dy)) return { x: dx, y: dy };
    const candidates = [];
    for (let y = 0; y < HAUTEUR; y++) {
        for (let x = 0; x < LARGEUR; x++) {
            if (librePourCaisse(autres, x, y) && caisseAppuyee(autres, x, y) && !estZone(autres, x, y)) {
                candidates.push({ x, y, distance: Math.abs(x - dx) + Math.abs(y - dy) });
            }
        }
    }
    candidates.sort((a, b) => a.distance - b.distance || a.y - b.y || a.x - b.x);
    for (const c of candidates) {
        const essai = { ...monde, caisses: monde.caisses.map(k => (k.id === id ? { ...k, x: c.x, y: c.y } : k)) };
        if (!coincee(essai, id)) return { x: c.x, y: c.y };
    }
    return null;
}

/**
 * Contrôles d'accès d'un monde depuis le départ `d` : caisses non fixées, zones libres et échelles atteignables ; et,
 * depuis chaque case atteinte, le départ reste atteignable (un docker n'est jamais coincé après une chute).
 */
export function erreursDAcces(monde, d) {
    const erreurs = [];
    const { cases } = atteignables(monde, d.x, d.y);
    const pres = (x, y) => cases.has(cle(x, y)) || cases.has(cle(x - 1, y)) || cases.has(cle(x + 1, y));
    for (const c of monde.caisses) {
        if (!c.fixee && !cases.has(cle(c.x - 1, c.y)) && !cases.has(cle(c.x + 1, c.y))) erreurs.push(`caisse ${c.id} hors d'atteinte depuis ${d.x},${d.y}`);
    }
    for (const z of zonesDe(monde)) {
        if (!caisseEn(monde, z.x, z.y) && !pres(z.x, z.y)) erreurs.push(`zone ${z.x},${z.y} hors d'atteinte depuis ${d.x},${d.y}`);
    }
    monde.grille.forEach((ligne, y) => [...ligne].forEach((t, x) => {
        if (t === 'H' && estEchelle(monde, x, y) && !cases.has(cle(x, y))) erreurs.push(`échelle ${x},${y} hors d'atteinte depuis ${d.x},${d.y}`);
    }));
    for (const p of cases.values()) {
        if (!atteignables(monde, p.x, p.y).cases.has(cle(d.x, d.y))) {
            erreurs.push(`docker coincé en ${p.x},${p.y} (départ ${d.x},${d.y} inaccessible)`);
            break;
        }
    }
    return erreurs;
}

/**
 * Validation d'un plan (section 7) : format ; caisses posées au départ ; soluble, en lui-même et en miroir ; depuis
 * chaque départ, tout est atteignable et aucun docker n'est coincé, au départ et après chaque poussée de la solution.
 * Liste vide : plan valide.
 */
export function validerPlan(plan, difficulte = null) {
    const format = erreursDeFormat(plan, difficulte);
    if (format.length) return format;
    const erreurs = [];
    for (const [nom, lignes] of [['plan', plan], ['miroir', miroir(plan)]]) {
        const monde = lirePlan(lignes);
        if (monde.caisses.some(c => !caisseAppuyee(monde, c.x, c.y))) erreurs.push(`${nom} : une caisse est en l'air au départ`);
        if (monde.departs.some(d => !dockerAppuye(monde, d.x, d.y))) erreurs.push(`${nom} : un départ de docker est en l'air`);
        const r = resoudre(monde);
        if (!r.soluble) {
            erreurs.push(`${nom} : insoluble`);
            continue;
        }
        for (const d of monde.departs) {
            for (const etape of [monde, ...r.mondes]) {
                const acces = erreursDAcces({ ...etape, dockers: monde.dockers }, d);
                if (acces.length) {
                    erreurs.push(`${nom} : ${acces[0]}`);
                    break;
                }
            }
        }
    }
    return erreurs;
}
