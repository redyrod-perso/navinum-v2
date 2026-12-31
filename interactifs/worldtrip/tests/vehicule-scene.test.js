/*
 * Voiture d'une ligne en 3D (#555, #662), dans une scène sans affichage : attelée, elle garde ses chevaux et son timon ;
 * automotrice, elle n'a ni l'un ni l'autre, mais un réservoir sous le toit. Tout tient dans l'emprise du gabarit.
 * Ferry-boat (#729) : coque dans la route dégagée, places des joueurs libres, deux maillages seulement.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { CAISSE, GABARITS, PLACES, TENDELET } from '../src/logique/ferry.js';
import { formesVoiture } from '../src/scene/attelage.js';
import { TAILLE_BOIS, cartesBois, formesBateau } from '../src/scene/bateau.js';

// Les sources importent Babylon.js sans extension (résolues par Vite) : Node a besoin du « .js »
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (nom, contexte, suite) =>
    suite(nom.startsWith('@babylonjs/') && !nom.endsWith('.js') ? nom + '.js' : nom, contexte);`)}`);
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
const { Scene } = await import('@babylonjs/core/scene');
const { Color3 } = await import('@babylonjs/core/Maths/math.color');
const { Mesh } = await import('@babylonjs/core/Meshes/mesh');
const { CreateBox } = await import('@babylonjs/core/Meshes/Builders/boxBuilder');
const { PBRMaterial } = await import('@babylonjs/core/Materials/PBR/pbrMaterial');
const { RawTexture } = await import('@babylonjs/core/Materials/Textures/rawTexture');
const { construireVehicule } = await import('../src/scene/vehicule.js');

/** Encombrement de la coque du ferry-boat (m), bourrelets compris. */
const COQUE = { longueur: 13.4, largeur: 4 };
const COULEURS = Object.fromEntries(['coque', 'toile', 'caisse', 'bois', 'toit', 'fer', 'reservoir', 'robe', 'crin'].map((n) => [n, new Color3(0.5, 0.5, 0.5)]));

function construire(t, forme) {
    const moteur = new NullEngine();
    t.after(() => moteur.dispose());
    const vehicule = construireVehicule(new Scene(moteur), forme, COULEURS, { CreateBox, Mesh, PBRMaterial, RawTexture });
    const matieres = new Set(vehicule.noeud.getChildMeshes().map((m) => m.material?.name).filter(Boolean));
    return { ...vehicule, matieres, boite: () => vehicule.noeud.getHierarchyBoundingVectors(true) };
}
/** Les faces d'un maillage se voient-elles du côté de leur normale ? Même sens de parcours que celles d'une boîte. */
function sensDesFaces(m) {
    const [p, n, i] = [m.getVerticesData('position'), m.getVerticesData('normal'), m.getIndices()];
    const point = (t, k) => [t[3 * k], t[3 * k + 1], t[3 * k + 2]];
    const sens = new Set();
    for (let k = 0; k < i.length; k += 3) {
        const [a, b, c] = [0, 1, 2].map((d) => point(p, i[k + d]));
        const [u, v] = [b, c].map((q) => q.map((t, d) => t - a[d]));
        const croix = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        sens.add(Math.sign(croix.reduce((somme, t, d) => somme + t * point(n, i[k])[d], 0)));
    }
    return [...sens];
}
const cheval = (n) => n.startsWith('cheval');

test('voiture attelée : ses deux chevaux trottent devant elle, sans réservoir', (t) => {
    const { matieres, boite, animer, noeud } = construire(t, 'voiture');
    assert.deepEqual([...matieres].filter(cheval), ['cheval']);
    assert.ok(!matieres.has('voiture-reservoir'));
    const { max } = boite();
    assert.ok(max.z > 6 && max.z <= GABARITS.voiture.aTerre.emprise.avant + 0.1, `avant à ${max.z.toFixed(2)} m`);
    const angles = (nom) => noeud.getChildTransformNodes(true).filter((n) => n.name === nom).map((n) => n.rotation.x);
    const repos = angles('jambe-bas');
    assert.equal(repos.length, 8);
    animer(0.8);
    assert.ok(angles('jambe-bas').some((a, i) => Math.abs(a - repos[i]) > 0.2));
    assert.ok(angles('essieu').length === 2 && angles('essieu').every((a) => a > 2), 'les roues tournent');
    animer(null);
    assert.deepEqual(angles('jambe-bas'), repos);
});

