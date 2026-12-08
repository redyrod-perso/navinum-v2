/*
 * La partie à plusieurs (#347, section 8 des règles) : état partagé de l'équipe et ses transformations, en fonctions
 * pures. L'état partagé (`partie.etatPartage`) n'est écrit que par `modifier(fn)` : chaque action ci-dessous est un tel
 * `fn`, appliqué à l'état **relu** au serveur. Elle vérifie d'abord que ce qu'a vu le joueur tient toujours (même
 * entrepôt, caisse au même endroit, vote encore ouvert…) ; sinon elle lève `Abandon` et rien n'est écrit. Ainsi deux
 * poussées simultanées de la même caisse ne la déplacent qu'une fois : la seconde, rejouée après le conflit de
 * version, trouve la caisse déplacée et abandonne (le docker reste devant).
 *
 * Les positions des dockers ne sont pas dans l'état partagé (signal éphémère `pos`) : chaque action reçoit celles que
 * connaît l'appareil (`ctx.positions`, nom → { x, y }). Les dockers sont rangés comme `ctx.noms` (joueurs dans
 * l'ordre de la partie, puis bots) ; dans l'état partagé, un docker est désigné par le nom de son joueur.
 *
 * État partagé (moins de 4 Ko pour 5 entrepôts difficiles, testé) :
 * {
 *   entrepot,                        // rang de l'entrepôt en cours
 *   plans: [{ id, miroir, difficulte, limite, allege? }],   // un par entrepôt, tirés au départ (limite : secondes,
 *                                    // 0 = aucune ; allege : caisses lourdes ordinaires, joueur seul avec le bot, #360)
 *   lots: [{ elements, etiquettes }],              // objets de chaque entrepôt (tirés par le serveur, #348)
 *   debut,                           // départ de l'entrepôt en cours (heure du serveur, ms)
 *   caisses: [{ element, x, y, lourde, fixee }], zones: [{ x, y, zone }],
 *   annulations, annulationsMax, historique: [{ element, de: [x, y], a: [x, y] }],
 *   retours,                         // poussées défaites par « Revenir avant le blocage » dans cet entrepôt (#360)
 *   lourdes: [{ element, sens: -1 | 1, joueur, a }],   // tentatives sur une caisse lourde (heure du serveur)
 *   vote: null | { par, a, oui: [noms], issue?: 'accepte' | 'refuse' | 'annule', fin? },
 *   erreurs: { element: n }, inventaire: [elements], score,   // pour toute la partie
 *   bilan: null | { entrepot, cause, fixees, passer, erreurs, retours, score, positions: [[x, y]] },   // dernier
 *                                    // entrepôt réglé ; positions : ses caisses à la fin, pour garder son plateau affiché
 *   fin                              // dernier entrepôt réglé : partie finie
 * }
 */
import {
    annuler as annulerEntrepot, creerEntrepot, ETATS_COINCEES, etiquetteEn, finDEntrepot, issueDuVote, juger as jugerEntrepot,
    recommencer as recommencerEntrepot, restant, tirerPlan,
} from './entrepot.js';
import { jouerAvecCoequipier, scoreEntrepot } from './jeu.js';
import { poser } from './monde.js';
import { alleger, lignesDe, lirePlan, miroir } from './plan.js';
import { resoudre } from './solveur.js';

/**
 * Pause après un entrepôt réglé (#360) : son plateau reste affiché avec le bilan ; « Entrepôt suivant » (n'importe quel
 * joueur, `entrepotSuivant()`) ouvre le suivant tout de suite, sinon il s'ouvre seul après ce délai (ms).
 */
export const PAUSE = 30000;
/** « Revenir avant le blocage » (#360) : points de l'équipe retirés par poussée défaite. */
export const COUT_RETOUR = 50;
/** « Revenir avant le blocage » : temps de calcul au plus pour trouver une position soluble (ms). */
export const DUREE_RETOUR = 300;
/** Délai avant le premier entrepôt, le temps que tout le monde ait reçu l'état (ms). */
export const PREPARATION = 6000;
/** Écart toléré entre les horloges de deux appareils (synchronisées sur le serveur) pour une caisse lourde (ms). */
export const ECART_HORLOGES = 250;
/** Une caisse dans une zone sans verdict depuis ce délai est jugée par l'arbitre (appareil parti entre-temps, ms). */
export const VERDICT_ORPHELIN = 3000;

