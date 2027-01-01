/*
 * Affichage de « Rayon de soleil » : la chapelle, ses vitraux sombres ou allumés, la couleur sur le sol, le miroir et le rayon. Lit l'état
 * des règles, ne le change jamais. Les couleurs sont celles du décor peint : sur un canvas, elles ne suivent pas le thème.
 */
import { creerDegrade, creerToile, disque, rectangle, reduireImage } from '../commun/dessin.js';
import { creerImages } from './images.js';
import { FENETRE, PIERRE, VITRE, dansFenetre } from './regles.js';

const OR = '#ffd65a';
const DORURE = '#b8923a';
const PLOMB = '#141226';
/** Couleurs du médaillon et du fond de chaque fenêtre. */
const VERRES = [['#2447b8', '#c22f35'], ['#c22f35', '#2447b8'], ['#1f6fb5', '#a62a52'], ['#2a3fa0', '#c9572c']];
/** Lumière qui descend de chaque fenêtre. */
const FAISCEAUX = [[60, 80, 170], [150, 50, 50], [50, 100, 150], [130, 80, 50]];
const PILIER = ['#33375c', '#3f4470', '#4d5384', '#596096', '#4d5384', '#444a78', '#393e66', '#2c3054'];

const nuancer = (hexa, force) => `#${[1, 3, 5].map((i) => Math.min(255, Math.trunc(parseInt(hexa.slice(i, i + 2), 16) * force)).toString(16).padStart(2, '0')).join('')}`;
const debutDe = (fenetre) => fenetre * (FENETRE + PIERRE);

/** Motif d'une fenêtre : médaillons à figure sur une mosaïque, bordure en damier, plombs. */
function peindreVerriere(ctx, rang, hauteur, figures) {
    const [medaillon, fond] = VERRES[rang % VERRES.length];
    const clairs = { medaillon: nuancer(medaillon, 1.14), fond: nuancer(fond, 0.86) };
    const x0 = debutDe(rang);
    const decalage = (rang % 2) * 21;
    for (let y = 0; y < hauteur; y++) {
        for (let x = 0; x < FENETRE; x++) {
            const d = Math.hypot(x - FENETRE / 2 + 0.5, ((y + decalage) % 42) - 21);
            const bord = x < 3 || x >= FENETRE - 3;
            let couleur;
            if (x === 3 || x === FENETRE - 4 || (d >= 16.5 && d < 17.3) || (d >= 21 && d < 21.7)) couleur = PLOMB;
            else if (bord) couleur = (y >> 2) & 1 ? OR : (y >> 2) % 4 ? '#2447b8' : '#d8453a';
            else if (d < 17) couleur = ((x >> 2) + (y >> 2)) & 1 ? medaillon : clairs.medaillon;
            else if (d < 19.5) couleur = OR;
            else if (d < 21) couleur = '#f4ead0';
            else if ((x + y) % 6 === 0 || (x - y + 600) % 6 === 0) couleur = OR;
            else couleur = ((x >> 1) + (y >> 1)) & 1 ? fond : clairs.fond;
            rectangle(ctx, couleur, x0 + x, y, 1, 1);
        }
    }
    for (let y = 21 - decalage, n = 0; y < hauteur + 21; y += 42, n++) {
        if (y > 14) ctx.drawImage(figures[(n * 2 + rang * 3) % figures.length], x0 + FENETRE / 2 - 11, y - 12, 22, 24);
    }
}

/** Forme de toutes les fenêtres, pleine : sert à découper le motif ou l'image. */
function decouper({ largeurVitrail, hauteurVitrail, fenetres }, forme) {
    const toile = creerToile(largeurVitrail, hauteurVitrail);
    const ctx = toile.getContext('2d');
    for (let i = 0; i < fenetres; i++) {
        for (let y = 0; y < hauteurVitrail; y++) {
            let debut = 0;
            while (debut < FENETRE / 2 && !dansFenetre(forme, debut + 0.5, y + 0.5)) debut++;
            rectangle(ctx, PLOMB, debutDe(i) + debut, y, FENETRE - 2 * debut, 1);
        }
    }
    return toile;
}

function peindreVitraux(t, forme, image, figures) {
    const toile = creerToile(t.largeurVitrail, t.hauteurVitrail);
    const ctx = toile.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (image) ctx.drawImage(reduireImage(image, toile.width, toile.height), 0, 0);
    else for (let i = 0; i < t.fenetres; i++) peindreVerriere(ctx, i, t.hauteurVitrail, figures);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(decouper(t, forme), 0, 0);
    return toile;
}

