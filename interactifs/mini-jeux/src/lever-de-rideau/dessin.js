/*
 * Affichage de « Lever de rideau » : la scène, les cintres, ce qui tombe, le joueur, le public et le final. Lit l'état des
 * règles, ne le change jamais. Les couleurs sont celles du décor peint : sur un canvas, elles ne suivent pas le thème.
 */
import { creerDegrade, creerSuite, creerToile, disque, rectangle, reduireImage } from '../commun/dessin.js';
import { creerImages } from './images.js';

const ROMAINS = ['I', 'II', 'III'];
const FEUILLAGE = ['#2c5540', '#38694a', '#4a7d52'];
const VELOURS = ['#6e1f2a', '#8f2a2e', '#a83232', '#c24436', '#a83232', '#8f2a2e'];
const OR = '#e9c46a';
const PEAU = '#e3ab82';
const NOIR = '#1a1626';

/** Couleurs du costume et des cheveux de chaque personnage. */
const COSTUMES = {
    roi: { tissu: '#7a2f5c', garniture: OR, cheveux: '#5a3a28' },
    arlequin: { tissu: '#2f6f9e', garniture: OR, cheveux: NOIR },
    comedienne: { tissu: '#c9483a', garniture: '#f2e8cf', cheveux: '#c98a3a' },
    danseuse: { tissu: '#f0c2c8', garniture: '#e08a9a', cheveux: '#3a2620' },
};

/** Place de la scène sur l'écran (pixels du jeu) ; la logique ne connaît que ce rectangle. */
export function mesurerTerrain(largeur, hauteur) {
    const portrait = hauteur > largeur;
    const centre = Math.trunc(largeur / 2);
    const demi = Math.min(largeur - 10, portrait ? largeur - 10 : 300) / 2;
    return { largeur, hauteur, portrait, centre, gauche: centre - demi, droite: centre + demi, sol: hauteur - (portrait ? 74 : 34), haut: portrait ? 96 : 44 };
}

/** Case d'un artiste dans la rangée du haut, en paysage : 44 px, moins si la place manque (24 au moins : l'objet et ses traits). */
export const largeurDUneCase = (nombre, { debut, fin }) => Math.max(24, Math.min(44, Math.trunc((fin - debut) / nombre)));

/** Toile peinte livrée avec le jeu : une clairière au couchant, un petit château au loin. */
function peindreClairiere(largeur, hauteur, hasard) {
    const toile = creerDegrade(largeur, hauteur, ['#5f8fae', '#a9c0b4', '#f0d9a0', '#e9a35a', '#b9774e']);
    const g = toile.getContext('2d');
    const colline = (base, relief, couleur, pas) => {
        g.fillStyle = couleur;
        for (let x = 0; x < largeur; x++) g.fillRect(x, base + Math.sin(x * pas) * relief + Math.trunc(Math.sin(x * pas * 2.7) * relief * 0.4), 1, hauteur);
    };
    disque(g, Math.trunc(largeur * 0.68), Math.trunc(hauteur * 0.34), Math.min(18, Math.trunc(hauteur * 0.12)), '#fff1c4');
    colline(hauteur * 0.5, 8, '#8aa59a', 0.03);
    const x = Math.trunc(largeur * 0.2);
    const y = Math.trunc(hauteur * 0.5);
    for (const [dx, dy, l, h] of [[0, -22, 24, 26], [-5, -32, 7, 36], [22, -28, 7, 32]]) rectangle(g, '#c9b48a', x + dx, y + dy, l, h);
    for (let i = 0; i < 8; i++) {
        rectangle(g, '#8a4a52', x - 5 + i / 2, y - 33 - i, 7 - i, 1);
        rectangle(g, '#8a4a52', x + 22 + i / 2, y - 29 - i, 7 - i, 1);
    }
    for (const [dx, dy, l, h] of [[9, -8, 6, 12], [-3, -24, 2, 4], [24, -20, 2, 4]]) rectangle(g, '#4a3a5e', x + dx, y + dy, l, h);
    colline(hauteur * 0.62, 6, '#5f8a6a', 0.045);
    colline(hauteur * 0.76, 5, '#3f6a52', 0.06);
    for (let i = 0; i < 9; i++) {
        const tronc = i < 5 ? i * largeur * 0.055 : largeur - (i - 5) * largeur * 0.06;
        const taille = hauteur * (0.62 + hasard() * 0.25);
        g.fillStyle = '#4a3428';
        g.fillRect(Math.trunc(tronc), Math.trunc(hauteur - taille * 0.8), 4, taille);
        for (let k = 0; k < 9; k++) {
            disque(g, Math.trunc(tronc + 2 + (hasard() - 0.5) * 20), Math.trunc(hauteur - taille + (hasard() - 0.3) * hauteur * 0.24), 5 + Math.trunc(hasard() * 5), FEUILLAGE[Math.trunc(hasard() * 3)]);
        }
    }
    return toile;
}

