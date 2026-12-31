import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BUDGETS, CRANS, DEBUT_BRUME, PROCHE_MIN, RECUL_ENSEMBLE, brumeDe, cran, decalageBrume, reculNet, cranDepart, dallesDe, depassements, estDisqueOmbre, lointainPermis, niveauEchelle, pasOmbre, plafondIps, reculMaximal, reglagesRendu,
    sansPostTraitement, surveillerDebit,
} from '../src/logique/qualite.js';
import { DALLE_PROCHE } from '../src/logique/dalles.js';
import { DISTANCE_ENSEMBLE, DISTANCE_MAX, DISTANCE_MONTEE } from '../src/logique/camera.js';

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
    const { annonces } = rendre(s, 0, 16.5, 20);
    // #683 : d'abord le détail au loin ; #520 : puis le post-traitement (même cran), puis les crans descendent
    assert.deepEqual(annonces.map((a) => a.nom), ['haute', 'haute', 'moyenne', 'basse', 'minimale']);
    assert.ok(annonces[0].t >= 3000 && annonces[0].t < 4100, `première baisse à ${annonces[0].t}`);
    assert.ok(annonces[1].t - annonces[0].t >= 3000);
    assert.equal(s.cran.nom, 'minimale');
    // Plus rien en dessous du dernier cran
    assert.deepEqual(rendre(s, 17000, 10, 10).annonces, []);
});

test('une lenteur passagère (moins de 3 s) ne baisse pas la qualité', () => {
    const s = surveillerDebit();
    let r = rendre(s, 0, 2, 15);
    r = rendre(s, r.fin, 3, 60);
    r = rendre(s, r.fin, 2, 15);
    assert.deepEqual(r.annonces, []);
    assert.equal(s.cran.nom, 'haute');
});

test('détail au loin (#683) : première chose retirée, même en réglage manuel, et il ne revient plus', () => {
    assert.deepEqual(CRANS.map((c) => c.lointain), [true, true, true, false], 'téléphone (#715) : « basse » aussi, pas « minimale »');
    for (const reglage of ['auto', 'haute']) {
        const s = surveillerDebit({ reglage });
        assert.equal(s.cran.lointain, true);
        rendre(s, 0, 4, 20);
        assert.deepEqual({ ...s.cran, lointain: true }, cran('haute'), `${reglage} : rien d’autre ne baisse d’abord`);
        assert.equal(s.cran.lointain, false);
        rendre(s, 4050, 30, 20);
        assert.equal(s.cran.lointain, false, reglage);
        assert.equal(s.cran.nom, reglage === 'auto' ? 'minimale' : 'haute');
    }
    assert.equal(cran('haute').lointain, true, 'le cran lui-même n’est pas modifié');
});

test('?lointain= (#683) : détail au loin essayé sur un téléphone, ou retiré d’un ordinateur ; retiré aussi s’il ralentit', () => {
    const tel = surveillerDebit({ mobile: true, lointain: true });
    assert.equal(tel.cran.nom, 'basse');
    assert.equal(tel.cran.lointain, true);
    const { annonces } = rendre(tel, 0, 4, 20);
    assert.deepEqual(annonces.map((a) => a.nom), ['basse']);
    assert.equal(tel.cran.lointain, false);
    assert.equal(surveillerDebit({ lointain: false }).cran.lointain, false);
    assert.equal(surveillerDebit({ mobile: true, lointain: false }).cran.lointain, false);
});

test('téléphone (#715) : détail au loin par défaut, premier retiré, jamais remis ; « minimale » ne l’a pas', () => {
    const s = surveillerDebit({ mobile: true });
    assert.equal(s.cran.nom, 'basse');
    assert.equal(s.cran.lointain, true);
    let r = rendre(s, 0, 4, 20);
    assert.deepEqual({ ...s.cran, lointain: true }, cran('basse'), 'rien d’autre ne baisse d’abord');
    assert.equal(s.cran.lointain, false);
    r = rendre(s, r.fin, 60, 30);
    assert.deepEqual(r.annonces, [], 'l’image redevenue fluide ne le ramène pas');
    assert.equal(s.cran.lointain, false);
    rendre(s, r.fin, 4, 20);
    assert.equal(s.cran.nom, 'minimale');
    assert.equal(s.cran.lointain, false);
});

