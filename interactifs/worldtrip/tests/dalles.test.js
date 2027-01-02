import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { DALLE_PROCHE, DIRECTIONS, carreauDe, carreauxEnDetail, champHorizontal } from '../src/logique/dalles.js';
import { BUDGETS, CRANS, cran } from '../src/logique/qualite.js';

const PAS = 200;
/** Ville fictive : une grille de carreaux de 200 m, le joueur au centre. */
const ville = (n, detail = { appels: 6, triangles: 10000 }, allege = { appels: 1, triangles: 2000 }) => Array.from({ length: n * n }, (_, i) => ({
    cle: `${i % n},${Math.floor(i / n)}`, x: ((i % n) - (n - 1) / 2) * PAS, z: (Math.floor(i / n) - (n - 1) / 2) * PAS, detail, allege,
})).map((c) => ({ ...c, boite: { minX: c.x - 100, maxX: c.x + 100, minZ: c.z - 100, maxZ: c.z + 100 } }));
const auBord = (c, p) => Math.hypot(Math.max(Math.abs(c.x - p.x) - 100, 0), Math.max(Math.abs(c.z - p.z) - 100, 0));
/** Coût de la pire vue, compté sans le code testé : toutes les directions, au degré près. */
function pireVue(carreaux, position, champ, choix) {
    let pire = { appels: 0, triangles: 0 };
    for (let g = 0; g < 360; g += 360 / DIRECTIONS) {
        const [ux, uz] = [Math.sin((g * Math.PI) / 180), Math.cos((g * Math.PI) / 180)];
        const vue = { appels: 0, triangles: 0 };
        for (const c of carreaux) {
            // Un point du carreau, tous les 10 m, est-il dans le champ ?
            let vu = false;
            for (let i = -100; i <= 100 && !vu; i += 10) {
                for (let j = -100; j <= 100 && !vu; j += 10) {
                    const [dx, dz] = [c.x + i - position.x, c.z + j - position.z];
                    vu = dx * ux + dz * uz >= Math.cos(champ / 2) * Math.hypot(dx, dz);
                }
            }
            if (!vu) continue;
            const prix = choix.has(c.cle) ? c.detail : c.allege;
            vue.appels += prix.appels;
            vue.triangles += prix.triangles;
        }
        pire = { appels: Math.max(pire.appels, vue.appels), triangles: Math.max(pire.triangles, vue.triangles) };
    }
    return pire;
}
const CHAMP = champHorizontal(0.9, 812 / 375);

test('carreau d’un maillage : colonne et ligne (négative aussi) ; ni un objet posé, ni l’eau', () => {
    assert.equal(carreauDe('q1-2-5-etages'), '2,5');
    assert.equal(carreauDe('q2-1--1-rdc'), '1,-1');
    for (const nom of ['q1-arbre-0-259', 'q2-mer-eau', 'q2-barque-0-0-0-701', 'q1-appontement-698', 'passant-3', '', undefined]) assert.equal(carreauDe(nom), null, String(nom));
});

test('champ horizontal : large en paysage, étroit en portrait', () => {
    assert.ok(Math.abs(champHorizontal(0.9, 1) - 0.9) < 1e-9);
    assert.ok(champHorizontal(0.9, 812 / 375) > 1.5 && champHorizontal(0.9, 375 / 812) < 0.5);
});

test('dans le budget : tout en détail ; sinon les plus proches, et la pire vue tient dans le budget', () => {
    const v = ville(7);
    assert.equal(carreauxEnDetail(v, { x: 0, z: 0 }, CHAMP, { appels: 1e6, triangles: 1e9 }).size, 49);
    const budget = { appels: 100, triangles: 160000 };
    for (const position of [{ x: 0, z: 0 }, { x: 330, z: -80 }, { x: -600, z: 600 }]) {
        const choix = carreauxEnDetail(v, position, CHAMP, budget);
        assert.ok(choix.size > 4 && choix.size < 49, `${choix.size} carreaux`);
        const pire = pireVue(v, position, CHAMP, choix);
        assert.ok(pire.appels <= budget.appels && pire.triangles <= budget.triangles, JSON.stringify(pire));
        for (const c of v) if (auBord(c, position) < DALLE_PROCHE) assert.ok(choix.has(c.cle), 'le voisinage est en détail');
    }
});

