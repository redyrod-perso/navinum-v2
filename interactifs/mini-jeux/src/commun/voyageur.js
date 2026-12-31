/* Palette et voyageur communs aux mini-jeux (manteau turquoise, chapeau clair, sac orange). */
import { creerImage } from './dessin.js';

export const PALETTE = {
    h: '#d9c49a', H: '#b39a6c', s: '#e3ab82', S: '#c08660', t: '#2a9d8f', T: '#1d6f65', o: '#ee8a43', O: '#b85c2a',
    p: '#33456e', P: '#24325a', b: '#4a2f20', k: '#0b1426', w: '#fbf7ee', r: '#b2472d', R: '#e76f51', y: '#e9c46a',
    Y: '#b8923a', g: '#7a8aa8', G: '#4c5a78', v: '#5a8a4a', V: '#33553a', m: '#7a5236', M: '#54362a', n: '#2a1c1c',
    c: '#f0e2bd', B: '#3d6bb3', l: '#a9c7ea',
};

const BUSTE = [
    '....hhhh....',
    '...hhhhhH...',
    '..HhhhhhhhH.',
    '...bssssS...',
    '...bssksk...',
    '...sssssS...',
    '....sssS....',
    '..oOtttt....',
    '.ooOttttT...',
    '.ooOtttttT..',
    '.ooOtttts...',
    '..oOttttT...',
    '....tttT....',
];

/** Poses du voyageur. */
const POSES = {
    arret: [
        ...BUSTE,
        '....pppP....',
        '....pp.pP...',
        '....pp.pP...',
        '....pp.pP...',
        '....bbb.bb..',
    ],
    pas1: [
        ...BUSTE,
        '....pppP....',
        '...ppp.pPP..',
        '..ppp...pPb.',
        '..pp.....bb.',
        '..bbb.......',
    ],
    pas2: [
        ...BUSTE,
        '....pppP....',
        '....ppPP....',
        '....pPpp....',
        '....bbpp....',
        '......bbb...',
    ],
    saut: [
        '....hhhh..s.', '...hhhhhH.s.', '..Hhhhhhhht.', '...bssssS.t.', '...bssksktt.', '...sssssStt.', '....sssStt..', '..oOtttttt..', '.ooOtttttT..',
        '.ooOttttT...', '.ooOtttT....', '..oOttttT...', '....tttT....', '....pppPp...', '...ppp.pPb..', '..ppp...bb..', '..bb........',
    ],
};

/** Prépare les poses (une fois par partie montée) et rend `dessiner(ctx, x, y des pieds, sens, marche, enAir)` ; `marche` : secondes de marche, null à l'arrêt ; `enAir` : il saute ou tombe. */
export function creerVoyageur() {
    const { arret, pas1, pas2, saut } = Object.fromEntries(Object.entries(POSES).map(([nom, lignes]) => [nom, creerImage(lignes, PALETTE)]));
    const cycle = [pas1, arret, pas2, arret];
    return (ctx, x, y, sens, marche, enAir = false) => {
        const pose = enAir ? saut : marche === null ? arret : cycle[Math.trunc(marche * 9) & 3];
        ctx.drawImage(sens < 0 ? pose.miroir : pose, Math.round(x - 6), Math.round(y - pose.height));
    };
}
