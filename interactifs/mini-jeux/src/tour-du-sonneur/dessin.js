/*
 * Affichage de « La tour du sonneur » : le ciel qui tombe, la ville, la rue, puis la tour vue d'un peu au-dessus. Lit l'état des règles et la
 * caméra, ne les change jamais.
 */
import { creerDegrade, disque, rectangle } from '../commun/dessin.js';
import { CLOCHER, VILLE, peindreMur, peindreVille } from './decor.js';
import { creerImages } from './images.js';
import { COTE, MARCHE, MUR, SAILLIE, ecart, modulo } from './parcours.js';
import { PASSAGE } from './regles.js';

/** Vue plongeante : ce qui avance d'un pixel vers nous descend de `PENTE`. */
const PENTE = 0.2;
const FOND = MUR + SAILLIE;
/** Dessus, devant et côté des planches. */
const MATIERES = {
    bois: ['#b98a5c', '#8a6242', '#54362a'], pierre: ['#efe0b8', '#a8946e', '#7a6650'], cede: ['#d3a06a', '#7a4a34', '#4a2f20'],
    sol: ['#a89a86', '#6b5f5c', '#4a4248'], palier: ['#f2e4bc', '#b7a27a', '#7a6650'], haut: ['#f2e4bc', '#b7a27a', '#7a6650'],
};
/** Du plein jour à la nuit, de haut en bas du ciel. */
const CIELS = [
    ['#4f7fae', '#8fb0c0', '#ecd9a8', '#f3b069'], ['#3d5f95', '#8c8bab', '#eab07c', '#ee8a5a'], ['#2f4378', '#73608f', '#cf7a72', '#ec8a55'],
    ['#1f2f5e', '#4f4377', '#a3566f', '#d9694f'], ['#152347', '#30335f', '#5c4168', '#94506a'], ['#0e1830', '#182a4f', '#2c3560', '#4a3a5e'],
];
/** Ce qui goutte : traînée, corps, tête, reflet. */
const GOUTTES = { chantier: ['#7a6650', '#b7a27a', '#d8c49a', '#fbf7ee'], fabrique: ['#7a2f2a', '#e76f51', '#ffb347', '#fff1c4'] };

/** Reste toujours positif. */
const reste = (n, m) => ((n % m) + m) % m;

/** Forme pleine à bords droits, ligne par ligne (pas de bord flou). */
function polygone(ctx, points, couleur) {
    const ys = points.map((p) => p[1]);
    const [min, max] = [Math.min(...ys), Math.max(...ys)];
    const haut = Math.round(min);
    ctx.fillStyle = couleur;
    for (let y = haut; y < Math.max(Math.round(max), haut + 1); y++) {
        const coupe = Math.min(Math.max(y + 0.5, min + 0.01), max - 0.01);
        let gauche = Infinity;
        let droite = -Infinity;
        points.forEach(([x0, y0], i) => {
            const [x1, y1] = points[(i + 1) % points.length];
            if ((y0 > coupe && y1 > coupe) || (y0 < coupe && y1 < coupe)) return;
            const x = y0 === y1 ? x0 : x0 + ((x1 - x0) * (coupe - y0)) / (y1 - y0);
            gauche = Math.min(gauche, x);
            droite = Math.max(droite, x);
        });
        if (droite > gauche) ctx.fillRect(Math.round(gauche), y, Math.max(1, Math.round(droite) - Math.round(gauche)), 1);
    }
}

