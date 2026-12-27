/*
 * Ombres douces des personnages dans les crans sans ombres portées (#714) : un seul maillage pour tous (joueur, compagnon,
 * coéquipiers, habitants, passants), une instance chacun, donc un seul appel de dessin. Forme et pose : src/logique/ombres.js.
 */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { OMBRE_DOUCE, appuiOmbre, geometrieOmbre, poserOmbre } from '../logique/ombres.js';
import { estDisqueOmbre } from '../logique/qualite.js';

/** Rayon (m) de l'ombre peinte d'un modèle, lu dans ses maillages (un objet a parfois un rectangle : la moyenne de ses côtés) ; 0 sans ombre. */
export function rayonDisque(maillages) {
    const taille = maillages.find((m) => estDisqueOmbre(m.material?.name))?.getBoundingInfo().boundingBox.extendSize;
    return taille ? (taille.x + taille.z) / 2 : 0;
}

/**
 * `sol(x, z)` : altitude du sol dessiné ; `porteurs()` : [{ racine, rayon, estompe? }] ; `support()` : { pente, angle } du véhicule,
 * ou null. Les ombres se posent juste avant chaque image, sous les seuls personnages affichés. Rend { maillage, montrer(oui) }.
 */
export function creerOmbresDouces(scene, { sol, porteurs, support = () => null }) {
    const maillage = new Mesh('ombres-personnages', scene);
    const { positions, normales, couleurs, indices } = geometrieOmbre();
    Object.assign(new VertexData(), { positions, normals: normales, colors: couleurs, indices }).applyToMesh(maillage);
    const matiere = new PBRMaterial('ombres-personnages', scene);
    matiere.unlit = true; // une ombre ne reçoit pas de lumière : la même le matin et l'après-midi
    matiere.albedoColor = Color3.FromInts(...OMBRE_DOUCE.teinte).toLinearSpace();
    matiere.transparencyMode = 2; // mélange (Material.MATERIAL_ALPHABLEND)
    matiere.backFaceCulling = false;
    matiere.disableDepthWrite = true;
    matiere.zOffset = -2; // devant le pavé, même vue de loin ou sur une marche
    maillage.material = matiere;
    maillage.hasVertexAlpha = true;
    maillage.alphaIndex = 0; // avant les autres transparences (vitres, eau)
    maillage.isPickable = false;
    maillage.alwaysSelectAsActiveMesh = true; // ses instances sont partout : jamais écarté par le cadrage
    maillage.setEnabled(false);

    let places = 0;
    let matrices;
    let teintes;
    const agrandir = (n) => {
        places = Math.max(n, places * 2, 32);
        matrices = new Float32Array(places * 16);
        teintes = new Float32Array(places * 4).fill(1);
        maillage.thinInstanceSetBuffer('matrix', matrices, 16, false);
        maillage.thinInstanceSetBuffer('color', teintes, 4, false);
    };
    agrandir(0);
    scene.onBeforeRenderObservable.add(() => {
        if (!maillage.isEnabled()) return;
        const presents = porteurs().filter((p) => p.rayon && p.racine.isEnabled());
        if (presents.length > places) agrandir(presents.length);
        const appuis = { sol, support: support() };
        presents.forEach(({ racine, rayon, estompe }, i) => {
            const p = racine.parent ? racine.getAbsolutePosition() : racine.position; // conducteur : dans la voiture
            poserOmbre(matrices, i, p, rayon, appuiOmbre(p, appuis));
            teintes[4 * i + 3] = estompe ? 0.4 : 1;
        });
        maillage.thinInstanceCount = presents.length;
        maillage.thinInstanceBufferUpdated('matrix');
        maillage.thinInstanceBufferUpdated('color');
    });
    return { maillage, montrer(oui) { maillage.setEnabled(oui); } };
}
