/*
 * Carte d'une grande scène (#492) : conversion position ↔ plan, lieux découverts, destinations du voyage rapide
 * (découvertes seulement, jamais dans un quartier fermé), cadres de la mini-carte et de la carte agrandie, plaques de
 * rue ; lieux découverts gardés par la mémoire ; lieux et plaques de Marseille (sur les vrais terrains s'ils sont
 * générés) ; halles dessinées sur le plan (#512, Python et Pillow).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import viteConfig from '../vite.config.js';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    PORTEE_PLAQUE, RAYON_DECOUVERTE, RAYON_ICI, VUE_MIN, cadre, centreDe, destinationsRapides, glisser,
    flechesDeRue, lieuxDecouverts, lireCarte, lireLieux, lirePlaques, placeEtiquette, plaquesProches, rotationSurCarte, voyageRapidePermis, zoomer,
} from '../src/logique/carte.js';
import {
    MAX_LIEUX, OPTIONS_PAR_DEFAUT, decouvertsDe, decouvrir, lireMemoire, memoireAEcrire,
} from '../src/logique/carnet.js';
import { directionMonde, libre, RAYON } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { lireQuartiers, quartierDe, quartiersFermes } from '../src/logique/quartiers.js';
import { dansPolygone } from '../src/logique/terrain.js';
import { lireVoyage } from '../src/logique/voyage.js';
import { terrainsDe } from './aide-terrains.js';

// Catalogue lu comme src/scenes/index.js (sans attribut d'import JSON) : Marseille et ses plaques de rue
const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url)));
const SCENES = {
    marche: lire('../src/scenes/marche/plan.json'),
    marseille: { ...lire('../src/scenes/marseille/plan.json'), plaques: lire('../src/scenes/marseille/plaques.json').plaques },
};

// Python 3 et Pillow, pour dessiner le plan (outils/ign/carte.py) ; tests du plan sautés sans eux
let python = false;
try {
    execFileSync('python3', ['-c', 'import PIL'], { stdio: 'ignore' });
    python = true;
} catch {
    python = false;
}

const CARTE = lireCarte({ carte: { image: 'images/plan.webp', minX: -100, maxX: 300, minZ: -50, maxZ: 150 } });
const PROCHE = 1e-9;

test('carte : absente ou incohérente → pas de carte (petite scène) ; flèche du joueur tournée selon son angle', () => {
    assert.equal(lireCarte({}), null);
    assert.equal(lireCarte(SCENES.marche), null);
    assert.equal(lireCarte({ carte: { image: 'x.webp', minX: 10, maxX: 10, minZ: 0, maxZ: 5 } }), null);
    assert.equal(lireCarte({ carte: { minX: 0, maxX: 10, minZ: 0, maxZ: 5 } }), null);
    assert.deepEqual([CARTE.largeur, CARTE.hauteur], [400, 200]);
    // Angle 0 : vers +z (le sud, le bas du plan) ; π/2 : vers +x (l'est, la droite) ; -π/2 : vers l'ouest
    assert.equal(rotationSurCarte(0), 180);
    assert.equal(rotationSurCarte(Math.PI / 2), 90);
    assert.equal(rotationSurCarte(-Math.PI / 2), 270);
    assert.equal(rotationSurCarte(Math.PI), 0);
});

// Scène d'essai : A (à l'est de x = 0, quartier du départ), B (nord-ouest, après la 1re mission), C (sud-ouest, après la 2e)
const QUARTIERS = lireQuartiers({ quartiers: [
    { id: 'a', nom: 'A', polygone: [[0, -500], [500, -500], [500, 500], [0, 500]] },
    { id: 'b', nom: 'Le Panier', polygone: [[-500, -500], [0, -500], [0, 0], [-500, 0]], ouvreApres: 1 },
    { id: 'c', nom: 'La rive sud', polygone: [[-500, 0], [0, 0], [0, 500], [-500, 500]], ouvreApres: 2 },
] });
const MISSIONS = [{ id: 'm1', titre: 'Le passeur' }, { id: 'm2', titre: 'Les courses' }];
const LIEUX = lireLieux({ lieux: [
    { id: 'quai', nom: 'Le quai', x: 10, z: 0, angle: 1 },
    { id: 'halles', nom: 'Les halles', x: 200, z: -100 },
    { id: 'huiles', nom: 'Place aux Huiles', x: 100, z: 300 },
    { id: 'eglise', nom: 'L’église', x: 400, z: 0 },
    { id: 'panier', nom: 'Le Panier', x: -200, z: -200 },
    { id: 'fort', nom: 'Le fort', x: -300, z: 200 },
    { id: 'sans-nom', x: 0, z: 0 }, { nom: 'Sans id', x: 0, z: 0 }, { id: 'loin', nom: 'Loin', x: 'x', z: 0 },
] });

test('lieux : relus (un lieu incomplet est ignoré) ; découverts à moins de RAYON_DECOUVERTE m, une seule fois', () => {
    assert.deepEqual(LIEUX.map((l) => l.id), ['quai', 'halles', 'huiles', 'eglise', 'panier', 'fort']);
    assert.equal(LIEUX[1].angle, 0);
    assert.deepEqual(lireLieux({}), []);
    assert.deepEqual(lieuxDecouverts(LIEUX, { x: 10, z: RAYON_DECOUVERTE }), ['quai']);
    assert.deepEqual(lieuxDecouverts(LIEUX, { x: 10, z: RAYON_DECOUVERTE + 0.1 }), []);
    assert.deepEqual(lieuxDecouverts(LIEUX, { x: 10, z: 0 }, ['quai']), []);
    // Un lieu d'un quartier fermé se découvre aussi (vu par-dessus la barrière) : seul le voyage y est refusé
    assert.deepEqual(lieuxDecouverts(LIEUX, { x: 5, z: -190 + 0 }), []);
    assert.deepEqual(lieuxDecouverts(LIEUX, { x: -200, z: -180 }), ['panier']);
});

test('voyage rapide : vers les lieux découverts seulement, jamais dans un quartier fermé, « ici » à part', () => {
    const fermes = quartiersFermes(QUARTIERS, { missions: MISSIONS, reussies: [], depart: { x: 10, z: 0 } });
    const liste = destinationsRapides({
        lieux: LIEUX, quartiers: QUARTIERS, fermes, decouverts: ['quai', 'halles', 'panier', 'eglise'], position: { x: 12, z: 0 },
    });
    assert.deepEqual(liste.map((l) => [l.id, l.etat]), [
        ['quai', 'ici'],
        ['halles', 'libre'], // 213 m
        ['eglise', 'libre'], // 388 m
        ['huiles', 'a-decouvrir'],
        ['panier', 'ferme'], // découvert, mais son quartier est fermé
        ['fort', 'ferme'],
    ]);
    assert.deepEqual(liste.filter(voyageRapidePermis).map((l) => l.id), ['halles', 'eglise']);
    assert.deepEqual(liste.find((l) => l.id === 'panier').mission, { id: 'm1', titre: 'Le passeur' });
    assert.deepEqual(liste.find((l) => l.id === 'fort').mission, { id: 'm2', titre: 'Les courses' });
    assert.equal(Math.round(liste.find((l) => l.id === 'halles').distance), 213);
    // La 1re mission réussie ouvre B : le Panier (découvert) devient une destination, le fort reste fermé
    const apres = destinationsRapides({
        lieux: LIEUX, quartiers: QUARTIERS, decouverts: ['quai', 'panier'], position: { x: 12, z: 0 },
        fermes: quartiersFermes(QUARTIERS, { missions: MISSIONS, reussies: ['m1'], depart: { x: 10, z: 0 } }),
    });
    assert.deepEqual(apres.filter(voyageRapidePermis).map((l) => l.id), ['panier']);
    assert.equal(apres.find((l) => l.id === 'fort').etat, 'ferme');
    // Loin de tout lieu : aucun « ici » ; deux lieux proches : seul le plus proche est « ici »
    const nulle = destinationsRapides({ lieux: LIEUX, decouverts: ['quai'], position: { x: 10, z: RAYON_ICI + 1 } });
    assert.deepEqual(nulle.map((l) => l.etat).filter((e) => e === 'ici'), []);
    assert.equal(nulle[0].id, 'quai');
    assert.equal(nulle[0].etat, 'libre');
    const deux = lireLieux({ lieux: [{ id: 'a', nom: 'A', x: 0, z: 0 }, { id: 'b', nom: 'B', x: 20, z: 0 }] });
    assert.deepEqual(destinationsRapides({ lieux: deux, decouverts: ['a', 'b'], position: { x: 12, z: 0 } }).map((l) => [l.id, l.etat]),
        [['b', 'ici'], ['a', 'libre']]);
    // Petite scène sans quartiers : rien n'est fermé
    assert.ok(destinationsRapides({ lieux: LIEUX, decouverts: ['fort'], position: { x: 0, z: 0 } }).find((l) => l.id === 'fort').etat === 'libre');
});

test('mini-carte et carte agrandie : cadre centré, ramené dans le plan, zoom borné autour du doigt, glisser', () => {
    // Mini-carte : centrée sur le joueur, même au bord du plan
    assert.deepEqual(cadre(CARTE, { x: -100, z: -50 }, 80, 1), { x: -140, z: -90, largeur: 80, hauteur: 80 });
    // Carte agrandie : ramenée dans le plan, jamais sous VUE_MIN
    assert.deepEqual(cadre(CARTE, { x: -100, z: -50 }, 160, 1, { borner: true }), { x: -100, z: -50, largeur: 160, hauteur: 160 });
    assert.deepEqual(cadre(CARTE, { x: 1000, z: 1000 }, 160, 1, { borner: true }), { x: 140, z: -10, largeur: 160, hauteur: 160 });
    assert.deepEqual(cadre(CARTE, { x: 0, z: 0 }, 10, 1, { borner: true }).largeur, VUE_MIN);
    // Trop grand : le plan entier, centré (vue carrée sur un plan 2 × 1 : toute la largeur, bandes en haut et en bas)
    const entier = cadre(CARTE, { x: 0, z: 0 }, 5000, 1, { borner: true });
    assert.deepEqual(entier, { x: -100, z: -150, largeur: 400, hauteur: 400 });
    // Zoom : jamais sous VUE_MIN, jamais plus large que le plan entier ; le point sous le doigt ne bouge pas
    const c = cadre(CARTE, { x: 100, z: 50 }, 200, 0.5, { borner: true });
    const pivot = { x: 150, z: 60 };
    const proche = zoomer(CARTE, c, 0.8, pivot);
    assert.equal(proche.largeur, 160);
    const u = (p, k) => (p.x - k.x) / k.largeur;
    assert.ok(Math.abs(u(pivot, proche) - u(pivot, c)) < PROCHE);
    assert.equal(zoomer(CARTE, c, 0.01).largeur, VUE_MIN);
    assert.equal(zoomer(CARTE, c, 100).largeur, 400);
    // Glisser : le cadre suit, sans sortir du plan
    assert.deepEqual(centreDe(glisser(CARTE, c, { dx: 30, dz: -10 })), { x: 130, z: 40 });
    assert.deepEqual(glisser(CARTE, c, { dx: 1000, dz: 0 }).x, 100);
});

test('plaques de rue : celles à moins de PORTEE_PLAQUE m, de la plus proche à la plus loin', () => {
    const plaques = [{ x: 0, z: 0, noms: ['Rue A', 'Rue B'] }, { x: 10, z: 0, noms: ['Rue C', 'Rue B'] }, { x: 100, z: 0, noms: ['Rue D', 'Rue E'] }];
    assert.deepEqual(plaquesProches(plaques, { x: 9, z: 0 }).map((p) => p.noms[0]), ['Rue C', 'Rue A']);
    assert.deepEqual(plaquesProches(plaques, { x: 50, z: 0 }), []);
    assert.equal(plaquesProches(plaques, { x: 0, z: PORTEE_PLAQUE }).length, 1);
});

test('mémoire : lieux découverts gardés (masque par destination), relus, ceux sortis de la configuration ignorés', () => {
    const voyage = lireVoyage({ destinations: [{ scene: 'marseille' }, { scene: 'marche' }, { scene: 'marseille' }] }, SCENES,
        { parDefaut: 'marche' });
    let carnet = { lieux: [], objets: [], decouverts: [] };
    carnet = decouvrir(carnet, voyage[2], ['hotel-de-ville', 'fraternite'], voyage);
    carnet = decouvrir(carnet, voyage[0], ['fraternite', 'fraternite', 'inconnu'], voyage);
    assert.deepEqual(carnet.decouverts, ['0/fraternite', '2/fraternite', '2/hotel-de-ville']);
    assert.deepEqual(decouvertsDe(carnet, voyage[2]), ['fraternite', 'hotel-de-ville']);
    assert.deepEqual(decouvertsDe(carnet, voyage[1]), []);
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet, destination: 0, options: OPTIONS_PAR_DEFAUT, voyage })));
    const i = (id) => SCENES.marseille.lieux.findIndex((l) => l.id === id);
    const ville = ecrit.villes['marseille+marche+marseille'];
    assert.deepEqual(ville.carnet.decouverts, [2 ** i('fraternite'), 0, 2 ** i('fraternite') + 2 ** i('hotel-de-ville')]);
    assert.deepEqual(lireMemoire(ecrit, voyage).carnet.decouverts, carnet.decouverts);
    // Valeurs abîmées : rien de découvert ; version 4 (avant #492) : aucun lieu
    for (const v of ['x', [-1, 'x', 1.5], null, { 0: 3 }]) {
        assert.deepEqual(lireMemoire({ ...ecrit, villes: { 'marseille+marche+marseille': { ...ville, carnet: { ...ville.carnet, decouverts: v } } } }, voyage).carnet.decouverts, []);
    }
    assert.deepEqual(lireMemoire({ ...ville, carnet: { ...ville.carnet, lieux: ['0/marseille'] }, version: 4 }, voyage).carnet.decouverts, []);
    const seul = lireVoyage({ destinations: [{ scene: 'marseille' }] }, SCENES, { parDefaut: 'marche' });
    assert.deepEqual(lireMemoire(ecrit, seul).carnet.decouverts, [], 'un autre voyage a sa propre progression (#694)');
    // Plus de bits que de lieux : ignorés
    assert.deepEqual(lireMemoire({ ...ecrit, villes: { marseille: { carnet: { decouverts: [2 ** 40 - 1] } } } }, seul).carnet.decouverts.length,
        SCENES.marseille.lieux.length);
});

test('étiquette d’un quartier fermé : dans le quartier, même en biais, jamais sur son voisin (#663)', () => {
    const boite = { x0: 0, x1: 300, z0: 0, z1: 200 };
    const mesures = { voulue: 100, haut: 40, minimum: 30 };
    // Un carré entièrement visible : au milieu
    assert.deepEqual(placeEtiquette([[50, 0], [250, 0], [250, 200], [50, 200]], boite, mesures), { x: 150, z: 100, largeur: 200 });
    // En biais, hors du cadre pour l'essentiel : le milieu de sa boîte (150, 100) est chez le voisin
    const biais = [[-400, -100], [120, -100], [120, 0], [0, 200], [300, 400], [-400, 400]];
    const p = placeEtiquette(biais, boite, { ...mesures, voulue: 60 });
    for (const dx of [-30, 30]) for (const dz of [-19, 19]) assert.ok(dansPolygone(p.x + dx, p.z + dz, biais), 'le nom tient dans le quartier');
    assert.ok(p.x < 100);
    // Trop étroit pour le nom : le cadenas reste (largeur < voulue) ; à peine visible, ou hors du cadre : rien
    const etroit = placeEtiquette([[0, 0], [50, 0], [50, 200], [0, 200]], boite, mesures);
    assert.deepEqual([etroit.x, etroit.largeur], [25, 50]);
    assert.equal(placeEtiquette([[-50, 0], [20, 0], [20, 200], [-50, 200]], boite, mesures), null);
    assert.equal(placeEtiquette([[0, 180], [300, 180], [300, 500], [0, 500]], boite, mesures), null);
    assert.equal(placeEtiquette([[400, 0], [500, 0], [500, 200]], boite, mesures), null);
});

test('plan d’une scène à contour (Python) : sombre dehors, pont par-dessus l’eau, échelle réglable, poteaux hors des rails', { skip: python ? false : 'python3 ou Pillow absents' }, () => {
    const dossier = mkdtempSync(join(tmpdir(), 'carte-'));
    try {
        const script = `import json, sys
sys.path.insert(0, sys.argv[1])
import carte
from PIL import Image
donnees = {'contour': [[0, 0], [80, 0], [80, 100], [0, 100]], 'bassin': [[[30, 0], [50, 0], [50, 100], [30, 100]]], 'batiments': [],
           'rues': [{'nom': 'A', 'lignes': [[[0, 80], [100, 80]]]}], 'sols': [{'zone': [[0, 0], [20, 0], [20, 20], [0, 20]], 'couleur': '#0a141e'}],
           'ponts': [{'de': [25, 50], 'a': [55, 50], 'largeur': 10}]}
f = sys.argv[2]
taille = carte.dessiner(donnees, {'minX': 0, 'maxX': 100, 'minZ': 0, 'maxZ': 100}, f, 'PNG', echelle=1, halles=[])
im = Image.open(f)
rails = [{'trace': [[0, 0], [0, 100]]}]
print(json.dumps({'taille': taille, 'pixels': [list(im.getpixel(p)) for p in ((90, 80), (10, 10), (40, 50), (40, 20), (10, 80))],
                  'attendus': [list(c) for c in (carte.HORS, (10, 20, 30), carte.PONT, carte.MER, carte.RUE)],
                  'poteaux': carte.hors_des_rails([{'x': x, 'z': 50, 'noms': []} for x in (0.5, -0.5, 0, 9)], rails),
                  'visibles': [c['x'] for c in carte.visibles([{'x': x, 'z': z} for x, z in ((10, 50), (40, 50), (40, 20), (90, 50))], donnees)]}))`;
        const ign = new URL('../outils/ign/', import.meta.url).pathname;
        const r = JSON.parse(execFileSync('python3', ['-c', script, ign, join(dossier, 'plan.png')], { encoding: 'utf8' }));
        assert.deepEqual(r.taille, [100, 100]);
        assert.deepEqual(r.pixels, r.attendus);
        assert.deepEqual(r.poteaux.map((p) => Math.abs(p.x)), [2.1, 2.1, 2.1, 9]);
        assert.ok(r.poteaux[0].x > 0 && r.poteaux[1].x < 0, 'chacun reste de son côté');
        assert.equal(r.visibles.length, 2, 'à terre et sur le pont, ni dans l’eau ni hors du contour');
    } finally {
        rmSync(dossier, { recursive: true, force: true });
    }
});

/* ---- Marseille ---- */

