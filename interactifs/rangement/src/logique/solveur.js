/*
 * Solveur des entrepôts (section 7) : recherche en largeur sur les positions des caisses. Une transition = une poussée
 * possible (avec sa chute) depuis une case que le docker peut atteindre. On suppose deux dockers qui se suivent (il y a
 * toujours un bot si l'on est seul) : une caisse lourde se pousse comme une autre.
 *
 * Le jeu ne sait pas quelle caisse va dans quelle zone : les étiquettes viennent des propositions du serveur, posées
 * au hasard sur les zones. Un plan valide est donc soluble pour **chaque** affectation caisse → zone (`nonLivrables()`).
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

/** Rang de la zone en (x, y) parmi `zones`, ou -1. */
function rangDeZone(zones, x, y) {
    return zones.findIndex(z => z.x === x && z.y === y);
}

/**
 * Caisses non fixées qui reposent dans une zone après une poussée. Sans `affectation`, elles y sont fixées (n'importe
 * quelle zone) ; avec, seulement dans **leur** zone : une caisse qui repose dans une autre zone serait jugée fausse et
 * renvoyée, la transition est interdite (null).
 */
function fixer(monde, zones, affectation) {
    let interdit = false;
    const caisses = monde.caisses.map((c) => {
        if (c.fixee) return c;
        const zone = rangDeZone(zones, c.x, c.y);
        if (zone < 0) return c;
        if (affectation && affectation[c.id] !== zone) interdit = true;
        return { ...c, fixee: true };
    });
    return interdit ? null : { ...monde, caisses };
}

/**
 * Recherche en largeur. Le docker part de `depart` (défaut : le premier docker du monde).
 * - `affectation` (caisse → rang de zone) : chaque caisse doit finir fixée dans **sa** zone ; reposer dans une autre
 *   zone est interdit (en jeu, elle serait jugée fausse) ;
 * - sans `affectation` : toutes les caisses doivent finir fixées, chacune dans la première zone où elle s'immobilise ;
 * - `livree` (id, avec `affectation`) : seule cette caisse est poussée (les autres peuvent tomber) ; but : elle est
 *   fixée dans sa zone ;
 * - `seule` (id) : seule cette caisse bouge, rien n'est fixé ; but : elle repose dans une zone.
 *
 * @returns {{ soluble: boolean, poussees: (number|null), solution: Array<{caisse: number, sens: string, y: number}>, mondes: Object[], affectation: Object<number, number>, depasse?: boolean }}
 *   `solution` : poussées (`y` : rangée où elle a lieu) ; `mondes` : monde après chaque poussée ; `affectation` :
 *   caisse → rang de la zone où elle finit ; `depasse` : recherche abandonnée au-delà de `etatsMax`, ou à
 *   l'`echeance` (heure en ms selon `horloge()`, vérifiée à chaque état exploré ; `horsDelai: true` en plus).
 */
