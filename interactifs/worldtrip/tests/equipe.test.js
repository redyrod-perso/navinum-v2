import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    BATTEMENT_VIE, RienAEcrire, VOYAGE, avecAvatar, avecVie, couleurDuRang, creerSuivi, encoderPosition, estVoyage,
    initiale, lirePosition, lireVoyageCommun, membresDeLEquipe, memeLieu, partirEnsemble, suivreStatuts, texteEvenement,
} from '../src/logique/equipe.js';
import { ID_MISSION } from '../src/logique/missions.js';

const limites = { minX: -14.6, maxX: 14.6, minZ: -14.6, maxZ: 14.6 };

test('la partie de voyage se reconnaît à sa variante, jamais confondue avec une mission solo', () => {
    assert.equal(estVoyage({ variante: VOYAGE }), true);
    assert.equal(estVoyage({ variante: 'etal-de-rosa' }), false);
    assert.equal(estVoyage(null), false);
    assert.equal(ID_MISSION.test(VOYAGE), false);
});

test('position : encodée en entiers, relue à l’identique et bornée à la scène', () => {
    const d = encoderPosition({ x: 1.234, z: -5.678, angle: 7, allure: 'course' }, 1, 'marche');
    assert.deepEqual(d, { x: 123, z: -568, a: Math.round((7 - 2 * Math.PI) * 1000), m: 2, d: 1, s: 'marche' });
    assert.ok(JSON.stringify(d).length < 60);
    const p = lirePosition(d, limites);
    assert.equal(p.x, 1.23);
    assert.equal(p.z, -5.68);
    assert.equal(p.allure, 'course');
    assert.equal(p.destination, 1);
    assert.equal(p.scene, 'marche');
    assert.ok(Math.abs(p.angle - (7 - 2 * Math.PI)) < 0.001);
    assert.equal(lirePosition({ ...d, x: 99999 }, limites).x, 14.6);
    assert.equal(lirePosition({ ...d, m: 9 }, limites).allure, 'repos');
});

test('position : un coéquipier n’est dans mon lieu qu’à la même destination et dans la même scène (#591)', () => {
    const recue = (destination, scene) => lirePosition(encoderPosition({ x: 0, z: 0, angle: 0, allure: 'repos' }, destination, scene), limites);
    const ici = { destination: 0, scene: 'marche' };
    assert.equal(memeLieu(recue(0, 'marche'), ici), true);
    assert.equal(memeLieu(recue(1, 'marche'), ici), false);
    assert.equal(memeLieu(recue(0, 'port'), ici), false, 'même rang, autre ville');
    assert.equal(memeLieu(recue(0, undefined), ici), false, 'scène inconnue');
    assert.equal(memeLieu(recue(0, 12), { destination: 0, scene: null }), false);
});

test('position : données d’un autre navigateur invalides refusées', () => {
    for (const mauvais of [null, 'x', { x: 'a', z: 0, a: 0, d: 0 }, { x: 0, z: 0, a: 0 }, { x: 0, z: 0, a: 0, d: -1 }, { x: 0, z: 0, a: 0, d: 1.5 }]) {
        assert.equal(lirePosition(mauvais, limites), null, JSON.stringify(mauvais));
    }
});

test('interpolation : mouvement continu entre deux positions, angle par le plus court chemin', () => {
    const s = creerSuivi({ delai: 100 });
    assert.equal(s.position(0), null);
    s.recevoir({ x: 0, z: 0, angle: 3, allure: 'marche' }, 0);
    s.recevoir({ x: 1, z: 0, angle: -3, allure: 'marche' }, 250);
    const milieu = s.position(225); // 125 ms après la première, affichée 100 ms en retard
    assert.ok(Math.abs(milieu.x - 0.5) < 1e-9);
    // de 3 à -3 rad : on passe par π (0,28 rad), pas par 0 (6 rad)
    assert.ok(Math.abs(Math.abs(milieu.angle) - Math.PI) < 0.01);
    assert.equal(milieu.allure, 'marche');
});

test('interpolation : extrapolation bornée, puis arrêt ; message en retard ignoré ; saut au-delà du téléport', () => {
    const s = creerSuivi({ delai: 0, extrapolation: 200 });
    s.recevoir({ x: 0, z: 0, angle: 0, allure: 'marche' }, 0);
    s.recevoir({ x: 1, z: 0, angle: 0, allure: 'marche' }, 1000);
    assert.ok(Math.abs(s.position(1100).x - 1.1) < 1e-9);
    const loin = s.position(5000);
    assert.ok(Math.abs(loin.x - 1.2) < 1e-9);
    assert.equal(loin.allure, 'repos');
    s.recevoir({ x: 5, z: 0, angle: 0, allure: 'marche' }, 500); // en retard
    assert.ok(s.position(1000).x <= 1.2);
    s.recevoir({ x: 10, z: 0, angle: 0, allure: 'repos' }, 2000); // reprise : saut
    assert.equal(s.position(3000).x, 10);
    s.oublier();
    assert.equal(s.connu, false);
});

test('état partagé : relu sans confiance', () => {
    assert.deepEqual(lireVoyageCommun(null, 2), { destination: 0, avatars: {}, tenues: {}, finis: {}, vie: 0, proposition: null, prets: null, faites: [], niveau: null });
    assert.equal(lireVoyageCommun({ destination: 5 }, 2).destination, 0);
    assert.equal(lireVoyageCommun({ destination: 1 }, 2).destination, 1);
    assert.deepEqual(lireVoyageCommun({ avatars: [1] }, 2).avatars, {});
});

