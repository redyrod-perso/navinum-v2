/*
 * Chevaux et voitures attelées (#730, src/scene/attelage.js) : allures sans pieds qui glissent, formes dans l'emprise des circuits,
 * faces du bon côté, versions simples pour le loin.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMES_CIRCUIT } from '../src/logique/vie.js';
import { APPARENCES } from '../src/logique/voyage.js';
import {
    CHEVAUX_OMNIBUS, HANCHE, JAMBES, ROUES_CALECHE, ROUES_CHARRETTE, ROUES_OMNIBUS, SIEGES_OMNIBUS, formesCaleche, formesCharrette, formesCheval, formesEssieu,
    formesJambe, formesOmnibus, formesRoue, poseCheval,
} from '../src/scene/attelage.js';

const GRIS = [0.5, 0.5, 0.5];
const TEINTES = Object.fromEntries(['robe', 'crin', 'cuir', 'fer', 'bois', 'caisse', 'capote', 'barrique', 'clair', 'toit'].map((n) => [n, GRIS]));
const DESSINS = {
    cheval: (fin) => formesCheval(TEINTES, fin),
    ...Object.fromEntries([true, false].flatMap((devant) => ['haut', 'bas'].map((part) => [`jambe ${devant} ${part}`, (fin) => formesJambe(TEINTES, devant, fin)[part]]))),
    roue: (fin) => formesRoue(TEINTES, fin),
    essieu: (fin) => formesEssieu(TEINTES, fin),
    caleche: (fin) => formesCaleche(TEINTES, fin),
    charrette: (fin) => formesCharrette(TEINTES, fin),
    omnibus: (fin) => formesOmnibus(TEINTES, fin),
};
const ALLURES = [['trot', FORMES_CIRCUIT.fiacre.foulee], ['trot', 4], ['pas', FORMES_CIRCUIT.charrette.foulee]];
const triangles = (m) => m.indices.length / 3;
const etendue = ({ positions }, axe) => {
    const v = positions.filter((_, i) => i % 3 === axe);
    return [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))];
};

test('allures : un pied posé recule d’autant que le cheval avance, aucun ne passe sous le sol', () => {
    for (const [allure, foulee] of ALLURES) {
        const pas = foulee / 200;
        let poses = 0;
        for (let k = 0; k < 200; k++) {
            const [a, b] = [poseCheval(k * pas, foulee, allure), poseCheval((k + 1) * pas, foulee, allure)];
            a.jambes.forEach(({ pied }, i) => {
                assert.ok(pied.y > -1e-6 && pied.y < 0.3, `${allure} : pied à ${pied.y}`);
                const suivant = b.jambes[i].pied;
                if (pied.y > 1e-6 || suivant.y > 1e-6) return;
                poses++;
                assert.ok(Math.abs(pied.z - suivant.z - pas) < 1e-6, `${allure} : pied qui glisse`);
            });
        }
        assert.ok(poses > 20, `${allure} : ${poses} appuis`);
    }
});

test('allures : diagonales ensemble au trot, un pied après l’autre au pas, un cycle par foulée', () => {
    const pieds = (metres, foulee, allure) => poseCheval(metres, foulee, allure).jambes.map(({ pied }, i) => pied.z - JAMBES[i].avant);
    const [gauche, droite, arriereGauche, arriereDroite] = pieds(0.5, 2.4, 'trot');
    assert.ok(Math.abs(gauche - arriereDroite) < 0.05 && Math.abs(droite - arriereGauche) < 0.05 && Math.abs(gauche - droite) > 0.1);
    assert.equal(new Set(JAMBES.map((j) => j.pas)).size, 4);
    for (const [allure, foulee] of ALLURES) {
        const [a, b] = [pieds(0.7, foulee, allure), pieds(0.7 + 3 * foulee, foulee, allure)];
        a.forEach((z, i) => assert.ok(Math.abs(z - b[i]) < 1e-6));
    }
});

test('jambes : les deux os gardent leur longueur, le genou plie devant et le jarret derrière', () => {
    const longueurs = new Map();
    for (const [allure, foulee] of [...ALLURES, ['trot', 0], ['pas', 0]]) {
        for (let k = 0; k < 50; k++) {
            const { corps, jambes } = poseCheval((k * foulee) / 50, foulee, allure);
            jambes.forEach(({ genou, pied }, i) => {
                const { avant, devant } = JAMBES[i];
                const haut = Math.hypot(HANCHE + corps - genou.y, avant - genou.z);
                const bas = Math.hypot(genou.y - pied.y, genou.z - pied.z);
                for (const [os, l] of [[`${devant} haut`, haut], [`${devant} bas`, bas]]) {
                    if (!longueurs.has(os)) longueurs.set(os, l);
                    assert.ok(Math.abs(longueurs.get(os) - l) < 1e-6, os);
                }
                // Côté de la ligne hanche-pied où se trouve l'articulation
                const t = (HANCHE + corps - genou.y) / (HANCHE + corps - pied.y);
                const ecart = genou.z - (avant + (pied.z - avant) * t);
                assert.ok(devant ? ecart > 0 : ecart < 0, `${allure} : ${devant ? 'genou' : 'jarret'} plié à l'envers`);
            });
        }
    }
});

test('à l’arrêt : quatre pieds au sol, toujours la même pose', () => {
    for (const allure of ['trot', 'pas']) {
        const pose = poseCheval(12.3, 0, allure);
        assert.ok(pose.jambes.every(({ pied }) => Math.abs(pied.y) < 0.01));
        assert.deepEqual(pose, poseCheval(0, 0, allure));
    }
});

test('formes : faces du côté de leur normale, nombres sûrs, version de loin bien plus légère', () => {
    for (const [nom, dessiner] of Object.entries(DESSINS)) {
        const [pres, loin] = [dessiner(true), dessiner(false)];
        assert.ok(triangles(loin) < triangles(pres) / 2, `${nom} : ${triangles(loin)} de loin, ${triangles(pres)} de près`);
        for (const { positions, normales, couleurs, indices } of [pres, loin]) {
            assert.ok([...positions, ...normales].every(Number.isFinite), nom);
            assert.ok(couleurs.every((c) => c >= 0 && Number.isFinite(c)), nom);
            const de = (t, k) => t.slice(3 * k, 3 * k + 3);
            for (let k = 0; k < indices.length; k += 3) {
                const [a, c, b] = [0, 1, 2].map((d) => de(positions, indices[k + d]));
                const [u, v] = [b, c].map((p) => p.map((t, i) => t - a[i]));
                const croix = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
                const n = [0, 1, 2].map((d) => de(normales, indices[k + d])).reduce((s, t) => s.map((x, i) => x + t[i]));
                assert.ok(croix.reduce((s, t, i) => s + t * n[i], 0) > -1e-9, `${nom} : face à l'envers`);
            }
        }
    }
    assert.ok(triangles(DESSINS.cheval(true)) < 5000 && triangles(DESSINS.caleche(true)) < 6000 && triangles(DESSINS.charrette(true)) < 4000);
});

test('calèche et charrette : attelées, elles tiennent dans l’emprise de leur circuit, roues au sol', () => {
    for (const [forme, nom, roues, cheval] of [['fiacre', 'caleche', ROUES_CALECHE, 2.55], ['charrette', 'charrette', ROUES_CHARRETTE, 2.35]]) {
        const { emprise } = FORMES_CIRCUIT[forme];
        for (const fin of [true, false]) {
            const voiture = DESSINS[nom](fin);
            const [z0, z1] = etendue(voiture, 2);
            const nez = etendue(DESSINS.cheval(fin), 2)[1] + cheval;
            assert.ok(z0 >= emprise.arriere && Math.max(z1, nez) <= emprise.avant, `${forme} : de ${z0} à ${Math.max(z1, nez)}`);
            const large = Math.max(etendue(voiture, 0)[1], ...roues.map(({ x }) => x + etendue(DESSINS.roue(fin), 0)[1]));
            assert.ok(large <= emprise.demiLargeur + 0.05, `${forme} : ${large} m`);
        }
        for (const { r } of roues) assert.ok(r > 0.3 && r < 0.8);
        assert.ok(etendue(DESSINS.roue(true), 1)[1] <= 1.0001);
    }
});

test('omnibus (#757) : trois chevaux de front dans l’emprise, impériale au-dessus de la caisse, cocher et voyageurs costumés en 1880', () => {
    const { emprise, voyageurs, homme } = FORMES_CIRCUIT.omnibus;
    for (const fin of [true, false]) {
        const [voiture, cheval] = [DESSINS.omnibus(fin), DESSINS.cheval(fin)];
        const nez = Math.max(...CHEVAUX_OMNIBUS.map(({ z }) => z)) + etendue(cheval, 2)[1];
        assert.ok(etendue(voiture, 2)[0] >= emprise.arriere && nez <= emprise.avant, `de ${etendue(voiture, 2)[0]} à ${nez}`);
        const large = Math.max(etendue(voiture, 0)[1], ...CHEVAUX_OMNIBUS.map(({ x }) => Math.abs(x) + etendue(cheval, 0)[1]), ...ROUES_OMNIBUS.map(({ x }) => x + etendue(DESSINS.roue(fin), 0)[1]));
        assert.ok(large <= emprise.demiLargeur + 0.05, `${large} m`);
        assert.ok(etendue(voiture, 1)[0] > 0.2 && etendue(voiture, 1)[1] < 3.7);
    }
    const places = CHEVAUX_OMNIBUS.map(({ x }) => x).sort((a, b) => a - b);
    assert.ok(places.length === 3 && places[1] - places[0] > 0.65 && places[2] - places[1] > 0.65, 'les chevaux ne se touchent pas');
    assert.ok(SIEGES_OMNIBUS.haut.y > 2.5 && SIEGES_OMNIBUS.cocher.y > 2);
    for (const nom of [homme, ...voyageurs]) assert.match(APPARENCES[nom].libelle, /^1880/);
});
