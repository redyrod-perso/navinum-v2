import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { TAILLE_VAGUES, VAGUES } from '../src/logique/eau.js';

// Les sources importent Babylon.js sans extension (résolues par Vite) : Node a besoin du « .js »
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (nom, contexte, suite) =>
    suite(nom.startsWith('@babylonjs/') && !nom.endsWith('.js') ? nom + '.js' : nom, contexte);`)}`);
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
const { Scene } = await import('@babylonjs/core/scene');
const { Texture } = await import('@babylonjs/core/Materials/Textures/texture');
const { PBRMaterial } = await import('@babylonjs/core/Materials/PBR/pbrMaterial');
const { VertexBuffer } = await import('@babylonjs/core/Buffers/buffer');
const { CreateGround } = await import('@babylonjs/core/Meshes/Builders/groundBuilder');
const { creerEau } = await import('../src/scene/eau.js');

/** Un plan d'eau de 60 m et sa bande d'écume, dans une scène sans affichage. */
function plan(t) {
    const moteur = new NullEngine();
    t.after(() => moteur.dispose());
    const scene = new Scene(moteur);
    const surface = (nom) => {
        const m = CreateGround(nom, { width: 60, height: 60 }, scene);
        m.material = new PBRMaterial(nom, scene);
        return m;
    };
    const eau = surface('eau');
    eau.removeVerticesData(VertexBuffer.UVKind); // comme les modèles : l'eau n'a pas de coordonnées de texture
    const ecume = surface('ecume');
    const riche = creerEau(scene, { estEau: (m) => m.name === 'eau' });
    riche.ajouter([eau, ecume]);
    return { scene, eau, ecume, riche };
}

test('les vagues se répètent sur toute l\'eau, l\'écume le long du quai seulement (#584)', (t) => {
    const { eau, ecume, riche } = plan(t);
    riche.regler({ riche: true, animee: true });

    const uv = eau.getVerticesData(VertexBuffer.UVKind);
    assert.ok(Math.max(...uv) - Math.min(...uv) >= 60 / VAGUES.motif - 1e-6, 'l\'eau couvre bien plus d\'un motif');
    const vagues = eau.material.bumpTexture;
    assert.equal(vagues.getSize().width, TAILLE_VAGUES);
    assert.equal(vagues.wrapU, Texture.WRAP_ADDRESSMODE);
    assert.equal(vagues.wrapV, Texture.WRAP_ADDRESSMODE);

    const bande = ecume.material.diffuseTexture;
    assert.equal(bande.wrapU, Texture.WRAP_ADDRESSMODE);
    assert.equal(bande.wrapV, Texture.CLAMP_ADDRESSMODE, 'du mur vers le large, la bande ne recommence pas');
});

test('hors du cran « haute », l\'eau retrouve la matière de son modèle et l\'écume se cache', (t) => {
    const { eau, ecume, riche } = plan(t);
    const origine = eau.material;
    assert.equal(ecume.isEnabled(), false);
    riche.regler({ riche: true, animee: false });
    assert.notEqual(eau.material, origine);
    assert.equal(ecume.isEnabled(), true);
    riche.regler({ riche: false, animee: false });
    assert.equal(eau.material, origine);
    assert.equal(ecume.isEnabled(), false);
});