test('partir ensemble : une seule fois, jamais au-delà de la dernière destination', () => {
    const apres = partirEnsemble({ destination: 0, avatars: { Léa: { v: 1 } } }, 0, 2);
    assert.equal(apres.destination, 1);
    assert.deepEqual(apres.avatars, { Léa: { v: 1 } });
    assert.throws(() => partirEnsemble(apres, 0, 2), RienAEcrire); // un autre est déjà parti
    assert.throws(() => partirEnsemble(apres, 1, 2), RienAEcrire); // dernière destination
    assert.equal(partirEnsemble(null, 0, 3).destination, 1);
});

test('avatar écrit une fois ; battement au plus toutes les 5 minutes', () => {
    const a = avecAvatar(null, 'Léa', { v: 1, visage: 'rond' });
    assert.deepEqual(a.avatars, { Léa: { v: 1, visage: 'rond' } });
    assert.throws(() => avecAvatar(a, 'Léa', { v: 1, visage: 'rond' }), RienAEcrire);
    assert.throws(() => avecAvatar(a, 'Tom', null), RienAEcrire);
    const v = avecVie(a, 1000);
    assert.equal(v.vie, 1000);
    assert.throws(() => avecVie(v, 1000 + BATTEMENT_VIE - 1), RienAEcrire);
    assert.equal(avecVie(v, 1000 + BATTEMENT_VIE).vie, 1000 + BATTEMENT_VIE);
});

test('équipe : couleur par rang, initiale, avatar, bots écartés', () => {
    assert.equal(couleurDuRang(0), 1);
    assert.equal(couleurDuRang(5), 6);
    assert.equal(couleurDuRang(6), 1);
    assert.equal(initiale(' élodie'), 'É');
    assert.equal(initiale('--'), '?');
    const etat = {
        presents: ['Léa', 'Tom'],
        joueurs: [{ nom: 'Léa', moi: true, leader: true }, { nom: 'Bot', bot: true }, { nom: 'Tom' }, { nom: 'Zoé', parti: true }],
    };
    const { statuts } = suivreStatuts(new Map(), etat);
    const liste = membresDeLEquipe(etat, statuts, { Tom: { v: 1 } });
    assert.deepEqual(liste.map((m) => [m.nom, m.couleur, m.initiale, m.statut, m.moi, m.leader]), [
        ['Léa', 1, 'L', 'present', true, true],
        ['Tom', 2, 'T', 'present', false, false],
        ['Zoé', 3, 'Z', 'parti', false, false],
    ]);
    assert.deepEqual(liste[1].avatar, { v: 1 });
    assert.equal(liste[0].avatar, null);
});

test('équipe : départ, retour, et rien d’annoncé au premier état ni pour soi', () => {
    const e1 = { presents: ['Léa', 'Tom'], joueurs: [{ nom: 'Léa', moi: true }, { nom: 'Tom' }] };
    const s1 = suivreStatuts(new Map(), e1);
    assert.deepEqual(s1.evenements, []);
    // Tom ferme sa page
    const e2 = { presents: ['Léa'], joueurs: [{ nom: 'Léa', moi: true }, { nom: 'Tom', parti: true }] };
    const s2 = suivreStatuts(s1.statuts, e2);
    assert.deepEqual(s2.evenements, [{ type: 'parti', nom: 'Tom' }]);
    assert.equal(s2.statuts.get('Tom'), 'parti');
    // Toujours parti : pas de nouvelle annonce
    assert.deepEqual(suivreStatuts(s2.statuts, e2).evenements, []);
    // Il revient
    const s3 = suivreStatuts(s2.statuts, e1);
    assert.deepEqual(s3.evenements, [{ type: 'revenu', nom: 'Tom' }]);
    assert.equal(s3.statuts.get('Tom'), 'revenu');
    assert.deepEqual(suivreStatuts(s3.statuts, e1).evenements, []);
    assert.equal(s3.statuts.get('Léa'), 'present');
    // Absent de la présence (téléphone éteint) sans avis de départ : parti aussi
    assert.equal(suivreStatuts(s3.statuts, { presents: ['Léa'], joueurs: e1.joueurs }).statuts.get('Tom'), 'parti');
    // Présence pas encore connue : on se fie à `parti`
    assert.equal(suivreStatuts(new Map(), { presents: [], joueurs: e1.joueurs }).statuts.get('Tom'), 'present');
    assert.match(texteEvenement({ type: 'parti', nom: 'Tom' }), /Tom a quitté/);
    assert.match(texteEvenement({ type: 'revenu', nom: 'Tom' }), /Tom est de retour/);
});

test('départ à plusieurs : 8 joueurs côte à côte dans chaque scène, aucun dans un obstacle ni dans un autre', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const { RAYON, obstaclesAuSol, touche } = await import('../src/logique/deplacement.js');
    const { departDuRang } = await import('../src/logique/equipe.js');
    const dossier = new URL('../src/scenes/', import.meta.url);
    for (const id of readdirSync(dossier).filter((n) => !n.includes('.'))) {
        const plan = JSON.parse(readFileSync(new URL(`${id}/plan.json`, dossier)));
        const obstacles = obstaclesAuSol(plan.obstacles);
        const departs = Array.from({ length: 8 }, (_, rang) => departDuRang(plan.depart, rang, obstacles, plan.limites));
        assert.deepEqual(departs[0], plan.depart, id);
        for (const [i, d] of departs.entries()) {
            assert.ok(!obstacles.some((o) => touche(d.x, d.z, RAYON, o)), `${id} : rang ${i} dans un obstacle`);
            assert.equal(d.angle, plan.depart.angle);
            for (const autre of departs.slice(i + 1)) {
                assert.ok(Math.hypot(d.x - autre.x, d.z - autre.z) >= 2 * RAYON, `${id} : rang ${i} trop près d'un autre`);
            }
        }
    }
});
