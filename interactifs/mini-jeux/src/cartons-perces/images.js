/* Dessins de « Cartons percés » écrits en lettres : la navette, et les mots du métier (un pixel par point). */
import { creerImage } from '../commun/dessin.js';

const BOIS = { m: '#a5663a', M: '#6f4226', c: '#e0a86a', f: '#fbf7ee', k: '#2a1710' };

const NAVETTE = [
    '....cccccccccccc....',
    '..ccmmmmmmmmmmmmcc..',
    'ccmmmkkkkkkkkkkmmmcc',
    'mmmmkffffffffffkmmmm',
    'MMmmmkkkkkkkkkkmmmMM',
    '..MMmmmmmmmmmmmmMM..',
    '....MMMMMMMMMMMM....',
];

const LETTRES = {
    A: ['.#.', '#.#', '###', '#.#', '#.#'],
    B: ['##.', '#.#', '##.', '#.#', '##.'],
    C: ['.##', '#..', '#..', '#..', '.##'],
    E: ['###', '#..', '##.', '#..', '###'],
    I: ['#', '#', '#', '#', '#'],
    L: ['#..', '#..', '#..', '#..', '###'],
    N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
    Q: ['.#.', '#.#', '#.#', '.#.', '..#'],
    R: ['##.', '#.#', '##.', '#.#', '#.#'],
    S: ['.##', '#..', '.#.', '..#', '##.'],
    T: ['###', '.#.', '.#.', '.#.', '.#.'],
    U: ['#.#', '#.#', '#.#', '#.#', '###'],
};

const ecrire = (mot, couleur) => creerImage([0, 1, 2, 3, 4].map((y) => [...mot].map((l) => LETTRES[l][y]).join('.')), { '#': couleur });

export const creerImages = () => ({
    navette: creerImage(NAVETTE, BOIS),
    mots: Object.fromEntries(['bis', 'tan', 'claque', 'tisser'].map((mot) => [mot, { clair: ecrire(mot.toUpperCase(), '#fbf7ee'), sombre: ecrire(mot.toUpperCase(), '#2a1710') }])),
});
