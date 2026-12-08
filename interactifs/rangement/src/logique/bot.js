/*
 * Cerveau du bot (#347, mode `navigateur` : l'appareil du joueur anime le bot de `partie.bots()`), en fonctions pures.
 *
 * Le bot ne connaît **aucune** réponse (il ne sait pas quelle caisse va dans quelle zone) et **ne pousse jamais une
 * caisse dans une zone** : toute poussée qui laisserait une caisse (poussée ou tombée) dans une zone est écartée, ici
 * et au moment de l'écrire (`pousser(…, { horsZone: true })` de `equipe.js`). Il n'est jamais crédité : il ne fait
 * juger aucune caisse, donc n'entre ni dans l'inventaire ni dans le score, et le jeu n'envoie rien en son nom (ni
 * point, ni XP, ni médaille, ni mémoire).
 *
 * Une décision par battement (`decider()`), par ordre de priorité :
 * 1. **aide** (tous les niveaux) : un joueur a tenté une caisse lourde (`lourdes` de l'état partagé) : le bot va sur
 *    sa case ; s'il y est pendant que la tentative a moins d'une seconde, il pousse avec lui (sauf si la caisse
 *    finirait dans une zone) ; sinon il attend là, et la poussée suivante du joueur l'emmène (`aides`) ;
 * 2. **rapprocher** (moyen, difficile) : une poussée que le solveur juge sans risque rapproche une caisse d'une zone
 *    (moins de poussées pour l'y amener seule), sans l'y mettre. Sans risque : le bot ne sait pas quelle caisse va où,
 *    donc chaque affectation encore possible (caisses non fixées → zones libres) doit rester livrable
 *    (`nonLivrables()`, comme la validation des plans) ; dans le doute (calcul trop long), il s'abstient ;
 * 3. **se promener** près du joueur le plus proche.
 * En difficile, `conseil()` propose en plus l'ordre des chutes d'après le solveur (affiché par le jeu).
 */
import { mondeAffiche } from './equipe.js';
import { aJuger, cleCaisses, DELAI_LOURDE, pas, pousser as pousserMonde } from './monde.js';
import { atteignables, nonLivrables, resoudre } from './solveur.js';

export const NIVEAUX = ['facile', 'moyen', 'difficile'];
/** Délai entre deux pas du bot (ms). */
export const PAS_BOT = 450;
/** Une tentative sur une caisse lourde appelle le bot pendant ce délai (ms), tant que le joueur reste devant. */
export const ATTENTE_AIDE = 15000;
/** Délai entre deux poussées du bot de sa propre initiative (ms) : le joueur garde la main. */
export const PAUSE_POUSSEE = 4000;
/** Distance (cases) à laquelle le bot se tient du joueur quand il se promène. */
export const PRES = 2;
/** États explorés au plus pour juger une poussée sans risque (au-delà, ou après `budget` ms : on s'abstient). */
export const ETATS_BOT = 20000;

const SENS = ['gauche', 'droite', 'haut', 'bas'];
const DX = { gauche: -1, droite: 1 };
const MARCHE = new Set(['marche', 'grimpe', 'echelle']);
const ATTENDRE = { type: 'attendre' };

/** Premier pas (sens) du plus court chemin à pied de `de` à `a` (sans rien pousser) ; null si `a` est hors d'atteinte. */
export function premierPas(monde, de, a) {
    const cle = (p) => `${p.x},${p.y}`;
    if (de.x === a.x && de.y === a.y) return null;
    const premier = new Map([[cle(de), null]]);
    const file = [de];
    while (file.length) {
        const p = file.shift();
        for (const sens of SENS) {
            const r = pas(monde, p.x, p.y, sens);
            if (!r || !MARCHE.has(r.type) || premier.has(cle(r))) continue;
            const debut = premier.get(cle(p)) ?? sens;
            if (r.x === a.x && r.y === a.y) return debut;
            premier.set(cle(r), debut);
            file.push({ x: r.x, y: r.y });
        }
    }
    return null;
}

/**
 * Poussée de la caisse `id` dans le sens `sens` par le docker `docker` placé en `depuis` : monde après, ou null si
 * une caisse (poussée ou tombée) finirait dans une zone : le bot ne le fait jamais.
 */
export function pousseeHorsZone(monde, id, sens, docker, depuis) {
    const avant = { ...monde, dockers: monde.dockers.map(d => (d.id === docker ? { ...d, x: depuis.x, y: depuis.y } : d)) };
    const r = pousserMonde(avant, id, DX[sens], docker);
    return aJuger(r.monde, [id, ...r.chutes.map(c => c.id)]).length ? null : r.monde;
}

/** Nombre de poussées pour amener seule la caisse `id` dans une zone depuis `depart` (Infinity : impossible). */
function distanceAUneZone(monde, id, depart, etatsMax) {
    const r = resoudre(monde, { seule: id, depart, etatsMax });
    return r.soluble ? r.poussees : Infinity;
}

