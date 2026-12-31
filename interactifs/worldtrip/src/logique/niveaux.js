/*
 * Contenu d'une destination selon le niveau de difficulté (#573), sans DOM ni moteur 3D (testé par `npm test`).
 *
 * Chaque élément dit à quels niveaux il appartient, là où il est déclaré : `niveaux: ['explorateur']` (identifiants de
 * `x-navinum.difficultes`, outils/schema.js) ; absent ou vide : tous les niveaux.
 * - Plan de la scène (src/scenes/<id>/plan.json) : `quartiers`, `lieux`, `reperes`, `monuments`, `medailles`, `emplacements`,
 *   `ferry.embarcaderes`, `vehicule.arrets` (une ligne a aussi `desserte`, src/logique/ligne.js).
 * - Configuration de la destination : `pnj`, `objets`, `missions`.
 *
 * Un quartier absent d'un niveau emporte ce qui s'y trouve (lieux, repères, monuments, emplacements et donc personnages
 * et objets, arrêts) : rien n'est proposé là où le joueur ne va pas, même si l'élément ne porte pas de `niveaux`.
 *
 * Monument « vu de loin » : `vue: { lieu, niveaux, depuis }`. À ces niveaux, il est découvert au lieu `vue.lieu` au lieu
 * du sien, et sa page dit « Vu depuis le quai des Belges » (`depuis`, facultatif). `vue.lieu` est un lieu réservé à ces
 * niveaux : ailleurs, la découverte se fait sur place ; une page gagnée à un niveau reste acquise aux autres.
 *
 * Départ d'un niveau (#760), facultatif : `niveaux: [{ id, depart: { x, z, angle }, texte }]` à la racine du plan ; sans lui, le départ de la
 * ville sert à tous les niveaux. `texte` : la phrase d'arrivée lue par les lecteurs d'écran, si celle de la ville dit un autre endroit.
 *
 * Le plan complet reste celui de la 3D (les quartiers voisins se voient au loin) et de la mémoire (rang des lieux).
 */
import { lireLieux } from './carte.js';
import { lireVehicule } from './ferry.js';
import { lireMonuments } from './monuments.js';
import { lireQuartiers, quartierDe } from './quartiers.js';

const objet = (valeur) => (valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {});
const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

/** L'élément fait-il partie de `niveau` ? Sans `niveaux` (ou liste vide) : oui ; `niveau` null (sans niveau) : oui. */
export function estDuNiveau(element, niveau) {
    const niveaux = liste(element?.niveaux);
    return niveau === null || !niveaux.length || niveaux.includes(niveau);
}

/** Le plan, avec le départ et la phrase d'arrivée du `niveau` s'il a les siens. */
const planALArrivee = (plan, niveau) => {
    const { depart, texte } = liste(plan.niveaux).find((n) => n.id === niveau) ?? {};
    return { ...plan, ...(depart ? { depart } : {}), ...(texte ? { texte } : {}) };
};

/** Monument du plan au `niveau` : à son lieu, ou à celui de sa `vue` ; `aussi` : les autres lieux qui valent découverte. */
function monumentDuNiveau(monument, niveau) {
    const vue = objet(monument.vue);
    if (typeof vue.lieu !== 'string' || !vue.lieu) return monument;
    const deLoin = liste(vue.niveaux).length ? vue.niveaux.includes(niveau) : true;
    return deLoin ? { ...monument, lieu: vue.lieu, aussi: [monument.lieu], depuis: vue.depuis } : { ...monument, aussi: [vue.lieu] };
}

/**
 * Plan de la scène réduit au `niveau` : même forme que le plan (lireLieux(), lireMonuments(), lireQuartiers(),
 * lireVehicule(), lieuxDeLaCarte() le lisent comme lui), `depart` compris. Un ferry-boat qui n'a plus ses deux embarcadères disparaît.
 */