/** Derrière les personnages : mur, toile peinte, cintres, plancher. */
function peindreFond(t, imageDuDecor) {
    const { largeur: L, hauteur: H, portrait, centre, gauche: G, droite: D, sol, haut } = t;
    const hasard = creerSuite(3);
    const toile = creerToile(L, H);
    const f = toile.getContext('2d');
    rectangle(f, NOIR, 0, 0, L, H);
    for (let y = 0; y < sol; y += 10) for (let x = ((y / 10) & 1) * 8; x < L; x += 16) rectangle(f, hasard() < 0.5 ? '#211c30' : '#1e192b', x, y, 15, 9);

    const y0 = haut + (portrait ? 40 : 22);
    const l = Math.trunc(D - G - 14);
    const h = Math.max(10, sol - y0 - 3);
    f.drawImage(imageDuDecor ? reduireImage(imageDuDecor, l, h) : peindreClairiere(l, h, hasard), G + 7, y0);
    rectangle(f, '#6b482f', G + 3, y0 - 3, l + 8, 4);
    rectangle(f, '#4a2f20', G + 3, sol - 4, l + 8, 2);

    // Cintres : cordes et contrepoids, toiles remontées, passerelle
    for (let i = 0; i < 9; i++) {
        const x = Math.trunc(G + 12 + (i * (D - G - 24)) / 8);
        rectangle(f, '#7a6648', x, 0, 1, y0 - 3);
        if (i % 2) rectangle(f, '#54462f', x - 2, (portrait ? 52 : 26) + (i % 3) * 5, 5, 8);
    }
    const roulee = portrait ? 26 : 12;
    for (const [x, large, couleur, pli] of [[G + 18, 58, '#7a4a6a', '#a56a86'], [D - 82, 60, '#4a6a8a', '#7a9ab4']]) {
        rectangle(f, couleur, x, haut + 3, large, roulee);
        for (let i = 0; i < large; i += 8) rectangle(f, pli, x + i, haut + 3, 3, roulee);
        rectangle(f, '#6b482f', x - 2, haut + roulee + 2, large + 4, 3);
    }
    rectangle(f, '#6b482f', 0, haut, L, 5);
    rectangle(f, '#8f6844', 0, haut, L, 1);
    rectangle(f, '#3a2620', 0, haut + 5, L, 1);
    for (let x = 4; x < L; x += 16) rectangle(f, '#3a2620', x, haut + 1, 1, 4);
    rectangle(f, '#7a6648', 0, haut - 11, L, 1);
    for (let x = 8; x < L; x += 26) rectangle(f, '#7a6648', x, haut - 11, 1, 11);

    // Plancher en perspective, ombre et lueur de la rampe
    for (let y = sol - 2, j = 0; y < H; y += 3 + j, j++) rectangle(f, j & 1 ? '#8a6242' : '#96704c', 0, y, L, 4 + j);
    for (let i = -14; i <= 14; i++) for (let y = sol - 2; y < H; y++) rectangle(f, 'rgba(60, 34, 24, 0.55)', Math.trunc(centre + i * (13 + (y - sol) * 0.28)), y, 1, 1);
    for (let i = 0; i < 10; i++) rectangle(f, `rgba(26, 16, 30, ${0.3 - i * 0.03})`, 0, sol - 2 + i, L, 1);
    for (let i = 0; i < 46; i++) rectangle(f, `rgba(255, 200, 120, ${(0.2 * (1 - i / 46)).toFixed(3)})`, G + 7, sol - i, l, 1);
    return toile;
}

