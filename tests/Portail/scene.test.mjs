// Calculs des scènes du chemin animé du portail (#599) : objets, animations, ouverture, anneau, zones à toucher.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SINUS, cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { FINESSE_MIN, Finesse } from '../../assets/portail/chemin/finesse.js';
import {
    EMPLACEMENTS, RAYON_MAX, ZONE_MIN, avancerScene, cadrerSol, corde, etatFerme, placerObjets, poserObjet, rebond, sceneTouchee,
    segments, toucheScene,
} from '../../assets/portail/chemin/scene.js';
import { RAYONS, tracerChemin } from '../../assets/portail/chemin/trace.js';

const proche = (a, b, ecart = 1e-9) => assert.ok(Math.abs(a - b) <= ecart, `${a} ≠ ${b}`);
const ANIMATIONS = ['aucune', 'flotte', 'balance', 'tourne', 'brille', 'traverse'];
/** Objet haut (bougie), carré, large (barque). */
const RAPPORTS = [0.3, 1, 2.5];

test('objets : de 1 à 5, dans l’anneau quelles que soient leur forme et leur taille, dessinés du fond vers l’avant', () => {
    assert.equal(EMPLACEMENTS.length, 5);
    for (const [i, places] of EMPLACEMENTS.entries()) {
        assert.equal(places.length, i + 1);
        for (const rapport of RAPPORTS) {
            for (const taille of [0.25, 1, 2]) {
                const objets = placerObjets(places.map(() => ({ rapport, taille })));
                assert.equal(objets.length, i + 1);
                objets.forEach((o, n) => {
                    assert.ok(o.largeur > 0 && o.hauteur <= 2 + 1e-9);
                    proche(o.largeur / o.hauteur, rapport, 1e-9);
                    assert.ok(Math.abs(o.x) + o.largeur / 2 <= corde(o.z) + 1e-9, `${i + 1} objets, ${rapport}, ${taille} : sort de l’anneau`);
                    assert.ok(n === 0 || o.z <= objets[n - 1].z);
                });
                assert.equal(objets.at(-1).rang, 0, 'le premier objet est devant');
            }
        }
    }
});

test('objets : aucun ne cache le centre d’un autre, à la taille normale', () => {
    for (const places of EMPLACEMENTS) {
        const objets = placerObjets(places.map(() => ({ rapport: 1 })));
        objets.forEach((derriere, i) => objets.slice(i + 1).forEach((devant) => {
            const [bas, milieu] = [devant.z * SINUS, derriere.z * SINUS + derriere.hauteur * 0.75];
            const cache = Math.abs(devant.x - derriere.x) < devant.largeur / 2 && milieu < bas + devant.hauteur;
            assert.ok(!cache, `${places.length} objets : ${devant.rang} cache ${derriere.rang}`);
        }));
    }
});

test('objets : liste vide, ou plus longue que prévu', () => {
    assert.deepEqual(placerObjets([]), []);
    assert.equal(placerObjets(Array.from({ length: 8 }, () => ({ rapport: 1 }))).length, 5);
});

test('animations : au repos à l’instant 0, sans jamais sortir de l’anneau ni disparaître', () => {
    const [objet] = placerObjets([{ rapport: 1.4, taille: 0.8 }]);
    for (const animation of [...ANIMATIONS, 'inconnue']) {
        const anime = { ...objet, animation };
        const repos = poserObjet(anime, 0);
        assert.deepEqual([repos.x, repos.y, repos.rotation, repos.miroir].map((v) => Math.abs(v)), [0, 0, 0, 1], animation);
        const poses = Array.from({ length: 2000 }, (_, i) => poserObjet(anime, i / 20));
        for (const pose of poses) {
            assert.ok(Math.abs(objet.x + pose.x) + objet.largeur / 2 <= corde(objet.z) + 1e-9);
            assert.ok(pose.y >= 0 && pose.y < 0.2 && Math.abs(pose.rotation) < 0.1);
            assert.ok(Math.abs(pose.miroir) >= 0.08 && Math.abs(pose.miroir) <= 1);
            assert.ok(pose.eclat >= 0 && pose.eclat <= 1);
        }
        const bouge = poses.some((pose) => JSON.stringify(pose) !== JSON.stringify(repos));
        assert.equal(bouge, !['aucune', 'inconnue'].includes(animation), animation);
    }
});

