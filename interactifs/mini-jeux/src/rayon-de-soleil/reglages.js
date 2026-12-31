/* Réglages de « Rayon de soleil » : valeurs par défaut (celles de la maquette validée) et mise en forme de ceux reçus. */
import { adresse, nombre, texte } from '../commun/valeurs.js';

export const FORMES = ['ogive', 'plein-cintre', 'rectangle'];

export const DEFAUTS = {
    titre: 'Rayon de soleil',
    consigne: 'La Sainte-Chapelle est dans le noir. Renvoie le rayon de soleil avec ton miroir : chaque vitre touchée s’allume !',
    anecdote: 'La Sainte-Chapelle a quinze grandes verrières, avec 1 113 scènes en verre coloré. Elle a longtemps servi à ranger des archives ! On a commencé à réparer ses vitraux en 1845.',
    bravo: 'La chapelle s’illumine !',
    image: '',
    forme: 'ogive',
    rayons: 3,
    vitesse: 1,
    part: 92,
};

export function normaliser(recus = {}) {
    const r = recus && typeof recus === 'object' ? recus : {};
    return {
        ...Object.fromEntries(['titre', 'consigne', 'anecdote', 'bravo'].map((cle) => [cle, texte(r[cle], DEFAUTS[cle])])),
        image: adresse(r.image),
        forme: FORMES.includes(r.forme) ? r.forme : DEFAUTS.forme,
        rayons: Math.round(nombre(r.rayons, DEFAUTS.rayons, 1, 6)),
        vitesse: nombre(r.vitesse, DEFAUTS.vitesse, 0.5, 1.5),
        /** Pour cent des vitres : au-delà, les autres s'allument seules. */
        part: nombre(r.part, DEFAUTS.part, 50, 100),
    };
}
