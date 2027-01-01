/* Dessins de « La tour du sonneur » écrits en lettres : pigeon, cloche, sonneur et statue du sommet. */
import { creerImage } from '../commun/dessin.js';
import { PALETTE } from '../commun/voyageur.js';

const PIGEON = [
    ['...........', '.gg........', 'ggG....gg..', 'ykGgggggGG.', '..gGggggG..', '...ggggg...'],
    ['....gg.....', '.gg.gGg....', 'ggG.gGG....', 'ykGgggggGG.', '..ggggggG..', '...ggggg...'],
];
const CLOCHE = [
    '.....yy.....', '....yYYy....', '...yyYYYy...', '..yyyYYYYy..', '..yyyYYYYy..', '..yyyYYYYy..', '..yyyYYYYy..', '.yyyyYYYYYy.', '.yyyyYYYYYy.',
    'yyyyyYYYYYYy', 'YYYYYYYYYYYY', '.....MM.....',
];
const SONNEUR = [
    '...GGGG...', '..GGGGGG..', '..gsssS...', '..gsksk...', '..swwwS...', '...www....', '..RRwRR...', '.RRRRRrR..', 'sRRRRRr.s.', '.RRRRRr...',
    '..MMMM....', '..PPPP....', '..PP.PP...', '..PP.PP...', '..bb.bbb..',
];
const STATUE = [
    '....y....', '...yyy...', '..yyyyy..', '...ycy...', '...yYy...', '..yyYyy..', '.yyyYyyy.', '.yyyYYyy.', '..yyYYy..', '..yyYYy..', '..yyYYy..',
    '..yyYYy..', '.yyyYYYy.', '.yyyYYYy.', '.YYYYYYY.',
];

export const creerImages = () => ({
    pigeon: PIGEON.map((p) => creerImage(p, PALETTE)),
    cloche: creerImage(CLOCHE, PALETTE),
    sonneur: creerImage(SONNEUR, PALETTE),
    statue: creerImage(STATUE, PALETTE),
});
