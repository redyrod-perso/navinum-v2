/*
 * Ce que l'équipe a trouvé pour l'étape en cours (#691), sans DOM ni moteur 3D (testé par `npm test`) : l'objet ramassé à l'endroit
 * demandé, ou le lieu vu, par un joueur vaut pour tous : la ligne « À faire », le repère et le compagnon de chacun passent à la suite.
 * Chacun garde son carnet : l'objet du coéquipier reste à ramasser dans la scène des autres.
 *
 * Dans l'état partagé de la partie : { trouve: { rang (épreuve de la mission), etape, objets: [{ id, par }], lieu: nom | null, refuses: [ids] } }
 */
import { RienAEcrire } from './equipe.js';

const ID = /^[a-z0-9-]{1,40}$/;
const OBJETS_MAX = 8;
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

/**
 * `moi` a trouvé `objets` (ids), vu le `lieu` demandé, ou essuyé un refus du personnage pour `refuses` (ids). Déjà dit par
 * quelqu'un, ou l'équipe en est plus loin : `RienAEcrire`.
 */
export function avecTrouvailles(brut, { rang, etape, moi, objets = [], lieu = false, refuses = [] }) {
    const t = brut?.trouve;
    if (Number.isInteger(t?.rang) && Number.isInteger(t.etape) && (t.rang > rang || (t.rang === rang && t.etape > etape))) throw new RienAEcrire();
    const avant = lireTrouvailles(brut, { rang, etape });
    const nouveaux = objets.filter((id) => !avant.objets.some((o) => o.id === id)).slice(0, OBJETS_MAX - avant.objets.length);
    const refus = refuses.filter((id) => !avant.refuses.includes(id)).slice(0, OBJETS_MAX - avant.refuses.length);
    const vu = lieu && !avant.lieu;
    if (!nouveaux.length && !refus.length && !vu) throw new RienAEcrire();
    return {
        ...(brut ?? {}),
        trouve: {
            rang, etape,
            objets: [...avant.objets, ...nouveaux.map((id) => ({ id, par: moi }))],
            lieu: vu ? moi : avant.lieu,
            refuses: [...avant.refuses, ...refus],
        },
    };
}

/** Première nouveauté apportée par un coéquipier entre deux lectures : { type: 'objet' | 'lieu', joueur }, ou null. */
export function nouvelleTrouvaille(avant, apres, moi) {
    const objet = apres.objets.find((o) => o.par !== moi && !avant.objets.some((a) => a.id === o.id));
    if (objet) return { type: 'objet', joueur: objet.par };
    return apres.lieu && apres.lieu !== moi && !avant.lieu ? { type: 'lieu', joueur: apres.lieu } : null;
}
