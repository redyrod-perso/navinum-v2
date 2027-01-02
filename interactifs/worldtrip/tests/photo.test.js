// Photo souvenir de fin de mission (#653) : tenue, partage à plusieurs, carton, place du groupe, sépia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    CHAMP_PHOTO, NEGATIF, cadreAvecFond, cadreDuGroupe, choisirPlace, demiLargeur, lirePhoto, lireTenue, nomDuFichier, placesDuGroupe, tenueDuGenre, texteDuCarton,
} from '../src/logique/photo.js';
import { RienAEcrire, avecTenue, lireVoyageCommun, partirEnsemble } from '../src/logique/equipe.js';
import { lireVoyage } from '../src/logique/voyage.js';
import { apparenceAvatar, peauDePhoto, teinteCostume } from '../src/logique/avatar3d.js';
import { niveaux, tirageNet, virer } from '../src/affichage/tirage.js';
import { indexer } from '../src/logique/grille.js';
import { estCache } from '../src/logique/vue.js';
import { libre } from '../src/logique/deplacement.js';
import { avatar } from '../../../assets/lib/navinum-api/src/modules/avatar/Avatar.js';
import { lieuDePhoto, plansAvecPhoto } from './aide-terrains.js';
import PHOTOGRAPHE from '../src/photographe1880.json' with { type: 'json' };
import COSTUMES from '../src/costumes1880.json' with { type: 'json' };
const SCENES = Object.fromEntries(['marche', 'bordeaux'].map((id) => [id, JSON.parse(readFileSync(new URL(`../src/scenes/${id}/plan.json`, import.meta.url), 'utf8'))]));

test('tenue : jupe pour « femme », costume pour « homme », vide, invité ou valeur inconnue', () => {
    assert.equal(tenueDuGenre('femme'), 'jupe');
    for (const g of ['homme', null, undefined, '', 'Femme', 1]) assert.equal(tenueDuGenre(g), 'costume', String(g));
    for (const t of ['costume', 'jupe', 'casquette']) assert.ok(COSTUMES[t], t);
});

test('à plusieurs, seule la tenue est partagée : jamais le genre, et une valeur abîmée donne le costume', () => {
    const etat = avecTenue({ avatars: { Léa: { v: 1 } } }, 'Léa', tenueDuGenre('femme'));
    assert.deepEqual(etat, { avatars: { Léa: { v: 1 } }, tenues: { Léa: 'jupe' } });
    // Genre vide et « homme » : rien n'est écrit, rien ne les distingue
    for (const g of [null, 'homme']) assert.throws(() => avecTenue(etat, 'Tom', tenueDuGenre(g)), RienAEcrire);
    assert.deepEqual(avecTenue(etat, 'Léa', 'costume').tenues, { Léa: 'costume' });
    assert.doesNotMatch(JSON.stringify(etat), /femme|homme|genre/);
    assert.throws(() => avecTenue(etat, 'Léa', 'jupe'), RienAEcrire);
    assert.throws(() => avecTenue(null, 'Tom', 'pirate'), RienAEcrire);
    assert.deepEqual(lireVoyageCommun({ tenues: { Léa: 'jupe', Tom: 4 } }, 1).tenues, { Léa: 'jupe', Tom: 'costume' });
    assert.deepEqual(lireVoyageCommun({ tenues: ['jupe'] }, 1).tenues, {});
    assert.deepEqual(partirEnsemble({ ...etat, destination: 0 }, 0, 2).tenues, { Léa: 'jupe' });
    assert.equal(lireTenue('constructor'), 'costume');
});