const MARSEILLE = SCENES.marseille;

test('Marseille : carte sur les limites de la scène, lieux nommés uniques, dans les limites, au plus MAX_LIEUX', () => {
    const carte = lireCarte(MARSEILLE);
    assert.ok(carte);
    assert.deepEqual([carte.minX, carte.maxX, carte.minZ, carte.maxZ],
        [MARSEILLE.limites.minX, MARSEILLE.limites.maxX, MARSEILLE.limites.minZ, MARSEILLE.limites.maxZ]);
    const lieux = lireLieux(MARSEILLE);
    assert.equal(lieux.length, MARSEILLE.lieux.length, 'aucun lieu incomplet');
    assert.ok(lieux.length <= MAX_LIEUX);
    assert.equal(new Set(lieux.map((l) => l.id)).size, lieux.length);
    for (const l of lieux) {
        assert.ok(l.x > MARSEILLE.limites.minX && l.x < MARSEILLE.limites.maxX && l.z > MARSEILLE.limites.minZ && l.z < MARSEILLE.limites.maxZ, l.id);
    }
    // Chaque quartier a au moins un lieu ; le départ est un lieu (découvert dès l'arrivée)
    const quartiers = lireQuartiers(MARSEILLE);
    for (const q of quartiers) assert.ok(lieux.some((l) => quartierDe(quartiers, l) === q.id), q.id);
    assert.deepEqual(lieuxDecouverts(lieux, MARSEILLE.depart), ['fraternite']);
    // Au départ, sans mission réussie : le Panier et la rive sud sont fermés (missions d'essai)
    const fermes = quartiersFermes(quartiers, { missions: MISSIONS, reussies: [], depart: MARSEILLE.depart });
    const liste = destinationsRapides({ lieux, quartiers, fermes, decouverts: lieux.map((l) => l.id), position: MARSEILLE.depart });
    assert.ok(liste.filter(voyageRapidePermis).every((l) => quartierDe(quartiers, l) === 'q1'));
    assert.ok(liste.some((l) => l.id === 'fort-saint-jean' && l.etat === 'ferme'));
});

