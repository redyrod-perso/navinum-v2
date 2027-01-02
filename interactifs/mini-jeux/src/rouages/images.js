/* Dessins de « Rouages » écrits en lettres : le coq, la cloche, les mots du bouton (un pixel par point). */
import { cerner, creerImage } from '../commun/dessin.js';

const COQ = { n: '#2a1710', r: '#d8392f', o: '#e58a2e', a: '#b85c1e', j: '#f6c744', w: '#fbf0d4', g: '#2f8f83', t: '#1f5f6b' };
const CORPS = [
    '....wooooooottgg.tt.',
    '....ooooooooogg..t..',
    '...oooooaaaaoog.....',
    '...ooooaaaaaaoo.....',
    '...ooooaaaaaooo.....',
    '....oooooaaoooo.....',
    '....ooooooooooo.....',
    '.....ooooooooo......',
    '.......ooooo........',
    '........j.j.........',
    '.......jj.jj........',
];
const DEBOUT = [
    '.....rr.rr..........',
    '....rrrrrr..........',
    '....rrwww...........',
    '...wwwwww...........',
    '.jjwwnwww........tt.',
    'jjjwwwwww......tttt.',
    '...wwwwwo.....ttgtt.',
    '...rrwwooo...ttggtt.',
    '...rrwoooo..ttgg.tt.',
];
/** Le cou gonflé. */
const GONFLE = [
    '.....rr.rr..........',
    '....rrrrrr..........',
    '....rrwwww..........',
    '...wwwwwwww.........',
    '.jjwwnwwwww......tt.',
    'jjjwwwwwwwww...tttt.',
    '..wwwwwwwwww..ttgtt.',
    '..wrrwwwwwww.ttggtt.',
    '..wrrwwwwwwottgg.tt.',
];
/** Tête levée, bec ouvert. */
const CHANTE = [
    '.jj...rr............',
    '..jjwwwrrr..........',
    '...wwwnwrrr.........',
    '.jjjwwwwwrr......tt.',
    '.jj.wwwwww.....tttt.',
    '....rwwwww....ttgtt.',
    '...rrwwwoo...ttggtt.',
    '...rrwwoooo.ttgg.tt.',
    '....wwwoooo.tgg..tt.',
];
/** L'aile levée, par-dessus le corps. */
const AILE = [
    '.......aa...',
    '.....aaaao..',
    '...aaaaooo..',
    '..aaaoooo...',
    '.aaaoooo....',
    '.aaooooo....',
    '..ooooo.....',
];

const CLOCHE = [
    '.......jj.......',
    '......j..j......',
    '.....cccccc.....',
    '....cCcccccc....',
    '....cCcccccm....',
    '....cCcccccm....',
    '....cCcccccm....',
    '...ccCcccccmm...',
    '...ccCcccccmm...',
    '...cCccccccmm...',
    '..ccCccccccmmm..',
    '..cccccccccmmm..',
    '.cccccccccccmmm.',
    '.mmmmmmmmmmmmmm.',
];
const BRONZE = { n: '#2a1710', c: '#e0a83a', C: '#fbe08a', m: '#a86f22', j: '#8d7f86' };

const LETTRES = {
    A: ['.#.', '#.#', '###', '#.#', '#.#'],
    C: ['.##', '#..', '#..', '#..', '.##'],
    E: ['###', '#..', '##.', '#..', '###'],
    H: ['#.#', '#.#', '###', '#.#', '#.#'],
    M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
    N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
    R: ['##.', '#.#', '##.', '#.#', '#.#'],
    ' ': ['..', '..', '..', '..', '..'],
};
const ecrire = (mot, couleur) => creerImage([0, 1, 2, 3, 4].map((y) => [...mot].map((l) => LETTRES[l][y]).join('.')), { '#': couleur });
const coq = (tete) => creerImage(cerner([...tete, ...CORPS]), COQ);

export const creerImages = () => ({
    coq: { debout: coq(DEBOUT), gonfle: coq(GONFLE), chante: coq(CHANTE), aile: creerImage(cerner(AILE), COQ) },
    cloche: creerImage(cerner(CLOCHE), BRONZE),
    marche: ecrire('EN MARCHE', '#fbf7ee'),
});