test('petits téléphones (#715) : rien si la mémoire est faible, les données économisées ou la connexion lente', () => {
    const quatreG = { effectiveType: '4g', saveData: false };
    assert.ok(lointainPermis(true, { deviceMemory: 8, connection: quatreG }));
    assert.ok(lointainPermis(true, { deviceMemory: 4, connection: quatreG }));
    assert.ok(lointainPermis(true, {}), 'rien d’annoncé (iPhone) : permis');
    assert.ok(!lointainPermis(true, { deviceMemory: 2, connection: quatreG }));
    assert.ok(!lointainPermis(true, { deviceMemory: 8, connection: { ...quatreG, saveData: true } }));
    for (const effectiveType of ['slow-2g', '2g', '3g']) assert.ok(!lointainPermis(true, { deviceMemory: 8, connection: { effectiveType } }), effectiveType);
    assert.ok(lointainPermis(false, { deviceMemory: 2 }), 'ordinateur : inchangé');
});

test('brume (#683) : celle de la ville, cran par cran ; sinon, la distance du cran', () => {
    const plan = { vue: 7, brume: { haute: [900, 1800] } };
    assert.deepEqual(brumeDe(plan, cran('haute')), { debut: 900, distance: 1800, proche: 1120 });
    assert.deepEqual(brumeDe(plan, cran('haute'), 0.7), { debut: 630, distance: 1800, proche: 1120 }, 'matin brumeux');
    assert.deepEqual(brumeDe(plan, cran('minimale')), { debut: 192.5, distance: 385, proche: 385 });
    assert.deepEqual(brumeDe({}, cran('haute')), { debut: 80, distance: 160, proche: 160 });
    for (const ville of ['bordeaux', 'marseille', 'nantes', 'paris']) {
        const p = JSON.parse(readFileSync(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url), 'utf8'));
        for (const [nom, [debut, fin]] of Object.entries(p.brume)) {
            const avant = brumeDe({ vue: p.vue }, cran(nom));
            assert.equal(cran(nom).nom, nom, `${ville} : cran inconnu`);
            assert.ok(debut > avant.debut && fin > avant.distance && fin >= 1.5 * debut, `${ville}, ${nom} : repoussée, et toujours douce`);
        }
    }
});

test('enveloppe d’une ville (#757) : plus serrée si son plan le demande, jamais plus large que le cran, rien sans budget', () => {
    const basse = cran('basse');
    assert.deepEqual(dallesDe({}, basse), basse.dalles);
    assert.deepEqual(dallesDe({ dalles: { basse: { triangles: 100000 } } }, basse), { appels: basse.dalles.appels, triangles: 100000 });
    const proche = (v) => dallesDe({ dalles: { basse: { proche: v } } }, basse).proche;
    assert.deepEqual([100, 10, 999, 'x', 0].map(proche), [100, PROCHE_MIN, DALLE_PROCHE, undefined, undefined]);
    for (const abime of [9e9, -5, 0, 'x', null]) assert.deepEqual(dallesDe({ dalles: { basse: { triangles: abime } } }, basse), basse.dalles);
    assert.equal(dallesDe({ dalles: { haute: { triangles: 5 } } }, cran('haute')), null);
});

test('réglage manuel : jamais de baisse ; reprise après un onglet caché : la pause ne compte pas', () => {
    assert.deepEqual(rendre(surveillerDebit({ reglage: 'haute', lointain: false }), 0, 10, 10).annonces, []);
    const s = surveillerDebit();
    rendre(s, 0, 2, 60);
    s.reprendre();
    // Première image après 60 s d'onglet caché : pas une fenêtre lente
    assert.equal(s.image(62000), null);
    assert.deepEqual(rendre(s, 62016, 5, 60).annonces, []);
});