test('plaques : la forme courte du build (noms à part) redonne les mêmes, dans les trois villes', () => {
    const { transform } = viteConfig.plugins.find((p) => p.name === 'worldtrip-sans-notice');
    for (const ville of ['marseille', 'bordeaux', 'nantes']) {
        const url = new URL(`../src/scenes/${ville}/plaques.json`, import.meta.url);
        const brut = readFileSync(url, 'utf8');
        const { code } = transform(brut, url.pathname);
        const { plaques } = JSON.parse(brut);
        assert.deepEqual(lirePlaques(JSON.parse(code)), plaques, ville);
        assert.deepEqual(lirePlaques({ plaques }), plaques);
        assert.ok(code.length < JSON.stringify(plaques).length * 0.6, `${ville} : ${code.length} octets`);
    }
});

test('plaques (#809) : une flèche vers la rue, juste quand la caméra tourne ; une rue qui traverse : flèche double', () => {
    const rad = (d) => (d * Math.PI) / 180;
    // 0 au sud, 90 à l'est. Caméra vers le nord (180) : l'est est à droite, le nord tout droit, le sud derrière
    const est = (lacet) => flechesDeRue([90], rad(lacet));
    assert.deepEqual(est(180), [{ signe: 'simple', degres: 90 }]);
    assert.deepEqual(est(90), [{ signe: 'simple', degres: 0 }]);
    assert.deepEqual(est(0), [{ signe: 'simple', degres: 270 }]);
    // Le même repère que la commande « tout droit » du joueur
    const droit = directionMonde({ x: 0, y: -1 }, rad(90));
    assert.ok(droit.x > 0.99 && Math.abs(droit.z) < 0.01);
    const droite = directionMonde({ x: 1, y: 0 }, rad(180));
    assert.ok(droite.x > 0.99, 'est à droite quand on regarde le nord');
    assert.deepEqual(flechesDeRue([10, 190], rad(190)), [{ signe: 'double', degres: 180 }]);
    assert.deepEqual(flechesDeRue([0, 340], 0).length, 2);
    assert.deepEqual(flechesDeRue([90, 180], rad(180)).map((f) => f.degres), [90, 0], 'un coude : deux flèches');
    assert.deepEqual(flechesDeRue([], 1), []);
});

