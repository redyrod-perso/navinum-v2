/* Lumignons et cheminées (#865) : places, allumage, nombres par cran ; nappes de brume, habits d'une ville, vapeur à voyageurs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LUEURS, PORTEE_LUMIGNONS, choixDesRangees, lireLueurs, lueursARevoir, lueursDuCran } from '../src/logique/lueurs.js';
import { BRUME, FORMES_CIRCUIT, SILHOUETTES, lireVie, nappeDeBrume } from '../src/logique/vie.js';
import { APPARENCES } from '../src/logique/voyage.js';

// Mur de 6 m vers l'est, 3 fenêtres à deux étages ; l'intérieur est au sud (z plus grand), la rue au nord
const facade = [0, 0, 60, 0, 3, 52, 86];

test('façade : une rangée par fenêtre et par étage, devant le mur, tournée vers la rue', () => {
    const { rangees } = lireLueurs({ lueurs: { facades: [facade] } });
    assert.equal(rangees.length, 6);
    assert.deepEqual(rangees.slice(0, 3).map((r) => Math.round(r.x * 10) / 10), [1, 3, 5]);
    assert.deepEqual([...new Set(rangees.map((r) => r.y))], [5.2, 8.6]);
    const inverse = lireLueurs({ lueurs: { facades: [[60, 0, 0, 0, 3, 52]] } }).rangees;
    assert.ok(Math.sign(rangees[0].z) === -Math.sign(inverse[0].z), 'le sens du mur dit où est la rue');
    for (const r of [...rangees, ...inverse]) assert.ok(Math.cos(r.angle) * r.z > 0, 'tournée du côté où elle dépasse');
});

test('il fait jour : allumés seulement dans les cercles ; une rangée posée suit le sol', () => {
    const plan = { lueurs: { facades: [facade] }, vie: { lumignons: { allumes: [{ x: 5, z: 0, rayon: 1.5 }], poses: [{ x: 50, z: 50, angle: 1, hauteur: 0.9 }] } } };
    const { rangees } = lireLueurs(plan, () => 7);
    assert.deepEqual(rangees.map((r) => r.allumee), [false, false, true, false, false, true, false]);
    assert.equal(rangees.at(-1).y, 7.9);
    assert.ok(lireLueurs({ lueurs: { facades: [facade] } }).rangees.every((r) => !r.allumee));
});

test('rien sans données ; éléments abîmés ignorés', () => {
    assert.deepEqual(lireLueurs({}), { rangees: [], cheminees: [] });
    assert.deepEqual(lireLueurs(null), { rangees: [], cheminees: [] });
    const r = lireLueurs({
        lueurs: { facades: [null, [1, 2], [0, 0, 0, 0, 2, 50], [0, 0, 'a', 0, 2, 50], [0, 0, 60, 0, 0, 50]], cheminees: [[10, 200, 30], [1, 2], ['x', 1, 2]] },
        vie: { lumignons: { allumes: [{ x: 0, z: 0 }, null], poses: [{ x: 1 }, null] } },
    });
    assert.deepEqual(r, { rangees: [], cheminees: [{ x: 1, y: 20, z: 3 }] });
});

test('moins de lueurs à chaque cran ; un cran inconnu prend le plus léger', () => {
    const crans = ['haute', 'moyenne', 'basse', 'minimale'].map((nom) => lueursDuCran({ nom }));
    for (let i = 1; i < crans.length; i++) for (const cle of ['rangees', 'cheminees']) assert.ok(crans[i][cle] < crans[i - 1][cle], cle);
    assert.equal(lueursDuCran(null), LUEURS.minimale);
});

test('choix : devant la caméra seulement (et tout près d\'elle), les plus proches d\'abord, même après un long trajet ; refait si l\'on marche ou si l\'on tourne', () => {
    const rangees = Array.from({ length: 400 }, (_, i) => ({ x: 0, z: i - 200 }));
    const choisir = choixDesRangees(rangees);
    const nord = { x: 0, z: 0, dx: 0, dz: -1 };
    const z = (vue, n) => choisir(vue, n).map((r) => r.z);
    assert.deepEqual(z(nord, 400).filter((v) => v > 8), [], 'rien derrière');
    assert.equal(Math.min(...z(nord, 400)), -(PORTEE_LUMIGNONS - 1));
    assert.equal(Math.min(...z(nord, 30)), -22, 'les plus proches d\'abord');
    for (let p = 0; p < 150; p += 3) assert.equal(Math.min(...z({ ...nord, z: -p }, 400)), Math.max(-200, -p - PORTEE_LUMIGNONS + 1), `à ${p} m`);
    assert.ok(lueursARevoir(null, nord) && !lueursARevoir(nord, { ...nord, x: 3 }));
    assert.ok(lueursARevoir(nord, { ...nord, x: 5 }) && lueursARevoir(nord, { ...nord, dx: 0.5, dz: -0.866 }));
});

test('brume : pleine au milieu, transparente aux bords et aux bouts ; aucune au cran le plus léger', () => {
    const [b] = lireVie({ vie: { brumes: [{ points: [[0, 0], [0, 50], [0, 100]], largeur: 40, hauteur: 0.5, opacite: 9 }, { points: [[0, 0]], largeur: 4 }, null] } }).brumes;
    assert.equal(b.opacite, BRUME.opaciteMax);
    assert.equal(lireVie({ vie: { brumes: [{ points: [[0, 0]], largeur: 4 }, null] } }).brumes.length, 0);
    const { positions, opacites, indices } = nappeDeBrume(b, 2);
    assert.equal(positions.length / 3, opacites.length);
    assert.ok(Math.max(...indices) < opacites.length && indices.every(Number.isInteger));
    assert.ok(Math.abs(Math.max(...opacites) - b.opacite) < 1e-9);
    opacites.forEach((o, i) => {
        const [x, , z] = positions.slice(3 * i, 3 * i + 3);
        if (Math.abs(x) === 20 || z === 0 || z === 100) assert.equal(o, 0);
    });
    assert.deepEqual(nappeDeBrume(b, BRUME.couches.minimale), { positions: [], opacites: [], indices: [] });
});

test('silhouettes : celles de toutes les villes par défaut ; une ville change les habits, rang par rang', () => {
    assert.deepEqual(lireVie({}).silhouettes, SILHOUETTES.map((n) => APPARENCES[n]));
    const s = lireVie({ vie: { silhouettes: [{ apparence: 'dame1880', teintes: { vetement: [1, 2, 3], jupe: 'rouge' }, accessoires: ['chale'] }, { apparence: 'inconnue' }] } }).silhouettes;
    assert.equal(s.length, SILHOUETTES.length);
    assert.deepEqual([s[0].modele, s[0].vetement, s[0].jupe, s[0].accessoires], ['femme1880', [1, 2, 3], APPARENCES.dame1880.jupe, ['chale']]);
    assert.deepEqual(s.slice(1), SILHOUETTES.slice(1).map((n) => APPARENCES[n]));
    assert.deepEqual(APPARENCES.dame1880.accessoires, ['chapeau', 'chignon', 'chale'], 'le catalogue ne change pas');
});

test('vapeur à voyageurs : sur l\'eau, sa cheminée au-dessus de lui', () => {
    const { surEau, cheminee, emprise } = FORMES_CIRCUIT.vapeur;
    assert.ok(surEau && cheminee.y > 3 && cheminee.z > emprise.arriere && cheminee.z < emprise.avant);
});
