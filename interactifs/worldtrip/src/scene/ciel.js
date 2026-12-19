/*
 * Ciel et éclairage d'environnement (#520) : un dôme qui suit la caméra, peint par l'image du ciel calculée au
 * chargement (src/logique/ciel.js), et une petite carte d'environnement (cube 32 px) pour la lumière diffuse et les
 * reflets des matières PBR. Coût au rendu : un appel de dessin et deux petites textures (0,5 Mo et 25 Ko), dans tous
 * les crans de qualité, téléphone compris.
 */
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';

import { TAILLE_CIEL, TAILLE_ENVIRONNEMENT, facesEnvironnement, imageCiel } from '../logique/ciel.js';

// Le dôme est lu par sa direction (pas par les coordonnées de texture de la sphère) : aucune couture ni pôle pincé
Effect.ShadersStore.wtCielVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDirection;
void main(void) {
    vDirection = position;
    vec4 p = worldViewProjection * vec4(position, 1.0);
    gl_Position = p.xyww; // toujours au fond : derrière tout le décor
}`;
Effect.ShadersStore.wtCielFragmentShader = `
precision highp float;
varying vec3 vDirection;
uniform sampler2D ciel;
uniform float lineaire;
void main(void) {
    vec3 d = normalize(vDirection);
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359);
    vec3 c = texture2D(ciel, uv).rgb;
    // Avec le post-traitement (src/scene/rendu.js), c'est lui qui repasse en couleurs « écran » (#520)
    gl_FragColor = vec4(lineaire > 0.5 ? pow(c, vec3(2.2)) : c, 1.0);
}`;

/** Crée le ciel de `reglages` (reglagesCiel()) ; rend { dome, environnement }. */
export function creerCiel(scene, reglages) {
    const { largeur, hauteur } = TAILLE_CIEL;
    const image = new RawTexture(imageCiel(reglages), largeur, hauteur, Constants.TEXTUREFORMAT_RGBA, scene,
        false, false, Texture.BILINEAR_SAMPLINGMODE);
    image.wrapU = Texture.WRAP_ADDRESSMODE;
    image.wrapV = Texture.CLAMP_ADDRESSMODE;
    image.name = 'ciel';
    const matiere = new ShaderMaterial('ciel', scene, 'wtCiel', {
        attributes: ['position'], uniforms: ['worldViewProjection', 'lineaire'], samplers: ['ciel'],
    });
    matiere.setTexture('ciel', image);
    matiere.setFloat('lineaire', 0);
    matiere.backFaceCulling = false;
    matiere.disableDepthWrite = true;
    matiere.depthFunction = Constants.LEQUAL;
    const dome = CreateSphere('ciel', { diameter: 10, segments: 12 }, scene);
    dome.material = matiere;
    dome.isPickable = false;
    dome.applyFog = false;
    dome.infiniteDistance = true; // suit la caméra
    dome.alwaysSelectAsActiveMesh = true;
    dome.renderingGroupId = 0;

    const environnement = new RawCubeTexture(scene, facesEnvironnement(reglages), TAILLE_ENVIRONNEMENT,
        Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_UNSIGNED_BYTE, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    environnement.name = 'environnement';
    environnement.gammaSpace = true;
    scene.environmentTexture = environnement;
    return { dome, environnement };
}