/** Appels à l'aide encore valables : tentatives d'autres dockers sur une caisse lourde, le joueur toujours devant. */
function appels(etat, ctx, bot, maintenant) {
    return etat.lourdes
        .filter(l => l.joueur !== bot && maintenant - l.a < ATTENTE_AIDE)
        .map((l) => {
            const c = etat.caisses.find(k => k.element === l.element);
            if (!c || c.fixee) return null;
            const cible = { x: c.x - l.sens, y: c.y };
            const p = ctx.positions[l.joueur];
            if (p && (p.x !== cible.x || p.y !== cible.y)) return null;
            return { ...l, caisse: c, cible };
        })
        .filter(Boolean)
        .sort((a, b) => b.a - a.a);
}

/**
 * Meilleure poussée sans risque depuis la région du bot (niveaux moyen et difficile), ou null : caisse normale, rien ne
 * finit dans une zone, la caisse se rapproche d'une zone, et aucune affectation livrable avant la poussée ne cesse de
 * l'être. Null aussi quand le calcul dépasse l'`echeance` : dans le doute, le bot ne pousse pas.
 */
export function pousseeSure(monde, docker, { etatsMax = ETATS_BOT, echeance = null, horloge = Date.now } = {}) {
    const moi = monde.dockers.find(d => d.id === docker);
    const candidates = [];
    for (const p of atteignables(monde, moi.x, moi.y).poussees) {
        const caisse = monde.caisses.find(c => c.id === p.caisse);
        if (caisse.lourde) continue;
        const apres = pousseeHorsZone(monde, p.caisse, p.sens, docker, p.depuis);
        if (!apres) continue;
        const avant = distanceAUneZone(monde, p.caisse, p.depuis, etatsMax);
        const ensuite = distanceAUneZone(apres, p.caisse, { x: caisse.x, y: caisse.y }, etatsMax);
        if (ensuite < avant) candidates.push({ ...p, gain: avant - ensuite, apres });
    }
    candidates.sort((a, b) => b.gain - a.gain || a.depuis.y - b.depuis.y || a.depuis.x - b.depuis.x);
    const options = { etatsMax, echeance, horloge };
    let avant = null; // affectations déjà non livrables avant la poussée (calculées seulement s'il le faut)
    for (const c of candidates) {
        const caisse = monde.caisses[c.caisse];
        const r = nonLivrables(c.apres, { ...options, depart: { x: caisse.x, y: caisse.y } });
        if (r.horsDelai) return null;
        if (!r.complete) continue;
        if (r.manquantes.length) {
            avant ??= nonLivrables(monde, { ...options, depart: c.depuis });
            if (avant.horsDelai) return null;
            const deja = new Set(avant.manquantes.map(a => a.join()));
            if (r.manquantes.some(a => !deja.has(a.join()))) continue;
        }
        return { caisse: c.caisse, sens: c.sens, depuis: c.depuis };
    }
    return null;
}

/** Joueur (non bot) le plus proche du bot, d'après les positions connues. */
function plusProche(monde, ctx, moi, humains) {
    let meilleur = null;
    for (const nom of humains) {
        const d = monde.dockers[ctx.noms.indexOf(nom)];
        if (!d) continue;
        const distance = Math.abs(d.x - moi.x) + Math.abs(d.y - moi.y);
        if (!meilleur || distance < meilleur.distance) meilleur = { x: d.x, y: d.y, distance };
    }
    return meilleur;
}

function versAction(etat, monde, depuis, sens) {
    const c = monde.caisses.find(k => k.x === depuis.x + DX[sens] && k.y === depuis.y);
    return { type: 'pousser', sens, caisse: { element: etat.caisses[c.id].element, x: c.x, y: c.y } };
}

/**
 * Action du bot `bot` (nom du docker dans `ctx.noms`) sur l'état partagé `etat`, à l'heure `maintenant` (ms, serveur).
 * `memoire` (rendue mise à jour) garde l'heure du dernier pas, de la dernière poussée et la poussée visée.
 *
 * @param {Object} options - `{ bot, niveau, humains, maintenant, memoire, hasard, budget, horloge }`
 * @returns {{ action: ({type:'attendre'}|{type:'pas', sens}|{type:'pousser', sens, caisse:{element,x,y}}), memoire }}
 */
