/*
 * Voiture d'une ligne en 3D (#555, #662), dans une scène sans affichage : attelée, elle garde ses chevaux et son timon ;
 * automotrice, elle n'a ni l'un ni l'autre, mais un réservoir sous le toit. Tout tient dans l'emprise du gabarit.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { CAISSE, GABARITS } from '../src/logique/ferry.js';

// Les sources importent Babylon.js sans extension (résolues par Vite) : Node a besoin du « .js »
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (nom, contexte, suite) =>
    suite(nom.startsWith('@babylonjs/') && !nom.endsWith('.js') ? nom + '.js' : nom, contexte);`)}`);
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
const { Scene } = await import('@babylonjs/core/scene');
const { Color3 } = await import('@babylonjs/core/Maths/math.color');
const { Mesh } = await import('@babylonjs/core/Meshes/mesh');
const { CreateBox } = await import('@babylonjs/core/Meshes/Builders/boxBuilder');
const { PBRMaterial } = await import('@babylonjs/core/Materials/PBR/pbrMaterial');
const { construireVehicule } = await import('../src/scene/vehicule.js');

const COULEURS = Object.fromEntries(['coque', 'toile', 'caisse', 'bois', 'toit', 'fer', 'reservoir', 'robe', 'crin'].map((n) => [n, new Color3(0.5, 0.5, 0.5)]));

function construire(t, forme) {
    const moteur = new NullEngine();
    t.after(() => moteur.dispose());
    const vehicule = construireVehicule(new Scene(moteur), forme, COULEURS, { CreateBox, Mesh, PBRMaterial });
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
const cheval = (n) => n.startsWith('cheval-');

test('voiture attelée : ses deux chevaux trottent devant elle, sans réservoir', (t) => {
    const { matieres, boite, animer, noeud } = construire(t, 'voiture');
    assert.deepEqual([...matieres].filter(cheval).sort(), ['cheval-crin', 'cheval-robe']);
    assert.ok(!matieres.has('voiture-reservoir'));
    const { max } = boite();
    assert.ok(max.z > 6 && max.z <= GABARITS.voiture.aTerre.emprise.avant + 0.1, `avant à ${max.z.toFixed(2)} m`);
    const pas = () => noeud.getChildTransformNodes(true).filter((n) => n.name === 'hanche').map((h) => h.rotation.x);
    animer(0.8);
    assert.ok(pas().length === 4 && pas().every((a) => Math.abs(a) > 0.1));
    animer(null);
    assert.ok(pas().every((a) => a === 0));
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
    assert.equal(de('voiture-toit').length, 1);
    for (const nom of ['voiture-reservoir', 'voiture-fer']) assert.deepEqual(de(nom), de('voiture-toit'), `${nom} vu de l'intérieur`);
    animer(12);
    animer(null);
});