/** Devant les personnages : rideaux de côté, lambrequin, rampe, fosse. */
function peindreAvant(t) {
    const { largeur: L, hauteur: H, portrait, gauche: G, sol } = t;
    const toile = creerToile(L, H);
    const v = toile.getContext('2d');
    const cote = Math.max(8, Math.trunc(G + 6));
    for (const [bord, sens] of [[0, 1], [L - 1, -1]]) {
        for (let i = 0; i < cote; i++) {
            const pli = Math.sin(i * 0.75) * 0.5 + 0.5;
            const bas = sol + 6 + (i % 7);
            rectangle(v, pli > 0.7 ? '#c24436' : pli > 0.35 ? '#9e2f30' : '#6e1f2a', bord + i * sens, 0, 1, bas);
            rectangle(v, OR, bord + i * sens, bas - 4, 1, 3);
        }
    }
    const lambrequin = portrait ? 60 : 14;
    for (let x = 0; x < L; x++) {
        const bas = lambrequin + Math.trunc(Math.sin(x * 0.4) * 3);
        rectangle(v, x % 9 < 3 ? '#7d2129' : x % 9 < 7 ? '#a83232' : '#c9483a', x, 0, 1, bas);
        rectangle(v, OR, x, bas, 1, 2);
    }
    const rampe = sol + (portrait ? 26 : 15);
    rectangle(v, '#4a2f20', 0, rampe, L, 4);
    rectangle(v, OR, 0, rampe, L, 1);
    for (let x = 10; x < L; x += 20) {
        rectangle(v, '#b8923a', x - 3, rampe - 3, 8, 3);
        rectangle(v, '#ffd98a', x - 1, rampe - 6, 4, 3);
        rectangle(v, '#fff6da', x, rampe - 5, 2, 2);
    }
    rectangle(v, '#120e1e', 0, rampe + 4, L, H);
    return toile;
}

/**
 * @param {object} o
 * @param {CanvasRenderingContext2D} o.ctx
 * @param {object} o.reglages rendus par `normaliser()`
 * @param {{ decor: ?HTMLImageElement, artistes: ?HTMLImageElement[], pieges: ?HTMLImageElement[] }} o.fournies images de la
 *   configuration déjà chargées, null quand le dessin du jeu sert
 * @param {Function} o.voyageur rendu par `creerVoyageur()`
 * @param {object} o.eclats rendus par `creerEclats()`
 * @param {boolean} o.reduit mouvements réduits
 */
