/*
 * Ciel et éclairage d'environnement (#520, src/logique/ciel.js) : l'horizon a la couleur de la brume, le zénith est
 * tiré du bleu de la scène, le soleil est le point le plus clair, les nuages sont fixes et sans couture, la carte d'environnement est
 * plus sombre sous l'horizon.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    TAILLE_CIEL, couleurCiel, directionCube, facesEnvironnement, imageCiel, nuageEn, reglagesCiel, zenithDe,
} from '../src/logique/ciel.js';

const BRUME = [0.72, 0.84, 0.92];
const r = reglagesCiel({ horizon: BRUME, soleil: [0.4, 1, -0.5] });
const proche = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);

test('ciel : l’horizon a exactement la couleur de la brume, le zénith est plus sombre et plus bleu', () => {
    assert.ok(proche(couleurCiel([1, 0, 0], r, { avecNuages: false }), BRUME), 'le décor se fond dans le ciel au loin');
    assert.ok(proche(couleurCiel([0, -0.5, 0.86], r), BRUME), 'sous l’horizon : la brume');
    const z = zenithDe(BRUME);
    assert.ok(z.every((v, i) => v < BRUME[i]));
    assert.ok(z[2] - z[0] > BRUME[2] - BRUME[0], 'plus saturé');
    const haut = couleurCiel([-0.4, 0.95, 0.3].map((v, _, a) => v / Math.hypot(...a)), r, { avecNuages: false });
    assert.ok(haut[0] < BRUME[0], 'le bleu s’approfondit en montant');
});

test('ciel : zénith tiré du bleu de la scène, franc dès 25° de hauteur, sous un horizon plus clair (#616)', () => {
    const bleu = [0.62, 0.8, 0.93];
    const s = reglagesCiel({ horizon: [0.8, 0.88, 0.89], bleu, soleil: [-0.8, 0.4, 0.3] });
    assert.deepEqual(s.zenith, zenithDe(bleu));
    const a = (degres) => couleurCiel([Math.cos((degres * Math.PI) / 180), Math.sin((degres * Math.PI) / 180), 0], s, { avecNuages: false });
    assert.ok(proche(a(0), s.horizon));
    assert.ok(a(25)[0] < (s.horizon[0] + s.zenith[0]) / 2, 'plus près du zénith que de l’horizon');
});

test('ciel : le soleil est le point le plus clair, le halo décroît en s’en éloignant', () => {
    const vers = r.soleil;
    const soleil = couleurCiel(vers, r, { avecNuages: false });
    assert.ok(soleil.every((v) => v > 0.95));
    const loin = couleurCiel([-vers[0], vers[1], -vers[2]], r, { avecNuages: false });
    assert.ok(loin[0] < soleil[0]);
    // Autour du disque, le bleu n'est jamais saturé avant le rouge : pas de liseré cyan (#616)
    const face = reglagesCiel({ horizon: BRUME, soleil: [1, 0, 0] });
    for (let a = 0.02; a < 0.4; a += 0.02) {
        const [rouge, , bleu] = couleurCiel([Math.cos(a), Math.sin(a), 0], face, { avecNuages: false });
        assert.ok(bleu < 0.99 || rouge > 0.95, `à ${a.toFixed(2)} rad : rouge ${rouge}, bleu ${bleu}`);
    }
});

test('ciel : nuages fixes (graine), sans couture en longitude, effacés à l’horizon', () => {
    assert.equal(nuageEn(0.3, 0.7), nuageEn(0.3, 0.7));
    assert.ok(Math.abs(nuageEn(0, 0.5) - nuageEn(1, 0.5)) < 1e-9, 'longitude 0 = longitude 1');
    const sans = reglagesCiel({ horizon: BRUME, soleil: [0, -1, 0], nuages: 0 });
    const avec = reglagesCiel({ horizon: BRUME, soleil: [0, -1, 0], nuages: 1 });
    // Au ras de l’horizon, ciel identique avec ou sans nuages
    assert.ok(proche(couleurCiel([1, 0.001, 0], avec), couleurCiel([1, 0.001, 0], sans), 1e-3));
    // Plus haut, un ciel couvert est plus clair qu'un ciel nu
    let ecart = 0;
    for (let k = 0; k < 64; k++) {
        const a = (k / 64) * 2 * Math.PI;
        const d = [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8];
        ecart += couleurCiel(d, avec)[0] - couleurCiel(d, sans)[0];
    }
    assert.ok(ecart > 0);
});

test('ciel : image équirectangulaire (zénith en haut) et carte d’environnement plus sombre sous l’horizon', () => {
    const image = imageCiel(r, { largeur: 16, hauteur: 8 });
    assert.equal(image.length, 16 * 8 * 4);
    assert.ok(image[2] < image[(7 * 16) * 4 + 2], 'ligne du haut (zénith) plus sombre que la brume du bas');
    assert.equal(TAILLE_CIEL.largeur * TAILLE_CIEL.hauteur * 4, 524288, '0,5 Mo');
    // Faces du cube : chaque direction est unitaire et pointe vers sa face
    assert.ok(proche(directionCube(2, 0, 0), [0, 1, 0]));
    assert.ok(proche(directionCube(3, 0, 0), [0, -1, 0]));
    assert.ok(proche(directionCube(4, 0, 0), [0, 0, 1]));
    const faces = facesEnvironnement(r, 4);
    assert.equal(faces.length, 6);
    const moyenne = (f) => f.reduce((s, v, i) => (i % 4 === 3 ? s : s + v), 0);
    assert.ok(moyenne(faces[3]) < moyenne(faces[2]), 'le sol (−y) renvoie moins de lumière que le ciel (+y)');
});
