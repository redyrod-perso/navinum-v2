/*
 * Affichage de « Cartons percés » : l'atelier, le modèle sur papier quadrillé, l'étoffe sur le métier, le carton et ses cases. Lit l'état
 * des règles, ne le change jamais. Les couleurs sont celles du décor peint : sur un canvas, elles ne suivent pas le thème.
 */
import { creerDegrade, creerToile, disque, rectangle } from '../commun/dessin.js';
import { creerImages } from './images.js';
import { CASES, PASSAGE, REVELATION, TEMPS, enMiroir } from './regles.js';

const BOIS = { clair: '#c98a52', moyen: '#95592f', sombre: '#5d3520' };
const CARTON = { clair: '#f0dcae', moyen: '#dcc08a', sombre: '#a98a55', trou: '#1a1016' };
const PAPIER = '#f6ecd2';
const ENCRE = '#2a1710';
const BOUTON = { moyen: '#2a9d8f', clair: '#7fd6c9', sombre: '#17584f' };

const teinter = (hexa, force) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hexa.slice(i, i + 2), 16) * force))).toString(16).padStart(2, '0')).join('')}`;

/** `fin` : image fine montrée à la réussite, { ouvert, clin } (images ou toiles ; clin : null si elle ne cligne pas), ou null. */
export function creerDessin({ ctx, partie, reglages, eclats, reduit, fin = null }) {
    const { navette, mots } = creerImages();
    const soie = { moyen: reglages.soie, clair: teinter(reglages.soie, 1.08), sombre: teinter(reglages.soie, 0.84) };
    const fond = { moyen: reglages.fond, clair: teinter(reglages.fond, 1.14), sombre: teinter(reglages.fond, 0.8) };
    const R = (couleur, x, y, l, h) => rectangle(ctx, couleur, x, y, l, h);
    let plan = null;
    let atelier = null;
    let images = 0;

    const cadrer = (couleur, x, y, l, h, e = 1) => { R(couleur, x, y, l, e); R(couleur, x, y + h - e, l, e); R(couleur, x, y, e, h); R(couleur, x + l - e, y, e, h); };
    const losange = (couleur, cx, cy, r) => { for (let d = -r; d <= r; d++) R(couleur, cx - (r - Math.abs(d)), cy + d, 2 * (r - Math.abs(d)) + 1, 1); };

    /** Ce qui ne bouge pas : mur, sol, bois du métier, papier du modèle. */
    function peindreAtelier() {
        const { largeur: L, hauteur: H, etoffe: e, modele: m } = plan;
        const toile = creerToile(L, H);
        const g = toile.getContext('2d');
        const P = (couleur, x, y, l, h) => rectangle(g, couleur, x, y, l, h);
        g.drawImage(creerDegrade(L, H, ['#2b2140', '#3d2a44', '#4a3040']), 0, 0);
        for (let x = 11; x < L; x += 26) P('rgba(0, 0, 0, 0.16)', x, 0, 1, H);
        // Montants et rouleaux
        const [x0, x1, y0, y1] = [e.x - 9, e.x + e.l + 3, e.y - 9, e.y + e.h + 7];
        for (const x of [x0, x1]) { P(BOIS.moyen, x, y0, 6, y1 - y0); P(BOIS.clair, x, y0, 1, y1 - y0); P(BOIS.sombre, x + 5, y0, 1, y1 - y0); }
        for (const y of [y0, y1 - 5]) { P(BOIS.moyen, x0 - 2, y, x1 - x0 + 10, 5); P(BOIS.clair, x0 - 2, y, x1 - x0 + 10, 1); P(BOIS.sombre, x0 - 2, y + 4, x1 - x0 + 10, 1); }
        P('#1d1420', e.x - 3, e.y - 4, e.l + 6, e.h + 6);
        // Papier quadrillé du modèle
        P('rgba(0, 0, 0, 0.35)', m.x - 3, m.y - 3, m.l + 8, m.h + 8);
        P(PAPIER, m.x - 4, m.y - 4, m.l + 8, m.h + 8);
        partie.modele.forEach((ligne, j) => enMiroir(ligne).forEach((un, i) => {
            P(un ? soie.moyen : fond.moyen, m.x + i * m.s, m.y + j * m.s, m.s, m.s);
            if (m.s >= 4) { P('rgba(0, 0, 0, 0.18)', m.x + i * m.s, m.y + j * m.s, m.s, 1); P('rgba(0, 0, 0, 0.18)', m.x + i * m.s, m.y + j * m.s, 1, m.s); }
        }));
        return toile;
    }

    /** Un fil tissé ; `travers` : la case ne suivait pas le modèle. */
    function fil(x, y, s, leve, travers) {
        const t = leve ? soie : fond;
        R(t.moyen, x, y, s, s);
        R(t.clair, x, y, s, 1);
        R(t.sombre, x, y + s - 1, s, 1);
        for (let d = 2; d < s - 1; d += 3) R(leve ? t.clair : t.sombre, x + d, y + 1, 1, s - 2);
        if (!travers) return;
        for (let d = 0; d < s; d++) { R(ENCRE, x + d, y + s - 1 - d, 2, 2); R(PAPIER, x + d, y + s - 1 - d, 1, 1); }
    }

    function tisser(x0, y0, s, jusque = Infinity) {
        partie.tissees.forEach((cases, j) => {
            const voulue = enMiroir(partie.modele[j]);
            enMiroir(cases).forEach((leve, i) => {
                if (j === partie.ligne - 1 && i * s > jusque) return;
                fil(x0 + i * s, y0 + j * s, s, leve, leve !== voulue[i]);
            });
        });
    }

    /** L'œil se ferme : un trait à la place du trou. Les deux moitiés sont pareilles, un seul œil cligne. */
    function cligner(x0, y0, s) {
        const { oeilLigne, oeilCase } = reglages;
        if (!oeilLigne || !oeilCase) return;
        const [x, y] = [x0 + (2 * CASES - oeilCase) * s, y0 + (oeilLigne - 1) * s];
        fil(x, y, s, true, false);
        const h = Math.max(1, Math.round(s / 5));
        R(ENCRE, x, y + Math.round(s / 2), s, h);
        R(ENCRE, x - h, y + Math.round(s / 2) - h, h, h);
        R(ENCRE, x + s, y + Math.round(s / 2) - h, h, h);
    }

    function dessinerEtoffe() {
        const { etoffe: e, modele: m } = plan;
        const passe = partie.phase === 'passage' ? Math.min(1, partie.temps / PASSAGE) : 1;
        // Fils de chaîne, en attente
        const debut = partie.ligne * e.s;
        for (let i = 0; i < 2 * CASES; i++) for (let d = 1; d < e.s; d += 3) R('#8d7f86', e.x + i * e.s + d, e.y + debut, 1, e.h - debut);
        const jusque = reduit ? Infinity : passe * (e.l + 24) - 12;
        tisser(e.x, e.y, e.s, jusque);
        if (partie.phase === 'passage' && !reduit) ctx.drawImage(navette, Math.round(e.x + jusque - 10), Math.round(e.y + (partie.ligne - 1) * e.s + e.s / 2 - 3));
        if (partie.phase === 'attente' || partie.phase === 'carton') {
            // La même ligne, encadrée sur le modèle et sur le métier
            cadrer('#fbf7ee', e.x - 1, e.y + debut, e.l + 2, e.s);
            cadrer(ENCRE, m.x - 2, m.y + partie.ligne * m.s - 2, m.l + 4, m.s + 4);
            cadrer('#fbf7ee', m.x - 1, m.y + partie.ligne * m.s - 1, m.l + 2, m.s + 2);
        }
    }

    function dessinerCarton(ligne, decalage, percees) {
        const { carton: c, consigne, cases } = plan;
        const y = c.y + decalage;
        R('rgba(0, 0, 0, 0.35)', c.x + 2, y + 2, c.l, c.h);
        R(CARTON.clair, c.x, y, c.l, c.h);
        cadrer(CARTON.sombre, c.x, y, c.l, c.h);
        for (const x of [c.x + 2, c.x + c.l - 4]) for (const h of [4, c.h - 7]) R(CARTON.trou, x, y + h, 2, 3);
        if (!partie.modele[ligne]) return;
        R(fond.sombre, c.x + 5, consigne.y - 1 + decalage, c.l - 10, consigne.h);
        cases.forEach(({ x, y: haut, cote }, i) => {
            const voulu = partie.modele[ligne][i];
            const [cx, cy] = [x + (cote >> 1), consigne.y + decalage + (consigne.h >> 1) - 1];
            if (voulu) { R(soie.moyen, x, consigne.y + 1 + decalage, cote, consigne.h - 4); R(soie.clair, x, consigne.y + 1 + decalage, cote, 1); losange(ENCRE, cx, cy, 3); } else cadrer(teinter(reglages.fond, 1.5), x, consigne.y + 1 + decalage, cote, consigne.h - 4);
            const h = haut + decalage;
            R(CARTON.moyen, x, h, cote, cote);
            cadrer(CARTON.sombre, x, h, cote, cote);
            if (percees[i]) {
                const r = Math.round(cote * 0.36);
                disque(ctx, cx, h + (cote >> 1), r, CARTON.trou);
                losange(soie.moyen, cx, h + (cote >> 1), Math.max(3, Math.round(r * 0.55)));
            }
            if (partie.clavier && i === partie.curseur && decalage === 0) { cadrer(BOUTON.sombre, x - 2, h - 2, cote + 4, cote + 4, 3); cadrer(BOUTON.clair, x - 1, h - 1, cote + 2, cote + 2); }
        });
    }

    function dessinerCartons() {
        const { carton: c } = plan;
        if (partie.phase !== 'passage') { dessinerCarton(partie.ligne, 0, partie.percees); return; }
        const passe = partie.temps / PASSAGE;
        if (reduit) { if (passe < 0.6) dessinerCarton(partie.ligne - 1, 0, partie.percees); else dessinerCarton(partie.ligne, 0, []); return; }
        // Le carton tissé monte, le suivant arrive, cousus l'un à l'autre
        const monte = Math.round(Math.max(0, (passe - 0.35) / 0.65) * (c.h + 4));
        ctx.save();
        ctx.beginPath();
        ctx.rect(c.x - 1, c.y - 1, c.l + 4, c.h + 4);
        ctx.clip();
        dessinerCarton(partie.ligne - 1, -Math.min(monte, c.h + 4), partie.percees);
        if (monte) dessinerCarton(partie.ligne, c.h + 4 - monte, []);
        ctx.restore();
    }

    function dessinerTemps() {
        const { temps: t, navette: n } = plan;
        const l = Math.floor((t.l - 4) / 3);
        // Vitesse douce : rien ne bat, le métier attend la navette
        if (!partie.douce) TEMPS.forEach((mot, i) => {
            const x = t.x + i * (l + 2);
            const allume = partie.battue > i;
            R(allume ? soie.moyen : '#20182e', x, t.y, l, t.h);
            cadrer(allume ? soie.clair : '#6c5a78', x, t.y, l, t.h);
            const image = mots[mot][allume ? 'sombre' : 'clair'];
            ctx.drawImage(image, x + ((l - image.width) >> 1), t.y + 3);
            // Le temps qui passe, sous le mot ; par bonds si les mouvements sont réduits (le mot s'allume)
            if (!reduit && partie.phase === 'carton') {
                const part = Math.max(0, Math.min(1, (partie.temps / partie.duree()) * 3 - i));
                R(soie.clair, x + 1, t.y + t.h - 3, Math.round((l - 2) * part), 2);
            }
        });
        const pret = partie.phase === 'carton';
        R(BOUTON.sombre, n.x, n.y, n.l, n.h);
        R(pret ? BOUTON.moyen : '#1f7469', n.x, n.y, n.l, n.h - 3);
        cadrer(BOUTON.clair, n.x, n.y, n.l, n.h);
        const mot = mots.tisser.clair;
        const x = n.x + ((n.l - navette.width - 8 - mot.width * 2) >> 1);
        ctx.drawImage(navette, x, n.y + ((n.h - 3 - navette.height) >> 1));
        ctx.drawImage(mot, x + navette.width + 8, n.y + ((n.h - 3 - 10) >> 1), mot.width * 2, 10);
    }

    /** Avant le premier geste : une flèche montre une case à percer. */
    function dessinerAide() {
        const rang = partie.modele[0].indexOf(true);
        if (partie.phase !== 'attente' || rang < 0) return;
        const { x, y, cote } = plan.cases[rang];
        const [cx, bas] = [x + (cote >> 1), y + cote - 4 + (reduit ? 0 : (images >> 4) & 1) * 2];
        for (let d = 0; d < 8; d++) { R(ENCRE, cx - d - 1, bas - 14 + d, 2 * d + 3, 1); if (d) R('#fbf7ee', cx - d + 1, bas - 14 + d, 2 * d - 1, 1); }
        R(ENCRE, cx - 3, bas - 6, 7, 8);
        R('#fbf7ee', cx - 2, bas - 7, 5, 8);
    }

    /** L'image fine à la taille de l'étoffe, entière sur le fond, avec sa trame de fils. Gardée : elle ne change qu'avec l'écran. */
    const fines = new Map();
    function enSoie(nom, l, h) {
        const cle = `${nom}-${l}-${h}`;
        if (fines.has(cle)) return fines.get(cle);
        const image = fin[nom];
        const [largeur, hauteur] = [image.naturalWidth || image.width, image.naturalHeight || image.height];
        const rapport = Math.min(l / largeur, h / hauteur);
        const [il, ih] = [Math.round(largeur * rapport), Math.round(hauteur * rapport)];
        const toile = creerToile(l, h);
        const g = toile.getContext('2d');
        rectangle(g, fond.moyen, 0, 0, l, h);
        g.imageSmoothingEnabled = false;
        g.drawImage(image, (l - il) >> 1, (h - ih) >> 1, il, ih);
        for (let y = 2; y < h; y += 3) rectangle(g, 'rgba(0, 0, 0, 0.13)', 0, y, l, 1);
        fines.set(cle, toile);
        return toile;
    }

    /** Réussite : la navette repasse une fois, de haut en bas, et l'image fine remplace les grandes cases ; puis elle cligne. */
    function dessinerFine(x, y, l, h) {
        const passe = reduit ? 1 : Math.min(1, partie.temps / REVELATION);
        const t = partie.temps - (reduit ? 0 : REVELATION);
        const nom = fin.clin && clinDOeil(t) ? 'clin' : 'ouvert';
        const fait = Math.round(h * passe);
        if (fait) ctx.drawImage(enSoie(nom, l, h), 0, 0, l, fait, x, y, l, fait);
        if (passe === 1) return;
        R(soie.clair, x, y + fait - 1, l, 1);
        // Quatre allers et retours d'un bord à l'autre
        const large = Math.abs(((passe * 8 + 1) % 2) - 1);
        ctx.drawImage(navette, Math.round(x + large * l - navette.width / 2), y + fait - 4);
    }

    /** Deux clins d'œil ; un seul, qui dure, si les mouvements sont réduits. */
    const clinDOeil = (t) => (reduit ? t > 0.8 : (t > 0.7 && t < 1.15) || (t > 1.6 && t < 2.1));

    /** L'étoffe finie, en grand, à gauche ou en haut : la carte de fin arrive de l'autre côté. */
    function dessinerFinal() {
        const { largeur: L, hauteur: H, couche, haut } = plan;
        const n = partie.total;
        const s = Math.max(3, Math.floor(Math.min(((couche ? L * 0.46 : L) - 24) / (2 * CASES), ((couche ? H - haut : H * 0.56 - haut) - 18) / n, 24)));
        const [l, h] = [2 * CASES * s, n * s];
        const x = Math.round((couche ? L * 0.24 : L / 2) - l / 2);
        const y = couche ? Math.round(haut + (H - haut - h) / 2) : haut + 10;
        R('rgba(16, 10, 24, 0.8)', 0, 0, L, H);
        const bord = partie.final.gagne ? [soie.sombre, soie.clair] : [BOIS.sombre, BOIS.clair];
        R(bord[0], x - 6, y - 6, l + 12, h + 12);
        cadrer(bord[1], x - 5, y - 5, l + 10, h + 10);
        tisser(x, y, s);
        if (!partie.final.gagne) return;
        if (fin) dessinerFine(x, y, l, h);
        else if (clinDOeil(partie.temps)) cligner(x, y, s);
    }

    return {
        changerPlan(nouveau) { plan = nouveau; atelier = peindreAtelier(); },
        /** Milieu de la ligne qu'on tisse, pour les éclats. */
        milieu: () => ({ x: plan.etoffe.x + plan.etoffe.l / 2, y: plan.etoffe.y + (partie.ligne - 0.5) * plan.etoffe.s }),
        dessiner() {
            images += 1;
            ctx.drawImage(atelier, 0, 0);
            // Le battant frappe : un pixel, un instant
            const coup = !reduit && partie.phase === 'passage' && partie.temps > PASSAGE - 0.09 ? 1 : 0;
            ctx.save();
            ctx.translate(0, coup);
            dessinerEtoffe();
            ctx.restore();
            if (partie.phase !== 'final') { dessinerCartons(); dessinerTemps(); dessinerAide(); } else dessinerFinal();
            eclats.dessiner(ctx);
        },
    };
}
