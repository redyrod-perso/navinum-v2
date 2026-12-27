// Chemin en pointillés de la fiche d'un jeu (#705) : étapes allumées au défilement, images chargées à l'avance ; aperçu de l'admin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { echelle } from '../../assets/admin/fiche.js';
import { suivreChemin } from '../../assets/portail/fiche.js';

const classes = () => { const c = new Set(); return { c, add: (x) => c.add(x), remove: (x) => c.delete(x), toggle: (x, oui) => (oui ? c.add(x) : c.delete(x)) }; };
/** @param {boolean} reduit */
function monde(reduit = false) {
    const observateurs = [];
    globalThis.window = { matchMedia: () => ({ matches: reduit }) };
    globalThis.IntersectionObserver = window.IntersectionObserver = class {
        constructor(suite, options) { Object.assign(this, { suite, options, vus: new Set() }); observateurs.push(this); }
        observe(x) { this.vus.add(x); }
        unobserve(x) { this.vus.delete(x); }
        disconnect() { this.vus.clear(); }
    };
    const images = [{ loading: 'lazy' }, { loading: 'lazy' }];
    const chemin = { hidden: false, classList: classes(), children: [{ classList: classes() }, { classList: classes() }], querySelectorAll: () => images };
    return { observateurs, images, chemin };
}
const ALLUME = 'portail-fiche-pas--allume';

test('une étape s\'allume en arrivant, reste allumée au-dessus de l\'écran, s\'éteint si l\'on remonte', () => {
    const { observateurs, chemin } = monde();
    const arreter = suivreChemin({}, chemin);
    assert.ok(chemin.classList.c.has('portail-fiche-chemin--suivi'));
    const [target] = chemin.children;
    const voir = (isIntersecting, top) => observateurs[1].suite([{ target, isIntersecting, boundingClientRect: { top }, rootBounds: { top: 0 } }]);
    voir(false, 900);
    assert.ok(!target.classList.c.has(ALLUME));
    voir(true, 400);
    assert.ok(target.classList.c.has(ALLUME));
    voir(false, -500);
    assert.ok(target.classList.c.has(ALLUME), 'dépassée');
    voir(false, 900);
    assert.ok(!target.classList.c.has(ALLUME));
    arreter();
    assert.ok(!chemin.classList.c.has('portail-fiche-chemin--suivi'), 'tout redevient allumé');
    assert.deepEqual(observateurs.map((o) => o.vus.size), [0, 0]);
});

test('une image se charge quand on approche, pas avant', () => {
    const { observateurs, images, chemin } = monde();
    suivreChemin({}, chemin);
    observateurs[0].suite([{ target: images[0], isIntersecting: true }, { target: images[1], isIntersecting: false }]);
    assert.deepEqual(images.map((i) => i.loading), ['eager', 'lazy']);
});

test('mouvements réduits : tout est allumé, les images se chargent quand même ; sans chemin : rien', () => {
    const { observateurs, chemin } = monde(true);
    suivreChemin({}, chemin);
    assert.equal(chemin.classList.c.size, 0);
    assert.equal(observateurs.length, 1);
    const vide = monde();
    vide.chemin.hidden = true;
    suivreChemin({}, vide.chemin)();
    assert.equal(vide.observateurs.length, 0);
});

test('aperçu de l\'admin : réduit à la place disponible, jamais agrandi', () => {
    assert.equal(echelle(420, 375), 1);
    assert.equal(echelle(406, 812), 0.5);
});