test('plaques (#809), toutes les villes : la direction de presque chaque rue ; une place où l’on est n’en a pas', () => {
    const villes = readdirSync(new URL('../src/scenes/', import.meta.url)).filter((v) => existsSync(new URL(`../src/scenes/${v}/plaques.json`, import.meta.url)));
    assert.ok(villes.length >= 4);
    for (const ville of villes) {
        const { plaques } = lire(`../src/scenes/${ville}/plaques.json`);
        const rues = [];
        for (const p of plaques) {
            assert.equal(p.vers?.length, p.noms.length, `${ville} : plaques.json à refaire (python3 outils/ign/carte.py ${ville} --plaques)`);
            p.noms.forEach((nom, i) => {
                assert.ok(p.vers[i].length <= 2 && p.vers[i].every((d) => d % 10 === 0 && d >= 0 && d < 360), `${ville} : ${nom}`);
                if (/^(Place|Square|Parvis)/.test(nom)) assert.ok(p.vers[i].length <= 1, `${ville} : ${nom}`);
                else rues.push(p.vers[i].length);
            });
        }
        assert.ok(rues.filter((n) => n === 0).length <= rues.length * 0.02, `${ville} : ${rues.filter((n) => n === 0).length} rues sans direction`);
    }
    // Repères connus : la rue Sainte-Catherine part au sud de la place de la Comédie, les cours de l'Intendance à l'ouest et du Chapeau-Rouge à l'est
    const vers = (noms, nom) => {
        const p = lire('../src/scenes/bordeaux/plaques.json').plaques.find((q) => noms.every((n) => q.noms.includes(n)));
        return p.vers[p.noms.indexOf(nom)];
    };
    const comedie = ['Place de la Comédie', 'Cours de l\'Intendance', 'Rue Sainte-Catherine'];
    assert.deepEqual([vers(comedie, 'Rue Sainte-Catherine'), vers(comedie, 'Cours de l\'Intendance'), vers(comedie, 'Place de la Comédie')], [[10], [280], []]);
    assert.deepEqual(vers(['Place de la Comédie', 'Cours du Chapeau-Rouge'], 'Cours du Chapeau-Rouge'), [90]);
});