export function decider(etat, ctx, { bot, niveau = 'moyen', humains = [], maintenant, memoire = {}, hasard = Math.random, budget = 150, horloge = Date.now }) {
    const m = mondeAffiche(etat, ctx).monde;
    const docker = ctx.noms.indexOf(bot);
    const moi = m.dockers[docker];
    const rien = { action: ATTENDRE, memoire };
    if (!moi) return rien;
    const peutMarcher = maintenant - (memoire.pas ?? -Infinity) >= PAS_BOT;
    const marcher = (sens) => (sens && peutMarcher ? { action: { type: 'pas', sens }, memoire: { ...memoire, pas: maintenant } } : rien);

    // 1. Aide à une caisse lourde
    const appel = appels(etat, ctx, bot, maintenant)[0];
    if (appel) {
        const sens = appel.sens < 0 ? 'gauche' : 'droite';
        if (moi.x !== appel.cible.x || moi.y !== appel.cible.y) return marcher(premierPas(m, moi, appel.cible));
        const fraiche = maintenant - appel.a < DELAI_LOURDE;
        const p = pas(m, moi.x, moi.y, sens);
        if (fraiche && p?.type === 'tentative' && pousseeHorsZone(m, p.caisse.id, sens, docker, moi)) {
            return { action: versAction(etat, m, moi, sens), memoire: { ...memoire, pas: maintenant } };
        }
        return rien;
    }

    // 2. Rapprocher une caisse d'une zone, sans risque (moyen, difficile)
    if (niveau !== 'facile' && maintenant - (memoire.poussee ?? -Infinity) >= PAUSE_POUSSEE) {
        const cle = cleCaisses(m);
        let vise = memoire.cle === cle ? memoire.vise : undefined;
        if (vise === undefined) vise = pousseeSure(m, docker, { echeance: horloge() + budget, horloge });
        const suite = { ...memoire, cle, vise };
        if (vise) {
            if (moi.x === vise.depuis.x && moi.y === vise.depuis.y) {
                return { action: versAction(etat, m, moi, vise.sens), memoire: { ...suite, poussee: maintenant, pas: maintenant, cle: null } };
            }
            const sens = premierPas(m, moi, vise.depuis);
            if (sens) return peutMarcher ? { action: { type: 'pas', sens }, memoire: { ...suite, pas: maintenant } } : { action: ATTENDRE, memoire: suite };
        }
        memoire = { ...suite, vise: null };
    }

    // 3. Se promener près du joueur le plus proche
    if (!peutMarcher) return { action: ATTENDRE, memoire };
    const proche = plusProche(m, ctx, moi, humains);
    if (proche && proche.distance > PRES) {
        const sens = premierPas(m, moi, proche);
        if (sens) return { action: { type: 'pas', sens }, memoire: { ...memoire, pas: maintenant } };
    }
    if (hasard() < 0.3) {
        const possibles = SENS.map(sens => ({ sens, r: pas(m, moi.x, moi.y, sens) }))
            .filter(({ r }) => r && MARCHE.has(r.type) && (!proche || Math.abs(r.x - proche.x) + Math.abs(r.y - proche.y) <= PRES + 1));
        if (possibles.length) {
            return { action: { type: 'pas', sens: possibles[Math.floor(hasard() * possibles.length)].sens }, memoire: { ...memoire, pas: maintenant } };
        }
    }
    return { action: ATTENDRE, memoire: { ...memoire, pas: maintenant } };
}

/** Monde après avoir amené la caisse `id` seule dans une zone (les autres immobiles), elle y est fixée ; ou null. */
function livrer(monde, id, options) {
    const r = resoudre(monde, { ...options, seule: id });
    if (r.horsDelai) throw r;
    if (!r.soluble) return null;
    const fin = r.mondes.at(-1) || monde;
    return { monde: { ...fin, caisses: fin.caisses.map(c => (c.id === id ? { ...c, fixee: true } : c)) }, poussees: r.poussees };
}

/** Les caisses restantes peuvent-elles être amenées une à une dans une zone, dans un ordre quelconque (glouton) ? */
function livrables(monde, options) {
    let m = monde;
    while (m.caisses.some(c => !c.fixee)) {
        let suivant = null;
        for (const c of m.caisses) {
            if (!c.fixee && (suivant = livrer(m, c.id, options))) break;
        }
        if (!suivant) return false;
        m = suivant.monde;
    }
    return true;
}

/**
 * Conseil du bot difficile, d'après le solveur : élément de la caisse à faire tomber d'abord dans une zone, quand il en
 * reste au moins deux. Parmi les caisses qui, amenées seules dans une zone depuis la case du joueur, laissent les
 * autres livrables une à une ensuite (comme la validation des plans, `nonLivrables()`), celle qui demande le moins de
 * poussées. Null sinon, ou si le calcul dépasse l'`echeance`.
 */
export function conseil(etat, ctx, { joueur = ctx.noms[0], etatsMax = ETATS_BOT, echeance = null, horloge = Date.now } = {}) {
    if (etat.caisses.filter(c => !c.fixee).length < 2) return null;
    const m = mondeAffiche(etat, ctx).monde;
    const depart = m.dockers[ctx.noms.indexOf(joueur)];
    const options = { etatsMax, echeance, horloge };
    let meilleur = null;
    try {
        for (const c of m.caisses) {
            if (c.fixee) continue;
            const r = livrer({ ...m, dockers: [{ ...depart, id: 0 }] }, c.id, options);
            if (r && (!meilleur || r.poussees < meilleur.poussees) && livrables(r.monde, options)) meilleur = { id: c.id, poussees: r.poussees };
        }
    } catch (e) {
        if (e.horsDelai) return null;
        throw e;
    }
    return meilleur ? etat.caisses[meilleur.id].element : null;
}