export function resoudre(monde, { seule = null, livree = null, affectation = null, depart = null, etatsMax = ETATS_MAX, echeance = null, horloge = Date.now } = {}) {
    const d = depart || monde.dockers[0];
    const zones = zonesDe(monde);
    const initial = { ...monde, dockers: [{ id: 0, x: d.x, y: d.y }] };
    const bouge = seule ?? livree;
    const but = (m) => {
        if (seule !== null) return m.caisses.some(c => c.id === seule && estZone(m, c.x, c.y));
        if (livree !== null) return m.caisses.some(c => c.id === livree && c.fixee);
        return m.caisses.every(c => c.fixee);
    };
    // État : caisses et région du docker (sa plus petite case atteignable) ; deux positions du docker dans la même
    // région donnent les mêmes poussées, on ne les explore qu'une fois (technique classique du Sokoban)
    const infos = new Map();
    const decrire = (m) => {
        const { cases, poussees } = atteignables(m, m.dockers[0].x, m.dockers[0].y);
        let region = null;
        for (const k of cases.keys()) if (region === null || k < region) region = k;
        const info = { cle: `${cleCaisses(m)}|${region}`, poussees };
        infos.set(m, info);
        return info;
    };
    const cleEtat = (m) => infos.get(m).cle;
    const depuis = new Map();
    depuis.set(decrire(initial).cle, null);
    let file = [initial];
    while (file.length) {
        const suivante = [];
        for (const m of file) {
            if (but(m)) return reconstruire(m, depuis, cleEtat, zones);
            if (echeance !== null && horloge() > echeance) return { ...ECHEC, depasse: true, horsDelai: true };
            const { poussees } = infos.get(m);
            for (const p of poussees) {
                if (bouge !== null && p.caisse !== bouge) continue;
                const avant = { ...m, dockers: [{ id: 0, x: p.depuis.x, y: p.depuis.y }] };
                let apres = pousser(avant, p.caisse, DX[p.sens], 0).monde;
                if (seule === null) {
                    apres = fixer(apres, zones, affectation);
                    if (!apres) continue;
                }
                const k = decrire(apres).cle;
                if (depuis.has(k)) {
                    infos.delete(apres);
                    continue;
                }
                depuis.set(k, { parent: m, coup: { caisse: p.caisse, sens: p.sens, y: p.depuis.y } });
                if (depuis.size > etatsMax) return { ...ECHEC, depasse: true };
                suivante.push(apres);
            }
        }
        file = suivante;
    }
    return ECHEC;
}

const ECHEC = { soluble: false, poussees: null, solution: [], mondes: [], affectation: {} };

/**
 * Affectations caisse → zone (permutations, `[rang de zone de la caisse 0, …]`) pour lesquelles il n'existe **pas**
 * d'ordre de livraison : les caisses amenées une à une dans leur zone (`resoudre({ livree })`), les autres restant
 * immobiles. C'est une condition suffisante (un plan sans affectation rendue ici est soluble pour toutes), plus
 * rapide qu'une recherche sur toutes les caisses à la fois, et proche de la façon dont on joue. Les livraisons sont
 * mémorisées d'une affectation à l'autre. Rend aussi `complete: false` si une recherche a dépassé `etatsMax`, et
 * `horsDelai: true` (sans aller plus loin) si l'`echeance` est passée (voir `resoudre()`).
 *
 * En cours de partie (bot, #347) : une caisse déjà fixée garde sa zone ; seules les autres sont permutées sur les zones
 * libres (au départ d'un plan, rien n'est fixé : toutes les permutations).
 */
export function nonLivrables(monde, { depart = null, etatsMax = 20000, echeance = null, horloge = Date.now } = {}) {
    const d = depart || monde.dockers[0];
    const initial = { ...monde, dockers: [{ id: 0, x: d.x, y: d.y }] };
    const livraisons = new Map();
    const issues = new Map();
    let complete = true;
    const cleEtat = (m) => `${cleCaisses(m)}|${m.dockers[0].x},${m.dockers[0].y}`;
    const livrer = (m, id, affectation) => {
        const k = `${cleEtat(m)}|${id}>${affectation[id]}`;
        if (!livraisons.has(k)) {
            const r = resoudre(m, { livree: id, affectation, etatsMax, echeance, horloge });
            if (r.horsDelai) throw HORS_DELAI;
            if (r.depasse) complete = false;
            livraisons.set(k, r.soluble ? (r.mondes.at(-1) || m) : null);
        }
        return livraisons.get(k);
    };
    const livrable = (m, affectation) => {
        const restantes = m.caisses.filter(c => !c.fixee);
        if (!restantes.length) return true;
        const k = `${cleEtat(m)}|${restantes.map(c => `${c.id}>${affectation[c.id]}`).join(',')}`;
        if (issues.has(k)) return issues.get(k);
        issues.set(k, false);
        let ok = false;
        for (const c of restantes) {
            const suite = livrer(m, c.id, affectation);
            if (suite && livrable(suite, affectation)) {
                ok = true;
                break;
            }
        }
        issues.set(k, ok);
        return ok;
    };
    try {
        const zones = zonesDe(monde);
        const mobiles = monde.caisses.filter(c => !c.fixee);
        const prises = new Set(monde.caisses.filter(c => c.fixee).map(c => rangDeZone(zones, c.x, c.y)));
        const libres = zones.map((_, i) => i).filter(i => !prises.has(i));
        const affectations = permutations(mobiles.length).map((p) => {
            const a = [];
            for (const c of monde.caisses) a[c.id] = c.fixee ? rangDeZone(zones, c.x, c.y) : libres[p[mobiles.indexOf(c)]];
            return a;
        });
        const manquantes = affectations.filter(a => !livrable(initial, a));
        return { manquantes, complete };
    } catch (e) {
        if (e === HORS_DELAI) return { manquantes: [], complete: false, horsDelai: true };
        throw e;
    }
}