/** Les mêmes vitraux, la nuit : on devine le dessin. */
function assombrir(vitraux) {
    const toile = creerToile(vitraux.width, vitraux.height);
    const ctx = toile.getContext('2d');
    ctx.drawImage(vitraux, 0, 0);
    const image = ctx.getImageData(0, 0, toile.width, toile.height);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) {
        const v = (d[i] * 0.3 + d[i + 1] * 0.5 + d[i + 2] * 0.2) / 255;
        d.set([20 + v * 34, 24 + v * 38, 48 + v * 50], i);
    }
    ctx.putImageData(image, 0, 0);
    return toile;
}

function peindreColonne(R, x, haut, bas, couleur) {
    R(couleur, x, haut + 4, 5, bas - haut - 4);
    for (let y = haut + 8; y < bas - 6; y += 10) R(DORURE, x + (Math.trunc(y / 10) & 1), y, 3, 2);
    R(DORURE, x - 2, haut, 9, 5);
    R(DORURE, x - 2, bas - 4, 9, 4);
    R('rgba(255, 255, 255, 0.12)', x, haut + 4, 1, bas - haut - 8);
}

/** Murs, voûte étoilée, arcades d'or, colonnes et dallage. */
function peindreChapelle(t, forme) {
    const { largeur: L, hauteur: H, x: X, y: Y, sol, bord, fenetres, hauteurVitrail } = t;
    const toile = creerToile(L, H);
    const ctx = toile.getContext('2d');
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    ctx.drawImage(creerDegrade(L, Y + 20, ['#121a44', '#1b2a62']), 0, 0);
    for (let y = 6, j = 0; y < Y + 16; y += 9, j++) {
        for (let x = (j & 1) * 7 + 3; x < L; x += 14) { R('#8a7330', x, y, 1, 3); R('#8a7330', x - 1, y + 1, 3, 1); }
    }
    R('#262a49', 0, Y - 2, L, sol - Y + 2);
    for (let y = Y - 2, j = 0; y < sol; y += 12, j++) {
        R('#1c2040', 0, y, L, 1);
        for (let x = (j & 1) * 10; x < L; x += 20) R('#1c2040', x, y, 1, Math.min(12, sol - y));
    }
    for (let i = 0; i < fenetres; i++) {
        const x0 = X + debutDe(i);
        for (let y = -5; y < hauteurVitrail + 3; y++) {
            let debut = -4;
            while (debut < FENETRE / 2 && !dansFenetre(forme, ((debut + 4) / (FENETRE + 8)) * FENETRE + 0.3, ((y + 5) / (hauteurVitrail + 8)) * hauteurVitrail + 0.3)) debut++;
            R('#8f7336', x0 + debut, Y + y, FENETRE - 2 * debut, 1);
            R('#c9a24e', x0 + debut, Y + y, 1, 1);
        }
    }
    const bas = Y + hauteurVitrail + 4;
    R('#8f7336', 0, bas, L, 3);
    R('#4d4030', 0, bas + 3, L, 2);
    if (sol - bas > 40) { // téléphone debout : une rangée d'arcades sous les fenêtres
        for (let x = (X % 24) - 24, j = 0; x < L; x += 24, j++) {
            R('#1a1d3a', x + 4, bas + 16, 16, sol - bas - 16);
            for (let i = 0; i < 8; i++) R('#1a1d3a', x + 4 + i, bas + 16 - i, 16 - 2 * i, 1);
            R(j & 1 ? '#7a2f3c' : '#2f4f8a', x, bas + 12, 3, sol - bas - 12);
            R(DORURE, x - 1, bas + 10, 5, 3);
            R(DORURE, x - 1, sol - 3, 5, 3);
        }
    }
    for (let i = 0; i <= fenetres; i++) peindreColonne(R, X + debutDe(i) - 6, Y + 26, sol, i & 1 ? '#7a2f3c' : '#2f4f8a');
    if (bord > 1) { // large écran : un pilier de chaque côté, l'ombre au-delà
        for (const x of [bord - 16, L - bord]) {
            for (let i = 0; i < 16; i++) R(PILIER[i >> 1], x + i, Y + 4, 1, sol - Y - 4);
            R(DORURE, x - 3, Y, 22, 5);
            R(DORURE, x - 2, sol - 6, 20, 6);
            for (let y = Y + 22; y < sol - 14; y += 16) for (let i = 0; i < 16; i++) R(DORURE, x + i, y + (i >> 1), 1, 2);
        }
        R('rgba(8, 9, 24, 0.45)', 0, Y - 2, bord - 16, sol - Y + 2);
        R('rgba(8, 9, 24, 0.45)', L - bord + 16, Y - 2, bord - 16, sol - Y + 2);
    }
    for (let y = sol, j = 0; y < H; y += 3 + j, j++) {
        const dalle = 14 + j * 5;
        R(j & 1 ? '#2c2f4d' : '#343858', 0, y, L, 3 + j);
        for (let x = ((L / 2) % (2 * dalle)) - 2 * dalle + (j & 1) * dalle; x < L; x += 2 * dalle) R(j & 1 ? '#3a3f62' : '#252844', x, y, dalle, 3 + j);
    }
    R('#4a4d70', 0, sol, L, 1);
    return toile;
}

