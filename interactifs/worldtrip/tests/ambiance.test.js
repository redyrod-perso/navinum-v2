import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AMBIANCE_NEUTRE, choisirAmbiance, couleursCiel, lireAmbiance } from '../src/logique/ambiance.js';
import config from '../vite.config.js';
import { CRANS, DEBUT_BRUME, decalageBrume, reculMaximal, reculNet } from '../src/logique/qualite.js';

const lirePlan = (ville) => JSON.parse(readFileSync(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url)));
const marseille = lirePlan('marseille');

test('ambiances de Marseille : quatre, déclarées par la configuration, « matin-rasant » par défaut (#680)', () => {
    assert.deepEqual(Object.keys(marseille.ambiances), ['apres-midi', 'midi', 'matin', 'matin-rasant']);
    assert.equal(choisirAmbiance(marseille).nom, 'matin-rasant');
    assert.equal(choisirAmbiance(marseille, 'matin').nom, 'matin');
    // `?ambiance=` inconnue : celle par défaut (pas d'erreur)
    assert.equal(choisirAmbiance(marseille, 'nuit').nom, 'matin-rasant');
    assert.equal(choisirAmbiance(marseille, 'constructor').nom, 'matin-rasant');
    // Chaque ambiance déclarée est complète telle quelle (aucune valeur ramenée aux bornes ni remplacée)
    for (const [nom, a] of Object.entries(marseille.ambiances)) {
        const lue = lireAmbiance(nom, a);
        assert.deepEqual(lue.tons, a.tons, nom);
        assert.deepEqual(lue.ciel, { couleur: null, ...a.ciel }, nom);
        assert.equal(lue.brume, a.brume, nom);
        assert.equal(lue.soleil.intensite, a.soleil.intensite, nom);
    }
});

test('scène sans ambiance : réglages d\'avant (neutre), même avec `?ambiance=`', () => {
    assert.deepEqual(choisirAmbiance({}), lireAmbiance('neutre'));
    assert.deepEqual(choisirAmbiance({ ambiances: {} }, 'matin'), lireAmbiance('neutre'));
    const n = lireAmbiance('neutre');
    assert.deepEqual(n.tons, AMBIANCE_NEUTRE.tons);
    assert.equal(n.soleil.intensite, 1.6);
    assert.equal(n.brume, 1);
});

test('configuration abîmée : valeurs bornées, manquantes complétées, soleil toujours au-dessus de l\'horizon', () => {
    const a = lireAmbiance('x', {
        soleil: { direction: [1, 0.5, 0], couleur: [2, 'rouge', 0.5], intensite: 99 },
        brume: 0.1, tons: { exposition: -1 }, ciel: { teinte: [1, 1], couleur: [10, 300, 0], clarte: 4 },
    });
    assert.ok(a.soleil.direction[1] < 0);
    assert.ok(Math.abs(Math.hypot(...a.soleil.direction) - 1) < 1e-9);
    assert.deepEqual(a.soleil.couleur, [1, AMBIANCE_NEUTRE.soleil.couleur[1], 0.5]);
    assert.equal(a.soleil.intensite, 4);
    assert.equal(a.brume, 0.5);
    assert.equal(a.tons.exposition, 0.3);
    assert.equal(a.tons.contraste, AMBIANCE_NEUTRE.tons.contraste);
    assert.deepEqual(a.ciel.teinte, [1, 1, 1]);
    assert.equal(a.ciel.couleur, null, 'couleur abîmée : celle de la scène');
    assert.equal(a.ciel.clarte, 1);
});

test('ciel : la scène qui déclare le sien l\'utilise, celle qui n\'en déclare pas garde celui du thème (#616)', () => {
    const neutre = lireAmbiance('neutre');
    const theme = [102, 51, 204];
    assert.deepEqual(couleursCiel({ couleurs: { ciel: [51, 102, 255] } }, neutre, theme).bleu, [0.2, 0.4, 1]);
    for (const plan of [{ couleurs: {} }, {}, { couleurs: { ciel: 'bleu' } }]) {
        assert.deepEqual(couleursCiel(plan, neutre, theme), { bleu: [0.4, 0.2, 0.8], horizon: [0.4, 0.2, 0.8] });
    }
    assert.deepEqual(couleursCiel({}, neutre, null).horizon, [1, 1, 1], 'ni scène ni thème : pas d\'erreur');
});

test('ciel : teinté, éclairci à l\'horizon ou remplacé par l\'ambiance, toujours borné à 1 (#616)', () => {
    const soleil = { couleur: [1, 0.8, 0.6] };
    const plan = { couleurs: { ciel: [102, 153, 255] } };
    const clair = couleursCiel(plan, lireAmbiance('x', { soleil, ciel: { clarte: 1, teinte: [1, 1, 2] } }));
    assert.deepEqual(clair.bleu, [0.4, 0.6, 1]);
    [1, 0.9, 0.8].forEach((v, i) => assert.ok(Math.abs(clair.horizon[i] - v) < 1e-9, 'blanc teinté pour moitié par le soleil'));
    assert.deepEqual(couleursCiel(plan, lireAmbiance('x', { ciel: { couleur: [204, 204, 204] } })).bleu, [0.8, 0.8, 0.8]);
});