test('dézoom (#525) : vue de dessus bien au-delà de l’ancienne vue d’ensemble, plus courte dans les crans légers', () => {
    const recul = Object.fromEntries(CRANS.map((c) => [c.nom, reculMaximal(c)]));
    assert.equal(recul.haute, DISTANCE_MAX);
    // Avant #525 : 30, 30, 20 et 14 m (trop court pour se repérer, recette du 19/12)
    assert.ok(recul.minimale >= 40 && recul.basse >= 55, JSON.stringify(recul));
    assert.ok(recul.minimale < recul.basse && recul.basse < recul.moyenne && recul.moyenne <= recul.haute);
    for (const c of CRANS) assert.ok(reculMaximal(c) > DISTANCE_ENSEMBLE && reculMaximal(c) <= DISTANCE_MAX, c.nom);
    // Petite scène (marché de 29 m, village de 35 m) : pas de vide autour, la vue d'ensemble de 30 m reste possible
    assert.equal(RECUL_ENSEMBLE, DISTANCE_ENSEMBLE);
    assert.equal(reculMaximal(cran('haute'), 29.2), 30);
    assert.equal(reculMaximal(cran('haute'), 35), 35);
    assert.equal(reculMaximal(cran('minimale'), 1700), 40);
    assert.ok(reculMaximal(cran('minimale'), 10) > DISTANCE_MONTEE);
});

test('dézoom (#525) : la brume recule avec la caméra au-delà du recul net, le personnage reste net', () => {
    for (const vue of [1, 3]) {
        for (const c of CRANS) {
            const net = reculNet(c, vue);
            // Recul net : le personnage est à 60 % au plus du début de la brume (#521)
            assert.ok(net <= 0.7 * c.distance * vue * DEBUT_BRUME, `${c.nom} × ${vue}`);
            // Jeu ordinaire : brume inchangée (fluidité de #520 intacte)
            assert.equal(decalageBrume(Math.min(net, 5), c, vue), 0);
            // Au recul maximal : le personnage reste avant le début de la brume décalée
            const max = reculMaximal(c);
            const debut = c.distance * vue * DEBUT_BRUME + decalageBrume(max, c, vue);
            assert.ok(max < debut, `${c.nom} × ${vue} : ${max} m < ${debut} m`);
        }
    }
    // Grandes villes (plan.vue 7) : la brume ne bouge même pas au recul maximal, dans aucun cran
    for (const c of CRANS) assert.equal(decalageBrume(reculMaximal(c), c, 7), 0, c.nom);
});

test('grandes villes (#593) : l’autre rive du port est nette, sur ordinateur comme sur téléphone', () => {
    for (const ville of ['marseille', 'bordeaux']) {
        const plan = JSON.parse(readFileSync(new URL(`../src/scenes/${ville}/plan.json`, import.meta.url), 'utf8'));
        const debut = (nom, ambiance) => brumeDe(plan, cran(nom), plan.ambiances[ambiance].brume).debut;
        // De l'hôtel de ville au quai de Rive-Neuve : environ 300 m. Avant : 216 m en haute, 108 m en basse.
        for (const nom of ['haute', 'moyenne', 'basse']) assert.ok(debut(nom, plan.ambiance) >= 300, `${ville}, ${nom} : ${debut(nom, plan.ambiance)} m`);
        assert.ok(debut('minimale', plan.ambiance) >= 190, `${ville}, minimale`);
        // « Matin brumeux » reste plus brumeux que les autres ambiances
        for (const autre of ['apres-midi', 'midi']) assert.ok(debut('haute', 'matin') < 0.8 * debut('haute', autre), `${ville}, ${autre}`);
    }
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
    const s = surveillerDebit({ lointain: false }); // le détail au loin, retiré avant lui (#683), a son test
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
    const manuel = surveillerDebit({ reglage: 'haute', lointain: false });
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