/** @param {{ ctx: CanvasRenderingContext2D, partie: object, camera: object, reglages: object, voyageur: Function, eclats: object, reduit: boolean }} o */
export function creerDessin({ ctx, partie, camera, reglages, voyageur, eclats, reduit }) {
    const { tour, joueur } = partie;
    const images = creerImages();
    const murs = [0, 1, 2, 3].map((n) => peindreMur(n, tour, reglages.etages));
    const ville = peindreVille();
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    let L = 0;
    let H = 0;
    /** Milieu de la tour, et hauteur à l'écran des pieds du joueur. */
    let cx = 0;
    let pied = 0;
    let ciel = null;
    let phaseDuCiel = -1;

    const angle = (face) => ((face * 90 - camera.theta) * Math.PI) / 180;
    /** Point de la tour → écran, avec `z` : devant (positif) ou derrière. `rayon` : distance à l'axe. */
    function ecran(u, alt, rayon = MARCHE) {
        const face = Math.floor(modulo(u) / COTE);
        const t = modulo(u) - (face + 0.5) * COTE;
        const [c, s] = [Math.cos(angle(face)), Math.sin(angle(face))];
        const z = rayon * c - t * s;
        return [cx + t * c + rayon * s, pied - alt + camera.alt + z * PENTE, z];
    }
    const derriere = (u) => ecran(u, 0)[2] < 0;
    const phase = () => Math.min(CIELS.length - 1, Math.floor((1 - partie.reste / partie.total) * CIELS.length));

    function dessinerCiel(p) {
        if (p !== phaseDuCiel) { phaseDuCiel = p; ciel = creerDegrade(L, H, CIELS[p]); }
        ctx.drawImage(ciel, 0, 0);
        const debout = H > L;
        const passe = 1 - partie.reste / partie.total;
        const [x, y] = [Math.trunc(L * (debout ? 0.84 : 0.8)), Math.trunc(H * (0.2 + passe * 0.42))];
        if (p < 5) { disque(ctx, x, y, 11, '#f7d98a'); disque(ctx, x, y, 8, '#fff1c4'); }
        if (p >= 4) for (let i = 0; i < 24; i++) R('#f2e8cf', (i * 73) % L, (i * 41) % Math.trunc(H * 0.5), 1, 1);
        if (p >= 5) {
            const [lx, ly] = [Math.trunc(L * 0.16), Math.trunc(H * 0.24)];
            disque(ctx, lx, ly, 7, '#f2e8cf');
            disque(ctx, lx + 3, ly - 2, 6, CIELS[p][1]);
        }
        const nuage = p < 3 ? 'rgba(251, 240, 215, 0.55)' : 'rgba(190, 150, 180, 0.25)';
        for (let i = 0; i < 5; i++) {
            const nx = Math.trunc(reste(i * 97 + (reduit ? 0 : partie.temps * (3 + i)) - camera.theta * 1.2, L + 80) - 40);
            const ny = Math.trunc(H * (0.14 + 0.09 * i));
            R(nuage, nx, ny, 34, 3);
            R(nuage, nx + 6, ny - 3, 18, 3);
            R(nuage, nx - 5, ny + 3, 30, 2);
        }
    }

    function dessinerVille(p) {
        const y = Math.round(pied + CLOCHER - 4 + camera.alt * 0.28 - VILLE.hauteur);
        for (let x = -Math.round(reste((camera.theta / 360) * VILLE.largeur, VILLE.largeur)); x < L; x += VILLE.largeur) ctx.drawImage(ville, x, y);
        if (y + VILLE.hauteur < H) R('#2c2a48', 0, y + VILLE.hauteur, L, H);
        if (p >= 3) R(`rgba(14, 24, 48, ${((p - 2) * 0.13).toFixed(2)})`, 0, y, L, H);
    }

    function dessinerRue(p) {
        const y = Math.round(pied + camera.alt + MARCHE * PENTE);
        if (y >= H + 60) return;
        R('#6b5f6c', 0, y - 8, L, H);
        for (let ligne = y - 8, i = 0; ligne < H; ligne += 5 + i, i++) {
            for (let x = (i % 2) * 9 - 9 - reste(Math.trunc(camera.theta * 1.2), 18); x < L; x += 18) R('#574d5e', x, ligne, 16, 1);
        }
        const place = (x) => Math.round(reste(x - camera.theta * 1.2, L + 60) - 30);
        const allumes = p >= 2;
        for (const x of [30, L - 10].map(place)) { // réverbères
            const bas = y + 16;
            R('#2a2440', x, bas - 40, 2, 40);
            R('#2a2440', x - 3, bas - 50, 8, 2);
            R(allumes ? '#ffd98a' : '#cfd6dc', x - 2, bas - 48, 6, 8);
            R('#2a2440', x - 2, bas, 6, 2);
            if (allumes) { R('rgba(255, 217, 138, 0.16)', x - 12, bas - 56, 26, 24); R('rgba(255, 217, 138, 0.16)', x - 8, bas - 60, 18, 32); }
        }
        [62, 74, L - 44].map(place).forEach((x, i) => { // passants, dont un en haut-de-forme
            const bas = y + 20 + i * 3;
            const salue = !reduit && Math.sin(partie.temps * 5 + i) > 0.6 ? 4 : 0;
            const [chapeau, bord, haut] = i === 1 ? ['#1a1626', 24, 6] : ['#d9c49a', 20, 3];
            R(['#8a3f52', '#3f5a7a', '#5a6a44'][i], x - 4, bas - 11, 8, 11);
            R('#e3ab82', x - 2, bas - 16, 5, 5);
            R(chapeau, x - 4, bas - 18, 9, 2);
            R(chapeau, x - 2, bas - bord, 5, haut);
            R('#e3ab82', x + (i & 1 ? -6 : 4), bas - 12 - salue, 2, 3);
        });
        const x = place(L * 0.5 + 66); // un tonneau
        const bas = y + 14;
        R('#7a5236', x - 6, bas - 14, 13, 14);
        R('#54362a', x + 3, bas - 14, 4, 14);
        for (const cercle of [11, 4]) R('#33304f', x - 7, bas - cercle, 15, 1);
    }

    /** Bouts d'une planche sur une face, comptés depuis le milieu du mur ; elle se prolonge jusqu'au coin quand elle le passe. */
    function morceaux(p, face) {
        const coin = MARCHE + SAILLIE / 2;
        if (p.plein) return [[-coin, coin]];
        const [u0, u1] = partie.bords(p);
        const milieu = ecart((u0 + u1) / 2, (face + 0.5) * COTE);
        const [a, b] = [milieu - (u1 - u0) / 2, milieu + (u1 - u0) / 2];
        if (Math.min(b, MARCHE) - Math.max(a, -MARCHE) <= 1) return [];
        const debut = a >= -MARCHE ? a : a < -coin ? -coin : -MARCHE;
        const fin = b <= MARCHE ? b : b > coin ? coin : MARCHE;
        return [[debut, fin]];
    }

    function dessinerPlanche(p, devant) {
        if (p.tombee > 0) return;
        const y = pied - p.alt + camera.alt;
        if (y < -30 || y > H + 30) return;
        const [dessus, face, cote] = MATIERES[p.cede ? 'cede' : p.matiere];
        const epaisseur = p.plein ? 7 : 5;
        const dx = p.tremble && !reduit ? (Math.trunc(partie.temps * 40) & 1 ? 1 : -1) : 0;
        for (let f = 0; f < 4; f++) {
            const [c, s] = [Math.cos(angle(f)), Math.sin(angle(f))];
            if (c > 0.001 !== devant) continue;
            const point = (t, rayon, bas = 0) => [cx + dx + t * c + rayon * s, y + bas + (rayon * c - t * s) * PENTE];
            for (const [t0, t1] of morceaux(p, f)) {
                const bout = s > 0.02 ? t0 : t1;
                if (Math.abs(s) > 0.02) polygone(ctx, [point(bout, MUR), point(bout, FOND), point(bout, FOND, epaisseur), point(bout, MUR, epaisseur)], cote);
                polygone(ctx, [point(t0, MUR), point(t1, MUR), point(t1, FOND), point(t0, FOND)], dessus);
                if (c > 0.02) polygone(ctx, [point(t0, FOND), point(t1, FOND), point(t1, FOND, epaisseur), point(t0, FOND, epaisseur)], face);
                if (c <= 0.5) continue;
                for (let t = t0 + 7; t < t1 - 3; t += p.matiere === 'bois' && !p.cede ? 14 : 11) { // joints ; fissures d'une planche qui cède
                    const [x, bas] = point(t, FOND);
                    R(cote, x, bas + 1, 1, epaisseur - 1);
                    if (p.cede) R(cote, x + 3, bas + 2, 2, 1);
                }
            }
        }
    }

    function dessinerMurs(p) {
        const base = pied + camera.alt;
        const hauteur = tour.hauteur + CLOCHER;
        const haut = Math.max(0, hauteur - (base + 20));
        const bas = Math.min(hauteur, hauteur - (base - H - 20));
        if (bas <= haut) return;
        for (let f = 0; f < 4; f++) {
            const [c, s] = [Math.cos(angle(f)), Math.sin(angle(f))];
            if (c < 0.015) continue;
            ctx.save();
            ctx.setTransform(c, -s * PENTE, 0, 1, cx + MUR * s, base + MUR * c * PENTE);
            ctx.drawImage(murs[f], 0, haut, 2 * MUR, bas - haut, -MUR - 0.25, haut - hauteur, 2 * MUR + 0.5, bas - haut);
            ctx.fillStyle = `rgba(40, 26, 66, ${((s > 0 ? s * 0.34 : -s * 0.2) + p * 0.055).toFixed(3)})`; // côté à l'ombre, puis la nuit
            ctx.fillRect(-MUR - 0.25, haut - hauteur, 2 * MUR + 0.5, bas - haut);
            ctx.restore();
        }
    }

    function dessinerClocher(p) {
        const y = Math.round(pied + camera.alt - tour.hauteur - CLOCHER + MUR * PENTE);
        if (y < -10) return;
        for (let i = 0; i < 4; i++) {
            const a = ((i * 90 + 45 - camera.theta) * Math.PI) / 180;
            const [x, z] = [cx + Math.sin(a) * 30, Math.cos(a) * 30 * PENTE];
            R(z > 0 ? '#d8c49a' : '#8a7354', x - 4, y - 58 + z, 8, 62);
            R('#a08a66', x + 2, y - 58 + z, 2, 62);
        }
        const balance = partie.final?.gagne && !reduit ? Math.sin(partie.final.temps * 9) * 5 : 0;
        R('#4a2f20', cx - 26, y - 46, 52, 3);
        ctx.drawImage(images.cloche, Math.round(cx - 12 + balance), y - 43, 24, 24);
        R('#e6d5ae', cx - 36, y - 62, 72, 5);
        R('#8a7354', cx - 36, y - 57, 72, 2);
        for (let i = 0; i < 58; i++) {
            const l = Math.max(2, Math.trunc(30 * (1 - i / 58)));
            const rang = i % 9 === 8;
            R(rang ? '#a08a66' : '#d8c49a', cx - l, y - 63 - i, l, 1);
            R(rang ? '#7a6650' : '#b19a72', cx, y - 63 - i, l, 1);
        }
        ctx.drawImage(images.statue, Math.round(cx - 4), y - 135);
        if (p >= 5) R('#fff1c4', cx + 14, y - 34, 3, 4);
    }

    function dessinerFleches() {
        if (reduit || partie.final) return;
        const rebond = Math.trunc(Math.sin(partie.temps * 6) * 2);
        for (const p of tour.portes) {
            if (joueur.sol?.rangee !== p.rangee) continue;
            const [x, y, z] = ecran(p.porte, p.alt + 34, MUR + 2);
            if (z > 20) [[3, 0, 7, 2], [2, 2, 5, 1], [1, 3, 3, 1], [0, 4, 1, 1]].forEach(([dx, dy, l, h]) => R('#e9c46a', x - dx, y + dy + rebond, l, h));
        }
    }

    function dessinerGoutte({ u, alt, etage }) {
        const [x, y] = ecran(u, alt);
        const [trainee, corps, tete, reflet] = GOUTTES[reglages.etages[etage].decor];
        R(trainee, x - 1, y - 9, 2, 5);
        R(corps, x - 1, y - 6, 3, 4);
        R(tete, x - 2, y - 3, 5, 5);
        R(reflet, x - 1, y - 2, 2, 2);
    }

    function dessinerPigeon({ u, alt, sens }) {
        const [x, y] = ecran(u, alt + 15);
        const image = images.pigeon[reduit ? 0 : Math.trunc(partie.temps * 8) & 1];
        ctx.drawImage(sens > 0 ? image.miroir : image, Math.trunc(x - 5), Math.trunc(y - 3));
    }

    function dessinerJoueur() {
        const { porte, protege, sol, vu, sens, marche, u, alt } = joueur;
        if (porte && porte.temps > PASSAGE.milieu - 0.15 && porte.temps < PASSAGE.fin - 0.2) return;
        if (protege > 0 && !partie.final && !reduit && Math.trunc(partie.temps * 14) & 1) return;
        const [x, y] = ecran(u, alt);
        if (sol) R('rgba(20, 16, 40, 0.3)', x - 5, y - 1, 10, 2);
        voyageur(ctx, x, y + 1, sens, sol && Math.abs(vu) > 8 ? marche : null, !sol && !partie.final);
    }

    /** Ce qui bouge autour de la tour, d'un côté ou de l'autre du mur. */
    function dessinerMobiles(auFond) {
        const ici = (o) => derriere(o.u) === auFond;
        for (const g of tour.gouttes) if (g.alt !== null && ici(g)) dessinerGoutte(g);
        for (const p of partie.pigeons()) if (ici(p)) dessinerPigeon(p);
        if (!auFond) {
            const [x, y, z] = ecran(tour.cloche + 13, tour.hauteur);
            if (z > 0) ctx.drawImage(images.sonneur, Math.trunc(x - 5), Math.trunc(y - 15));
        }
        if (ici(joueur)) dessinerJoueur();
    }

    return {
        ecran,
        couleursGoutte: (etage) => GOUTTES[reglages.etages[etage].decor].slice(2),
        /** Éclats à un endroit de la tour ; `devant` : seulement s'il se voit. */
        jeter(u, alt, nombre, couleurs, options, devant = false) {
            const [x, y, z] = ecran(u, alt);
            if (!devant || z > 0) eclats.jeter(x, y, nombre, couleurs, options);
        },
        changerTaille({ largeur, hauteur }) {
            [L, H] = [largeur, hauteur];
            cx = L >> 1;
            pied = Math.round(H * (H > L ? 0.7 : 0.72));
            phaseDuCiel = -1;
        },
        dessiner() {
            const p = phase();
            dessinerCiel(p);
            dessinerVille(p);
            dessinerRue(p);
            const planches = tour.plateformes.filter((q) => q.matiere !== 'sol');
            for (const q of planches) dessinerPlanche(q, false);
            dessinerMobiles(true);
            dessinerMurs(p);
            dessinerClocher(p);
            for (const q of planches) dessinerPlanche(q, true);
            dessinerFleches();
            dessinerMobiles(false);
            eclats.dessiner(ctx);
        },
    };
}
