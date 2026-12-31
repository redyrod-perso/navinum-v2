/* Dessins de « Rayon de soleil » écrits en lettres : les figures au centre des vitraux, et le compagnon qui regarde. */
import { creerImage } from '../commun/dessin.js';
import { PALETTE } from '../commun/voyageur.js';

const COULEURS = { ...PALETTE, r: '#d8453a', v: '#4fae5a', V: '#2c7a45', m: '#a5663a', s: '#f3c9a0', y: '#ffd65a', Y: '#e09a2a', l: '#9fd4ff' };

/** Roi, bateau, soleil, arbre, oiseau, fleur de lys : 11 lettres de large. */
const FIGURES = [
    ['...y.y.y...', '...yyyyy...', '...sssss...', '...skskS...', '....sss....', '..wrrrrrw..', '.rrrryrrrr.', '.rrrryrrrr.', '.s.rryrr.s.', '...rryrr...', '...rrrrr...', '..rrrrrrr..'],
    ['.....w.....', '.....ww....', '.....www...', '..w..wwww..', '..ww.wwwww.', '..www.k....', '.....kk....', 'mmmmmmmmmmm', '.mmmmmmmmm.', '..mmmmmmm..', 'lllllllllll', '.lll.lll.l.'],
    ['.....y.....', '.y...y...y.', '..y.yyy.y..', '...yyyyy...', '..yyyYyyy..', 'yyyyYYYyyyy', '..yyyYyyy..', '...yyyyy...', '..y.yyy.y..', '.y...y...y.', '.....y.....'],
    ['....vvv....', '..vvvvvvv..', '.vvvRvvvvv.', '.vvvvvvRvv.', 'vvRvvvvvvvv', '.vvvvvRvvv.', '..vvvvvvv..', '.....m.....', '.....m.....', '....mmm....', '..VVVVVVV..'],
    ['...........', '......ww...', '.....wwkw..', '.w...wwwy..', '.www.www...', '.wwwwwww...', '..wwwwww...', '...wwwww...', '....www....', '.....y.....', '....yyy....'],
    ['.....y.....', '....yyy....', '....yyy....', '..y.yyy.y..', '.yy.yyy.yy.', '.yyyyyyyyy.', '..y.yyy.y..', '..YYYYYYY..', '....yyy....', '...yyyyy...', '....y.y....'],
];

const COMPAGNON = [
    '....cccc....', '....ccch....', '....ccch....', 'TttttttttttT', '..wwwwwwwc..', '..wkwwwwkw..', '..wwwwwwww..', '..wRkwwkRw..',
    '..wwwkkwww..', '...wwwwww...', '...tttttt...', '..stttttts..', '...tttttt...', '...TT..TT...', '...bb..bb...',
];

export const creerImages = () => ({ figures: FIGURES.map((f) => creerImage(f, COULEURS)), compagnon: creerImage(COMPAGNON, PALETTE) });
