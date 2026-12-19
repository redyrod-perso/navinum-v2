import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BUDGETS, CRANS, DEBUT_BRUME, cran, cranDepart, depassements, estDisqueOmbre, niveauEchelle, pasOmbre, plafondIps, reculMaximal, reglagesRendu,
    sansPostTraitement, surveillerDebit,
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
    const { annonces } = rendre(s, 0, 13, 20);
    // #520 : la première baisse coupe le post-traitement (même cran), puis les crans descendent
    assert.deepEqual(annonces.map((a) => a.nom), ['haute', 'moyenne', 'basse', 'minimale']);
    assert.ok(annonces[0].t >= 3000 && annonces[0].t < 4100, `première baisse à ${annonces[0].t}`);
    assert.ok(annonces[1].t - annonces[0].t >= 3000);
    assert.equal(s.cran.nom, 'minimale');
    // Plus rien en dessous du dernier cran
    assert.deepEqual(rendre(s, 13000, 10, 10).annonces, []);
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

test('ombres et post-traitement (#520, partie 2) : en haute et moyenne seulement', () => {
    assert.deepEqual(CRANS.filter((c) => c.ombres).map((c) => c.nom), ['haute', 'moyenne']);
    assert.deepEqual(CRANS.filter((c) => c.post).map((c) => c.nom), ['haute', 'moyenne']);
    for (const nom of ['basse', 'minimale']) assert.deepEqual(reglagesRendu(cran(nom)), { ombres: null, post: null });
    const haute = reglagesRendu(cran('haute'));
    assert.ok(haute.post.aces && haute.post.ssao && haute.post.halo);
    assert.ok(haute.post.msaa > 1 || haute.post.fxaa, 'anticrénelage');
    const moyenne = reglagesRendu(cran('moyenne'));
    assert.ok(moyenne.post.aces && (moyenne.post.msaa > 1 || moyenne.post.fxaa));
    assert.ok(!moyenne.post.ssao && !moyenne.post.halo, 'moyenne : ni occlusion à l’écran ni halo');
    assert.ok(moyenne.ombres.taille < haute.ombres.taille && moyenne.ombres.etendue <= haute.ombres.etendue);
});

test('mouvements réduits : pas de halo (il suit le scintillement de l’eau), le reste demeure', () => {
    const r = reglagesRendu(cran('haute'), true);
    assert.equal(r.post.halo, false);
    assert.ok(r.post.aces && r.post.ssao && r.ombres);
    assert.equal(cran('haute').post.halo, true, 'le cran lui-même n’est pas modifié');
});

test('la baisse automatique coupe d’abord le post-traitement, qui ne revient plus', () => {
    const s = surveillerDebit();
    const crans = [];
    let t = 0;
    for (; t < 20000; t += 50) {
        const n = s.image(t);
        if (n) crans.push(n);
    }
    assert.equal(crans[0].nom, 'haute');
    assert.equal(crans[0].post, null);
    assert.ok(crans[0].ombres, 'les ombres restent à la première baisse');
    assert.equal(crans[1].nom, 'moyenne');
    assert.equal(crans[1].post, null, 'pas de retour du post-traitement en moyenne');
    assert.ok(crans[1].ombres);
    assert.deepEqual(sansPostTraitement(cran('basse')).post, null);
    // Réglage manuel : rien ne change, post-traitement compris
    const manuel = surveillerDebit({ reglage: 'haute' });
    for (let u = 0; u < 20000; u += 50) assert.equal(manuel.image(u), null);
    assert.ok(manuel.cran.post);
});

test('carte d’ombre : pas d’un texel, sous 3 cm', () => {
    for (const c of CRANS.filter((k) => k.ombres)) {
        assert.equal(pasOmbre(c.ombres), c.ombres.etendue / c.ombres.taille);
        assert.ok(pasOmbre(c.ombres) < 0.035, c.nom);
    }
});

test('disques d’ombre peints (personnage, compagnon, objets, copies) reconnus, et rien d’autre', () => {
    for (const nom of ['ombre-personnage', 'ombre-compagnon', 'ombre', 'pnj-3-ombre-personnage', 'objet-pain-ombre']) {
        assert.ok(estDisqueOmbre(nom), nom);
    }
    for (const nom of ['vetement', 'ombrelle', 'pnj-3-peau', 'sombre', '', undefined]) assert.ok(!estDisqueOmbre(nom), String(nom));
});