const HORS_DELAI = Symbol('hors délai');

function reconstruire(fin, depuis, cleEtat, zones) {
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
        const zone = rangDeZone(zones, c.x, c.y);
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
    // Une caisse est à portée si un docker se tient à côté d'elle, ou si elle repose sur une caisse mobile à portée
    // (pile dans une colonne de chute : elle descendra quand celle du dessous partira)
    const aPortee = (c) => cases.has(cle(c.x - 1, c.y)) || cases.has(cle(c.x + 1, c.y))
        || Boolean(caisseEn(monde, c.x, c.y + 1) && !caisseEn(monde, c.x, c.y + 1).fixee && aPortee(caisseEn(monde, c.x, c.y + 1)));
    for (const c of monde.caisses) {
        if (!c.fixee && !aPortee(c)) erreurs.push(`caisse ${c.id} hors d'atteinte depuis ${d.x},${d.y}`);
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

/** Monde vu dans un miroir (gauche et droite échangées). */
function retourner(monde) {
    const x = (o) => ({ ...o, x: LARGEUR - 1 - o.x });
    return { ...monde, grille: miroir(monde.grille), caisses: monde.caisses.map(x), dockers: monde.dockers.map(x) };
}

/** Permutations de 0..n-1 (affectations possibles de n caisses à n zones). */
export function permutations(n) {
    if (n === 0) return [[]];
    return permutations(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));
}

/** Nombre de poussées de la solution la plus favorable, selon la difficulté. */
export const POUSSEES = { facile: [1, 8], moyen: [8, 14], difficile: [14, Infinity] };

const estPlancher = (ligne) => ligne.includes('#');

/**
 * Règles de difficulté d'un plan (section 7), d'après sa résolution la plus courte `r` (`resoudre()`) :
 * - poussées de la solution la plus favorable : facile ≤ 8, moyen 8 à 14, difficile ≥ 14 ;
 * - facile : une échelle continue du sol au dernier étage, pas trois rangées vides en haut ;
 * - difficile : aucune échelle ne relie plus de deux étages (zigzag), un muret de deux briques au moins, et la solution
 *   pousse des caisses sur deux étages au moins.
 */
export function erreursDeDifficulte(plan, difficulte, r) {
    const lignes = Array.isArray(plan) ? plan : String(plan).split('\n');
    const erreurs = [];
    const [min, max] = POUSSEES[difficulte] || [0, Infinity];
    const n = r.soluble ? r.poussees : null;
    if (n !== null && (n < min || n > max)) erreurs.push(`${n} poussées pour un plan ${difficulte} (attendu : ${min} à ${max === Infinity ? 'plus' : max})`);
    const hauteur = lignes.length - 1; // sans le sol
    if (difficulte === 'facile') {
        const dernier = lignes.findIndex((l, y) => y < hauteur && estPlancher(l));
        const continue_ = [...lignes[0]].some((_, x) => dernier >= 0 && lignes.slice(dernier, hauteur).every(l => l[x] === 'H'));
        if (!continue_) erreurs.push('facile : une échelle continue du sol au dernier étage');
        if (lignes.slice(0, 3).every(l => /^\.+$/.test(l))) erreurs.push('facile : trois rangées vides en haut');
    }
    if (difficulte === 'difficile') {
        for (let x = 0; x < lignes[0].length; x++) {
            let y = 0;
            while (y < hauteur) {
                if (lignes[y][x] !== 'H') { y++; continue; }
                const debut = y;
                while (y < hauteur && lignes[y][x] === 'H') y++;
                const etages = lignes.slice(debut, y).filter(estPlancher).length;
                if (etages > 1) erreurs.push(`difficile : l'échelle en colonne ${x + 1} relie plus de deux étages`);
            }
        }
        const muret = lignes.some((l, y) => y > 0 && [...l].some((c, x) => c === 'B' && lignes[y - 1][x] === 'B'));
        if (!muret) erreurs.push('difficile : un muret de deux briques au moins');
        if (r.soluble && new Set(r.solution.map(c => c.y)).size < 2) erreurs.push('difficile : la solution doit pousser des caisses sur deux étages');
    }
    return erreurs;
}

/** Erreur d'une validation arrêtée à son échéance. */
export const TROP_LONGUE = 'validation trop longue';

/**
 * Validation d'un plan (section 7) : format ; caisses et départs posés ; soluble, en lui-même et en miroir, pour
 * **chaque** affectation caisse → zone (les étiquettes sont posées au hasard ; `nonLivrables()`) ; depuis chaque départ, tout est
 * atteignable et aucun docker n'est coincé, au départ et après chaque poussée de la solution la plus courte ; avec
 * `difficulte`, ses règles (`erreursDeDifficulte()`). Liste vide : plan valide.
 * `echeance` (ms selon `horloge()`) : la validation s'arrête dès qu'elle est passée (erreur « validation trop longue »).
 */
export function validerPlan(plan, difficulte = null, { etatsMax = ETATS_MAX, echeance = null, horloge = Date.now } = {}) {
    const format = erreursDeFormat(plan, difficulte);
    if (format.length) return format;
    const erreurs = [];
    let solution = null;
    for (const [nom, lignes] of [['plan', plan], ['miroir', miroir(plan)]]) {
        const monde = lirePlan(lignes);
        if (monde.caisses.some(c => !caisseAppuyee(monde, c.x, c.y))) erreurs.push(`${nom} : une caisse est en l'air au départ`);
        if (monde.departs.some(d => !dockerAppuye(monde, d.x, d.y))) erreurs.push(`${nom} : un départ de docker est en l'air`);
        // Les règles sont symétriques : la solution du miroir est celle du plan, retournée (la recherche est la partie
        // la plus coûteuse de la validation)
        const r = solution ? { ...solution, mondes: solution.mondes.map(retourner) } : resoudre(monde, { etatsMax, echeance, horloge });
        if (r.horsDelai) return [...erreurs, TROP_LONGUE];
        solution = solution || r;
        if (!r.soluble) {
            erreurs.push(`${nom} : ${r.depasse ? 'recherche trop longue' : 'insoluble'}`);
            continue;
        }
        // Toutes les affectations, sur le plan seulement : les règles sont symétriques, et l'ensemble des affectations
        // du miroir est celui du plan (zones et caisses retournées) ; le résultat serait le même pour le double du temps
        if (nom === 'plan') {
            const { manquantes, complete, horsDelai } = nonLivrables(monde, { echeance, horloge });
            if (horsDelai) return [...erreurs, TROP_LONGUE];
            const total = permutations(monde.caisses.length).length;
            if (!complete) erreurs.push(`${nom} : recherche trop longue`);
            else if (manquantes.length) erreurs.push(`${nom} : insoluble pour ${manquantes.length} affectation(s) sur ${total} (ex. ${manquantes[0].join(',')})`);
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
        if (difficulte && nom === 'plan') erreurs.push(...erreursDeDifficulte(lignes, difficulte, r));
    }
    return erreurs;
}
