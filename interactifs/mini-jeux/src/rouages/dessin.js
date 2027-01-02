/*
 * Affichage de « Rouages » : l'atelier, les roues à dents, ce qui s'anime à l'arrivée, les roues à poser. Lit l'état des règles, ne le change
 * jamais. Les couleurs sont celles du décor peint : sur un canvas, elles ne suivent pas le thème. Jamais la couleur seule : une taille a son
 * nombre de bras, un sens sa flèche.
 */
import { creerDegrade, creerToile, disque, rectangle } from '../commun/dessin.js';
import { creerImages } from './images.js';
import { TAILLES } from './reglages.js';
import { propager } from './regles.js';

const ENCRE = '#2a1710';
const CREME = '#fbf7ee';
const BOIS = { clair: '#c98a52', moyen: '#7d4a2a', sombre: '#4a2a1a', fond: '#2f2033' };
const LAITON = { clair: '#fbe08a', moyen: '#d9a441', sombre: '#8a5f1e' };
const BOUTON = { moyen: '#2a9d8f', clair: '#7fd6c9', sombre: '#17584f', eteint: '#1f5f58' };
const MOTEUR = '#b8483a';
const BUT = '#7a6bb0';
const ALERTE = '#ff6b57';

/** Dents d'une roue par unité de rayon ; dents qui passent entre le départ d'une roue et celui de la suivante : un nombre entier, pour qu'elles s'emboîtent. */
const DENTS = 4;
const DENTS_PAR_PAS = 4;
/** Images d'une roue entre deux positions identiques. */
const IMAGES = 24;
/** Secondes des trois chants de la dernière arrivée, et durée d'un chant. */
export const CHANTS = [0.3, 1.4, 2.5];
const CHANT = 0.85;

const rvb = (hexa) => [1, 3, 5].map((i) => parseInt(hexa.slice(i, i + 2), 16));
const nuance = (hexa, force) => rvb(hexa).map((v) => Math.max(0, Math.min(255, Math.round(v * force))));
const mod = (a, n) => ((a % n) + n) % n;

/** Une roue de `rayon` unités, pixel par pixel. `plein` : sans bras (moteur, but). */
export function forger(rayon, s, couleur, tour, plein) {
    const R = rayon * s;
    const c = Math.ceil(R) + 3;
    const toile = creerToile(2 * c + 1, 2 * c + 1);
    const g = toile.getContext('2d');
    const image = g.createImageData(toile.width, toile.height);
    const teintes = { bord: rvb(ENCRE), moyen: nuance(couleur, 1), clair: nuance(couleur, 1.25), sombre: nuance(couleur, 0.68) };
    const [dents, bras] = [rayon * DENTS, rayon];
    const dent = Math.min(2.4, s * 0.36); // de part et d'autre du cercle où les roues se touchent
    const jante = Math.max(Math.min(3, R * 0.22), R * 0.2);
    const moyeu = Math.max(Math.min(4, R * 0.28), R * 0.24);
    const largeBras = Math.max(Math.min(1.6, R * 0.13), R * 0.1);
    const matiere = (x, y) => {
        const d = Math.hypot(x, y);
        if (d > R + dent) return false;
        const angle = Math.atan2(y, x) - tour;
        if (d > R - dent) {
            const u = Math.abs(mod((angle * dents) / (2 * Math.PI) + 0.5, 1) - 0.5);
            return u < 0.27 - ((d - R) / dent) * 0.05;
        }
        if (plein || d >= R - dent - jante || d <= moyeu) return true;
        const ecart = mod(angle + Math.PI / bras, (2 * Math.PI) / bras) - Math.PI / bras;
        return Math.abs(Math.sin(ecart)) * d < largeBras;
    };
    for (let j = 0; j < toile.height; j++) for (let i = 0; i < toile.width; i++) {
        const [x, y] = [i - c, j - c];
        if (!matiere(x, y)) continue;
        const contour = !matiere(x + 1, y) || !matiere(x - 1, y) || !matiere(x, y + 1) || !matiere(x, y - 1);
        const d = Math.hypot(x, y);
        // Lumière en haut à gauche ; un cran plus sombre au bord de la jante
        const t = contour ? 'bord' : x + y < -d * 0.75 && d > R * 0.5 ? 'clair' : x + y > d * 0.75 || (plein && Math.abs(d - R * 0.8) < 0.6) ? 'sombre' : 'moyen';
        image.data.set([...teintes[t], 255], (j * toile.width + i) * 4);
    }
    g.putImageData(image, 0, 0);
    return toile;
}