test('animation « traverse » : d’un bord à l’autre, tourné vers là où il va ; trop large, il reste en place', () => {
    for (const places of EMPLACEMENTS) {
        for (const objet of placerObjets(places.map(() => ({ rapport: 1, taille: 0.5, animation: 'traverse' })))) {
            const place = (t) => objet.x + poserObjet(objet, t).x;
            const course = corde(objet.z) - objet.largeur / 2;
            const xs = Array.from({ length: 800 }, (_, i) => place(i / 20));
            assert.ok(Math.max(...xs) > course * 0.85 && Math.min(...xs) < -course * 0.85);
            for (let t = 0; t < 40; t += 0.5) {
                const { miroir } = poserObjet(objet, t);
                if (Math.abs(miroir) === 1) assert.equal(Math.sign(place(t + 0.01) - place(t)), miroir);
            }
        }
    }
    const [large] = placerObjets([{ rapport: 3, taille: 2, animation: 'traverse' }]);
    assert.equal(poserObjet(large, 7).x, 0);
});

test('ouverture : dépasse un peu, sans sortir du sol préparé, et finit à sa taille', () => {
    proche(rebond(0), 0);
    proche(rebond(1), 1);
    const valeurs = Array.from({ length: 101 }, (_, i) => rebond(i / 100));
    assert.ok(Math.max(...valeurs) > 1.02 && Math.max(...valeurs) <= RAYON_MAX);
    assert.ok(Math.min(...valeurs) >= 0);
});

test('ouverture : seulement à l’approche ; ensuite la scène reste ouverte', () => {
    const etat = etatFerme();
    const image = { proche: false, charge: 1, duree: 0.016, reduit: false };
    avancerScene(etat, image);
    assert.equal(etat.ouverture, 0);
    avancerScene(etat, { ...image, proche: true });
    assert.ok(etat.ouverture > 0 && etat.ouverture < 0.1);
    for (let i = 0; i < 100; i++) avancerScene(etat, image);
    assert.equal(etat.ouverture, 1);
    avancerScene(etat, { ...image, charge: 0.5 });
    assert.equal(etat.ouverture, 1, 'rien ne la referme');
});

test('chargement : l’anneau suit les images sans reculer, se termine vite, puis la scène s’ouvre', () => {
    const etat = etatFerme();
    const image = { proche: true, duree: 0.016, reduit: false };
    for (let i = 0; i < 100; i++) avancerScene(etat, { ...image, charge: 0.5 });
    assert.equal(etat.trace, 0.5);
    let attente = 0;
    while (etat.ouverture === 0) {
        avancerScene(etat, { ...image, charge: 1 });
        attente += image.duree;
    }
    assert.equal(etat.trace, 1);
    assert.ok(attente < 0.2, `${attente} s d’attente`);
    // Images arrivées presque aussitôt : aucune attente ajoutée
    const rapide = etatFerme();
    avancerScene(rapide, { ...image, charge: 0.5 });
    avancerScene(rapide, { ...image, charge: 1 });
    assert.ok(rapide.ouverture > 0);
});

test('mouvement réduit : ouverte et mise en valeur d’un coup, sans étincelles', () => {
    const etat = etatFerme();
    avancerScene(etat, { proche: true, charge: 0.4, duree: 0, reduit: true });
    assert.deepEqual([etat.trace, etat.ouverture], [0.4, 0]);
    avancerScene(etat, { proche: true, charge: 1, survolee: true, duree: 0, reduit: true });
    assert.deepEqual([etat.ouverture, etat.survol, etat.age], [1, 1, Infinity]);
});

test('anneau : un segment par jeu, sur la moitié avant, de gauche à droite, séparés', () => {
    assert.deepEqual(segments(), []);
    assert.deepEqual(segments(['dispo']), [], 'un jeu jamais ouvert : anneau simple');
    assert.equal(segments(['en_cours']).length, 1);
    for (const nombre of [1, 3, 7, 30]) {
        const liste = segments(Array(nombre).fill('termine'));
        assert.equal(liste.length, nombre);
        liste.forEach(({ debut, fin }, i) => {
            assert.ok(debut < fin && debut >= Math.PI && fin <= 2 * Math.PI);
            if (i) assert.ok(debut > liste[i - 1].fin);
        });
    }
});

