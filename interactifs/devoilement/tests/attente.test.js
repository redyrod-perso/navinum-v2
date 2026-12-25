// Page vide entre « Jouer seul » et la réponse du serveur (réseau lent, recette du 25/12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attendreLeRobot, attenteDuDepart } from '../src/affichage/attente.js';

function page(classe) {
    const enfants = [classe].map((classe) => ({ classe }));
    return {
        enfants,
        classList: { contains: (c) => c === classe },
        querySelector: (s) => enfants.find((e) => `.${e.classe}` === s) ?? null,
        append: (e) => { enfants.push(Object.assign(e, { remove: () => enfants.splice(enfants.indexOf(e), 1) })); },
    };
}
const creer = () => ({ classe: 'dv-attente' });

test('départ : un message, une seule fois, retiré si la partie ne part pas', () => {
    const app = page('dv-accueil-reseau');
    attenteDuDepart(app, true, creer);
    attenteDuDepart(app, true, creer);
    assert.deepEqual(app.enfants.map((e) => e.classe), ['dv-accueil-reseau', 'dv-attente']);
    attenteDuDepart(app, false, creer);
    assert.deepEqual(app.enfants.map((e) => e.classe), ['dv-accueil-reseau']);
});

test('page rechargée en pleine partie : « Chargement… » est déjà affiché', () => {
    const app = page('nv-doux');
    attenteDuDepart(app, true, creer);
    assert.equal(app.enfants.length, 1);
});

test('chaque changement de la partie met le message à jour', () => {
    const reseau = readFileSync(new URL('../src/partie/reseau.js', import.meta.url), 'utf8');
    assert.match(reseau, /function surPartie\(e\) \{\n    const r = jeu\.reseau;\n    attenteDuDepart\(app, e\.etape === 'en_cours' && !r\.commencee,/);
});

test('seul : la partie attend la réponse du serveur, et ne part pas si le départ échoue', (contexte) => {
    contexte.mock.timers.enable({ apis: ['setTimeout'] });
    const essai = { enCours: true, sansReponse: true, departs: 0 };
    const attendre = () => attendreLeRobot({ enCours: () => essai.enCours, sansReponse: () => essai.sansReponse, commencer: () => { essai.departs += 1; } });
    attendre();
    contexte.mock.timers.tick(3000);
    contexte.mock.timers.tick(5000);
    assert.equal(essai.departs, 0, 'pas de réponse : pas de partie');
    essai.enCours = false;
    contexte.mock.timers.tick(5000);
    assert.equal(essai.departs, 0, 'départ refusé');
    Object.assign(essai, { enCours: true, sansReponse: false });
    attendre();
    contexte.mock.timers.tick(3000);
    assert.equal(essai.departs, 1, 'réponse sans robot : on joue seul');
});
