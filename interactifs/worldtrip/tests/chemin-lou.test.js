// Ralentissements de la promenade (#731) : chemin de Lou cherché en plusieurs images, jamais refait à chaque image, départ collé à un mur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REESSAI, guider, nouveauCompagnon, pasCompagnon } from '../src/logique/compagnon.js';
import { libre } from '../src/logique/deplacement.js';
import { indexer, obstaclesPres, unObstaclePres } from '../src/logique/grille.js';
import { distance } from '../src/logique/proximite.js';
import { chemin, chercherChemin, ligneLibre, poursuivre } from '../src/logique/trajet.js';

const limites = { minX: -400, maxX: 400, minZ: -400, maxZ: 400 };
const boite = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 3, z1] });
const IMAGE = 1000 / 30;
const longueur = (depuis, etapes) => etapes.reduce(([t, a], e) => [t + distance(a, e), e], [0, depuis])[0];

/** Obstacles indexés, dont le dernier, sans emprise et jamais touché, compte les endroits contrôlés (la mer, elle aussi, est testée partout). */
function compter(murs) {
    const compteur = { n: 0 };
    const temoin = { get polygone() { compteur.n += 1; return undefined; }, cercle: { x: 1e6, z: 1e6, r: 1 } };
    return { obstacles: indexer([...murs, temoin]), compteur };
}

/** Peigne de murs entre x = 0 et x = 60 : un long trajet en zigzag. */
const PEIGNE = Array.from({ length: 6 }, (_, k) => (k % 2 ? boite(k * 10, -30, k * 10 + 1, 60) : boite(k * 10, -60, k * 10 + 1, 30)));
/** Quatre murs autour de (0, 0) : on n'en sort pas. */
const ENCLOS = [boite(-6, -6, 6, -5), boite(-6, 5, 6, 6), boite(-6, -6, -5, 6), boite(5, -6, 6, 6)];

test('un départ collé à un mur trouve son chemin, sans passer dans le mur', () => {
    const obstacles = indexer([boite(-20, 0, 20, 1)]);
    const depart = { x: 0, z: -0.4 }; // il tient (0,35 m), pas la marge du chemin
    assert.ok(libre(depart.x, depart.z, 0.35, obstacles));
    const cible = { x: 0, z: 6 };
    const etapes = chemin(depart, cible, { obstacles, limites, portee: 2 });
    assert.ok(etapes, 'chemin trouvé');
    [depart, ...etapes].reduce((a, b) => { assert.ok(ligneLibre(a, b, obstacles, limites, 0)); return b; });
    assert.ok(distance(etapes.at(-1), cible) <= 2);
});

test('le chemin reste le plus court, et le même en une ou plusieurs fois', () => {
    const contexte = { obstacles: indexer(PEIGNE), limites, portee: 2 };
    const [depart, cible] = [{ x: -5, z: 0 }, { x: 58, z: 0 }];
    const etapes = chemin(depart, cible, contexte);
    [depart, ...etapes].reduce((a, b) => { assert.ok(ligneLibre(a, b, contexte.obstacles, limites)); return b; });
    // Au plus court : cinq traversées en biais, d'un bout de mur au suivant (environ 385 m)
    assert.ok(longueur(depart, etapes) < 387, `${longueur(depart, etapes)} m`);
    const recherche = chercherChemin(depart, cible, contexte);
    let fois = 1;
    let fini;
    while (!(fini = poursuivre(recherche, 0))) fois += 1;
    assert.ok(fois > 20, `${fois} fois`);
    assert.deepEqual(fini.etapes, etapes);
});

test('enfermé : la recherche s’arrête aux murs, sans explorer la ville', () => {
    const { obstacles, compteur } = compter(ENCLOS);
    assert.equal(chemin({ x: 0, z: 0 }, { x: 100, z: 0 }, { obstacles, limites, portee: 2 }), null);
    assert.ok(compteur.n < 2000, `${compteur.n} endroits contrôlés`);
});

test('Lou, sans chemin vers le joueur, n’en cherche pas un nouveau à chaque image', () => {
    const { obstacles, compteur } = compter(ENCLOS);
    const contexte = { obstacles, limites, dt: IMAGE / 1000, calcul: Infinity };
    const c = nouveauCompagnon({ x: 0, z: 0, angle: 0 }, contexte);
    const joueur = { x: 0, z: 10, angle: 0, allure: 'repos', vitesse: 0 };
    const cherche = [];
    for (let k = 0; k * IMAGE < 4 * REESSAI; k++) {
        compteur.n = 0;
        pasCompagnon(c, joueur, { ...contexte, maintenant: k * IMAGE });
        if (compteur.n > 300) cherche.push(k);
    }
    assert.ok(cherche.length >= 1 && cherche.length <= 4, `${cherche.length} recherches en ${4 * REESSAI} ms`);
});