/** Ce que le joueur a vu ne tient plus : l'action est abandonnée, rien n'est écrit. */
export class Abandon extends Error {
    constructor(raison) {
        super(raison);
        this.name = 'Abandon';
    }
}

const SENS = { gauche: -1, droite: 1 };

/**
 * Joueurs humains présents, dans l'ordre de la partie : ceux de `presents` (`partie.etat().presents`, qui n'a jamais
 * un joueur parti, #357). `presents` vide (présence pas encore connue) : les joueurs pas partis. Le joueur de la page
 * (`moi`) compte toujours comme présent.
 * @param {Array<{nom: string, bot?: boolean, parti?: boolean}>} joueurs - dans l'ordre de la partie
 * @returns {string[]}
 */
export function presentsDe(joueurs, presents = [], moi = null) {
    return joueurs.filter(j => !j.bot && (j.nom === moi || (presents.length ? presents.includes(j.nom) : !j.parti))).map(j => j.nom);
}

/** Arbitre : le joueur présent de plus petit rang (jamais un bot), voir `presentsDe()`. */
export function arbitre(joueurs, presents = [], moi = null) {
    return presentsDe(joueurs, presents, moi)[0] ?? null;
}

/**
 * Plans de la partie : un par difficulté, retourné en miroir une fois sur deux, avec son temps limite. `allege` (joueur
 * seul avec le bot, #360) : on ne pousse jamais à deux, les caisses lourdes deviennent ordinaires (chaque plan embarqué
 * reste soluble ainsi, testé).
 */
export function tirerPlans(bibliotheque, difficultes, tempsLimite = {}, hasard = Math.random, { allege = false } = {}) {
    return difficultes.map((difficulte) => {
        const tire = tirerPlan(bibliotheque, difficulte, hasard);
        return tire ? { id: tire.id, miroir: tire.miroir, difficulte, limite: tempsLimite[difficulte] ?? 0, ...(allege ? { allege: true } : {}) } : null;
    });
}

/** Lignes du plan désigné par `ref` (`{ id, miroir, allege? }`) dans la bibliothèque, ou null s'il n'y est pas. */
export function planDe(ref, bibliotheque) {
    const p = ref && bibliotheque.find(b => b.id === ref.id);
    if (!p) return null;
    const lignes = ref.miroir ? miroir(p.plan) : lignesDe(p.plan);
    return ref.allege ? alleger(lignes) : lignes;
}

/**
 * Ouvre l'entrepôt `n` (caisses et zones du plan, objets du lot `n`) au départ `debut` : annulations remises, historique,
 * tentatives et vote effacés.
 */
export function ouvrir(etat, n, plan, debut) {
    const lu = lirePlan(plan);
    const lot = etat.lots[n];
    return {
        ...etat, entrepot: n, debut,
        caisses: lu.caisses.map((c, i) => ({ element: lot.elements[i], x: c.x, y: c.y, lourde: c.lourde, fixee: false })),
        zones: lu.zones.map((z, i) => ({ x: z.x, y: z.y, zone: lot.etiquettes[i] })),
        annulations: etat.annulationsMax, historique: [], lourdes: [], vote: null, retours: 0,
    };
}

/**
 * État de départ de la partie, écrit par l'arbitre : premier entrepôt ouvert à `debut`.
 * @param {Object} options
 * @param {Array<{id, miroir, difficulte, limite}>} options.plans
 * @param {Array<{elements, etiquettes}>} options.lots
 * @param {string[]} options.plan - lignes du premier plan
 */
export function etatDeDepart({ plans, lots, annulations, plan, debut }) {
    const base = { plans, lots, annulationsMax: annulations, erreurs: {}, inventaire: [], score: 0, bilan: null, fin: false };
    return ouvrir(base, 0, plan, debut);
}

