/* Réglages de « Rouages » : valeurs par défaut et mise en forme de ceux reçus. */
import { nombre, texte } from '../commun/valeurs.js';
import { MECANISMES } from './plan.js';
import { resoudre } from './regles.js';

/** Ce qui s'anime quand le mouvement arrive (dessins : images.js). */
export const ARRIVEES = ['coq', 'cloche'];
/** Nombre de bras, donc rayon, de chaque taille. */
export const TAILLES = { petite: 3, moyenne: 4, grande: 5 };

export const DEFAUTS = {
    titre: 'Rouages',
    consigne: 'Pose les roues pour que le mouvement aille du moteur jusqu’au coq. Il doit tourner dans le bon sens.',
    anecdote: 'Deux roues qui se touchent tournent toujours en sens contraires. Une roue de plus change le sens.',
    bravo: 'Le coq a retrouvé sa voix !',
    fin: 'Le mouvement va du moteur jusqu’au coq, dans le bon sens.',
    envers: 'Il manque une roue, ou il y en a une de trop.',
    noms: ['Le soufflet', 'Les ailes', 'Le chant'],
    arrivee: 'coq',
    combien: 3,
    petite: '#f0b93c',
    moyenne: '#d9703f',
    grande: '#6fb3c8',
};

const couleur = (valeur, defaut) => (typeof valeur === 'string' && /^#[0-9a-f]{6}$/i.test(valeur) ? valeur : defaut);
const estUnPoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const estUneRoue = (r) => Object.values(TAILLES).includes(r);
/** Un mécanisme donné par un autre jeu ne sert que s'il a une solution (six axes et sept roues au plus : toutes les poses sont essayées). */
const estUnMecanisme = (m) => estUnPoint(m?.moteur) && estUneRoue(m.moteur.rayon) && estUnPoint(m.but) && estUneRoue(m.but.rayon) && [1, -1].includes(m.but.sens)
    && Array.isArray(m.axes) && m.axes.length > 0 && m.axes.length <= 6 && m.axes.every(estUnPoint)
    && Array.isArray(m.roues) && m.roues.length > 0 && m.roues.length <= 7 && m.roues.every(estUneRoue) && resoudre(m).length > 0;

export function normaliser(recus = {}) {
    const r = recus && typeof recus === 'object' ? recus : {};
    const siens = Array.isArray(r.mecanismes) && r.mecanismes.length > 0 && r.mecanismes.every(estUnMecanisme);
    const tous = siens ? r.mecanismes : MECANISMES;
    const combien = Math.round(nombre(r.combien, tous.length, 1, tous.length));
    return {
        ...Object.fromEntries(['titre', 'consigne', 'anecdote', 'bravo', 'fin', 'envers'].map((cle) => [cle, texte(r[cle], DEFAUTS[cle])])),
        noms: tous.map((_, i) => texte(r.noms?.[i], DEFAUTS.noms[i] ?? '')),
        arrivee: ARRIVEES.includes(r.arrivee) ? r.arrivee : DEFAUTS.arrivee,
        combien,
        mecanismes: tous.slice(0, combien),
        ...Object.fromEntries(Object.keys(TAILLES).map((cle) => [cle, couleur(r[cle], DEFAUTS[cle])])),
    };
}
