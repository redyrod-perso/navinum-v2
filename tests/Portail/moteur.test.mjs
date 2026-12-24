// Moteur du chemin animé du portail (#599), avec une page simulée : quand il dessine, quand il se tait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chemin } from '../../assets/portail/chemin/chemin.js';

/** Page simulée : images demandées à la main, défilement et préférences réglables. */
function page({ reduit = false, largeur = 390, hauteur = 844 } = {}) {
    const images = new Map();
    let numero = 0;
    const ctx = new Proxy({ fillStyle: '' }, {
        get: (o, cle) => o[cle] ?? (cle === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
    });
    const preference = Object.assign(new EventTarget(), { matches: reduit });
    const fenetre = Object.assign(new EventTarget(), {
        scrollY: 0,
        devicePixelRatio: 2,
        matchMedia: () => preference,
        scrollTo({ top, behavior }) { fenetre.dernier = { top, behavior }; fenetre.scrollY = top; },
    });
    const observateur = { actif: false, prevenir: null };
    Object.assign(globalThis, {
        window: fenetre,
        document: Object.assign(new EventTarget(), { hidden: false, documentElement: new EventTarget() }),
        getComputedStyle: () => ({ color: 'rgb(1, 2, 3)', getPropertyValue: () => '#5cc2b5' }),
        ResizeObserver: class {
            constructor(action) { observateur.prevenir = action; }
            observe() { observateur.actif = true; }
            disconnect() { observateur.actif = false; }
        },
        requestAnimationFrame: (action) => { images.set(++numero, action); return numero; },
        cancelAnimationFrame: (n) => images.delete(n),
    });
    const toile = { clientWidth: largeur, clientHeight: hauteur, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    let heure = 0;
    return {
        toile, fenetre, preference, images, observateur,
        espace: { style: {} },
        /** Joue les images demandées, `n` fois ; rend le nombre d'images vraiment dessinées. */
        jouer(n = 1) {
            let jouees = 0;
            for (let i = 0; i < n; i++) {
                heure += 16;
                for (const [cle, action] of [...images]) { images.delete(cle); action(heure); jouees++; }
            }
            return jouees;
        },
        defiler(px) { fenetre.scrollY = px; fenetre.dispatchEvent(new Event('scroll')); },
        cacher(oui) { document.hidden = oui; document.dispatchEvent(new Event('visibilitychange')); },
    };
}
const TROIS = [{ couleur: '#e9a05a' }, {}, { couleur: null }];

test('le défilement de la page fait avancer la caméra, sans saut', () => {
    const p = page();
    const etats = [];
    const chemin = new Chemin(p.toile, { scenes: TROIS, espace: p.espace, auDessin: (e) => etats.push(e.avancee) });
    assert.equal(p.espace.style.height, `${chemin.plan.hauteurPage}px`);
    assert.equal(p.toile.width, 780);
    p.jouer(2);
    p.defiler(chemin.plan.pas);
    p.jouer(1);
    assert.ok(etats.at(-1) > 0 && etats.at(-1) < 0.5);
    p.jouer(200);
    assert.equal(etats.at(-1), 1);
});

test('mouvement réduit : une image par geste, puis plus rien ; le même contenu, à la bonne place', () => {
    const p = page({ reduit: true });
    let dernier;
    const chemin = new Chemin(p.toile, { scenes: TROIS, auDessin: (e) => { dernier = e; } });
    p.jouer(5);
    assert.equal(p.images.size, 0, 'aucune image en attente');
    p.defiler(2 * chemin.plan.pas);
    assert.equal(p.jouer(5), 1);
    assert.equal(dernier.avancee, 2);
    assert.equal(dernier.plan.scenes.length, 3);
    assert.equal(chemin.temps, 0);
    chemin.allerA(1);
    assert.equal(p.fenetre.dernier.behavior, 'instant');
});

test('mouvement réduit demandé ou levé pendant la visite : suivi aussitôt', () => {
    const p = page();
    new Chemin(p.toile, { scenes: TROIS });
    p.jouer(3);
    assert.equal(p.images.size, 1);
    p.preference.matches = true;
    p.jouer(2);
    assert.equal(p.images.size, 0);
    p.preference.matches = false;
    p.preference.dispatchEvent(new Event('change'));
    p.jouer(3);
    assert.equal(p.images.size, 1);
});

test('onglet caché : rien ne tourne, puis le dessin reprend', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.jouer(3);
    p.cacher(true);
    assert.equal(p.images.size, 0);
    p.defiler(500);
    p.observateur.prevenir();
    assert.equal(p.images.size, 0);
    p.cacher(false);
    assert.equal(p.jouer(3), 3);
    assert.ok(chemin.avancee > 0);
});

test('taille changée (téléphone tourné) : le visiteur reste devant la même scène', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.defiler(chemin.plan.pas);
    p.jouer(200);
    const avant = chemin.plan.pas;
    Object.assign(p.toile, { clientWidth: 1440, clientHeight: 900 });
    p.observateur.prevenir();
    assert.notEqual(chemin.plan.pas, avant);
    assert.equal(p.fenetre.dernier.top, chemin.plan.pas);
    assert.equal(chemin.cible, 1);
    // Toile cachée : le plan reste celui d'avant
    Object.assign(p.toile, { clientWidth: 0, clientHeight: 0 });
    p.observateur.prevenir();
    assert.equal(chemin.cadre.largeur, 1440);
});

test('rebond au bout de la page, chemin vide : jamais hors du chemin', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.defiler(-80);
    assert.equal(chemin.cible, 0);
    p.defiler(1e6);
    assert.equal(chemin.cible, chemin.plan.fin);
    const vide = new Chemin(p.toile, { scenes: [] });
    p.jouer(3);
    assert.equal(vide.avancee, 0);
});

test('arrêt : plus d’image, plus d’écoute ; et sans canvas, aucune erreur', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.jouer(2);
    chemin.arreter();
    p.defiler(300);
    p.cacher(false);
    chemin.mesurer();
    chemin.arreter();
    assert.equal(p.images.size, 0);
    assert.equal(p.observateur.actif, false);
    const sans = new Chemin({ getContext: () => null }, { scenes: TROIS });
    sans.mesurer();
    sans.allerA(1);
    sans.arreter();
});