/**
 * Entrepôt du moteur (`entrepot.js`) d'après l'état partagé : caisses, historique, tentatives et annulations de l'état ;
 * dockers aux positions connues (`ctx.positions`), sinon au départ du plan.
 * @param {Object} ctx - `{ planDe(ref), noms, positions }`
 */
export function entrepotDe(etat, ctx) {
    const { noms, positions = {} } = ctx;
    const plan = ctx.planDe(etat.plans[etat.entrepot]);
    const e = creerEntrepot({
        plan, nbDockers: noms.length,
        elements: etat.caisses.map(c => c.element), etiquettes: etat.zones.map(z => z.zone),
        annulations: etat.annulations, debut: etat.debut, limite: etat.plans[etat.entrepot].limite,
    });
    const rang = (element) => etat.caisses.findIndex(c => c.element === element);
    e.annulationsMax = etat.annulationsMax;
    e.monde.caisses = e.monde.caisses.map((c, i) => ({ ...c, x: etat.caisses[i].x, y: etat.caisses[i].y, fixee: etat.caisses[i].fixee }));
    e.monde.dockers = e.monde.dockers.map((d, i) => {
        const p = positions[noms[i]];
        return p ? { ...d, x: p.x, y: p.y } : d;
    });
    e.historique = etat.historique.map(h => ({ caisse: rang(h.element), de: { x: h.de[0], y: h.de[1] }, a: { x: h.a[0], y: h.a[1] } }));
    e.lourdes = etat.lourdes.filter(l => noms.includes(l.joueur))
        .map(l => ({ caisse: rang(l.element), sens: l.sens < 0 ? 'gauche' : 'droite', docker: noms.indexOf(l.joueur), a: l.a }));
    e.erreurs = etat.caisses.reduce((n, c) => n + (etat.erreurs[c.element] || 0), 0);
    return e;
}

/** Reporte dans l'état partagé ce que le moteur a changé (caisses, historique, annulations, tentatives). */
function versEtat(etat, e, noms) {
    const element = (id) => e.monde.caisses[id].element;
    return {
        ...etat,
        caisses: e.monde.caisses.map(c => ({ element: c.element, x: c.x, y: c.y, lourde: c.lourde, fixee: c.fixee })),
        annulations: e.annulations,
        historique: e.historique.map(m => ({ element: element(m.caisse), de: [m.de.x, m.de.y], a: [m.a.x, m.a.y] })),
        lourdes: e.lourdes.map(l => ({ element: element(l.caisse), sens: SENS[l.sens], joueur: noms[l.docker], a: l.a })),
    };
}

/** Monde à afficher : dockers posés (un docker resté dans une caisse est posé dessus, puis tombe s'il le faut). */
export function mondeAffiche(etat, ctx) {
    const e = entrepotDe(etat, ctx);
    return { ...e, monde: poser(e.monde) };
}

/** Caisses à juger, avec ce qu'il faut pour vérifier au moment du verdict qu'elles n'ont pas bougé. */
function aJugerDe(e, liste) {
    return liste.map(({ caisse, element, etiquette }) => {
        const c = e.monde.caisses[caisse];
        return { element, etiquette, x: c.x, y: c.y };
    });
}

function positionsDe(e, noms) {
    return Object.fromEntries(e.monde.dockers.map(d => [noms[d.id], { x: d.x, y: d.y }]));
}

/** L'entrepôt vu par le joueur est-il toujours celui en jeu ? Sinon : abandon. */
function enJeu(etat, ctx, maintenant = null) {
    if (!etat || etat.fin || etat.entrepot !== ctx.entrepot) throw new Abandon('entrepôt changé');
    if (maintenant !== null && maintenant < etat.debut) throw new Abandon('entrepôt pas encore ouvert');
}

/**
 * Tentatives d'une autre horloge un peu en avance (écart ≤ `ECART_HORLOGES`) : ramenées à `maintenant` pour compter ;
 * celles trop en avance sont ignorées.
 */