test('zone à toucher : le rond et les objets, au moins 44 px, dans tous les formats', () => {
    for (const [l, h] of [[320, 568], [375, 812], [640, 360], [812, 375], [1440, 900]]) {
        for (const genre of Object.keys(RAYONS)) {
            const cadre = cadrer(l, h);
            const vue = placerCamera(cadre, 0, 0);
            const [scene] = tracerChemin(1, cadre, { genre }).scenes;
            const p = projeter(vue, scene.x, 0, scene.z);
            const r = scene.rayon * p.k;
            const touche = (dx, dy, haut = 1.5) => toucheScene(vue, scene, haut, p.x + dx, p.y + dy);
            assert.ok(touche(0, 0) && touche(r - 1, 0) && touche(0, r * SINUS - 1));
            assert.ok(touche(0, -1.4 * r) && !touche(0, -1.6 * r), 'jusqu’en haut des objets');
            assert.ok(!touche(0, -1.4 * r, 0), 'fermée : le rond seulement');
            assert.ok(!touche(r + ZONE_MIN / 2, 0) && !touche(0, r * SINUS + ZONE_MIN / 2));
            for (const [dx, dy] of [[21, 0], [-21, 0], [0, 21], [0, -21]]) assert.ok(touche(dx, dy, 0), `${l}×${h} ${genre} : zone trop petite`);
        }
    }
});

test('zone à toucher : deux scènes l’une devant l’autre, celle de devant l’emporte', () => {
    const vue = placerCamera(cadrer(390, 844), 0, 0);
    const scenes = [{ x: 0, z: 0, rayon: 1 }, { x: 0, z: -1.5, rayon: 1 }];
    const p = projeter(vue, 0, 0, 0);
    assert.equal(sceneTouchee(vue, scenes, [0, 2], p.x, p.y), 1);
    assert.equal(sceneTouchee(vue, scenes, [0, 0], p.x, p.y - 5), 0);
    assert.equal(sceneTouchee(vue, scenes, [0, 0], 0, 0), -1);
});

test('sol : cadrage respecté ; sans cadrage, photo entière, image haute ou panorama recentrés', () => {
    assert.deepEqual(cadrerSol(1000, 500, { x: 10, y: 20, largeur: 50, hauteur: 80 }), { x: 100, y: 100, largeur: 500, hauteur: 400 });
    assert.deepEqual(cadrerSol(800, 600), { x: 0, y: 0, largeur: 800, hauteur: 600 });
    assert.deepEqual(cadrerSol(600, 1000), { x: 0, y: 200, largeur: 600, hauteur: 600 });
    const panorama = cadrerSol(3000, 1000);
    proche(panorama.largeur, 1000 / SINUS, 1e-6);
    proche(panorama.x, (3000 - panorama.largeur) / 2, 1e-6);
});

test('finesse : baisse par paliers si l’appareil peine, jamais sous la limite', () => {
    const finesse = new Finesse();
    const noter = (n, duree) => { let change = 0; for (let i = 0; i < n; i++) change += finesse.noter(duree); return change; };
    assert.equal(noter(500, 1 / 60), 0);
    assert.equal(finesse.valeur, 1);
    assert.equal(noter(45, 0.08), 1);
    assert.equal(finesse.valeur, 0.75);
    noter(45, 0.05);
    assert.equal(finesse.valeur, 0.5625, 'la baisse a servi, mais ne suffit pas');
    noter(500, 0.04);
    assert.ok(finesse.valeur >= FINESSE_MIN);
});

test('finesse : une baisse sans effet est annulée une fois pour toutes ; une pause ne compte pas', () => {
    const finesse = new Finesse();
    for (let i = 0; i < 1000; i++) finesse.noter(1 / 30);
    assert.equal(finesse.valeur, 1);
    const autre = new Finesse();
    for (let i = 0; i < 1000; i++) autre.noter(i % 10 ? 1 / 60 : 5);
    assert.equal(autre.valeur, 1);
});