export function planDuNiveau(plan, niveau = null) {
    const quartiers = lireQuartiers(plan);
    const absents = new Set(quartiers.filter((q) => !estDuNiveau(q, niveau)).map((q) => q.id));
    const garder = (element, position = element) => estDuNiveau(element, niveau)
        && !(absents.size && position && absents.has(quartierDe(quartiers, position)));
    const reduit = planALArrivee(plan, niveau);
    for (const champ of ['lieux', 'reperes', 'emplacements']) {
        if (Array.isArray(plan[champ])) reduit[champ] = plan[champ].filter((e) => garder(e));
    }
    if (Array.isArray(plan.quartiers)) reduit.quartiers = plan.quartiers.filter((q) => !absents.has(q.id));
    if (Array.isArray(plan.monuments)) {
        // Un monument dont le lieu n'est pas du niveau est ignoré par lireMonuments()
        reduit.monuments = plan.monuments.filter((m) => estDuNiveau(m, niveau)).map((m) => monumentDuNiveau(objet(m), niveau));
    }
    if (Array.isArray(plan.medailles)) reduit.medailles = plan.medailles.filter((m) => estDuNiveau(m, niveau));
    if (Array.isArray(plan.ferry?.embarcaderes)) {
        const embarcaderes = plan.ferry.embarcaderes.filter((e) => garder(e, e?.passeur));
        reduit.ferry = embarcaderes.length === plan.ferry.embarcaderes.length ? plan.ferry : null;
    }
    if (Array.isArray(plan.vehicule?.arrets)) {
        reduit.vehicule = { ...plan.vehicule, arrets: plan.vehicule.arrets.filter((a) => garder(a, a?.passeur)) };
    }
    return reduit;
}

/**
 * Quartiers du `plan` absents du `niveau` joué (#574) : [{ id, nom, niveau }], barrés comme un quartier fermé, mais qu'aucune
 * mission n'ouvre. `niveau` : nom du premier des niveaux `proposes` ({ id, nom }) où le quartier se visite, ou null (le
 * musée ne propose pas ce niveau). Le quartier du départ reste ouvert.
 */
export function quartiersHorsNiveau(plan, niveau = null, proposes = []) {
    const quartiers = lireQuartiers(plan);
    const { depart } = planALArrivee(plan, niveau);
    const duDepart = depart ? quartierDe(quartiers, depart) : null;
    return quartiers.filter((q) => q.id !== duDepart && !estDuNiveau(q, niveau))
        .map((q) => ({ id: q.id, nom: q.nom, niveau: proposes.find((n) => estDuNiveau(q, n.id))?.nom ?? null }));
}

/**
 * Contenu de `destination` (configuration : `pnj`, `objets`, `missions`) sur la scène `plan`, au `niveau` (null : tout) :
 * { plan (planDuNiveau()), quartiers, lieux, monuments, embarcaderes, pnj, objets, missions }. Les éléments de la
 * configuration sont rendus tels quels (relus ensuite par lireVoyage()). Un personnage ou un objet dont l'emplacement
 * est dans un quartier absent du niveau l'est aussi ; un emplacement inconnu de la scène est gardé (lireVoyage() le
 * signale). `emplacementDe(valeur)` : identifiant de l'emplacement désigné par une valeur de la configuration.
 */
export function contenuDuNiveau(destination, plan, niveau = null, emplacementDe = (v) => String(v ?? '').split('/').pop()) {
    const d = objet(destination);
    const reduit = planDuNiveau(plan, niveau);
    const gardes = new Set(liste(reduit.emplacements).map((e) => e.id));
    const absents = new Set(liste(plan.emplacements).map((e) => e.id).filter((id) => !gardes.has(id)));
    const poses = (elements) => liste(elements).filter((e) => estDuNiveau(e, niveau) && !absents.has(emplacementDe(e?.emplacement)));
    return {
        plan: reduit,
        quartiers: lireQuartiers(reduit),
        lieux: lireLieux(reduit),
        monuments: lireMonuments(reduit),
        embarcaderes: lireVehicule(reduit, { niveau })?.embarcaderes ?? [],
        pnj: poses(d.pnj),
        objets: poses(d.objets),
        missions: liste(d.missions).filter((m) => estDuNiveau(m, niveau)),
    };
}
