/* Réglages de « Cartons percés » : valeurs par défaut (un lion) et mise en forme de ceux reçus. */
import { adresse, nombre, texte } from '../commun/valeurs.js';

/** Cases d'un carton ; le métier recopie la ligne en miroir, donc deux fois plus de fils. */
export const CASES = 5;
export const LIGNES = { min: 6, max: 14 };

/** Moitié gauche de l'étoffe, du bord vers le milieu : 1, un trou (fil levé) ; 0, rien. */
const LION = ['00101', '01010', '10111', '01111', '10101', '01111', '10110', '01011', '10100', '01111', '10101', '01010'];

export const DEFAUTS = {
    titre: 'Cartons percés',
    consigne: 'Perce les cartons du métier à tisser, ligne après ligne, pour faire apparaître un lion en soie !',
    anecdote: 'Un trou, pas de trou : c’est un code. Bien plus tard, les premiers ordinateurs ont aussi lu des cartes percées.',
    bravo: 'Ton lion te fait un clin d’œil !',
    rate: 'Ton lion ressemble à un chat. On recommence ?',
    motif: LION,
    oeilLigne: 5,
    oeilCase: 4,
    /** Image plus fine qui remplace l'étoffe à la réussite, et la même quand elle cligne (adresses, facultatives). */
    imageFin: '',
    imageFinClin: '',
    /** Sans image : le lion fin du jeu (lion.js), seulement pour son propre motif ; '' : l'étoffe reste telle quelle. */
    dessinFin: 'lion',
    soie: '#f0b93c',
    fond: '#8e2440',
    rythme: 1,
    part: 80,
};

const couleur = (valeur, defaut) => (typeof valeur === 'string' && /^#[0-9a-f]{6}$/i.test(valeur) ? valeur : defaut);
const estUnMotif = (m) => Array.isArray(m) && m.length >= LIGNES.min && m.length <= LIGNES.max && m.every((l) => typeof l === 'string' && /^[01]{5}$/.test(l));

export function normaliser(recus = {}) {
    const r = recus && typeof recus === 'object' ? recus : {};
    const sien = estUnMotif(r.motif);
    const motif = sien ? r.motif : DEFAUTS.motif;
    // Un motif sans œil indiqué ne cligne pas ; l'œil du lion ne vaut que pour le lion
    const oeil = (cle, max) => Math.round(nombre(r[cle], sien ? 0 : DEFAUTS[cle], 0, max));
    return {
        ...Object.fromEntries(['titre', 'consigne', 'anecdote', 'bravo', 'rate'].map((cle) => [cle, texte(r[cle], DEFAUTS[cle])])),
        motif,
        oeilLigne: oeil('oeilLigne', motif.length),
        oeilCase: oeil('oeilCase', CASES),
        imageFin: adresse(r.imageFin),
        imageFinClin: adresse(r.imageFinClin),
        dessinFin: motif.join() === LION.join() ? 'lion' : '',
        soie: couleur(r.soie, DEFAUTS.soie),
        fond: couleur(r.fond, DEFAUTS.fond),
        rythme: nombre(r.rythme, DEFAUTS.rythme, 0.5, 1.5),
        /** Pour cent de cases justes pour réussir. */
        part: nombre(r.part, DEFAUTS.part, 50, 100),
    };
}