export function creerDessin({ ctx, reglages, fournies, voyageur, eclats, reduit }) {
    const { objets, sac, machiniste } = creerImages();
    const costumes = reglages.artistes.map((a, i) => (fournies.artistes[i] ? reduireImage(fournies.artistes[i], 15, 13, true) : objets[a.objet]));
    const pieges = reglages.pieges.map((_, i) => (fournies.pieges[i] ? reduireImage(fournies.pieges[i], 17, 17, true) : sac));
    const n = reglages.artistes.length;
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    let t;
    let fond;
    let avant;

    /** Le costume rattrapé, porté là où il se met ; un objet inattendu pour ce personnage se tient à la main. */
    function porter(i, x, y) {
        const { personnage, objet, image } = reglages.artistes[i];
        const costume = costumes[i];
        const sien = !image && { roi: 'couronne', arlequin: 'masque', danseuse: 'chaussons' }[personnage] === objet;
        if (sien && personnage === 'danseuse') return; // aux pieds, déjà dessinés
        if (sien && personnage === 'roi') ctx.drawImage(costume, x - 8, y - 47);
        else if (sien) ctx.drawImage(costume, x - 8, y - 37);
        else ctx.drawImage(costume, x + 3, y - 37);
    }

    /** L'accessoire ridicule de celui à qui il manque des objets : marmite, sac sur la tête, poireau ; sabots aux pieds. */
    function ridiculiser(personnage, x, y) {
        const traits = {
            roi: [['#6a7488', -7, -45, 15, 8], ['#8b97ad', -7, -45, 3, 8], ['#4a5468', 8, -43, 6, 2], ['#4a5468', -8, -38, 17, 1]],
            arlequin: [['#b98a5c', -6, -43, 13, 14], ['#8a6242', -6, -43, 2, 14], [NOIR, -3, -37, 2, 2], [NOIR, 3, -37, 2, 2], [NOIR, -1, -32, 3, 1]],
            comedienne: [['#e8f0d8', 7, -30, 3, 7], ['#4a8a4a', 6, -42, 2, 13], ['#5fa85a', 9, -43, 2, 14], ['#3a7a42', 12, -39, 2, 9], ['#5fa85a', 4, -38, 2, 8]],
            danseuse: [],
        }[personnage];
        for (const [couleur, dx, dy, l, h] of traits) R(couleur, x + dx, y + dy, l, h);
    }

    function dessinerArtiste(partie, i, x, sol) {
        const { personnage, objet, image } = reglages.artistes[i];
        const { tissu, garniture, cheveux } = COSTUMES[personnage];
        const pret = partie.pris[i] >= partie.voulus;
        const danse = personnage === 'danseuse';
        const saut = reduit ? 0 : Math.trunc(Math.abs(Math.sin(partie.final.temps * (pret ? 5 : 3) + i)) * (pret ? 4 : 1));
        const y = sol - saut;
        R('rgba(20, 10, 20, 0.4)', x - 9, sol - 1, 19, 3);

        const jambes = danse ? '#f0c2c8' : '#e8dcc8';
        R(jambes, x - 4, y - 10, 3, 9);
        R(jambes, x + 2, y - 10, 3, 9);
        if (danse && !pret) for (const [couleur, dx, dy, l, h] of [['#8a6242', -7, -5, 8, 5], ['#8a6242', 2, -5, 8, 5], ['#54362a', -8, -1, 9, 1], ['#54362a', 2, -1, 9, 1]]) R(couleur, x + dx, y + dy, l, h);
        else if (danse && objet === 'chaussons' && !image) { R('#e76f51', x - 5, y - 3, 5, 3); R('#e76f51', x + 2, y - 3, 5, 3); }
        else { R('#3a2620', x - 5, y - 2, 4, 2); R('#3a2620', x + 2, y - 2, 4, 2); }

        if (danse) {
            for (let k = 0; k < 6; k++) R(k & 1 ? tissu : '#fbe6e6', x - 5 - k, y - 16 + k, 11 + 2 * k, 1);
            R(garniture, x - 4, y - 25, 9, 9);
        } else if (personnage === 'comedienne') {
            for (let k = 0; k < 16; k++) { const evase = Math.trunc(k * 0.55); R(k % 5 === 4 ? garniture : tissu, x - 4 - evase, y - 19 + k, 9 + 2 * evase, 1); }
            R(tissu, x - 4, y - 27, 9, 8);
            R(garniture, x - 3, y - 27, 7, 2);
        } else if (personnage === 'arlequin') {
            const losanges = ['#e76f51', OR, '#2a9d8f', '#3d6bb3'];
            for (let dy = 0; dy < 18; dy += 3) for (let dx = 0; dx < 9; dx += 3) R(losanges[(dx / 3 + (dy / 3) * 2) % 4], x - 4 + dx, y - 27 + dy, 3, 3);
        } else {
            R(tissu, x - 6, y - 27, 13, 20);
            R('#fbf7ee', x - 6, y - 10, 13, 3);
            for (const dx of [-4, 1, 5]) R(NOIR, x + dx, y - 9, 1, 1);
            R(garniture, x - 1, y - 26, 2, 16);
        }

        const bras = pret ? Math.trunc(4 + saut / 2) : 0;
        R(PEAU, x - 9, y - 25 - bras, 3, 8);
        R(PEAU, x + 7, y - 25 - (personnage === 'comedienne' ? 3 : bras), 3, 8);
        R(PEAU, x - 4, y - 37, 9, 10);
        R(NOIR, x - 2, y - 33, 1, 2);
        R(NOIR, x + 2, y - 33, 1, 2);
        R(pret ? '#b2472d' : NOIR, x - 1, y - 30, 3, pret ? 1 : 2);
        R(cheveux, x - 5, y - 39, 11, 3);
        if (danse || personnage === 'comedienne') { R(cheveux, x - 6, y - 37, 2, 8); R(cheveux, x + 5, y - 37, 2, 8); }
        if (danse) R(cheveux, x - 1, y - 42, 4, 3);
        if (pret) porter(i, x, y);
        else ridiculiser(personnage, x, y);
    }

    function dessinerRideau(ouvert) {
        const { largeur: L, sol } = t;
        const l = Math.ceil((L / 2) * (1 - ouvert));
        if (l <= 0) return;
        for (let i = 0; i < l; i++) {
            const pli = VELOURS[Math.trunc(i / 2.5) % 6];
            R(pli, l - 1 - i, 0, 1, sol + 8);
            R(pli, L - l + i, 0, 1, sol + 8);
        }
        R(OR, 0, sol + 4, l, 3);
        R(OR, L - l, sol + 4, l, 3);
        R('#b8923a', l - 3, 0, 2, sol + 4);
        R('#b8923a', L - l + 1, 0, 2, sol + 4);
    }

    function dessinerMachiniste({ machiniste: m, temps }) {
        const { haut } = t;
        const court = Math.abs(m.but - m.x) > 1;
        const horloge = m.marche ?? temps;
        const pose = m.lache > 0 ? machiniste.lache : (court && Math.trunc(horloge * 9) & 1 ? machiniste.pas2 : machiniste.pas1);
        ctx.drawImage(m.sens < 0 ? pose.miroir : pose, Math.trunc(m.x - 4), haut - 12);
        if (m.lache > 0 && !m.aLache) { R('#fff6da', m.x - 1, haut - 22, 3, 5); R('#fff6da', m.x - 1, haut - 16, 3, 2); }
    }

    function dessinerObjets({ objets: tombent, temps }) {
        const { haut, sol } = t;
        for (const o of tombent) {
            // L'ombre au sol grandit : elle dit où l'objet arrive, en rouge pour un piège
            const large = Math.trunc(4 + Math.min(1, (o.y - haut) / (sol - haut)) * 8);
            const piege = o.piege !== null;
            R(piege ? 'rgba(120, 20, 30, 0.5)' : 'rgba(20, 10, 20, 0.4)', Math.trunc(o.x - large / 2), sol + 1, large, 2);
            const image = piege ? pieges[o.piege] : costumes[o.artiste];
            const balance = piege || reduit ? 0 : Math.trunc(Math.sin(temps * 7 + o.phase) * 2);
            ctx.drawImage(image, Math.trunc(o.x - image.width / 2 + balance), Math.trunc(o.y - image.height));
        }
    }

    function dessinerJoueur({ joueur, pris, temps }) {
        const x = Math.round(joueur.x);
        const { sol } = t;
        const y = sol + 3;
        const marche = joueur.enMarche > 0 ? joueur.marche : null;
        const pas = marche === null ? 0 : Math.trunc(marche * 9) & 1;
        R('rgba(20, 10, 20, 0.45)', x - 9, sol + 1, 18, 3);
        voyageur(ctx, x, y, joueur.sens, marche);
        R(PEAU, x - 8, y - 14, 2, 4);
        R(PEAU, x + 6, y - 14, 2, 4);
        const panier = y - 20 - pas;
        for (let k = 0; k < 8; k++) R(k % 2 ? '#b98a4c' : '#d3a864', x - 12 + Math.trunc(k * 0.5), panier + k, 24 - 2 * Math.trunc(k * 0.5), 1);
        for (let k = 0; k < 24; k += 4) R('#8f6636', x - 12 + k, panier + 1, 1, 6);
        R('#e8c888', x - 13, panier - 1, 26, 2);
        R('#8f6636', x - 13, panier + 1, 26, 1);
        const contenu = Math.min(5, pris.reduce((s, v) => s + v, 0));
        for (let k = 0; k < contenu; k++) R([OR, '#e76f51', '#f2e8cf', '#c24436', '#f0c2c8'][k], x - 10 + k * 4, panier - 3 - (k & 1), 4, 3);
        if (joueur.assomme > 0) {
            for (let k = 0; k < 3; k++) { const a = (reduit ? 0 : temps * 7) + k * 2.1; R('#ffd65a', x + Math.cos(a) * 11, panier - 9 + Math.sin(a) * 3, 2, 2); }
        }
    }

    /** Quatre rangs de dos ; au final, la salle bouge et applaudit. */
    function dessinerPublic({ final }) {
        const { largeur: L, hauteur: H, sol, portrait } = t;
        const reagit = final && final.temps > 2.7;
        const haut = sol + (portrait ? 30 : 19);
        for (let r = 0; r < 4; r++) {
            for (let i = -1; i < L / 15 + 1; i++) {
                const x = i * 15 + (r & 1) * 7;
                const y = haut + 9 + r * 11 - (reagit && !reduit ? Math.trunc(Math.abs(Math.sin(final.temps * 8 + i * 1.7 + r)) * 3) : 0);
                if (y > H + 8) continue;
                R(['#2c2340', '#251d38', '#1e182f', '#181327'][r], x, y, 9, 30);
                R(['#3a2f50', '#30273f', '#282036', '#201a2c'][r], x + 1, y - 5, 7, 7);
                const coiffe = (i * 7 + r * 3 + 70) % 5;
                if (coiffe === 0) { R('#1a1428', x, y - 9, 9, 3); R('#1a1428', x + 2, y - 13, 5, 5); }
                if (coiffe === 2) { R('#5a3a52', x + 2, y - 8, 5, 3); R('#8a4a52', x + 6, y - 10, 2, 3); }
                if (reagit && final.gagne && (i + r) & 1) {
                    const mains = y - 6 - (reduit ? 0 : (Math.trunc(final.temps * 9 + i) & 1) * 2);
                    R('#8a6a68', x - 1, mains, 3, 3);
                    R('#8a6a68', x + 7, mains, 3, 3);
                }
            }
        }
    }

    /** Ce que chaque artiste attend encore : son objet, un trait par objet rattrapé, une coche quand il est prêt. */
    function dessinerAttendus(partie, libre) {
        const { portrait, centre } = t;
        // Couché, la rangée tient entre le bloc d'état et les boutons : cases resserrées dans un petit panneau
        const large = portrait ? 42 : largeurDUneCase(n, libre);
        const serre = large < 40;
        const h = portrait ? 22 : 18;
        const x0 = portrait ? centre - (large * n) / 2 : Math.max(libre.debut, Math.min(centre - (large * n) / 2, libre.fin - large * n));
        const y = portrait ? 34 : 3;
        for (let i = 0; i < n; i++) {
            const x = Math.trunc(x0 + i * large);
            const pret = partie.pris[i] >= partie.voulus;
            R('rgba(14, 24, 48, 0.86)', x + 1, y, large - 3, h);
            R(pret ? '#5cc2b5' : '#5b6e94', x + 1, y + h, large - 3, 1);
            ctx.drawImage(costumes[i], x + (serre ? 1 : 3), y + ((h - costumes[i].height) >> 1));
            for (let j = 0; j < partie.voulus; j++) R(j < partie.pris[i] ? OR : '#2c3f66', x + large - (serre ? 6 : 11), y + (portrait ? 15 : 12) - j * 5, serre ? 3 : 5, 3);
            if (pret && !serre) { R('#5cc2b5', x + 22, y + 10, 2, 3); R('#5cc2b5', x + 24, y + 12, 2, 3); R('#5cc2b5', x + 26, y + 8, 2, 4); }
        }
    }

    function dessinerArtistes(partie) {
        const { centre, gauche, droite, sol } = t;
        const large = n > 1 ? Math.min(droite - gauche - 46, 190) : 0;
        for (let i = 0; i < n; i++) dessinerArtiste(partie, i, Math.trunc(centre - large / 2 + (n > 1 ? (i * large) / (n - 1) : 0)), sol + 2);
        if (reduit || partie.final.temps <= 2.6) return;
        for (const cote of [-1, 1]) {
            ctx.fillStyle = 'rgba(255, 241, 196, 0.08)';
            ctx.beginPath();
            ctx.moveTo(centre + (cote * (droite - gauche)) / 2, 0);
            ctx.lineTo(centre + cote * 20 - 34, sol + 4);
            ctx.lineTo(centre + cote * 20 + 34, sol + 4);
            ctx.fill();
        }
    }

    return {
        changerTerrain(terrain) {
            t = terrain;
            fond = peindreFond(t, fournies.decor);
            avant = peindreAvant(t);
        },
        /** `libre` : { debut, fin }, la place entre le bloc « Acte I · 42 s » et les boutons (pixels du jeu). */
        dessiner(partie, libre) {
            const { final } = partie;
            ctx.drawImage(fond, partie.secousse > 0 && !reduit ? Math.trunc(Math.random() * 4 - 2) : 0, 0);
            if (!final || final.temps < 1) {
                dessinerMachiniste(partie);
                dessinerObjets(partie);
                dessinerJoueur(partie);
            } else dessinerArtistes(partie);
            if (final) dessinerRideau(final.rideau);
            ctx.drawImage(avant, 0, 0);
            dessinerPublic(partie);
            if (!final) dessinerAttendus(partie, libre);
            eclats.dessiner(ctx);
        },
        acte: (partie) => ROMAINS[partie.acte()],
    };
}