export function recaler(lourdes, maintenant) {
    return lourdes.filter(t => t.a <= maintenant + ECART_HORLOGES).map(t => (t.a > maintenant ? { ...t, a: maintenant } : t));
}

/**
 * Poussée d'un docker (`joueur`) dans le sens `sens`, devant la caisse `attendu` (`{ element, x, y }`, vue par le
 * joueur). Abandon si la caisse a bougé ou si plus rien ne se pousse. Caisse lourde : première tentative ajoutée à
 * `lourdes` (`evenement: 'tentative'`) ; la seconde, d'un autre docker dans le même sens en moins d'une seconde (heure
 * du serveur), la pousse. Les dockers de `aides` (bots animés par l'appareil) sur la même case poussent avec le joueur.
 * `horsZone` (poussée d'un bot) : abandon si une caisse, poussée ou tombée, finirait dans une zone.
 *
 * @returns {{ etat, evenement: ('poussee'|'tentative'), aJuger: Array<{element, etiquette, x, y}>, positions }}
 */
export function pousser(etat, ctx, { joueur, sens, attendu, maintenant, aides = [], horsZone = false }) {
    enJeu(etat, ctx, maintenant);
    const c = etat.caisses.find(k => k.element === attendu.element);
    if (!c || c.fixee || c.x !== attendu.x || c.y !== attendu.y) throw new Abandon('caisse déplacée');
    const e = entrepotDe(etat, ctx);
    e.lourdes = recaler(e.lourdes, maintenant);
    const docker = ctx.noms.indexOf(joueur);
    const r = jouerAvecCoequipier(e, docker, sens, maintenant, { aides: aides.map(n => ctx.noms.indexOf(n)) });
    const devant = e.monde.caisses.find(k => k.element === attendu.element);
    const bougee = r.entrepot.monde.caisses[devant.id];
    if (r.evenement === 'tentative') {
        return { etat: versEtat(etat, r.entrepot, ctx.noms), evenement: 'tentative', aJuger: [], positions: positionsDe(r.entrepot, ctx.noms) };
    }
    if (r.evenement !== 'poussee' || (bougee.x === devant.x && bougee.y === devant.y)) throw new Abandon('rien à pousser');
    if (horsZone && r.aJuger.length) throw new Abandon('une caisse finirait dans une zone');
    return {
        etat: versEtat(etat, r.entrepot, ctx.noms), evenement: 'poussee',
        aJuger: aJugerDe(r.entrepot, r.aJuger), positions: positionsDe(r.entrepot, ctx.noms),
    };
}

/**
 * Verdict d'une caisse (`juste`), écrit par l'appareil qui l'a demandé : fixée, ou retour au départ (une erreur).
 * Abandon si la caisse n'est plus là où elle a été jugée, ou déjà fixée.
 * @returns {{ etat, aJuger }} `aJuger` : caisses tombées dans une zone quand celle-ci est repartie
 */
export function juger(etat, ctx, { element, x, y, juste }) {
    enJeu(etat, ctx);
    const rang = etat.caisses.findIndex(k => k.element === element);
    const c = etat.caisses[rang];
    if (!c || c.fixee || c.x !== x || c.y !== y) throw new Abandon('caisse déjà jugée ou déplacée');
    const r = jugerEntrepot(entrepotDe(etat, ctx), rang, juste);
    const suivant = versEtat(etat, r.entrepot, ctx.noms);
    if (juste) suivant.inventaire = [...etat.inventaire, element];
    else suivant.erreurs = { ...etat.erreurs, [element]: (etat.erreurs[element] || 0) + 1 };
    return { etat: suivant, aJuger: aJugerDe(r.entrepot, r.aJuger) };
}

/** Annule le dernier mouvement de caisse (une annulation de l'équipe). Abandon s'il n'y a rien à annuler. */
export function annuler(etat, ctx) {
    enJeu(etat, ctx);
    const r = annulerEntrepot(entrepotDe(etat, ctx));
    if (!r) throw new Abandon('rien à annuler');
    return { etat: versEtat(etat, r.entrepot, ctx.noms), aJuger: aJugerDe(r.entrepot, r.aJuger) };
}