test('automotrice : ni chevaux, ni timon, ni rien au-dessus du toit ; un réservoir sur la plate-forme avant', (t) => {
    const attelee = construire(t, 'voiture').boite();
    const { matieres, boite, animer, noeud } = construire(t, 'automotrice');
    assert.deepEqual([...matieres].filter(cheval), []);
    const { emprise } = GABARITS.automotrice.aTerre;
    const { min, max } = boite();
    assert.ok(max.z <= emprise.avant && min.z >= emprise.arriere, `de ${min.z.toFixed(2)} à ${max.z.toFixed(2)} m`);
    assert.equal(max.y, attelee.max.y, 'pas plus haute : aucune cheminée');
    const reservoir = noeud.getChildMeshes().find((m) => m.material?.name === 'voiture-reservoir').getBoundingInfo().boundingBox;
    assert.ok(reservoir.minimumWorld.z > CAISSE.avant && reservoir.maximumWorld.z < GABARITS.automotrice.proue);
    assert.ok(reservoir.maximumWorld.y < CAISSE.haut);
    const de = (nom) => sensDesFaces(noeud.getChildMeshes().find((m) => m.material?.name === nom));
    const reference = sensDesFaces(CreateBox('repere', { size: 1 }, noeud.getScene()));
    for (const nom of ['voiture-caisse', 'voiture-reservoir', 'voiture-fer']) assert.deepEqual(de(nom), reference, `${nom} vu de l'intérieur`);
    animer(12);
    animer(null);
});

test('voiture d’une ligne : une version simple pour le loin, de même taille, au plus la moitié des triangles', (t) => {
    for (const forme of ['voiture', 'automotrice']) {
        const { detail, loin } = construire(t, forme);
        const triangles = (lot) => lot.reduce((s, m) => s + m.getIndices().length / 3, 0);
        assert.equal(detail.length, loin.length);
        assert.ok(triangles(loin) < triangles(detail) / 2, `${forme} : ${triangles(loin)} contre ${triangles(detail)}`);
        const haut = (lot) => Math.max(...lot.map((m) => m.getBoundingInfo().boundingBox.maximumWorld.y));
        assert.ok(Math.abs(haut(loin) - haut(detail)) < 0.05);
    }
});

const GRIS = [0.5, 0.5, 0.5];
const FORMES = Object.values(formesBateau({ coque: GRIS, toile: GRIS, bois: GRIS, fer: GRIS }));
/** Triangles du ferry-boat : [[x, y, z] × 3]. */
const TRIANGLES = FORMES.flatMap(({ positions: p, indices: n }) => Array.from({ length: n.length / 3 }, (_, k) => [0, 1, 2]
    .map((d) => p.slice(3 * n[3 * k + d], 3 * n[3 * k + d] + 3))));

/** Points répartis sur un triangle (tous les seizièmes de ses côtés). */
const pointsDe = ([a, b, c], n = 16) => Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 - i }, (_, j) => a
    .map((t, d) => (t * (n - i - j) + b[d] * i + c[d] * j) / n))).flat();

test('ferry-boat : deux maillages, vus du bon côté, sans excès de triangles', (t) => {
    const { matieres, noeud, animer } = construire(t, 'bateau');
    assert.deepEqual([...matieres].sort(), ['ferry-bois', 'ferry-fer']);
    const maillages = noeud.getChildMeshes();
    assert.equal(maillages.length, 2);
    const reference = sensDesFaces(CreateBox('repere', { size: 1 }, noeud.getScene()));
    for (const m of maillages) {
        assert.deepEqual(sensDesFaces(m), reference, m.name);
        assert.ok(m.getVerticesData('color').every((c) => c >= 0 && c <= 1));
    }
    assert.ok(TRIANGLES.length < 5500, `${TRIANGLES.length} triangles`);
    animer(3);
    animer(null);
});

test('bateau d’une ligne (#756) : plus long que le ferry-boat, dans son emprise ; rien ne touche les passagers', () => {
    const g = GABARITS.vapeur;
    const blanc = [1, 1, 1];
    const { bois, fer } = formesBateau({ coque: blanc, toile: blanc, bois: blanc, fer: blanc }, g);
    const tris = [bois, fer].flatMap(({ positions: p, indices: n }) => Array.from({ length: n.length / 3 }, (_, k) => [0, 1, 2].map((d) => p.slice(3 * n[3 * k + d], 3 * n[3 * k + d] + 3))));
    assert.ok(tris.length < 7500, `${tris.length} triangles`);
    const points = tris.flat();
    assert.ok(points.every(([, y, z]) => z >= g.emprise.arriere - 0.2 && z <= g.emprise.avant + 0.2 && y <= g.emprise.haut));
    assert.ok(Math.max(...points.map((p) => p[2])) > 9.9);
    const toile = points.filter(([x, y]) => y > g.toit.bas && Math.abs(x) > 0.5);
    assert.ok(toile.every(([, , z]) => z >= g.toit.arriere - 0.1 && z <= g.toit.avant + 0.03));
    for (const { cote, avant } of [...g.places, g.compagnon, g.compagnonEquipe]) {
        const dedans = ([x, y, z]) => y > g.plancher + 0.02 && y < g.plancher + 2 && Math.hypot(x - cote, z - avant) < 0.3;
        assert.ok(!tris.some((tri) => pointsDe(tri).some(dedans)), `place ${cote}, ${avant}`);
    }
});