test('Marseille : plaques de rue écrites par outils/ign/carte.py, au moins deux noms de rues de 1880 chacune', () => {
    const { plaques } = MARSEILLE;
    assert.ok(plaques.length > 50, `${plaques.length} carrefours`);
    const rues1880 = lire('../outils/ign/1880.json').rues.noms.map((r) => r.nom);
    for (const p of plaques) {
        assert.ok(p.noms.length >= 2 && new Set(p.noms).size === p.noms.length, JSON.stringify(p));
        for (const nom of p.noms) assert.ok(rues1880.includes(nom), nom);
        assert.ok(p.x >= MARSEILLE.limites.minX - 50 && p.x <= MARSEILLE.limites.maxX + 50, JSON.stringify(p));
    }
    // Le coin du quai de la Fraternité et de la Canebière a ses plaques, près du départ
    assert.ok(plaques.some((p) => p.noms.includes('La Canebière') && p.noms.includes('Quai de la Fraternité')));
});

const terrains = terrainsDe(MARSEILLE);
test('Marseille (terrains générés) : chaque lieu du voyage rapide est libre (ni bâtiment ni mer) pour y poser le personnage',
    { skip: terrains ? false : 'terrains non générés (outils/README.md)' }, () => {
        const obstacles = indexer([...terrains.obstacles, { nom: 'mer', mer: terrains.relief }]);
        for (const l of lireLieux(MARSEILLE)) {
            assert.ok(libre(l.x, l.z, RAYON + 0.5, obstacles), `${l.id} (${l.x}, ${l.z})`);
        }
    });

