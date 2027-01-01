/* Images de « Lever de rideau », écrites en lettres (une par pixel, couleurs de la palette commune). */
import { cerner, creerImage } from '../commun/dessin.js';
import { PALETTE } from '../commun/voyageur.js';

const OBJETS = {
    couronne: [
        'y......y......y',
        'yy....yyy....yy',
        'yyy..yyyyy..yyy',
        'yyyyyyyyyyyyyyy',
        'yyRyyyyByyyyRyy',
        'yyyyyyBBByyyyyy',
        'yyRyyyyByyyyRyy',
        'yYYYYYYYYYYYYYy',
        '.YYYYYYYYYYYYY.',
    ],
    masque: [
        '.RRRRR...RRRRR.',
        'RRRRRRR.RRRRRRR',
        'RRwwwRRRRRwwwRR',
        'RwkkkwRRRwkkkwR',
        'RRwwwRRRRRwwwRR',
        'RRRRRRRrRRRRRRR',
        '.rRRRr...rRRRr.',
        'y.............y',
        'y.............y',
    ],
    eventail: [
        '.....ccccc.....',
        '..RcccRRRcccR..',
        '.cRRcccRcccRRc.',
        'cccRccccccccRcc',
        'cRccccRcRccccRc',
        '.cccccccccccc..',
        '..HcccHcHcccH..',
        '....HccHccH....',
        '......HyH......',
        '.......y.......',
        '.......y.......',
    ],
    chaussons: [
        'RRR.......RRR..',
        'RwwR......RwwR.',
        'R..RR.....R..RR',
        'RRRRR.....RRRRR',
        '.RRRRRR.RRRRRR.',
        '.rrrrrr.rrrrrr.',
    ],
};

const SAC = [
    '.....mmm.....',
    '.....mmm.....',
    '....HmmmH....',
    '....nnnnn....',
    '...HmmmmmH...',
    '..HmmmmmmmH..',
    '.HmwwmmmwwmH.',
    '.HmmwwmwwmmH.',
    'HmmmmwwwmmmmM',
    'HmmmwwmwwmmmM',
    'HmmwwmmmwwmmM',
    '.mmmmmmmmmmM.',
    '..MMMMMMMMM..',
];

/** Le machiniste : deux pas de course, puis les bras levés quand il lâche. */
const MACHINISTE = {
    pas1: [
        '..nnnn...',
        '.nnnnnn..',
        '..ssssS..',
        '..sksk...',
        '..ssss...',
        '.wwwwww..',
        'swBwwBws.',
        's.BBBB.s.',
        '..BBBB...',
        '..BBBB...',
        '..B..BB..',
        '.bb...bb.',
    ],
    pas2: [
        '..nnnn...',
        '.nnnnnn..',
        '..ssssS..',
        '..sksk...',
        '..ssss...',
        '.wwwwww..',
        '.wBwwBw..',
        '.sBBBBs..',
        '..BBBB...',
        '..BBBB...',
        '...BB....',
        '...bbb...',
    ],
    lache: [
        's.nnnn.s.',
        'snnnnnns.',
        'w.ssssSw.',
        'w.sksk.w.',
        'ww.kk.ww.',
        '.wwwwww..',
        '..BwwB...',
        '..BBBB...',
        '..BBBB...',
        '..BBBB...',
        '..B..B...',
        '.bb..bb..',
    ],
};

const preparer = (dessins, mettreEnForme = (lignes) => lignes) => Object.fromEntries(
    Object.entries(dessins).map(([nom, lignes]) => [nom, creerImage(mettreEnForme(lignes), PALETTE)]),
);

export const creerImages = () => ({
    objets: preparer(OBJETS, (lignes) => cerner(lignes)),
    sac: creerImage(cerner(SAC), PALETTE),
    machiniste: preparer(MACHINISTE),
});