test('réglage : la configuration l’emporte, un champ vide prend celui de la scène, pas de photo sans ville ni année', () => {
    const plan = { photo: { ville: 'Ville', annee: '1880' } };
    const jeu = { sequence: true, textes: {}, telechargerSurPoste: false };
    assert.deepEqual(lirePhoto(undefined, plan), { ville: 'Ville', annee: '1880', ...jeu });
    assert.deepEqual(lirePhoto({ active: true, ville: ' Port ', annee: '' }, plan), { ville: 'Port', annee: '1880', ...jeu });
    assert.equal(lirePhoto({ active: false }, plan), null);
    assert.equal(lirePhoto({ ville: 'Port' }, {}), null);
    for (const abime of [null, 3, 'x', [1]]) assert.deepEqual(lirePhoto(abime, plan), { ville: 'Ville', annee: '1880', ...jeu });
    const [d] = lireVoyage({ destinations: [{ scene: 'bordeaux', photo: { annee: 'vers 1881' } }] }, SCENES, { parDefaut: 'marche' });
    assert.deepEqual(d.photo, { ville: 'Bordeaux', annee: 'vers 1881', ...jeu, fonds: SCENES.bordeaux.photo.fonds });
    assert.equal(lireVoyage({ destinations: [{ scene: 'marche' }] }, SCENES, { parDefaut: 'marche' })[0].photo, null);
});

test('carton : le lieu nommé le plus proche, sinon la ville seule ; nom de fichier sans accent', () => {
    const lieux = [{ nom: 'Place', x: 0, z: 0 }, { nom: 'Quai', x: 50, z: 0 }];
    assert.deepEqual(texteDuCarton({ ville: 'Ville', annee: '1880' }, lieux, { x: 40, z: 0 }), { lieu: 'Quai', legende: 'Ville, 1880' });
    assert.equal(texteDuCarton({ ville: 'Ville', annee: '1880' }, lieux, { x: 900, z: 0 }).lieu, '');
    // Le lieu que la photo montre, même si un autre est plus près du groupe (#759) ; inconnu : le plus proche
    const autre = lieux.map((l, i) => ({ ...l, id: `l${i}` }));
    const loin = autre.find((l) => l.nom !== 'Quai');
    assert.equal(texteDuCarton({ ville: 'Ville', annee: '1880' }, autre, { x: 40, z: 0 }, loin.id).lieu, loin.nom);
    assert.equal(texteDuCarton({ ville: 'Ville', annee: '1880' }, autre, { x: 40, z: 0 }, 'nulle-part').lieu, 'Quai');
    assert.equal(nomDuFichier({ ville: 'Sète / Port', annee: 'vers 1880' }), 'photo-sete-port-vers-1880.jpg');
    assert.equal(nomDuFichier({ ville: '東京', annee: '…' }), 'photo-souvenir.jpg');
});

test('de 1 à 8 personnes : personne ne se touche ni n’est caché, tous tiennent dans le cadre', () => {
    for (let n = 1; n <= 8; n += 1) {
        const places = placesDuGroupe(n);
        assert.equal(places.length, n);
        for (const [i, a] of places.entries()) {
            for (const b of places.slice(i + 1)) {
                assert.ok(Math.hypot(a.cote - b.cote, a.avant - b.avant) > 0.6, `${n} : trop près`);
                if (a.avant !== b.avant) assert.ok(Math.abs(a.cote - b.cote) > 0.3, `${n} : un visage caché`);
            }
        }
        const { recul } = cadreDuGroupe(n);
        assert.ok(recul >= 4 && recul < 12, `${n} : ${recul} m`);
        assert.ok(demiLargeur(n) < recul * Math.tan(0.25) * (4 / 3), `${n} : déborde`);
    }
});

const plat = { sol: () => 0, limites: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, soleil: { x: 0, z: -1 } };
const mur = (x0, z0, x1, z1, haut = 10) => ({ min: [x0, 0, z0], max: [x1, haut, z1] });

test('place : dégagée jusqu’à l’appareil, soleil de face, une façade au fond plutôt que le vide', () => {
    const obstacles = indexer([mur(-60, -45, 60, -40), mur(-3, -3, -1, -1)]);
    const p = choisirPlace({ centre: { x: 0, z: 0 }, n: 4, obstacles, vue: obstacles, ...plat });
    assert.ok(Math.cos(p.angle) > 0.5, 'le groupe regarde vers la lumière (+z)');
    assert.ok(p.oeil.z > p.z);
    assert.equal(estCache(p.oeil, p.cible, obstacles), false);
    assert.ok(libre(p.x, p.z, 0.5, obstacles) && libre(p.oeil.x, p.oeil.z, 0.3, obstacles));
});