test('« Où aller ? » loin : Lou attend sans figer l’image, puis part jusqu’à la cible', () => {
    const { obstacles, compteur } = compter(PEIGNE);
    const contexte = { obstacles, limites, dt: IMAGE / 1000, calcul: 0 };
    const joueur = { x: -5, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
    const c = nouveauCompagnon(joueur, contexte);
    const cible = { x: 58, z: 0 };
    const depart = { x: c.x, z: c.z };
    assert.equal(guider(c, cible, { ...contexte, maintenant: 0 }), true);
    assert.equal(c.trajet, null, 'elle cherche encore');
    let images = 0;
    let pire = 0;
    for (; !c.trajet && images < 5000; images++) {
        compteur.n = 0;
        assert.deepEqual(pasCompagnon(c, joueur, { ...contexte, maintenant: images * IMAGE }), []);
        pire = Math.max(pire, compteur.n);
        if (!c.trajet) assert.deepEqual({ x: c.x, z: c.z }, depart, 'elle attend sur place');
    }
    assert.ok(c.trajet && images > 20, `trouvé en ${images} images`);
    assert.ok(pire < 12000, `${pire} endroits contrôlés au plus dans une image`);
    // Le joueur la suit de près : elle arrive
    let ev = [];
    for (let k = images; k < images + 8000 && !ev.some((e) => ['arrive', 'fin'].includes(e)); k++) {
        Object.assign(joueur, { x: c.x, z: c.z });
        ev = pasCompagnon(c, joueur, { ...contexte, maintenant: k * IMAGE });
        assert.ok(!ev.includes('perdu') && !ev.includes('reapparu'));
    }
    assert.ok(ev.includes('arrive') || ev.includes('fin'), 'arrivée devant la cible');
});

test('« Où aller ? » vers un endroit inaccessible, découvert après plusieurs images : elle le dit et revient', () => {
    const obstacles = indexer(ENCLOS);
    const contexte = { obstacles, limites, dt: IMAGE / 1000, calcul: 0 };
    const joueur = { x: 20, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
    const c = nouveauCompagnon(joueur, contexte);
    assert.equal(guider(c, { x: 0, z: 0 }, { ...contexte, maintenant: 0 }), true);
    let ev = [];
    for (let k = 0; k < 20000 && !ev.length; k++) ev = pasCompagnon(c, joueur, { ...contexte, maintenant: k * IMAGE });
    assert.deepEqual(ev, ['perdu']);
    assert.equal(c.mode, 'suivre');
    assert.equal(c.recherche, null);
});

test('grille : unObstaclePres() répond comme obstaclesPres().some(), avec et sans grille', () => {
    const sans = [...PEIGNE, ...ENCLOS];
    for (const liste of [sans, indexer(sans)]) {
        for (let x = -70; x <= 70; x += 3.7) {
            for (let z = -70; z <= 70; z += 4.3) {
                const touche = (o) => x > o.min[0] - 1 && x < o.max[0] + 1 && z > o.min[2] - 1 && z < o.max[2] + 1;
                assert.equal(unObstaclePres(liste, x, z, 1, touche), obstaclesPres(liste, x, z, 1).some(touche));
            }
        }
    }
});

test('le chemin se calcule encore, cible hors de l’écran : elle ne montre aucun côté au hasard, et la recherche aboutit', () => {
    // Mur devant une cible au sud ; le chemin contourne par l'est ou l'ouest, et le joueur regarde au nord
    const obstacles = indexer([boite(-30, -11, 30, -10)]);
    const joueur = { x: 0, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
    const contexte = { obstacles, limites, dt: IMAGE / 1000, calcul: 0, lacet: 0, visible: (p) => p.z > -5 };
    const c = nouveauCompagnon(joueur, contexte);
    assert.equal(guider(c, { x: 0, z: -40 }, { ...contexte, maintenant: 0 }), true);
    assert.equal(c.trajet, null, 'elle cherche encore');
    let k = 0;
    for (; !c.guide?.chemin && k < 5000; k++) {
        assert.deepEqual(pasCompagnon(c, joueur, { ...contexte, maintenant: k * IMAGE }), [], 'rien à dire avant de savoir');
        assert.equal(c.guide.aCote, false);
    }
    assert.ok(c.guide.chemin, 'la recherche aboutit même si la cible est hors de l’écran');
    const ev = [];
    for (const fin = k + 600; k < fin; k++) ev.push(...pasCompagnon(c, joueur, { ...contexte, maintenant: k * IMAGE }));
    assert.deepEqual(ev, ['tourne'], 'puis elle montre le côté du chemin, une fois');
    assert.ok(c.guide.aCote);
    const etape = c.guide.chemin.etapes[0];
    assert.ok(Math.abs(c.regard.x - etape.x) < 1e-6 && Math.abs(c.regard.x) > 20, 'vers le bout du mur, pas vers la cible derrière lui');
    // Il se tourne : elle repart, avec un chemin vers la cible et pas vers lui
    const vu = { ...contexte, lacet: Math.PI, visible: () => true };
    for (let n = 0; n < 200; n++, k++) pasCompagnon(c, joueur, { ...vu, maintenant: k * IMAGE });
    assert.equal(c.guide.aCote, false);
    assert.equal(c.mode, 'guider');
    assert.ok(distance(c, joueur) > 3, 'elle marche devant');
});

test('le chemin se calcule encore, Lou au bord de l’écran : la recherche avance quand même', () => {
    const obstacles = indexer([boite(-30, -11, 30, -10)]);
    const joueur = { x: 0, z: 0, angle: 0, allure: 'repos', vitesse: 0 };
    const contexte = { obstacles, limites, dt: IMAGE / 1000, calcul: 0, lacet: 0 };
    const c = nouveauCompagnon(joueur, contexte);
    const bord = c.z - 0.05; // un pas vers la cible, et elle sort de l'écran
    guider(c, { x: 0, z: -40 }, { ...contexte, maintenant: 0 });
    for (let k = 0; !c.guide.chemin && k < 5000; k++) pasCompagnon(c, joueur, { ...contexte, visible: (p) => p.z > bord, maintenant: k * IMAGE });
    assert.ok(c.guide.chemin);
});