export function creerDessin({ ctx, partie, reglages, eclats, reduit }) {
    const images = creerImages();
    const couleurs = Object.fromEntries(Object.entries(TAILLES).map(([nom, bras]) => [bras, reglages[nom]]));
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    const cadrer = (couleur, x, y, l, h, e = 1) => { R(couleur, x, y, l, e); R(couleur, x, y + h - e, l, e); R(couleur, x, y, e, h); R(couleur, x + l - e, y, e, h); };
    let plan = null;
    let fond = null;
    let compte = 0;
    const roues = new Map();
    /** Angle au repos de chaque roue du plateau ('moteur', 'but', ou rang de l'axe), pour que les dents s'emboîtent. */
    let repos = { pour: '', angles: new Map() };

    function roue(rayon, s, angle, sorte) {
        const numero = mod(Math.round((angle * rayon * IMAGES) / (2 * Math.PI)), IMAGES);
        const cle = `${sorte ?? ''}${rayon}-${s.toFixed(2)}-${numero}`;
        if (!roues.has(cle)) roues.set(cle, forger(rayon, s, sorte === 'moteur' ? MOTEUR : sorte === 'but' ? BUT : couleurs[rayon], (numero / IMAGES) * ((2 * Math.PI) / rayon), Boolean(sorte)));
        return roues.get(cle);
    }

    function caler() {
        const rayons = partie.rayons;
        const pour = `${partie.rang}-${rayons}`;
        if (repos.pour === pour) return;
        const angles = new Map();
        for (const r of propager(partie.mecanisme, rayons).roues) {
            const parent = r.depuis === null ? null : angles.get(r.depuis);
            if (!parent) { angles.set(r.axe, { x: r.x, y: r.y, rayon: r.rayon, angle: 0 }); continue; }
            const vers = Math.atan2(r.y - parent.y, r.x - parent.x);
            const u = 0.5 - ((vers - parent.angle) * parent.rayon * DENTS) / (2 * Math.PI);
            angles.set(r.axe, { x: r.x, y: r.y, rayon: r.rayon, angle: vers + Math.PI - (2 * Math.PI * u) / (r.rayon * DENTS) });
        }
        repos = { pour, angles };
    }

    /** Dents passées depuis le départ du moteur. */
    function dentsPassees() {
        const { marche, phase, temps } = partie;
        if (!marche) return 0;
        const fin = Math.max(...marche.roues.map((r) => r.rang)) + 1;
        const crans = phase === 'marche' ? temps / partie.pas() : phase === 'arrivee' ? fin + temps / partie.pas() : fin;
        return crans * DENTS_PAR_PAS;
    }

    function angleDe(axe, rayon) {
        const r = partie.marche?.roues.find((x) => x.axe === axe);
        const passees = r && !reduit ? Math.max(0, dentsPassees() - r.rang * DENTS_PAR_PAS) * r.sens : 0;
        return (repos.angles.get(axe)?.angle ?? 0) + (passees * 2 * Math.PI) / (rayon * DENTS);
    }

    function poserRoue(rayon, s, x, y, angle, sorte) {
        const image = roue(rayon, s, angle, sorte);
        ctx.drawImage(image, Math.round(x) - (image.width >> 1), Math.round(y) - (image.height >> 1));
    }

    /** Flèche ronde : le sens d'une roue (`sens` : 1, celui d'une montre). */
    function fleche(x, y, r, sens, couleur) {
        const points = [];
        for (let a = 0; a <= 250; a += 6) { const t = ((-90 + sens * (a - 125)) * Math.PI) / 180; points.push([x + r * Math.cos(t), y + r * Math.sin(t)]); }
        const [bx, by] = points.at(-1);
        const t = ((-90 + sens * 125) * Math.PI) / 180;
        const [dx, dy] = [-Math.sin(t) * sens, Math.cos(t) * sens]; // là où va la flèche
        const pointe = (long, recul, c) => {
            for (let j = -long - 2; j <= long + 2; j++) for (let i = -long - 2; i <= long + 2; i++) {
                const [u, v] = [i * dx + j * dy + recul, Math.abs(j * dx - i * dy)];
                if (u >= 0 && v <= (long - u) * 0.8) R(c, bx + i, by + j, 1, 1);
            }
        };
        for (const [px, py] of points) R(ENCRE, px - 1.5, py - 1.5, 4, 4);
        pointe(10, 3, ENCRE);
        for (const [px, py] of points) R(couleur, px - 0.5, py - 0.5, 2, 2);
        pointe(7, 1.5, couleur);
    }

    function peindreFond() {
        const { largeur: L, hauteur: H, bac, plateau } = plan;
        const toile = creerToile(L, H);
        const g = toile.getContext('2d');
        const P = (couleur, x, y, l, h) => rectangle(g, couleur, x, y, l, h);
        g.drawImage(creerDegrade(L, H, ['#241a38', '#32243f', '#453043']), 0, 0);
        // Panneau de bois derrière les roues, et ses clous
        const [x, y, l, h] = [plateau.x, plateau.y, plateau.l, plateau.h];
        P(BOIS.sombre, x, y, l, h);
        P(BOIS.fond, x + 2, y + 2, l - 4, h - 4);
        for (let i = y + 20; i < y + h - 6; i += 18) P('rgba(0, 0, 0, 0.22)', x + 2, i, l - 4, 1);
        for (const cx of [x + 4, x + l - 6]) for (const cy of [y + 4, y + h - 6]) P(LAITON.sombre, cx, cy, 2, 2);
        // Bac des roues à poser
        P(BOIS.sombre, bac.x, bac.y, bac.l, bac.h);
        P(BOIS.moyen, bac.x, bac.y, bac.l, 2);
        P('#3a2430', bac.x + 2, bac.y + 3, bac.l - 4, bac.h - 5);
        // Le perchoir, au-dessus de la roue d'arrivée
        const haut = Math.round(plan.but.y - partie.mecanisme.but.rayon * plan.s - 4);
        const f = plan.sujet;
        P(BOIS.sombre, plan.but.x - 11 * f, haut, 22 * f + 1, 3);
        P(BOIS.clair, plan.but.x - 11 * f, haut, 22 * f + 1, 1);
        return toile;
    }

    /** Un axe vide : un clou de laiton, et la place du doigt en pointillés quand une roue est prise. */
    function dessinerAxe(a, vise) {
        disque(ctx, a.x, a.y, 4, ENCRE);
        disque(ctx, a.x, a.y, 3, LAITON.moyen);
        R(LAITON.clair, a.x - 1, a.y - 2, 2, 1);
        if (partie.prise === null && !vise) return;
        const r = plan.doigt / 2 - 1 + (reduit ? 0 : ((compte >> 4) & 1));
        for (let i = 0; i < 16; i++) if (i % 2 || vise) R(CREME, a.x + r * Math.cos((i * Math.PI) / 8) - 0.5, a.y + r * Math.sin((i * Math.PI) / 8) - 0.5, 2, 2);
    }

    function dessinerPlateau({ vise, curseur, tiree }) {
        const { s } = plan;
        const { mecanisme } = partie;
        const rayons = partie.rayons;
        const tremble = partie.phase === 'rate' && partie.issue === 'bloque' && !reduit && partie.temps < 0.6 ? ((compte >> 1) & 1) * 2 - 1 : 0;
        plan.axes.forEach((a, axe) => { if (!rayons[axe]) dessinerAxe(a, vise === axe); });
        poserRoue(mecanisme.moteur.rayon, s, plan.moteur.x, plan.moteur.y, angleDe('moteur', mecanisme.moteur.rayon), 'moteur');
        poserRoue(mecanisme.but.rayon, s, plan.but.x, plan.but.y, angleDe('but', mecanisme.but.rayon), 'but');
        rayons.forEach((rayon, axe) => { if (rayon) poserRoue(rayon, s, plan.axes[axe].x + tremble, plan.axes[axe].y, angleDe(axe, rayon)); });
        fleche(plan.moteur.x, plan.moteur.y, mecanisme.moteur.rayon * s * 0.5, 1, CREME);
        // À l'envers : le sens voulu au milieu, le mauvais autour, en rouge
        const envers = partie.issue === 'envers' && partie.phase === 'rate';
        fleche(plan.but.x, plan.but.y, mecanisme.but.rayon * s * (envers ? 0.36 : 0.5), mecanisme.but.sens, LAITON.clair);
        dessinerMarche();
        const { refus } = partie;
        if (refus) {
            // « Clong » : la roue trop grande, en rouge, à la place qu'elle voulait
            const a = plan.axes[refus.axe];
            const bouge = reduit ? 0 : ((compte >> 1) & 1) * 2 - 1;
            for (let i = 0; i < 40; i++) R(ALERTE, a.x + bouge + refus.rayon * s * Math.cos((i * Math.PI) / 20) - 1, a.y + refus.rayon * s * Math.sin((i * Math.PI) / 20) - 1, 3, 3);
        }
        if (curseur !== null && curseur >= 0) {
            const a = plan.axes[curseur];
            const r = Math.round(Math.max(plan.doigt / 2, (rayons[curseur] || 0) * s + 3));
            cadrer(ENCRE, a.x - r - 1, a.y - r - 1, 2 * r + 3, 2 * r + 3, 3);
            cadrer(BOUTON.clair, a.x - r, a.y - r, 2 * r + 1, 2 * r + 1);
        }
        if (tiree) poserRoue(mecanisme.roues[tiree.roue], s, tiree.x, tiree.y, 0);
    }

    /** Ce que le mouvement a déjà atteint : un point clair sur chaque roue partie ; sans rotation, un trait qui avance et les sens. */
    function dessinerMarche() {
        if (!partie.marche) return;
        const ou = (axe) => (axe === 'moteur' || axe === 'but' ? plan[axe] : plan.axes[axe]);
        const parties = partie.parties();
        const montrer = reduit || partie.douce || partie.phase === 'rate';
        for (const r of parties) {
            const a = ou(r.axe);
            if (reduit && r.depuis !== null) {
                const b = ou(r.depuis);
                const n = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 2);
                for (let i = 0; i <= n; i++) R(ENCRE, b.x + ((a.x - b.x) * i) / n - 2, b.y + ((a.y - b.y) * i) / n - 2, 5, 5);
                for (let i = 0; i <= n; i++) R(LAITON.clair, b.x + ((a.x - b.x) * i) / n - 1, b.y + ((a.y - b.y) * i) / n - 1, 3, 3);
            }
        }
        for (const r of parties) {
            const a = ou(r.axe);
            if (r.axe === 'but' && partie.issue === 'envers') { if (partie.phase === 'rate') fleche(a.x, a.y, r.rayon * plan.s * 0.8, r.sens, ALERTE); } else if (montrer && r.axe !== 'moteur') fleche(a.x, a.y, r.rayon * plan.s * 0.5, r.sens, CREME);
            else if (r.axe !== 'moteur') { disque(ctx, a.x, a.y, 3, ENCRE); disque(ctx, a.x, a.y, 2, CREME); }
        }
        if (partie.phase !== 'rate' || partie.issue === 'envers') return;
        // Là où cela s'arrête : une croix sur les dernières roues parties
        const dernier = Math.max(...parties.map((r) => r.rang));
        for (const r of parties.filter((x) => x.rang === dernier)) {
            const a = ou(r.axe);
            for (const [couleur, e] of [[ENCRE, 4], [ALERTE, 2]]) for (let d = -5; d <= 5; d++) { R(couleur, a.x + d - e / 2, a.y + d - e / 2, e, e); R(couleur, a.x + d - e / 2, a.y - d - e / 2, e, e); }
        }
    }

    /** Ce qui attend le mouvement : calme, vexé (il recule d'un pas), ou qui s'anime. */
    function dessinerSujet() {
        const pied = Math.round(plan.but.y - partie.mecanisme.but.rayon * plan.s - 4);
        const { phase, temps, issue, dernier, rang } = partie;
        const arrive = phase === 'arrivee' || phase === 'fini';
        const chante = arrive && dernier && (phase === 'fini' ? false : CHANTS.some((c) => temps >= c && temps < c + CHANT));
        const bat = arrive && (reduit ? true : Math.floor(temps * 5) % 2 === 0);
        const recul = phase === 'rate' && issue === 'envers' ? (reduit ? 3 : Math.min(3, Math.round(temps * 12))) : 0;
        const f = plan.sujet;
        if (reglages.arrivee === 'cloche') {
            const image = images.cloche;
            const penche = arrive && !reduit ? Math.sin(temps * 7) * 4 * f : recul / 2;
            const [x, y] = [plan.but.x - (image.width * f) / 2, pied - (image.height + 3) * f];
            for (const cote of [-11 * f, 11 * f - 1]) R(BOIS.clair, plan.but.x + cote, y - 2, 2, pied - y + 2);
            R(BOIS.clair, plan.but.x - 11 * f, y - 3, 22 * f + 1, 2);
            // Une ligne après l'autre : le bas s'écarte plus que le haut
            for (let j = 0; j < image.height; j++) ctx.drawImage(image, 0, j, image.width, 1, Math.round(x + (penche * j) / image.height), y + j * f, image.width * f, f);
            if (arrive) ondes(x - 2, y + 8 * f, temps);
            return;
        }
        const image = images.coq[chante ? 'chante' : arrive && (rang === 0 || dernier) && bat ? 'gonfle' : 'debout'];
        const x = plan.but.x - 10 * f + recul * f;
        const y = pied - (image.height - 1) * f;
        ctx.drawImage(image, x, y, image.width * f, image.height * f);
        if (arrive && (rang === 1 || dernier) && bat) { const { aile } = images.coq; ctx.drawImage(aile, x + 7 * f, y + 2 * f, aile.width * f, aile.height * f); }
        if (chante) ondes(x - 2, y + 4 * f, temps);
    }

    /** Des arcs qui s'éloignent : on voit le son. */
    function ondes(x, y, temps) {
        const loin = reduit ? 2 : Math.floor(temps * 6) % 3;
        for (let n = 0; n <= loin; n++) for (let a = -40; a <= 40; a += 10) {
            const t = ((180 + a) * Math.PI) / 180;
            R(LAITON.clair, x + (5 + n * 4) * Math.cos(t), y + (5 + n * 4) * Math.sin(t), 2, 2);
        }
    }

    function dessinerBac({ curseur, tiree }) {
        const { roues: tailles } = partie.mecanisme;
        plan.cases.forEach((c, i) => {
            const rayon = tailles[i];
            const r = rayon * plan.sBac;
            if (!partie.libre(i) || tiree?.roue === i) {
                for (let n = 0; n < 24; n += 2) R('#8d7a9a', c.x + r * Math.cos((n * Math.PI) / 12), c.y + r * Math.sin((n * Math.PI) / 12), 2, 2);
            } else {
                if (partie.prise === i) {
                    R('#5b3a46', c.x - c.l / 2 + 2, c.y - c.h / 2 + 3, Math.round(c.l) - 4, Math.round(c.h) - 5);
                    cadrer(CREME, c.x - c.l / 2 + 2, c.y - c.h / 2 + 3, Math.round(c.l) - 4, Math.round(c.h) - 5);
                }
                poserRoue(rayon, plan.sBac, c.x, c.y, -Math.PI / 2);
            }
            if (curseur === i) cadrer(BOUTON.clair, c.x - c.l / 2 + 1, c.y - c.h / 2 + 2, Math.round(c.l) - 2, Math.round(c.h) - 3, 2);
        });
        const b = plan.marche;
        const pret = partie.phase === 'pose';
        R(BOUTON.sombre, b.x, b.y, b.l, b.h);
        R(pret ? BOUTON.moyen : BOUTON.eteint, b.x, b.y, b.l, b.h - 3);
        cadrer(BOUTON.clair, b.x, b.y, b.l, b.h);
        const mot = images.marche;
        const f = Math.max(1, Math.min(2, Math.floor((b.l - 8) / mot.width)));
        ctx.drawImage(mot, Math.round(b.x + (b.l - mot.width * f) / 2), Math.round(b.y + (b.h - 3 - mot.height * f) / 2), mot.width * f, mot.height * f);
    }

    return {
        changerPlan(nouveau) { plan = nouveau; roues.clear(); fond = peindreFond(); },
        /** Où jeter les éclats : au-dessus de la roue d'arrivée. */
        sujet: () => ({ x: plan.but.x, y: plan.but.y - partie.mecanisme.but.rayon * plan.s - 16 * plan.sujet }),
        /** `geste` : { vise (axe choisi avant la roue), curseur ({ roue } ou { axe } au clavier), tiree ({ roue, x, y } sous le doigt) }. */
        dessiner({ vise = null, curseur = null, tiree = null } = {}) {
            compte += 1;
            caler();
            ctx.drawImage(fond, 0, 0);
            dessinerSujet();
            dessinerBac({ curseur: curseur?.roue ?? null, tiree });
            dessinerPlateau({ vise, curseur: curseur?.axe ?? null, tiree });
            eclats.dessiner(ctx);
        },
    };
}
