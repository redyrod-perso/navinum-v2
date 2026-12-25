/*
 * État de la page (#370) : le seul endroit où il vit. Les écrans (`src/ecrans/`) et le jeu (`src/jeu/`) le lisent et
 * l'écrivent ici, et ne reçoivent que ce dont ils ont besoin par les accesseurs ci-dessous (joueurs, épreuve du
 * serveur, contexte d'une action sur l'état partagé…).
 *
 * Seul accès à Navinum : la librairie @navinum/api (`api`, créée ici une fois pour toute la page).
 */
import { lettre } from './affichage/plateau.js';
import { NIVEAUX } from './logique/bot.js';
import { planDe } from './logique/equipe.js';
import { reglages } from './logique/jeu.js';
import { PLANS } from './logique/plans.js';
import textesEpices from './themes/epices/textes.json';
import zonesEpices from './themes/epices/zones.json';
import textesVoyage from './themes/voyage/textes.json';
import zonesVoyage from './themes/voyage/zones.json';

/**
 * Packs de thème embarqués : un autre thème = un autre pack (textes, zones de l'entraînement) et une autre configuration.
 * Les objets et leurs zones (secrètes) sont dans la configuration, jamais dans le build.
 */
export const PACKS = { voyage: { textes: textesVoyage, ...zonesVoyage }, epices: { textes: textesEpices, ...zonesEpices } };

const { NavinumAPI } = window;
export const api = new NavinumAPI({ debug: /[?&]debug\b/.test(window.location.search), mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL });
export const { erreurs } = NavinumAPI;
/** Racine de la page : chaque écran la remplace (`afficher()` de `ecrans/commun.js`). */
export const app = document.getElementById('app');

export const etat = {
    config: {}, pack: PACKS.voyage, reglages: reglages({}), bibliotheque: PLANS, plansPrets: Promise.resolve(),
    enLigne: false, manifeste: null, joueur: null, partie: null,
    // Objets et zones de la partie : ceux de la configuration (verdict du serveur), ou ceux de l'entraînement
    entrainement: true, objets: [], zones: [], passerApres: 0, verdictOuvert: null,
    // Savoir : ma part du carnet (serveur), indices épuisés, partie dont la fin a été envoyée
    part: [], indicesEpuises: new Set(), indiceEnVol: false, cleCarnet: '', finEnvoyee: null,
    equipe: null, partage: null, positions: {}, ecran: null, memoiresBots: {}, botEnVol: false, conseil: { cle: '', element: null },
    coincees: [], cleCoincees: '', message: null, confirmer: false, enVol: false, arbitrage: false,
    // Blocage (#360) : règle du plancher dite au premier blocage de la partie (clé de ce blocage), blocage annoncé
    plancherDit: null, blocageAnnonce: '', nomTouche: '', positionsRegle: {}, minuteurOuverture: null,
    attentes: new Map(), minuteur: null, verdictMinuteur: null, arrets: [],
    // Éléments de l'écran de jeu (plateau, commandes, outils…), null hors du jeu (`ecrans/jeu.js`)
    vue: null,
    // Score arcade de l'équipe (api.arcade, #427), un compteur pour la partie, déplacé entre jeu et pause
    arcade: null,
    // Panneau « Rejouer avec d'autres » de l'écran de fin (#503), ou null
    rejouer: null,
};

export const textes = () => etat.pack.textes;
export const nomZone = (id) => etat.zones.find(z => z.id === id)?.nom ?? id ?? '';
/** Objet d'une caisse (partie publique) ; à l'entraînement, marqué de la lettre de sa zone dans l'entrepôt. */
export function objet(element) {
    const o = etat.objets[element];
    if (!o || typeof o.nom !== 'string') return { nom: String(element) };
    if (!etat.entrainement) return o;
    const rang = etat.partage?.zones.findIndex(z => z.zone === o.zone) ?? -1;
    return { ...o, icone: rang >= 0 ? lettre(rang) : '?' };
}
/** Épreuve tenue par le serveur (null à l'entraînement). */
export const epreuve = () => (etat.entrainement ? null : etat.partie?.etat().epreuve ?? null);
export const trouvesParLeServeur = () => (epreuve()?.resolus ?? []).map(r => r.index);
export const reglesParLeServeur = () => [...trouvesParLeServeur(), ...(epreuve()?.passes ?? []).map(r => r.index)];
/** L'épreuve est finie (tout trouvé ou passé) : l'état partagé ne s'écrit plus, la fin s'en déduit. */
export const finiParLeServeur = () => Boolean(epreuve()?.fin);
/** Champs révélés par le serveur pour un objet trouvé ou passé (`fiche`, `zone`), ou null. */
function revele(element) {
    const e = epreuve();
    return e ? [...e.resolus, ...e.passes].find(r => r.index === element)?.revele ?? null : null;
}
/** Bonne zone d'un objet : écrite sur la caisse à l'entraînement, sinon révélée par le serveur (null avant). */
export const zoneDe = (element) => (etat.entrainement ? etat.objets[element]?.zone : revele(element)?.zone) ?? null;
export const ficheDe = (element) => (etat.entrainement ? null : revele(element)?.fiche) || '';
export const nomBot = () => textes().bots?.[0] || 'Robot';
/** Niveau du bot hors ligne (en ligne, le serveur le donne avec le bot) : `niveauBot` de la configuration. */
export const niveauBot = () => (NIVEAUX.includes(etat.config.niveauBot) ? etat.config.niveauBot : 'moyen');
export const maintenant = () => api.horloge.maintenant();
export const moi = () => etat.equipe?.moi() ?? null;

/** Joueurs puis bots, dans l'ordre de la partie : le rang d'un nom est le numéro de son docker. */
export const joueurs = () => etat.equipe?.joueurs() ?? [];
export const noms = () => joueurs().map(j => j.nom);
export const mesBots = () => (etat.equipe?.bots() ?? []).map(b => b.nom);
export const mesDockers = () => [moi(), ...mesBots()];
export const seulAvecLeBot = () => !joueurs().some(j => !j.bot && j.nom !== moi());

/** Bibliothèque où chercher un plan de l'état partagé : celle du jeu et les plans du musée (validés par l'arbitre). */
export const bibliothequeComplete = () => [...etat.bibliotheque, ...(Array.isArray(etat.config.plans) ? etat.config.plans : [])];

/** Contexte d'une action sur l'entrepôt `entrepot` vu par cette page (voir `logique/equipe.js`). */
export function ctx(entrepot = etat.partage?.entrepot) {
    return { planDe: (ref) => planDe(ref, bibliothequeComplete()), noms: noms(), positions: etat.positions, entrepot };
}

export const enJeu = () => Boolean(etat.partage && !etat.partage.fin && !finiParLeServeur() && maintenant() >= etat.partage.debut);