test('Marseille : l’image de la carte est une ressource déclarée (publiée avec les modèles et les terrains)', () => {
    const manifeste = lire('../public/navinum.json');
    const declarees = Object.keys(manifeste.configSchema['x-navinum']?.ressources ?? {});
    assert.ok(declarees.includes(MARSEILLE.carte.image), `${MARSEILLE.carte.image} à publier (bin/publier-ressources)`);
    const fichier = new URL(`../ressources/${MARSEILLE.carte.image}`, import.meta.url);
    if (existsSync(fichier)) assert.ok(readFileSync(fichier).subarray(8, 12).toString() === 'WEBP');
});

test('carte : les halles de Noailles sont dessinées sur le plan, à la couleur de leur toit (#512)', { skip: !python && 'python3 ou Pillow absent' }, () => {
    // Le plan est dessiné par outils/ign/carte.py dans un dossier temporaire ; on lit le pixel du centre de chaque halle
    const dossier = mkdtempSync(join(tmpdir(), 'carte-'));
    try {
        const script = `
import json, sys
sys.path.insert(0, ${JSON.stringify(new URL('../outils/ign/', import.meta.url).pathname)})
import carte, terrain
from halles import HALLES
from PIL import Image
with open(carte.PLAN) as f:
    limites = json.load(f)['limites']
donnees, _ = terrain.charger()
chemin = sys.argv[1] + '/carte.png'
carte.dessiner(donnees, limites, chemin, 'PNG')
im = Image.open(chemin)
res = []
for h in HALLES:
    p = ((h['x'] - limites['minX']) * carte.ECHELLE, (h['z'] - limites['minZ']) * carte.ECHELLE)
    res.append({'id': h['id'], 'pixel': list(im.getpixel(p)), 'toit': list(carte.couleur_toit(h['toit'])),
                'sol': list(carte.SOL)})
print(json.dumps(res))
`;
        const res = JSON.parse(execFileSync('python3', ['-c', script, dossier], { encoding: 'utf8' }));
        assert.deepEqual(res.map((h) => h.id), ['capucins', 'delacroix']);
        for (const h of res) {
            assert.deepEqual(h.pixel, h.toit, `${h.id} absente du plan`);
            assert.notDeepEqual(h.pixel, h.sol);
        }
    } finally {
        rmSync(dossier, { recursive: true, force: true });
    }
});