/**
 * « Revenir avant le blocage » (#360) : l'entrepôt ne peut plus être rangé ; les poussées sont défaites une à une (de la
 * plus récente) jusqu'à une position que le solveur sait encore ranger. Sans en trouver avant l'`echeance` (ms selon
 * `horloge()`), ou si l'historique est épuisé, une seule poussée est défaite. Ne consomme pas d'annulation : chaque
 * poussée défaite coûte `COUT_RETOUR` points, retirés au bilan de l'entrepôt (`retours`). Abandon s'il n'y a rien à
 * défaire, ou si la position n'est plus bloquée (un coéquipier a débloqué entre-temps).
 * @returns {{ etat, aJuger, defaites: number, trouve: boolean }} `trouve` : position soluble atteinte
 */
export function revenirAvantBlocage(etat, ctx, { echeance = null, horloge = Date.now } = {}) {
    enJeu(etat, ctx);
    const e = entrepotDe(etat, ctx);
    if (!e.historique.length) throw new Abandon('rien à défaire');
    const soluble = (m) => resoudre(m, { etatsMax: ETATS_COINCEES, echeance, horloge });
    const depart = soluble(e.monde);
    if (depart.soluble) throw new Abandon('plus bloqué');
    const etapes = [];
    let courant = e;
    let trouve = false;
    let arret = Boolean(depart.depasse);
    while (!arret && courant.historique.length) {
        // Hors annulations de l'équipe : on prête une annulation au moteur, puis on remet le compte
        const r = annulerEntrepot({ ...courant, annulations: 1 });
        if (!r) break;
        courant = { ...r.entrepot, annulations: e.annulations };
        etapes.push({ entrepot: courant, aJuger: r.aJuger });
        const s = soluble(courant.monde);
        trouve = s.soluble;
        arret = trouve || Boolean(s.depasse);
    }
    if (!etapes.length) {
        const r = annulerEntrepot({ ...e, annulations: 1 });
        if (!r) throw new Abandon('rien à défaire');
        etapes.push({ entrepot: { ...r.entrepot, annulations: e.annulations }, aJuger: r.aJuger });
    }
    const n = trouve ? etapes.length : 1;
    const fin = etapes[n - 1].entrepot;
    // Caisses tombées dans une zone en route, et toujours dans une zone à l'arrivée : à faire juger
    const vues = new Set();
    const aJuger = etapes.slice(0, n).flatMap(x => x.aJuger).filter(({ caisse }) => {
        const c = fin.monde.caisses[caisse];
        if (vues.has(caisse) || c.fixee || etiquetteEn(fin, c.x, c.y) === null) return false;
        vues.add(caisse);
        return true;
    }).map(({ caisse }) => ({ caisse, element: fin.monde.caisses[caisse].element, etiquette: etiquetteEn(fin, fin.monde.caisses[caisse].x, fin.monde.caisses[caisse].y) }));
    const suivant = { ...versEtat(etat, fin, ctx.noms), retours: (etat.retours || 0) + n };
    return { etat: suivant, aJuger: aJugerDe(fin, aJuger), defaites: n, trouve };
}

/**
 * « Entrepôt suivant » (#360), par n'importe quel joueur pendant la pause : l'entrepôt `ctx.entrepot`, annoncé, ouvre
 * tout de suite. Abandon s'il est déjà ouvert (un coéquipier a cliqué, ou la pause est finie).
 */
export function entrepotSuivant(etat, ctx, { maintenant }) {
    enJeu(etat, ctx);
    if (maintenant >= etat.debut) throw new Abandon('déjà ouvert');
    return { etat: { ...etat, debut: maintenant } };
}

/**
 * État à afficher pendant la pause : l'entrepôt réglé (`bilan.entrepot`), ses caisses où elles étaient à la fin. Null
 * sans bilan de l'entrepôt précédent (premier entrepôt), ou pour un état d'avant #360 (sans positions).
 */
