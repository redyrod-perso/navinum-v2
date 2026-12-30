/*
 * Ce que l'équipe a trouvé pour l'étape en cours (#691), sans DOM ni moteur 3D (testé par `npm test`) : l'objet ramassé à l'endroit
 * demandé, ou le lieu vu, par un joueur vaut pour tous : la ligne « À faire », le repère et le compagnon de chacun passent à la suite.
 * L'objet entre dans le carnet de toute l'équipe, avec qui l'a trouvé (#770) ; il reste à voir et à ramasser dans la scène des autres.
 *
 * Dans l'état partagé de la partie : { trouve: { rang (épreuve de la mission), etape, objets: [{ id, par }], lieu: nom | null, refuses: [ids] },
 * trouves: { [cleObjet()]: nom de qui l'a trouvé } }. `trouve` ne vaut que pour l'étape en cours, `trouves` pour toute la partie.
 */
import { RienAEcrire } from './equipe.js';

const ID = /^[a-z0-9-]{1,40}$/;
const OBJETS_MAX = 8;
const CLE = /^\d{1,2}\/[a-z0-9-]{1,40}\/[a-z0-9-]{1,40}$/;
/** Objets gardés pour la partie : l'état partagé a une taille limitée (16 Ko pour tout le voyage). */
export const TROUVES_MAX = 60;
const estId = (id) => typeof id === 'string' && ID.test(id);
const estNom = (n) => typeof n === 'string' && n.length > 0 && n.length <= 60;
const liste = (v) => (Array.isArray(v) ? v : []);

/** Rien de trouvé par l'équipe (voyage seul, ou étape qui commence). */
export const RIEN_TROUVE = Object.freeze({ objets: [], lieu: null, refuses: [] });

/** Trouvailles de l'étape `etape` de l'épreuve `rang`, relues sans confiance ; celles d'une autre étape ne comptent pas. */
export function lireTrouvailles(brut, { rang, etape }) {
    const t = brut?.trouve;
    if (!t || typeof t !== 'object' || t.rang !== rang || t.etape !== etape) return RIEN_TROUVE;
    const vus = new Set();
    const objets = liste(t.objets).filter((o) => estId(o?.id) && estNom(o.par) && !vus.has(o.id) && vus.add(o.id))
        .slice(0, OBJETS_MAX).map(({ id, par }) => ({ id, par }));
    return { objets, lieu: estNom(t.lieu) ? t.lieu : null, refuses: [...new Set(liste(t.refuses).filter(estId))].slice(0, OBJETS_MAX) };
}

/** Objets de mission trouvés par l'équipe depuis le début de la partie (#770), relus sans confiance : { [cleObjet()]: nom }. */
export function lireTrouves(brut) {
    const t = brut?.trouves;
    if (!t || typeof t !== 'object' || Array.isArray(t)) return {};
    return Object.fromEntries(Object.entries(t).filter(([cle, par]) => CLE.test(cle) && estNom(par)).slice(0, TROUVES_MAX));
}

/** « Trouvé par Léa » : `par`, dans lireTrouves() ; `recu` : l'objet vient d'une équipe dont on n'a plus les noms. Null : trouvé seul. */
export function mentionDe(par, { moi = null, recu = false } = {}) {
    if (par) return `Trouvé par ${par === moi ? 'toi' : par}`;
    return recu ? 'Trouvé par ton équipe' : null;
}

/** Fiche d'un objet encore dans la scène, déjà dans le carnet grâce à `par` (nom, ou rien : l'équipe d'une partie d'avant). */
export const dejaDansLeCarnet = (par) => `C’est déjà dans ton carnet : ${par || 'ton équipe'} l’a trouvé.`;

/**
 * `moi` a trouvé `objets` (ids), vu le `lieu` demandé, ou essuyé un refus du personnage pour `refuses` (ids). Déjà dit par
 * quelqu'un, ou l'équipe en est plus loin : `RienAEcrire`. `ou` : cleLieu() de la destination ; l'objet entre alors dans le carnet de
 * l'équipe au nom du premier qui l'écrit. Trouvé à une étape d'avant, il y est déjà : rien à redire. Refusé à l'étape où il a été trouvé, il
 * n'était pas celui de la mission : il en ressort.
 */
export function avecTrouvailles(brut, { rang, etape, moi, objets = [], lieu = false, refuses = [], ou = null }) {
    const t = brut?.trouve;
    if (Number.isInteger(t?.rang) && Number.isInteger(t.etape) && (t.rang > rang || (t.rang === rang && t.etape > etape))) throw new RienAEcrire();
    const avant = lireTrouvailles(brut, { rang, etape });
    const trouves = lireTrouves(brut);
    const cle = (id) => `${ou}/${id}`;
    const nouveaux = objets.filter((id) => !trouves[cle(id)] && !avant.objets.some((o) => o.id === id)).slice(0, OBJETS_MAX - avant.objets.length);
    const refus = refuses.filter((id) => !avant.refuses.includes(id)).slice(0, OBJETS_MAX - avant.refuses.length);
    const vu = lieu && !avant.lieu;
    if (!nouveaux.length && !refus.length && !vu) throw new RienAEcrire();
    const place = TROUVES_MAX - Object.keys(trouves).length;
    if (ou) for (const id of nouveaux.slice(0, place)) trouves[cle(id)] = moi;
    for (const id of refus) if (avant.objets.some((o) => o.id === id)) delete trouves[cle(id)];
    return {
        ...(brut ?? {}),
        ...(ou ? { trouves } : {}),
        trouve: {
            rang, etape,
            objets: [...avant.objets, ...nouveaux.map((id) => ({ id, par: moi }))],
            lieu: vu ? moi : avant.lieu,
            refuses: [...avant.refuses, ...refus],
        },
    };
}

/**
 * `moi` a déjà les objets `ids` d'une mission que l'équipe n'a pas encore acceptée (#811) : ils entrent dès maintenant dans le carnet de l'équipe.
 * Tous connus, ou plus de place : `RienAEcrire`.
 */
export function avecTrouvesDAvance(brut, { moi, ids, ou }) {
    const trouves = lireTrouves(brut);
    const nouveaux = ids.map((id) => `${ou}/${id}`).filter((cle) => !trouves[cle]).slice(0, TROUVES_MAX - Object.keys(trouves).length);
    if (!nouveaux.length) throw new RienAEcrire();
    return { ...(brut ?? {}), trouves: { ...trouves, ...Object.fromEntries(nouveaux.map((cle) => [cle, moi])) } };
}

/** Première nouveauté apportée par un coéquipier entre deux lectures : { type: 'objet' | 'lieu', joueur }, ou null. */
export function nouvelleTrouvaille(avant, apres, moi) {
    const objet = apres.objets.find((o) => o.par !== moi && !avant.objets.some((a) => a.id === o.id));
    if (objet) return { type: 'objet', joueur: objet.par };
    return apres.lieu && apres.lieu !== moi && !avant.lieu ? { type: 'lieu', joueur: apres.lieu } : null;
}
