// Vue « en carte » du portail (#874) : calcul des places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { placer, placerFixe, projeterEnKm, situer } from '../../assets/portail/carte/geo.js';

const racine = new URL('../../public/cartes/', import.meta.url);
const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, racine), 'utf8'));
const FONDS = readdirSync(new URL('fonds/', racine)).map((cle) => lire(`fonds/${cle}/carte.json`));

test('projection : valeurs de référence de Lambert-93', () => {
    const projection = { parallele1: 44, parallele2: 49, latitude0: 46.5, longitude0: 3, x0: 700, y0: 6600 };
    for (const [latitude, longitude, x, y] of [[46.5, 3, 700, 6600], [48.8566, 2.3522, 652.47, 6862.04]]) {
        const p = projeterEnKm(latitude, longitude, projection);
        assert.ok(Math.hypot(p.x - x, p.y - y) < 0.1, `${p.x} ${p.y}`);
    }
});

test('un point touché redonne la même place, dans les deux hémisphères', () => {
    const sud = { projection: { parallele1: -20, parallele2: -24, latitude0: -22, longitude0: 166, x0: 400, y0: 300 }, x0: 100, y1: 600, cote: 600, fixe: { x0: 100, y1: 600, cote: 600 } };
    for (const [carte, lieux] of [[FONDS[0], [[43.3, 5.37], [48.39, -4.49]]], [sud, [[-22.27, 166.44], [-20.9, 165.2]]]]) {
        for (const [latitude, longitude] of lieux) {
            const ici = situer(placerFixe(placer(latitude, longitude, carte), carte), carte);
            assert.ok(Math.abs(ici.latitude - latitude) < 1e-5 && Math.abs(ici.longitude - longitude) < 1e-5, JSON.stringify(ici));
        }
    }
});

test('fonds livrés : tout leur cadre tient sur la maquette, le nord en haut et l\'ouest à gauche', () => {
    for (const fond of FONDS) {
        const { sud, nord, ouest, est } = fond.bornes, demi = fond.cote / 200;
        for (const latitude of [sud, nord]) for (const longitude of [ouest, est]) {
            const p = placer(latitude, longitude, fond);
            assert.ok(Math.abs(p.x) < demi && Math.abs(p.z) < demi, `${fond.libelle} ${latitude} ${longitude}`);
        }
        assert.ok(placer(nord, ouest, fond).z < placer(sud, ouest, fond).z && placer(nord, ouest, fond).x < placer(nord, est, fond).x);
    }
});