/** @param {{ ctx: CanvasRenderingContext2D, reglages: object, image: HTMLImageElement|null, voyageur: Function, eclats: object, reduit: boolean }} o */
export function creerDessin({ ctx, reglages, image, voyageur, eclats, reduit }) {
    const { figures, compagnon } = creerImages();
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    let t;
    let fond;
    let clair;
    let sombre;
    /** Vitres allumées, recopiées du vitrail clair : montrées à leur place, sur le mur et sur le sol. */
    let lueur;
    let dessinees;

    /** Une vitre de plus dans la lueur, avec le petit bout d'arc au-dessus et la jointure à côté. */
    function eclairer(vitre) {
        const premiere = vitre.colonne === 0 ? 1 : 0;
        const enHaut = vitre.rang === 0 || !dansFenetre(reglages.forme, (vitre.colonne + 0.5) * VITRE.largeur, (vitre.rang - 0.4) * VITRE.hauteur);
        const y = enHaut ? 0 : vitre.y;
        const [x, l, h] = [Math.max(0, vitre.x - premiere), VITRE.largeur + 1, vitre.y + VITRE.hauteur - y];
        lueur.getContext('2d').drawImage(clair, x, y, l, h, x, y, l, h);
    }

    function dessinerLumiere({ vitres, secousse, temps }) {
        const { x: X, y: Y, sol, hauteur: H, fenetres, largeurVitrail, hauteurVitrail } = t;
        ctx.drawImage(sombre, X, Y);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < fenetres; i++) {
            const siennes = vitres.filter((v) => v.fenetre === i);
            const part = siennes.filter((v) => v.allumee).length / siennes.length;
            if (part <= 0.15) continue;
            const x = X + debutDe(i);
            ctx.fillStyle = `rgba(${FAISCEAUX[i % FAISCEAUX.length]}, ${(0.05 + part * 0.1).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(x, Y + 40);
            ctx.lineTo(x + FENETRE, Y + 40);
            ctx.lineTo(x + FENETRE + 24, H);
            ctx.lineTo(x + 16, H);
            ctx.fill();
        }
        ctx.globalAlpha = 0.5;
        ctx.drawImage(lueur, X + 14, sol + 1, largeurVitrail + 10, H - sol);
        ctx.globalAlpha = 0.16;
        ctx.drawImage(lueur, X + 8, Y + hauteurVitrail + 6, largeurVitrail, sol - Y - hauteurVitrail - 6);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(lueur, X + (secousse > 0 && !reduit ? Math.round(Math.sin(temps * 70) * 1.5) : 0), Y);
    }

    function dessinerVitres({ vitres }) {
        for (const v of vitres) {
            const x = t.x + v.x;
            const y = t.y + v.y;
            if (v.eclat > 0 && !reduit) R(`rgba(255, 250, 225, ${(v.eclat * 0.75).toFixed(2)})`, x, y, VITRE.largeur, VITRE.hauteur);
            else if (!v.allumee) {
                R('rgba(10, 12, 30, 0.55)', x, y + VITRE.hauteur - 1, VITRE.largeur, 1);
                R('rgba(10, 12, 30, 0.55)', x + VITRE.largeur - 1, y, 1, VITRE.hauteur);
            }
        }
    }

    function dessinerPoussiere(part, temps) {
        if (reduit) return;
        for (let i = 0; i < 14 * part; i++) R('rgba(255, 241, 196, 0.6)', (i * 53 + temps * 5) % t.largeur, t.y + ((i * 37 + temps * 7) % (t.hauteur - t.y)), 1, 1);
    }

    function dessinerPersonnages(partie) {
        const { miroir, final, temps } = partie;
        const { sol, miroir: y, largeur: L, bord, x: X } = t;
        const saute = final?.gagne && !reduit ? Math.trunc(Math.abs(Math.sin(temps * 8) * 5)) : 0;
        ctx.drawImage(compagnon, Math.trunc(bord > 1 ? L - bord + 24 : L - X * 0.5 - 16), sol - 11 - saute);
        const large = partie.largeurMiroir();
        const x = Math.round(miroir.x - large / 2);
        const pieds = sol + 6;
        R('rgba(8, 8, 24, 0.45)', miroir.x - 7, sol + 4, 14, 2);
        voyageur(ctx, miroir.x, pieds, miroir.sens, miroir.enMarche > 0 ? miroir.marche : null);
        // Les bras levés, qui portent le miroir au-dessus du chapeau
        for (const dx of [-6, 4]) { R('#2a9d8f', miroir.x + dx, y + 8, 2, 7); R('#e3ab82', miroir.x + dx, y + 4, 2, 4); }
        R('#5c4312', x - 1, y - 1, large + 2, 5);
        R('#c9942e', x, y - 1, large, 4);
        R('#cfe6f2', x + 2, y - 1, large - 4, 2);
        R('#ffffff', x + 4 + (reduit ? 0 : Math.trunc(temps * 30) % (large - 10)), y - 1, 4, 2);
        for (const bout of [x - 2, x + large - 1]) R(OR, bout, y - 2, 3, 6);
    }

    function dessinerPrismes({ prismes, temps }) {
        for (const p of prismes) {
            const [x, y] = [Math.round(p.x), Math.round(p.y)];
            for (let k = 0; k < 11; k++) R('#dff2ff', x - Math.trunc(k * 0.55), y - 6 + k, 2 * Math.trunc(k * 0.55) + 1, 1);
            ['#ff7a6a', OR, '#6ad08a'].forEach((couleur, k) => R(couleur, x - 3 + k * 2, y + 1, 2, 3));
            R('#5a8aff', x + 3, y + 2, 1, 2);
            R('#ffffff', x - 7 + (reduit ? 0 : Math.sin(temps * 6) * 2), y - 6, 1, 1);
        }
    }

    function dessinerRayons({ rayons, miroir, final, temps }) {
        if (!rayons.length && !final) { // le prochain attend, posé sur le miroir
            const [x, y] = [Math.trunc(miroir.x), t.miroir - 8];
            const o = reduit ? 0 : Math.sin(temps * 9);
            disque(ctx, x, y, 3, OR);
            disque(ctx, x, y, 2, '#ffffff');
            R('#fff1c4', x - 8 - o, y, 3, 1);
            R('#fff1c4', x + 6 + o, y, 3, 1);
            R('#fff1c4', x, y - 7 - o, 1, 3);
        }
        for (const { x, y, trace } of rayons) {
            trace.forEach(([tx, ty], i) => {
                const cote = i < 4 ? 3 : 2;
                R(`rgba(255, ${230 - i * 10}, ${150 - i * 12}, ${(0.5 - i * 0.05).toFixed(2)})`, tx - cote / 2, ty - cote / 2, cote, cote);
            });
            ctx.globalCompositeOperation = 'lighter';
            disque(ctx, Math.trunc(x), Math.trunc(y), 7, 'rgba(120, 90, 30, 0.35)');
            ctx.globalCompositeOperation = 'source-over';
            disque(ctx, Math.trunc(x), Math.trunc(y), 3, OR);
            disque(ctx, Math.trunc(x), Math.trunc(y), 2, '#ffffff');
        }
    }

    return {
        changerTerrain(terrain) {
            t = terrain;
            fond = peindreChapelle(t, reglages.forme);
            clair = peindreVitraux(t, reglages.forme, image, figures);
            sombre = assombrir(clair);
            lueur = creerToile(clair.width, clair.height);
            dessinees = new Set();
        },
        dessiner(partie) {
            for (const v of partie.vitres) if (v.allumee && !dessinees.has(v)) { dessinees.add(v); eclairer(v); }
            ctx.drawImage(fond, 0, 0);
            dessinerLumiere(partie);
            dessinerVitres(partie);
            dessinerPoussiere(partie.part(), partie.temps);
            dessinerPersonnages(partie);
            dessinerPrismes(partie);
            dessinerRayons(partie);
            eclats.dessiner(ctx);
            // Un nuage passe devant le soleil
            if (partie.final && !partie.final.gagne) R(`rgba(8, 10, 28, ${Math.min(0.6, partie.final.temps * 0.5).toFixed(2)})`, 0, 0, t.largeur, t.hauteur);
        },
    };
}