test('budget dépassé par la ville allégée elle-même : le voisinage seul reste en détail', () => {
    const v = ville(5);
    const choix = carreauxEnDetail(v, { x: 0, z: 0 }, CHAMP, { appels: 1, triangles: 1 });
    assert.deepEqual([...choix].sort(), v.filter((c) => auBord(c, { x: 0, z: 0 }) < DALLE_PROCHE).map((c) => c.cle).sort());
});

test('les copies d’un même objet comptent pour un seul appel dans une vue', () => {
    const budget = { appels: 60, triangles: 1e9 };
    const avec = (objets) => ville(7).map((c) => ({ ...c, detail: { appels: 1, triangles: 1, objets: objets(c) } }));
    assert.equal(carreauxEnDetail(avec(() => ['arbre', 'banc', 'barque']), { x: 0, z: 0 }, CHAMP, budget).size, 49);
    assert.ok(carreauxEnDetail(avec((c) => [1, 2, 3].map((i) => c.cle + i)), { x: 0, z: 0 }, CHAMP, budget).size < 49, 'tous différents : un appel chacun');
});

test('portrait : vue plus étroite, au moins autant de détail', () => {
    const budget = { appels: 100, triangles: 160000 };
    const etroit = carreauxEnDetail(ville(7), { x: 0, z: 0 }, champHorizontal(0.9, 375 / 812), budget);
    assert.ok(etroit.size > carreauxEnDetail(ville(7), { x: 0, z: 0 }, CHAMP, budget).size);
});

test('pas de va-et-vient : des allers-retours de 16 m ne changent rien à moins de 300 m, et presque rien au-delà', () => {
    const v = ville(7).map((c, i) => ({ ...c, detail: { appels: 6, triangles: 7000 + ((i * 37) % 11) * 600 } }));
    const budget = { appels: 100, triangles: 160000 };
    let avant = new Set();
    for (let k = 0; k < 20; k++) {
        const choix = carreauxEnDetail(v, k % 2 ? { x: 16, z: 5 } : { x: 0, z: 0 }, CHAMP, budget, avant);
        const changes = v.filter((c) => choix.has(c.cle) !== avant.has(c.cle));
        if (k > 1) {
            assert.ok(changes.length <= 1, `${changes.length} carreaux au pas ${k}`);
            assert.ok(changes.every((c) => auBord(c, { x: 0, z: 0 }) > 300), 'jamais un carreau proche');
        }
        avant = choix;
    }
    assert.deepEqual(carreauxEnDetail([], { x: 0, z: 0 }, CHAMP, budget), new Set());
});

test('le budget de la ville laisse de la place aux personnes et aux objets, au seul cran qui en a un', () => {
    assert.deepEqual(CRANS.filter((c) => c.dalles).map((c) => c.nom), ['basse']);
    const { dalles } = cran('basse');
    assert.ok(dalles.appels <= BUDGETS.basse.appels - 50 && dalles.triangles <= BUDGETS.basse.triangles - 50000);
});

test('modèles des villes : les deux versions d’un quartier ont la même grille', { skip: !existsSync(new URL('../ressources/modeles/', import.meta.url)) && 'modèles absents (hors Git)' }, () => {
    const dossier = new URL('../ressources/modeles/', import.meta.url);
    const noms = (fichier) => {
        const d = readFileSync(new URL(fichier, dossier));
        return new Set(JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString()).nodes.map((n) => carreauDe(n.name)).filter(Boolean));
    };
    const quartiers = readdirSync(dossier).filter((f) => /-q\d+\.glb$/.test(f));
    for (const f of quartiers) {
        const allege = noms(f.replace('.glb', '-allege.glb'));
        const communs = [...noms(f)].filter((c) => allege.has(c));
        assert.ok(communs.length >= 0.8 * noms(f).size, `${f} : ${communs.length} carreaux communs sur ${noms(f).size}`);
    }
});