test('place : aucun poteau juste derrière une tête', () => {
    const poteaux = [];
    for (let x = -20; x <= 20; x += 5) poteaux.push({ cercle: { x, z: -9, r: 0.15 }, min: [x - 0.15, 0, -9.15], max: [x + 0.15, 5, -8.85] });
    const obstacles = indexer([mur(-60, -45, 60, -40), ...poteaux]);
    const p = choisirPlace({ centre: { x: 0, z: 0 }, n: 1, obstacles, vue: obstacles, ...plat });
    const l = Math.hypot(p.x - p.oeil.x, p.z - p.oeil.z);
    for (let d = 1; d < 13; d += 0.25) {
        assert.ok(libre(p.x + ((p.x - p.oeil.x) / l) * d, p.z + ((p.z - p.oeil.z) / l) * d, 0.25, obstacles), `poteau à ${d} m`);
    }
});

test('place : aucune dans un réduit ou au bord du vide, sans erreur', () => {
    const boite = indexer([mur(-40, -40, 40, -1.5), mur(-40, 1.5, 40, 40), mur(-40, -2, -1.5, 2), mur(1.5, -2, 40, 2)]);
    assert.equal(choisirPlace({ centre: { x: 0, z: 0 }, n: 2, obstacles: boite, vue: boite, ...plat }), null);
    const pente = { ...plat, sol: (x) => x };
    assert.equal(choisirPlace({ centre: { x: 0, z: 0 }, n: 2, obstacles: indexer([]), vue: indexer([]), ...pente }), null);
});

test('fond demandé (#724) : le groupe se place devant, sinon la place habituelle', () => {
    const fond = { x: 0, z: 60 };
    const vide = indexer([]);
    const p = choisirPlace({ centre: { x: 0, z: 0 }, n: 2, obstacles: vide, vue: vide, ...plat, fond });
    const l = Math.hypot(fond.x - p.oeil.x, fond.z - p.oeil.z);
    assert.ok((-Math.sin(p.angle) * (fond.x - p.oeil.x) - Math.cos(p.angle) * (fond.z - p.oeil.z)) / l > Math.cos(0.2));
    for (const plan of plansAvecPhoto) {
        for (const [id, f] of Object.entries(plan.photo.fonds ?? {})) {
            assert.ok(plan.emplacements.some((e) => e.id === id) && Number.isFinite(f.x) && Number.isFinite(f.z), `${plan.id}, ${id}`);
            assert.deepEqual(lirePhoto(null, plan).fonds[id], f);
            // Photo prise ailleurs (#869) : là où l'on voit vraiment le fond, donc tout près, et dans la ville
            if (f.depuis) assert.ok(Math.hypot(f.depuis.x - f.x, f.depuis.z - f.z) < 40 && plan.lieux.some((l) => l.id === f.lieu), `${plan.id}, ${id} : depuis`);
        }
    }
});

test('fond demandé (#809) : l’appareil recule pour montrer le haut du monument, pieds compris ; pas la place : le cadre habituel', () => {
    for (const n of [1, 2, 6, 8]) {
        const { recul, hauteur, vise } = cadreAvecFond(n);
        const regard = Math.atan((vise - hauteur) / recul);
        assert.ok(hauteur + recul * Math.tan(regard - CHAMP_PHOTO / 2) < 0, `les pieds sont dans l’image, à ${n}`);
        assert.ok(recul >= cadreDuGroupe(n).recul);
    }
    const haut = ({ recul, hauteur, vise }) => hauteur + 70 * Math.tan(Math.atan((vise - hauteur) / recul) + CHAMP_PHOTO / 2);
    assert.ok(haut(cadreAvecFond(1)) > 20 && haut(cadreDuGroupe(1)) < 12, 'le Grand-Théâtre (23 m) à 70 m');
    const place = (obstacles) => choisirPlace({ centre: { x: 0, z: 0 }, n: 1, obstacles: indexer(obstacles), vue: indexer(obstacles), ...plat, fond: { x: 0, z: 60 } });
    const recul = (p) => Math.hypot(p.oeil.x - p.x, p.oeil.z - p.z);
    assert.ok(Math.abs(recul(place([])) - cadreAvecFond(1).recul) < 1e-6);
    // Une petite cour, 4 m sur 8 : le cadre d'avant
    const mur = (min, max) => ({ min: [min[0], 0, min[1]], max: [max[0], 5, max[1]] });
    const cour = [mur([-40, -40], [-2, 40]), mur([2, -40], [40, 40]), mur([-40, -40], [40, -4]), mur([-40, 4], [40, 40])];
    assert.ok(Math.abs(recul(place(cour)) - cadreDuGroupe(1).recul) < 1e-6);
});

