/*
 * Toute scène, missions écrites ou non (#785) : chacun de ses lieux et emplacements s'atteint à pied, depuis le départ ou un arrêt de véhicule,
 * par le chemin que prennent la flèche et Lou (chemin(), détour de GRAND_DETOUR m au plus). Les scènes sont lues dans src/scenes : une ville
 * nouvelle est vérifiée sans rien ajouter. Les terrains sont écrits ici par Python (sans Blender ni ressources hors Git) : le test tourne en CI.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { obstaclesAuSol } from '../src/logique/deplacement.js';
import { lireVehicule } from '../src/logique/ferry.js';
import { indexer } from '../src/logique/grille.js';
import { distance } from '../src/logique/proximite.js';
import { fusionnerReliefs, lireRampes, lireTerrain } from '../src/logique/terrain.js';
import { chemin } from '../src/logique/trajet.js';
import { lireVie, obstaclesDesPostes } from '../src/logique/vie.js';

/**
 * Ce qui ne s'atteint pas encore : { <scène> : [{ ticket, arret, vers }] }. `ticket` : celui qui le reliera ; `arret` : l'emplacement où le
 * véhicule à venir déposera ; `vers` : lieux et emplacements à atteindre à pied depuis lui. À retirer dès que l'arrêt existe (le test le demande).
 */
const EN_ATTENTE = {
    paris: [
        { ticket: '#756', arret: 'ponton-tuileries', vers: ['ponton-tuileries', 'jardin-des-tuileries', 'ruines-des-tuileries'] },
        { ticket: '#756', arret: 'ponton-champ-de-mars', vers: ['ponton-champ-de-mars', 'champ-de-mars', 'champ-de-mars-trocadero'] },
    ],
};

const scenes = new URL('../src/scenes/', import.meta.url);
const ign = new URL('../outils/ign/', import.meta.url).pathname;
const plans = readdirSync(scenes).map((id) => new URL(`${id}/plan.json`, scenes)).filter((f) => existsSync(f)).map((f) => JSON.parse(readFileSync(f, 'utf8')));
const dossier = mkdtempSync(path.join(tmpdir(), 'lieux-'));
after(() => rmSync(dossier, { recursive: true, force: true }));
let absent = false;
try {
    execFileSync('python3', ['--version']);
} catch {
    absent = 'python3 absent';
}

/** Obstacles de la scène entière, tous quartiers ouverts. */
function obstaclesDe(plan) {
    const fixes = [...plan.obstacles, ...obstaclesDesPostes(lireVie(plan))];
    if (plan.quartiers) {
        execFileSync('python3', ['-c', 'import sys\nsys.path.insert(0, sys.argv[1])\nimport villes\nvilles.choisir(sys.argv[2])\nimport terrain\nterrain.ecrire_terrains(*terrain.charger(), sys.argv[3])', ign, plan.id, dossier]);
        const lus = plan.quartiers.map((q) => lireTerrain(readFileSync(path.join(dossier, path.basename(q.terrain)))));
        const relief = { ...fusionnerReliefs(lus.map((t) => t.relief)), rampes: lireRampes(plan.rampes) };
        fixes.push(...lus.flatMap((t) => t.obstacles), { nom: 'mer', mer: relief });
    }
    return indexer(obstaclesAuSol(fixes));
}

for (const plan of plans) {
    test(`${plan.id} : chaque lieu et emplacement s'atteint à pied, depuis le départ ou un arrêt de véhicule`, { skip: plan.quartiers && absent }, () => {
        const obstacles = obstaclesDe(plan);
        const va = (de, vers) => chemin(de, vers, { obstacles, limites: plan.limites, portee: 2 }) !== null;
        const cibles = [...(plan.lieux ?? []), ...plan.emplacements];
        assert.ok(cibles.length > 0);
        const arrets = lireVehicule(plan)?.embarcaderes ?? [];
        // Le véhicule ne sert que si l'on peut y monter : un de ses arrêts s'atteint à pied depuis le départ
        assert.ok(!arrets.length || arrets.some((a) => va(plan.depart, a.passeur)), 'aucun arrêt accessible depuis le départ');
        const departs = [plan.depart, ...arrets.map((a) => a.arrivee)];
        const atteint = (c) => [...departs].sort((a, b) => distance(a, c) - distance(b, c)).some((d) => va(d, c));

        const attente = EN_ATTENTE[plan.id] ?? [];
        const enAttente = new Set(attente.flatMap((a) => a.vers));
        assert.deepEqual(cibles.filter((c) => !enAttente.has(c.id) && !atteint(c)).map((c) => c.id), [], 'sans chemin à pied');
        for (const { ticket, arret, vers } of attente) {
            const de = plan.emplacements.find((e) => e.id === arret);
            assert.ok(de, `${ticket} : emplacement ${arret} inconnu`);
            for (const id of vers) {
                const memes = cibles.filter((c) => c.id === id); // un lieu et un emplacement portent parfois le même nom
                assert.ok(memes.length > 0, `${ticket} : ${id} inconnu`);
                for (const c of memes) {
                    assert.ok(!atteint(c), `${id} s'atteint maintenant : le retirer de EN_ATTENTE (${ticket})`);
                    assert.ok(va(de, c), `${ticket} : ${id} sans chemin depuis ${arret}`);
                }
            }
        }
    });
}

test('EN_ATTENTE ne cite que des scènes qui existent', () => {
    assert.deepEqual(Object.keys(EN_ATTENTE).filter((id) => !plans.some((p) => p.id === id)), []);
});