export function entrepotRegle(etat, ctx) {
    const b = etat?.bilan;
    if (!b || !Array.isArray(b.positions) || b.entrepot !== etat.entrepot - 1) return null;
    const vu = ouvrir(etat, b.entrepot, ctx.planDe(etat.plans[b.entrepot]), etat.debut);
    return {
        ...vu,
        caisses: vu.caisses.map((c, i) => ({ ...c, x: b.positions[i][0], y: b.positions[i][1], fixee: b.fixees.includes(c.element) })),
    };
}

/** Caisses non fixées posées dans une zone : en attente de verdict (`{ element, etiquette, x, y }`). */
export function enAttenteDeVerdict(etat) {
    if (!etat || etat.fin) return [];
    return etat.caisses.filter(c => !c.fixee && etat.zones.some(z => z.x === c.x && z.y === c.y))
        .map(c => ({ element: c.element, etiquette: etat.zones.find(z => z.x === c.x && z.y === c.y).zone, x: c.x, y: c.y }));
}

/** Vote ouvert (sans issue), ou null. */
export function voteOuvert(etat) {
    return etat?.vote && !etat.vote.issue ? etat.vote : null;
}

/** Un joueur propose de recommencer l'entrepôt ; il vote oui. Abandon si un vote est déjà ouvert. */
export function proposer(etat, ctx, { joueur, maintenant }) {
    enJeu(etat, ctx, maintenant);
    if (voteOuvert(etat)) throw new Abandon('vote déjà ouvert');
    return { etat: { ...etat, vote: { par: joueur, a: maintenant, oui: [joueur] } } };
}

/** Vote d'un joueur sur le vote ouvert à `a` : un non le refuse tout de suite. */
export function voter(etat, ctx, { joueur, oui, a, maintenant }) {
    enJeu(etat, ctx);
    const vote = voteOuvert(etat);
    if (!vote || vote.a !== a) throw new Abandon('vote fini');
    if (!oui) return { etat: { ...etat, vote: { ...vote, issue: 'refuse', non: joueur, fin: maintenant } } };
    return { etat: { ...etat, vote: { ...vote, oui: [...new Set([...vote.oui, joueur])] } } };
}

/**
 * L'arbitre clôt le vote : accepté quand tous les présents ont dit oui (les bots disent toujours oui) → l'entrepôt
 * recommence ; annulé après 20 s. Abandon tant qu'il est en cours.
 * @returns {{ etat, issue, aJuger }}
 */
export function cloreVote(etat, ctx, { presents, bots = [], maintenant }) {
    enJeu(etat, ctx);
    const vote = voteOuvert(etat);
    if (!vote) throw new Abandon('pas de vote');
    const issue = issueDuVote({ vote }, presents, maintenant, bots);
    if (issue === 'annule') return { etat: { ...etat, vote: { ...vote, issue, fin: maintenant } }, issue, aJuger: [] };
    if (issue !== 'accepte') throw new Abandon('vote en cours');
    const r = recommencerEntrepot(entrepotDe(etat, ctx));
    return {
        etat: { ...versEtat(etat, r.entrepot, ctx.noms), vote: { ...vote, issue, fin: maintenant } },
        issue, aJuger: aJugerDe(r.entrepot, r.aJuger),
    };
}

/**
 * Lots tirés par le serveur (#345, `etat().epreuve.lots`) pour l'état partagé : éléments et étiquettes à poser (les
 * propositions, bonnes zones du lot mélangées). Null s'ils ne vont pas avec les entrepôts (`caisses` : caisses de
 * chacun) : autant de lots, de la bonne taille, avec une étiquette par élément.
 * @param {Array<{elements: number[], propositions: (string[]|null)}>} lots
 * @param {number[]} caisses
 * @returns {Array<{elements: number[], etiquettes: string[]}>|null}
 */
export function lotsDuServeur(lots, caisses) {
    if (!Array.isArray(lots) || lots.length !== caisses.length) return null;
    const ok = lots.every((l, i) => Array.isArray(l?.elements) && l.elements.length === caisses[i] && l.elements.every(Number.isInteger)
        && Array.isArray(l.propositions) && l.propositions.length === l.elements.length && l.propositions.every(p => typeof p === 'string'));
    return ok ? lots.map(l => ({ elements: [...l.elements], etiquettes: [...l.propositions] })) : null;
}