for (const plan of plansAvecPhoto) {
    const scene = lieuDePhoto(plan);
    test(`${plan.id} : la photo d’une mission qui finit un niveau a son monument derrière le groupe, bien dans le cadre (#809)`, { skip: scene ? false : 'terrains absents (voir tests/terrains.test.js)' }, () => {
        const demiChamp = Math.atan(Math.tan(CHAMP_PHOTO / 2) * (NEGATIF.largeur / NEGATIF.hauteur));
        for (const [id, fond] of Object.entries(plan.photo.fonds ?? {})) {
            const centre = fond.depuis ?? plan.emplacements.find((e) => e.id === id);
            for (const n of [1, 2, 6]) {
                const p = choisirPlace({ centre, n, photographe: PHOTOGRAPHE, ...scene, fond });
                const l = Math.hypot(fond.x - p.oeil.x, fond.z - p.oeil.z);
                const ecart = Math.acos(-(Math.sin(p.angle) * (fond.x - p.oeil.x) + Math.cos(p.angle) * (fond.z - p.oeil.z)) / l);
                assert.ok(ecart < demiChamp / 2, `${id}, à ${n} : fond à ${(ecart * 180 / Math.PI).toFixed(0)}° de l’axe`);
            }
        }
    });
}

// L'après-midi aussi (#680) : le soleil choisit la place, et cette lumière reste disponible dans le plan
for (const [plan, ambiance] of plansAvecPhoto.flatMap((p) => [...new Set([p.ambiance, 'apres-midi'])].map((a) => [p, a]))) {
    const scene = lieuDePhoto(plan, ambiance);
    test(`${plan.id}, ${ambiance} : une place pour la photo près de chaque emplacement, seul ou à huit`, { skip: scene ? false : 'terrains absents (voir tests/terrains.test.js)' }, () => {
        for (const e of plan.emplacements) {
            for (const n of [1, 8]) {
                const p = choisirPlace({ centre: e, n, photographe: PHOTOGRAPHE, ...scene });
                assert.ok(p, `${e.id}, ${n}`);
                assert.ok(p.chambre, `${e.id}, ${n} : pas de place pour le photographe`);
                assert.equal(estCache(p.oeil, p.cible, scene.vue), false, `${e.id}, ${n} : caché`);
            }
        }
    });
}

test('peau la plus sombre éclaircie, dans la même teinte ; les autres intactes', () => {
    const de = (peau) => { const r = avatar.reglagesDepuis({ peau }); return apparenceAvatar(r, avatar.couleurs(r)); };
    const clarte = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
    let eclaircies = 0;
    for (const peau of avatar.valeurs('peau')) {
        const { peau: avant } = de(peau);
        const apres = teinteCostume(de(peau), 'peau');
        assert.ok(clarte(apres) >= 77, peau);
        if (clarte(avant) >= 78) assert.deepEqual(apres, avant, peau);
        else eclaircies += 1;
    }
    assert.ok(eclaircies >= 1);
    assert.equal(peauDePhoto(null), null);
    assert.equal(teinteCostume(null, 'peau'), null);
});

