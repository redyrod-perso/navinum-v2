/*
 * Décor peint une fois par partie : les quatre murs de la tour, étage par étage, et la ville tout autour. Les couleurs sont celles du décor : sur
 * un canvas, elles ne suivent pas le thème.
 */
import { creerSuite, creerToile, disque, rectangle } from '../commun/dessin.js';
import { COTE, MUR, PARCOURS, RANGEE } from './parcours.js';

/** Au-dessus du dernier palier : le mur du clocher et sa balustrade. */
export const CLOCHER = 34;
export const VILLE = { largeur: 720, hauteur: 150 };

const PIERRE = ['#d8c49a', '#c9b48a', '#bfa97e', '#cdb98f'];
const JOINT = '#a08a66';
const OMBRE = '#8a7354';
const CLAIR = '#e6d5ae';
const BOIS = { clair: '#8a6242', moyen: '#6b482f', fonce: '#4a2f20' };

/** Ouverture en arc pointu, avec son cadre de pierre ; `fond(ligne)` rend la couleur du dedans. */
function ogive(R, { cx, bas, largeur, hauteur }, fond) {
    for (let y = 0; y < hauteur; y++) {
        const arc = largeur * 1.25;
        const demi = Math.round((largeur / 2) * (y < arc ? Math.sin(Math.acos(1 - y / arc)) : 1));
        const haut = bas - hauteur + y;
        R(OMBRE, cx - demi - 2, haut, 2 * demi + 4, 1);
        R(CLAIR, cx - demi - 1, haut, 1, 1);
        R(fond(y), cx - demi, haut, 2 * demi, 1);
    }
}

/** Fenêtres de chaque décor : hauteurs depuis le bas de l'étage, taille, dessin (`y` : bas de la fenêtre dans l'image du mur). */
const FENETRES = {
    chantier: {
        hauteurs: [40, 118, 196], largeur: 24, hauteur: 50,
        peindre(R, ctx, f) {
            ogive(R, f, (y) => (y < f.hauteur * 0.35 ? '#3b3554' : '#2b2a48'));
            R(JOINT, f.cx - 1, f.bas - 36, 2, 36);
            disque(ctx, f.cx, f.bas - 38, 5, JOINT);
            disque(ctx, f.cx, f.bas - 38, 3, '#e9a35a');
        },
    },
    fabrique: {
        hauteurs: [30, 112, 170], largeur: 20, hauteur: 38,
        peindre(R, ctx, f) { // la fonte du plomb derrière une grille, et la suie au-dessus
            ogive(R, f, (y) => (y > f.hauteur * 0.55 ? '#ffb347' : y > f.hauteur * 0.3 ? '#e76f51' : '#7a2f2a'));
            for (let y = 6; y < 34; y += 7) R('#3a2a28', f.cx - 9, f.bas - y, 18, 1);
            for (const x of [-4, 4]) R('#3a2a28', f.cx + x, f.bas - 34, 1, 34);
            for (let i = 0; i < 16; i++) R(`rgba(40, 28, 30, ${(0.36 - i * 0.02).toFixed(2)})`, f.cx - 10 + i / 3, f.bas - 42 - i, 20 - i * 0.66, 1);
        },
    },
};

function peindreEchafaudage(R, bas, hauteur) {
    for (const x of [14, 2 * MUR - 18]) {
        R(BOIS.moyen, x, bas - hauteur + 10, 2, hauteur - 28);
        R(BOIS.fonce, x + 2, bas - hauteur + 10, 1, hauteur - 28);
        for (let y = 20; y < hauteur - 10; y += RANGEE) R(BOIS.clair, x - 3, bas - y, 9, 1);
    }
}

function peindrePorte(R, cx, bas) {
    ogive(R, { cx, bas, largeur: 20, hauteur: 25 }, () => '#1a1220');
    R('#7a5236', cx - 8, bas - 18, 6, 18);
    R('#54362a', cx - 8, bas - 18, 1, 18);
    R('#54362a', cx - 3, bas - 18, 1, 18);
    R('#e9c46a', cx - 4, bas - 9, 1, 2);
}

