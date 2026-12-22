/*
 * Bulle de la traversée repliable (#539) : « Continuer » à bord (seul, lanceur ou simple passager), rappel discret des
 * secondes restantes, rouverte à la fin de la traversée ; pas de « Continuer » pour une invitation ou un refus. Place
 * en bas de l'écran sur téléphone, à bord (styles.css).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ATTENTE_DEPART, bulleFerry, bulleTraversee, embarquementRefuse, embarquerCommun, lireFerry, lireFerryCommun, vueFerry,
} from '../src/logique/ferry.js';

const plan = JSON.parse(readFileSync(new URL('../src/scenes/marseille/plan.json', import.meta.url)));
const ferry = lireFerry(plan);
const [nord] = ferry.embarcaderes;
const T0 = 1_000_000;
const pres = { x: nord.passeur.x + 2, z: nord.passeur.z };

const bateau = (passagers = ['Léa']) => {
    let b = null;
    passagers.forEach((moi, i) => { b = embarquerCommun(b, { ferry, depuis: nord.id, moi, maintenant: T0 + i, destination: 0 }); });
    return lireFerryCommun(b, ferry, 0);
};

test('seul : « Continuer » proposé, la bulle repliée laisse un rappel des secondes restantes', () => {
    const seul = { texte: 'En route vers Place aux Huiles · 18 s', reste: 18, passer: () => {} };
    assert.deepEqual(bulleTraversee(seul, false), { continuer: true, replie: false, rappel: null });
    assert.deepEqual(bulleTraversee(seul, true), { continuer: true, replie: true, rappel: '18 s' });
});

test('à plusieurs, un passager qui ne peut pas passer a « Continuer » (sans « Passer ») ; à quai, le rappel dit le départ', () => {
    const fc = bateau(['Léa', 'Tom']);
    const enRoute = bulleFerry(vueFerry(fc, { ferry, moi: 'Tom', maintenant: T0 + ATTENTE_DEPART * 1000 + 2000 }), { ferry, maintenant: T0 });
    assert.equal(enRoute.action, null, 'Tom ne passe pas la traversée');
    assert.equal(bulleTraversee(enRoute, false).continuer, true);
    assert.match(bulleTraversee(enRoute, true).rappel, /^\d+ s$/);
    const aQuai = vueFerry(fc, { ferry, moi: 'Léa', maintenant: T0 + 2000 });
    assert.equal(aQuai.bouton, 'Partir');
    assert.equal(bulleTraversee(aQuai, true).rappel, `Départ ${aQuai.reste} s`);
});

test('invitation, refus : pas de « Continuer », jamais repliée (même si elle l’était)', () => {
    const invite = vueFerry(bateau(), { ferry, moi: 'Tom', maintenant: T0 + 2000, position: pres });
    assert.equal(invite.role, 'invite');
    assert.deepEqual(bulleTraversee(invite, true), { continuer: false, replie: false, rappel: null });
    const refus = bulleFerry(null, { ferry, embarquement: embarquementRefuse('parti', nord.id, T0), maintenant: T0 + 10 });
    assert.equal(bulleTraversee(refus, true).replie, false);
});

test('fin de la traversée : la bulle se rouvre, la suivante commence dépliée', () => {
    assert.deepEqual(bulleTraversee(null, true), { continuer: false, replie: false, rappel: null });
});

test('styles : à bord sur écran tactile, bulle et rappel en bas de l’écran (plus au-dessus de la mini-carte)', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.wt-jeu--carte\.wt-jeu--a-bord \.wt-traversee, \.wt-jeu--carte\.wt-jeu--a-bord \.wt-traversee-rappel \{\s*bottom: max\(var\(--nv-esp-3\)/);
    assert.match(css, /\.wt-traversee__continuer \{ min-height: 44px; \}/);
    assert.match(css, /\.wt-traversee-rappel \{[^}]*min-height: 44px;/);
});
