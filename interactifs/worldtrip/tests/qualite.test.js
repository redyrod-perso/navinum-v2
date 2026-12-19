import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BUDGETS, CRANS, DEBUT_BRUME, cran, cranDepart, depassements, niveauEchelle, plafondIps, reculMaximal, surveillerDebit,
} from '../src/logique/qualite.js';
import { DISTANCE_MAX, DISTANCE_MONTEE } from '../src/logique/camera.js';

/** Simule `secondes` de rendu à `ips` images par seconde ; rend les crans annoncés. */
function rendre(surveillance, depuis, secondes, ips) {
    const annonces = [];
    const pas = 1000 / ips;
    let t = depuis;
    for (; t < depuis + secondes * 1000; t += pas) {
        const nouveau = surveillance.image(t);
        if (nouveau) annonces.push({ t, nom: nouveau.nom });
    }
    return { annonces, fin: t };
}

test('départ : haute sur ordinateur, basse sur téléphone, ou le réglage du joueur', () => {
    assert.equal(cranDepart('auto', false).nom, 'haute');
    assert.equal(cranDepart('auto', true).nom, 'basse');
    assert.equal(cranDepart('haute', true).nom, 'haute');
    assert.equal(cranDepart('basse', false).nom, 'basse');
    assert.equal(plafondIps(true), 30);
    assert.equal(plafondIps(false), 0);
});

test('chaque cran allège le rendu', () => {
    for (let i = 1; i < CRANS.length; i++) {
        assert.ok(CRANS[i].densite < CRANS[i - 1].densite);
        assert.ok(CRANS[i].distance < CRANS[i - 1].distance);
    }
});

test('résolution de rendu : bornée par la densité de l’écran et par le cran', () => {
    assert.equal(niveauEchelle(cran('haute'), 3), 1 / 2);
    assert.equal(niveauEchelle(cran('basse'), 3), 1);
    assert.equal(niveauEchelle(cran('haute'), 1), 1);
    assert.equal(niveauEchelle(cran('basse'), 1), 1); // un écran de densité 1 reste net en « basse »
    assert.equal(niveauEchelle(cran('minimale'), 1), 1 / 0.75);
    assert.equal(niveauEchelle(cran('moyenne'), undefined), 1);
});

test('à 60 i/s, ou à 30 i/s plafonnés, rien ne baisse', () => {
    assert.deepEqual(rendre(surveillerDebit(), 0, 20, 60).annonces, []);
    assert.deepEqual(rendre(surveillerDebit({ mobile: true }), 0, 20, 29.5).annonces, []);
});

test('sous 30 i/s pendant 3 s : un cran de moins, puis encore 3 s avant le suivant', () => {
    const s = surveillerDebit();
    const { annonces } = rendre(s, 0, 10, 20);
    assert.deepEqual(annonces.map((a) => a.nom), ['moyenne', 'basse', 'minimale']);
    assert.ok(annonces[0].t >= 3000 && annonces[0].t < 4100, `première baisse à ${annonces[0].t}`);
    assert.ok(annonces[1].t - annonces[0].t >= 3000);
    assert.equal(s.cran.nom, 'minimale');
    // Plus rien en dessous du dernier cran
    assert.deepEqual(rendre(s, 10000, 10, 10).annonces, []);
});

test('une lenteur passagère (moins de 3 s) ne baisse pas la qualité', () => {
    const s = surveillerDebit();
    let r = rendre(s, 0, 2, 15);
    r = rendre(s, r.fin, 3, 60);
    r = rendre(s, r.fin, 2, 15);
    assert.deepEqual(r.annonces, []);
    assert.equal(s.cran.nom, 'haute');
});

test('réglage manuel : jamais de baisse ; reprise après un onglet caché : la pause ne compte pas', () => {
    assert.deepEqual(rendre(surveillerDebit({ reglage: 'haute' }), 0, 10, 10).annonces, []);
    const s = surveillerDebit();
    rendre(s, 0, 2, 60);
    s.reprendre();
    // Première image après 60 s d'onglet caché : pas une fenêtre lente
    assert.equal(s.image(62000), null);
    assert.deepEqual(rendre(s, 62016, 5, 60).annonces, []);
});

test('le recul maximal de la caméra est borné par cran : le personnage reste net devant la brume (#521)', () => {
    const recul = Object.fromEntries(CRANS.map((c) => [c.nom, reculMaximal(c)]));
    assert.equal(recul.haute, DISTANCE_MAX);
    assert.ok(recul.basse < DISTANCE_MAX && recul.minimale < recul.basse, JSON.stringify(recul));
    for (const vue of [1, 3]) {
        for (const c of CRANS) {
            const max = reculMaximal(c, vue);
            assert.ok(max <= DISTANCE_MAX, `${c.nom} × ${vue}`);
            assert.ok(max > DISTANCE_MONTEE, `${c.nom} × ${vue} : la vue d'ensemble reste possible`);
            // Le personnage est bien avant le début de la brume (à 70 % au plus)
            assert.ok(max <= 0.7 * c.distance * vue * DEBUT_BRUME, `${c.nom} × ${vue} : ${max} m`);
        }
    }
    // Les crans légers restent bornés même avec une grande distance d'affichage (plan.vue de Marseille)
    assert.ok(reculMaximal(cran('basse'), 3) < DISTANCE_MAX);
    assert.ok(reculMaximal(cran('minimale'), 3) < reculMaximal(cran('basse'), 3));
});

test('effets par cran (#520) : ciel et lumière d’environnement partout, eau animée en haute et moyenne seulement', () => {
    for (const c of CRANS) assert.equal(c.ciel, true, `${c.nom} : le ciel ne coûte presque rien, il est dans tous les crans`);
    assert.deepEqual(CRANS.filter((c) => c.effets).map((c) => c.nom), ['haute', 'moyenne']);
});

test('?qualite= force n’importe lequel des quatre crans (mesures, #520)', () => {
    for (const c of CRANS) assert.equal(cranDepart(c.nom, true).nom, c.nom);
    assert.equal(cranDepart('inconnu', true).nom, 'basse');
});

test('budgets des crans basse et minimale (#520) : minimale plus serrée, dépassements signalés', () => {
    for (const k of ['appels', 'triangles', 'textures']) assert.ok(BUDGETS.minimale[k] <= BUDGETS.basse[k], k);
    assert.deepEqual(depassements('basse', { appels: 251, triangles: 10, textures: 10 }), ['appels']);
    assert.deepEqual(depassements('basse', BUDGETS.basse), [], 'le budget lui-même est permis');
    assert.deepEqual(depassements('haute', { appels: 1e9 }), [], 'pas de budget en haute');
});

test('budgets (#520) : les mesures de référence du parcours tiennent dans le budget de leur cran', () => {
    const reference = JSON.parse(readFileSync(new URL('../outils/mesure/reference.json', import.meta.url), 'utf8'));
    let verifiees = 0;
    for (const serie of reference.series) {
        for (const r of serie.resultats) {
            assert.equal(r.cran, serie.cran, `${serie.nom} / ${r.etape} : mesuré au cran annoncé`);
            assert.deepEqual(depassements(r.cran, r), [], `${serie.nom} / ${r.etape}`);
            if (BUDGETS[r.cran]) verifiees++;
        }
    }
    assert.ok(verifiees >= 10, 'basse et minimale mesurées en chaque lieu');
});