/**
 * Éléments à passer au serveur (`partie.passer`) : ceux des entrepôts déjà réglés dans l'état partagé (tous si la partie
 * est finie) qui ne sont ni trouvés ni passés par le serveur. L'arbitre écrit d'abord la fin de l'entrepôt, puis passe :
 * s'il part entre les deux, le suivant le fait.
 * @param {number[]} regles - éléments trouvés ou passés par le serveur
 */
export function aPasserAuServeur(etat, regles) {
    if (!etat) return [];
    const fini = etat.fin ? etat.lots.length : etat.entrepot;
    return etat.lots.slice(0, fini).flatMap(l => l.elements).filter(e => !regles.includes(e));
}

/**
 * Fin de partie décidée par le serveur (#348) : le dernier verdict juste termine l'épreuve, et l'état partagé ne peut
 * plus être écrit (le verdict est demandé avant d'écrire la caisse fixée). Chaque appareil déduit alors la même fin du
 * dernier état partagé et des éléments trouvés par le serveur (`trouves`) : ces caisses fixées, puis l'entrepôt réglé
 * comme par `finir()` à l'heure de la fin (`fin`, heure du serveur). Rend l'état tel quel s'il est déjà fini.
 */
export function finParLeServeur(etat, ctx, { trouves, fin }) {
    if (!etat || etat.fin) return etat;
    const nouvelles = etat.caisses.filter(c => !c.fixee && trouves.includes(c.element)).map(c => c.element);
    const lu = {
        ...etat,
        caisses: etat.caisses.map(c => (nouvelles.includes(c.element) ? { ...c, fixee: true } : c)),
        inventaire: [...etat.inventaire, ...nouvelles],
    };
    try {
        const r = finir(lu, { ...ctx, entrepot: etat.entrepot }, { maintenant: Math.max(fin, etat.debut) });
        return r.etat.fin ? r.etat : { ...lu, fin: true, bilan: r.bilan };
    } catch (e) {
        if (!(e instanceof Abandon)) throw e;
        return { ...lu, fin: true, bilan: null };
    }
}

/**
 * L'arbitre règle l'entrepôt fini (rangé, ou temps écoulé : les caisses restantes sont passées) : score, bilan (avec
 * la position finale des caisses), et ouverture du suivant après la pause (`PAUSE`, ou plus tôt par
 * `entrepotSuivant()`) ; ou fin de la partie. Abandon tant que l'entrepôt continue.
 * @returns {{ etat, bilan }}
 */
export function finir(etat, ctx, { maintenant }) {
    enJeu(etat, ctx, maintenant);
    const e = entrepotDe(etat, ctx);
    const fin = finDEntrepot(e, { difficultes: etat.plans, entrepot: etat.entrepot, fin: false }, maintenant);
    if (!fin) throw new Abandon('entrepôt en cours');
    const fixees = etat.caisses.filter(c => c.fixee).map(c => c.element);
    // Poussées défaites (« Revenir avant le blocage ») retirées du score de l'entrepôt, qui ne descend pas sous 0
    const retours = etat.retours || 0;
    const brut = scoreEntrepot({ fixees, erreurs: etat.erreurs, range: fin.cause === 'range', restant: restant(e, maintenant) });
    const score = Math.max(0, brut - retours * COUT_RETOUR);
    const positions = etat.caisses.map(c => [c.x, c.y]);
    const bilan = { entrepot: etat.entrepot, cause: fin.cause, fixees, passer: fin.passer, erreurs: e.erreurs, retours, score, positions };
    const suivant = { ...etat, score: etat.score + score, bilan, lourdes: [], vote: null };
    if (fin.partie.fin) return { etat: { ...suivant, fin: true }, bilan };
    const n = etat.entrepot + 1;
    return { etat: ouvrir(suivant, n, ctx.planDe(etat.plans[n]), maintenant + PAUSE), bilan };
}