test('Marseille et Bordeaux : ciel bleu à horizon clair l\'après-midi et à midi, gris le matin (#616)', () => {
    const ecart = ([r, , b]) => b - r;
    for (const plan of [marseille, lirePlan('bordeaux')]) {
        for (const nom of ['apres-midi', 'midi']) {
            const { bleu, horizon } = couleursCiel(plan, choisirAmbiance(plan, nom), [200, 200, 200]);
            assert.ok(ecart(bleu) > 0.25, `${nom} : bleu franc`);
            assert.ok(Math.min(...horizon) > 0.75 && ecart(horizon) < ecart(bleu) / 2, `${nom} : horizon clair`);
        }
        assert.ok(ecart(couleursCiel(plan, choisirAmbiance(plan, 'matin')).bleu) < 0.1, 'matin : gris');
    }
});

test('brume plus proche (matin) : le recul net raccourcit, la brume recule davantage, le personnage reste net (#525)', () => {
    const matin = choisirAmbiance(marseille, 'matin');
    for (const c of CRANS) {
        assert.ok(reculNet(c, 1, matin.brume) < reculNet(c, 1), c.nom);
        const max = reculMaximal(c);
        assert.ok(decalageBrume(max, c, 1, matin.brume) >= decalageBrume(max, c, 1), c.nom);
        const debut = c.distance * DEBUT_BRUME * matin.brume + decalageBrume(max, c, 1, matin.brume);
        assert.ok(max < debut, c.nom);
    }
});

// Latitude de chaque ville : le soleil du « Matin rasant » (#680) doit y passer un matin de la saison froide
const VILLES = { bordeaux: 44.84, marseille: 43.3, nantes: 47.22 };
const rad = Math.PI / 180;

test('« Matin rasant » (#680) : l\'ambiance par défaut des trois villes, l\'après-midi reste disponible', () => {
    for (const ville of Object.keys(VILLES)) {
        const plan = lirePlan(ville);
        assert.equal(choisirAmbiance(plan).nom, 'matin-rasant', ville);
        assert.equal(choisirAmbiance(plan, 'apres-midi').nom, 'apres-midi', ville);
        const lue = choisirAmbiance(plan, 'matin-rasant');
        const { titre, ...a } = plan.ambiances['matin-rasant'];
        assert.equal(titre, 'Matin rasant');
        assert.equal(lue.nom, 'matin-rasant', ville);
        // Rien n'est ramené aux bornes
        for (const cle of ['hemisphere', 'environnement', 'brume', 'ombres', 'tons']) assert.deepEqual(lue[cle], a[cle], `${ville}, ${cle}`);
        assert.equal(lue.soleil.intensite, a.soleil.intensite);
        // Une façade à l'ombre reste lisible : au moins autant de lumière diffuse que l'après-midi
        const jour = choisirAmbiance(plan, 'apres-midi');
        assert.ok(lue.hemisphere >= jour.hemisphere && lue.environnement >= jour.environnement, ville);
    }
});

test('« Matin rasant » (#680) : soleil bas, à une place où il passe vraiment, un matin d\'octobre à mars', () => {
    for (const [ville, latitude] of Object.entries(VILLES)) {
        const [x, y, z] = choisirAmbiance(lirePlan(ville), 'matin-rasant').soleil.direction; // x vers l'est, z vers le sud
        const hauteur = Math.asin(-y) / rad;
        assert.ok(hauteur > 15 && hauteur < 30, `${ville} : ${hauteur}°`);
        assert.ok(x < 0, `${ville} : lumière venue de l'est`);
        // Déclinaison du soleil pour cette hauteur et cet azimut : -23,4° (décembre) à 0° (équinoxe)
        const declinaison = Math.asin(Math.sin(latitude * rad) * -y + Math.cos(latitude * rad) * z) / rad;
        assert.ok(declinaison > -23.4 && declinaison < 0, `${ville} : ${declinaison}°`);
    }
});

test('build : chaque ville retrouve toutes ses ambiances, les communes n\'étant gardées qu\'une fois', () => {
    const notice = config.plugins.find((p) => p.name === 'worldtrip-sans-notice');
    const livrer = (ville) => JSON.parse(notice.transform(JSON.stringify(lirePlan(ville)), `/src/scenes/${ville}/plan.json`).code);
    const { ambiances } = livrer('bordeaux');
    for (const ville of ['marseille', 'nantes']) {
        const livree = livrer(ville).ambiances;
        assert.deepEqual(Object.keys(livree), ['matin-rasant'], ville);
        assert.deepEqual({ ...ambiances, ...livree }, lirePlan(ville).ambiances, ville); // ce que fait src/scenes/index.js
    }
});
