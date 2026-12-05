/*
 * Les salles de la mission (#263) : leur liste (configuration `salles`), l'accès à chacune (ouverte quand les énigmes
 * qu'elle requiert sont résolues) et le point d'arrivée quand on passe une porte. Fonctions pures, sans DOM ni Phaser :
 * testées par `npm test`.
 *
 * Les portes sont dans les cartes Tiled (objets « porte », propriété `vers`) ; la configuration dit seulement quelles
 * énigmes ouvrent une salle. Les positions ne décident de rien (règle du jeu) : ce verrou est une aide à la
 * progression, le serveur, lui, refuse de toute façon de vérifier une énigme encore fermée (`requiert` des énigmes).
 */
import { resolution } from '../enigmes/mission.js';

/** Les trois salles de « La bibliothèque interdite », quand la configuration n'en donne pas. */
export const SALLES_DEFAUT = Object.freeze([
    { id: 'vestibule', titre: 'Le vestibule', carte: 'cartes/vestibule.json', requiert: [], texte: '' },
    { id: 'chroniques', titre: 'La salle des chroniques', carte: 'cartes/chroniques.json', requiert: [], texte: '' },
    { id: 'observatoire', titre: 'L’observatoire', carte: 'cartes/observatoire.json', requiert: [], texte: '' },
]);

const texte = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Salles de la configuration, dans l'ordre (la première est celle où l'on entre). Une salle sans identifiant ou sans
 * carte est écartée ; sans aucune salle valable, les salles par défaut.
 */
export function lireSalles(config) {
    const liste = Array.isArray(config?.salles) ? config.salles : [];
    const salles = [];
    for (const s of liste) {
        const id = texte(s?.id, 40);
        const carte = texte(s?.carte, 200);
        if (!id || !carte || salles.some((x) => x.id === id)) continue;
        salles.push({
            id,
            titre: texte(s.titre, 80) || id,
            carte,
            requiert: Array.isArray(s.requiert) ? s.requiert.map((r) => texte(r, 40)).filter(Boolean) : [],
            texte: texte(s.texte, 600),
        });
    }
    return salles.length ? salles : SALLES_DEFAUT.map((s) => ({ ...s, requiert: [] }));
}

/**
 * Peut-on entrer dans la salle ? Ouverte quand toutes les énigmes qu'elle requiert sont résolues par l'équipe
 * (`epreuve.resolus`) ; identifiants inconnus ignorés (jamais de blocage définitif) ; sans épreuve (entraînement hors
 * ligne), tout est ouvert. Rend `{ ouverte, manquantes }` (titres des énigmes encore à résoudre).
 */
export function acces(salle, enigmes, epreuve) {
    if (!salle) return { ouverte: false, manquantes: [] };
    if (!epreuve) return { ouverte: true, manquantes: [] };
    const manquantes = salle.requiert
        .map((id) => enigmes.find((e) => e.id === id))
        .filter((e) => e && !resolution(e, epreuve))
        .map((e) => e.titre);
    return { ouverte: manquantes.length === 0, manquantes };
}

/**
 * Point d'arrivée dans une salle en venant de `origine` : le centre de la porte qui y ramène (on arrive par là où l'on
 * repartirait), sinon le départ de la carte.
 */
export function arrivee(monde, origine) {
    const porte = origine ? (monde.portes ?? []).find((p) => p.vers === origine) : null;
    return porte ? { x: porte.tx + 0.5, y: porte.ty + 0.5 } : { ...monde.depart };
}

/** Titre d'une salle dans une phrase : « Le vestibule » → « le vestibule ». */
export function dansLaPhrase(titre) {
    return titre ? titre.charAt(0).toLowerCase() + titre.slice(1) : '';
}

/** Annonce quand tous les objets d'une salle (ou de toute la mission) ont été examinés. */
export function phraseSalleExaminee(salle, missionComplete) {
    return missionComplete
        ? 'Tous les objets de la mission ont été examinés. Bravo, les archives sont explorées !'
        : `Tous les objets ${deLaSalle(salle?.titre)} ont été examinés.`;
}

/** « de » devant le titre d'une salle, contracté : du vestibule, des archives, de la salle, de l'observatoire. */
function deLaSalle(titre) {
    const t = dansLaPhrase(titre) || 'la salle';
    if (t.startsWith('le ')) return `du ${t.slice(3)}`;
    if (t.startsWith('les ')) return `des ${t.slice(4)}`;
    return `de ${t}`;
}

/** Phrase d'une porte fermée (accordée à la porte, quel que soit le titre de la salle). */
export function phrasePorteFermee(salle, manquantes) {
    const vers = `La porte vers ${dansLaPhrase(salle.titre)} est fermée`;
    return manquantes.length ? `${vers} : résolvez d’abord ${manquantes.map((t) => `« ${t} »`).join(', ')}.` : `${vers}.`;
}