test('sépia : tons bruns, contraste étiré, bords plus sombres, image unie sans erreur', () => {
    const l = 40;
    const h = 30;
    const pixels = new Uint8ClampedArray(l * h * 4);
    for (let i = 0; i < l * h; i += 1) pixels.set((i % 2 ? [90, 90, 90, 255] : [130, 130, 130, 255]), i * 4);
    virer(pixels, l, h, () => 0.5);
    const px = (x, y) => [...pixels.slice((y * l + x) * 4, (y * l + x) * 4 + 4)];
    for (const [x, y] of [[20, 15], [21, 15], [0, 0]]) {
        const [r, v, b, a] = px(x, y);
        assert.ok(r > v && v > b && a === 255);
    }
    assert.ok(px(20, 15)[0] - px(21, 15)[0] > 150, 'contraste étiré');
    assert.ok(px(0, 0)[0] < px(20, 15)[0], 'coin plus sombre');
    virer(new Uint8ClampedArray(16).fill(7), 2, 2);
    const histogramme = new Uint32Array(256);
    histogramme[100] = 50;
    const [bas, haut] = niveaux(histogramme, 50);
    assert.ok(haut > bas);
});

/** Faux négatif, et document qui rend un faux carton : assez pour etapesDuTirage(). */
function fauxNegatif(l, h) {
    const pixels = new Uint8ClampedArray(l * h * 4).map((_, i) => (i * 37) % 200);
    const vu = { lectures: 0 };
    const ctx = new Proxy({
        getImageData: () => { vu.lectures += 1; return { data: pixels }; }, measureText: () => ({ width: 1 }),
    }, { get: (o, n) => o[n] ?? (() => {}), set: () => true });
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    return { negatif: { width: l, height: h, getContext: () => ctx }, vu };
}

test('tirage net préparé pendant la séquence (#848) : par petits morceaux, une seule fois ; demandé, il finit d’une traite', async () => {
    const h = 30;
    const essai = () => {
        const { negatif, vu } = fauxNegatif(20, h);
        let t = 0;
        const attentes = [];
        const net = tirageNet(negatif, { lieu: 'Ici', legende: 'Ville, 1880' }, {
            maintenant: () => { t += 1; return t; }, // chaque étape prend 1 ms
            pause: () => new Promise((r) => { attentes.push(r); }),
            fichier: async () => 'photo',
        });
        return { net, vu, attentes };
    };
    const tour = () => new Promise((r) => { setImmediate(r); });
    const seul = essai();
    seul.net.preparer();
    for (let i = 0; i < 200; i += 1) {
        await tour();
        seul.attentes[i]?.();
    }
    assert.ok(seul.attentes.length >= (2 * h) / 5, `${seul.attentes.length} pauses`);
    assert.equal(await seul.net.obtenir(), 'photo');
    seul.net.preparer();
    await seul.net.obtenir();
    assert.equal(seul.vu.lectures, 1, 'le négatif est viré sur place : une seule fois');
    const presse = essai();
    presse.net.preparer();
    const fichier = presse.net.obtenir();
    presse.attentes[0]();
    assert.equal(await fichier, 'photo');
    assert.equal(presse.attentes.length, 1);
});

test('tirage net sur un appareil lent (#848) : une pause par image de 250 ms, il finit pourtant bien avant la fin de la séquence', async () => {
    const { negatif } = fauxNegatif(20, 900);
    let t = 0;
    const net = tirageNet(negatif, { lieu: 'Ici', legende: 'Ville, 1880' }, {
        maintenant: () => { t += 0.2; return t; }, // chaque ligne prend 0,2 ms
        pause: async () => { t += 250; },
        fichier: async () => t,
    });
    net.preparer();
    assert.ok(await new Promise((r) => { setTimeout(() => r(net.obtenir()), 50); }) < 8000);
});

test('les costumes de la photo sont des ressources publiées, aux tailles des modèles décrits', () => {
    const { configSchema } = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url), 'utf8'));
    for (const c of [...Object.values(COSTUMES), PHOTOGRAPHE.photographe, PHOTOGRAPHE.chambre]) assert.equal(configSchema['x-navinum'].ressources[c.fichier]?.taille, c.poids, c.fichier);
});