test('ferry-boat : la coque tient dans la route dégagée, la toile sur l’obstacle de la caméra', () => {
    const points = TRIANGLES.flat();
    assert.ok(points.every(([, , z]) => Math.abs(z) <= COQUE.longueur / 2));
    // Au-dessus des mains courantes, seule la toile dépasse, comme avant (#521)
    assert.ok(points.filter(([, y]) => y < 2).every(([x]) => Math.abs(x) <= COQUE.largeur / 2));
    const toile = points.filter(([x, y]) => y > TENDELET.bas && Math.abs(x) > 0.5);
    assert.ok(toile.length > 100);
    assert.ok(toile.every(([x, , z]) => Math.abs(x) <= TENDELET.demiLargeur + 0.03 && z >= TENDELET.arriere - 0.1 && z <= TENDELET.avant + 0.03));
    assert.ok(Math.max(...points.map(([, y]) => y)) > TENDELET.haut + 1, 'la cheminée dépasse la toile');
});

test('ferry-boat : rien ne touche les joueurs ni Lou à bord, sur un pont plein', () => {
    const { plancher, compagnon, compagnonEquipe } = GABARITS.bateau;
    const rayon = 0.3;
    for (const { cote, avant } of [...PLACES, compagnon, compagnonEquipe]) {
        // Cylindre du passager, du pont à 2 m : aucun point d'un triangle n'y entre
        const dedans = ([x, y, z]) => y > plancher + 0.02 && y < plancher + 2 && Math.hypot(x - cote, z - avant) < rayon;
        const gene = TRIANGLES.filter((tri) => pointsDe(tri).some(dedans));
        assert.equal(gene.length, 0, `place ${cote}, ${avant}`);
        const pont = TRIANGLES.some((tri) => tri.every(([, y]) => Math.abs(y - plancher) < 1e-6)
            && Math.min(...tri.map((p) => p[2])) <= avant && Math.max(...tri.map((p) => p[2])) >= avant);
        assert.ok(pont, `pont sous ${cote}, ${avant}`);
    }
});

test('voiture d’une ligne : rien ne touche les joueurs, Lou ni le cocher sur les plates-formes', () => {
    for (const forme of ['voiture', 'automotrice']) {
        const { plancher, places, compagnon, compagnonEquipe, conducteur } = GABARITS[forme];
        const pieces = Object.values(formesVoiture(Object.fromEntries(['caisse', 'bois', 'toit', 'fer', 'reservoir'].map((n) => [n, GRIS])), GABARITS[forme]));
        const faces = pieces.flatMap(({ positions: p, indices: n }) => Array.from({ length: n.length / 3 }, (_, k) => [0, 1, 2]
            .map((d) => p.slice(3 * n[3 * k + d], 3 * n[3 * k + d] + 3))));
        // Lou, plus mince, se tient plus près du garde-corps
        for (const [{ cote, avant }, rayon] of [...places, conducteur].map((p) => [p, 0.23]).concat([[compagnon, 0.23], [compagnonEquipe, 0.16]])) {
            const dedans = ([x, y, z]) => y > plancher + 0.02 && y < plancher + 1.9 && Math.hypot(x - cote, z - avant) < rayon;
            assert.ok(!faces.some((tri) => pointsDe(tri).some(dedans)), `${forme} : place ${cote}, ${avant}`);
        }
    }
});

test('ferry-boat : cartes du bois pleines, jointes d’un bord à l’autre, les mêmes à chaque fois', () => {
    const { couleur, relief } = cartesBois();
    assert.equal(couleur.length, TAILLE_BOIS ** 2 * 4);
    assert.equal(relief.length, couleur.length);
    assert.deepEqual(cartesBois().couleur, couleur);
    const gris = (x, y) => couleur[4 * (y * TAILLE_BOIS + x)];
    assert.ok(gris(0, 5) < gris(TAILLE_BOIS / 2, 5), 'joint sombre au bord de la planche');
    for (let x = 0; x < TAILLE_BOIS; x++) assert.ok(Math.abs(gris(x, 0) - gris(x, TAILLE_BOIS - 1)) < 20, `raccord en ${x}`);
});