/** Un mur de la tour, sur toute sa hauteur. */
export function peindreMur(numero, tour, etages) {
    const largeur = 2 * MUR;
    const hauteur = tour.hauteur + CLOCHER;
    const toile = creerToile(largeur, hauteur);
    const ctx = toile.getContext('2d');
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    const alea = creerSuite(31 + numero * 77);
    const ligne = (alt) => hauteur - alt;
    for (let y = 0, j = 0; y < hauteur; y += 7, j++) {
        R(JOINT, 0, y, largeur, 7);
        for (let x = (j % 2) * -7; x < largeur; x += 14) {
            R(PIERRE[Math.trunc(alea() * 4)], x, y, 13, 6);
            if (alea() < 0.13) R('#b19a72', x + 2 + alea() * 8, y + 2 + alea() * 2, 2, 1);
        }
    }
    for (let y = 0; y < 60; y += 2) R(`rgba(84, 70, 61, ${(0.34 * (1 - y / 60)).toFixed(2)})`, 0, ligne(y) - 2, largeur, 2); // le bas, plus vieux
    for (const x of [0, largeur - 9]) { // contreforts d'angle
        R('rgba(84, 60, 40, 0.22)', x, 0, 9, hauteur);
        R('rgba(251, 240, 205, 0.35)', x || 8, 0, 1, hauteur);
        for (let y = 0; y < tour.hauteur; y += 52) { R(CLAIR, x - 1, y, 11, 3); R(OMBRE, x - 1, y + 3, 11, 1); }
    }
    const portes = tour.portes.filter((p) => Math.floor(p.porte / COTE) === numero);
    etages.forEach(({ decor }, i) => {
        const { hauteurs, peindre, ...mesures } = FENETRES[decor];
        for (const h of hauteurs) {
            const bas = tour.bases[i] + h;
            if (portes.some((p) => bas < p.alt + 25 && bas + mesures.hauteur > p.alt)) continue;
            peindre(R, ctx, { cx: MUR, bas: ligne(bas), ...mesures });
        }
        if (decor === 'chantier') peindreEchafaudage(R, ligne(tour.bases[i]), PARCOURS[decor].rangees * RANGEE);
    });
    for (const p of portes) peindrePorte(R, Math.trunc(MUR + p.porte - (numero + 0.5) * COTE), ligne(p.alt));
    R(CLAIR, 0, 0, largeur, 3);
    R(OMBRE, 0, 3, largeur, 1);
    for (let x = 4; x < largeur; x += 8) { R('#5a4a44', x, 9, 4, 18); R('#5a4a44', x + 1, 7, 2, 2); }
    return toile;
}

/** Les toits de la ville et les flèches des églises, en une bande qui fait le tour. */
export function peindreVille() {
    const { largeur, hauteur } = VILLE;
    const toile = creerToile(largeur, hauteur);
    const ctx = toile.getContext('2d');
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    const alea = creerSuite(5);
    const entier = (min, max) => Math.trunc(min + alea() * (max - min));
    function toits(pied, [mur, toit, fenetre], min, max) {
        for (let x = 0; x < largeur;) {
            const l = entier(14, 34);
            const y = hauteur - pied - entier(min, max);
            R(mur, x, y, l, hauteur);
            for (let i = 0; i < 6; i++) R(toit, x - 1 + i, y - i, l + 2 - 2 * i, 1);
            if (alea() < 0.6) { R(toit, x + 3, y - 10, 3, 9); R(mur, x + 3, y - 11, 3, 1); }
            for (let fy = y + 5; fy < hauteur; fy += 8) for (let fx = x + 3; fx < x + l - 3; fx += 5) R(alea() < 0.3 ? fenetre : 'rgba(20, 20, 45, 0.35)', fx, fy, 2, 3);
            x += l;
        }
    }
    const [mur, ombre] = ['#6a4a6c', '#523a5e'];
    function fleche(x, haut) {
        const sol = hauteur - 38;
        for (let y = 0; y < haut; y++) {
            const l = Math.max(1, Math.trunc((y / haut) * 9));
            R(mur, x - l / 2, sol - haut - 24 + y, l, 1);
            R(ombre, x, sol - haut - 24 + y, l / 2, 1);
        }
        R(mur, x - 6, sol - 24, 12, 62);
        R(ombre, x, sol - 24, 6, 62);
        R('#e9a35a', x - 2, sol - 16, 3, 9);
    }
    toits(38, ['#7d5a78', '#5c4568', '#e9a35a'], 14, 34);
    fleche(150, 52);
    fleche(172, 52);
    R(mur, 176, hauteur - 58, 64, 58);
    for (let i = 0; i < 9; i++) R(ombre, 176 + i, hauteur - 66 + i, 64 - i, 1);
    fleche(520, 74);
    toits(0, ['#4a3a5e', '#33304f', '#ffc766'], 20, 44);
    return toile;
}
