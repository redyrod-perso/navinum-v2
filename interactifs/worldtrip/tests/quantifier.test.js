/**
 * Compression des modèles des grandes villes (outils/blender/quantifier.py) : un maillage étroit garde ses normales (#683, une arche
 * du pont de pierre deux fois trop sombre). Demande Python 3 et numpy (fournis avec Blender) : passé sinon.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUTILS = fileURLToPath(new URL('../outils/blender/', import.meta.url));
const python = (code, ...args) => execFileSync('python3', ['-B', '-c', code, ...args], { cwd: OUTILS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const numpy = (() => { try { python('import numpy'); return true; } catch { return false; } })();

/** Écrit un .glb d'un triangle (positions et normales en flottants). */
function ecrire(fichier, positions, normales) {
    const binaire = Buffer.from(new Float32Array([...positions.flat(), ...normales.flat()]).buffer);
    const bornes = (f) => [0, 1, 2].map((k) => f(...positions.map((p) => p[k])));
    const json = {
        asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ name: 'arche', mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
        buffers: [{ byteLength: 72 }], bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 36 }],
        accessors: [
            { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: bornes(Math.min), max: bornes(Math.max) },
            { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
        ],
    };
    let texte = JSON.stringify(json);
    texte += ' '.repeat(-texte.length & 3);
    const entete = (n, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(n, 0); b.write(type, 4, 'latin1'); return b; };
    const debut = Buffer.alloc(12);
    debut.write('glTF', 0, 'latin1');
    debut.writeUInt32LE(2, 4);
    debut.writeUInt32LE(12 + 8 + texte.length + 8 + 72, 8);
    writeFileSync(fichier, Buffer.concat([debut, entete(texte.length, 'JSON'), Buffer.from(texte), entete(72, 'BIN\0'), binaire]));
}

test('modèle compressé : un maillage étroit garde ses normales et ses positions', { skip: numpy ? false : 'Python 3 et numpy absents' }, () => {
    const dossier = mkdtempSync(path.join(tmpdir(), 'quantifier-'));
    try {
        const fichier = path.join(dossier, 'arche.glb');
        const [n, positions] = [[Math.SQRT1_2, 0, Math.SQRT1_2], [[10, 0, 40], [100, 12, 40], [10, 0, 65]]]; // 90 m × 12 m × 25 m
        ecrire(fichier, positions, [n, n, n]);
        python('import sys; from quantifier import quantifier; quantifier(sys.argv[1])', fichier);

        const octets = readFileSync(fichier);
        const lgJson = octets.readUInt32LE(12);
        const gltf = JSON.parse(octets.toString('utf8', 20, 20 + lgJson));
        const debut = 28 + lgJson;
        const { translation, scale, mesh } = gltf.nodes.find((x) => x.scale);
        const lire = (nom, taille, methode) => {
            const vue = gltf.bufferViews[gltf.accessors[gltf.meshes[mesh].primitives[0].attributes[nom]].bufferView];
            return [0, 1, 2].map((i) => [0, 1, 2].map((k) => octets[methode](debut + vue.byteOffset + i * (vue.byteStride ?? 3 * taille) + k * taille)));
        };
        lire('POSITION', 2, 'readUInt16LE').forEach((p, i) => p.forEach((v, k) => {
            assert.ok(Math.abs(v * scale[k] + translation[k] - positions[i][k]) < 0.004, `sommet ${i}, axe ${k}`);
        }));
        // glTF : une normale est multipliée par l'inverse de l'échelle, puis ramenée à 1
        for (const locale of lire('NORMAL', 1, 'readInt8')) {
            const monde = locale.map((v, k) => v / scale[k]);
            const longueur = Math.hypot(...monde);
            monde.forEach((v, k) => assert.ok(Math.abs(v / longueur - n[k]) < 0.01, `normale faussée : ${monde.map((x) => (x / longueur).toFixed(2))}`));
        }
    } finally {
        rmSync(dossier, { recursive: true, force: true });
    }
});
