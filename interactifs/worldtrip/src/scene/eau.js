/*
 * Eau en cran « haute » (#520, partie 3) : reflets du ciel et des façades (miroir à mi-résolution), vagues (carte de
 * normales calculée au chargement, src/logique/eau.js) et écume au pied des quais. Dans les autres crans, l'eau garde
 * la matière de son modèle et l'écume est cachée : rien ne coûte en plus au téléphone.
 *
 * Le miroir ne reflète que les gros maillages (décor, ciel, bateaux à quai) : pas les petites pièces posées en
 * instances (étals, tonneaux…), invisibles dans un reflet ridé et coûteuses en appels de dessin.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MirrorTexture } from '@babylonjs/core/Materials/Textures/mirrorTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Plane } from '@babylonjs/core/Maths/math.plane';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import {
    REFLET, TAILLE_ECUME, TAILLE_VAGUES, VAGUES, carteEcume, carteVagues, dansLeReflet, decalageVagues,
} from '../logique/eau.js';

/**
 * Répète une carte calculée, dans les deux sens ou le long du quai seulement. À demander toujours : une `RawTexture` est
 * bornée par défaut, et hors de son premier motif l'eau ne montrait que les pixels du bord étirés (lisse, à traits
 * blancs, #584).
 */
function repeter(texture, { v = true } = {}) {
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = v ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
}

/**
 * `estEau(matiere)` : reconnaît les matières d'eau des modèles.
 * Rend { ajouter(maillages), regler({ riche, animee }), image(secondes), get actif }.
 */
export function creerEau(scene, { estEau }) {
    const eaux = new Map(); // maillage d'eau → sa matière d'origine
    const ecumes = new Set();
    let reglage = { riche: false, animee: false };
    let matiere = null;
    let miroir = null;
    let matiereEcume = null;
    let hauteur = 0.05;
    let vaguesTexture = null;

    // Copie de la matière d'eau du modèle (sa couleur, teintée par le thème), plus lisse, ridée par les vagues et qui
    // reflète le miroir ; le Fresnel des matières PBR fait refléter l'eau surtout de biais (le quai d'en face). Créée à
    // la première eau habillée (une scène peut recevoir son eau après le passage en « haute »).
    const matiereEau = (origine) => {
        if (matiere) return matiere;
        matiere = origine.clone('eau-haute');
        matiere.unfreeze?.();
        matiere.roughness = REFLET.rugosite;
        matiere.bumpTexture = vaguesTexture;
        matiere.bumpTexture.level = VAGUES.relief;
        matiere.reflectionTexture = miroir;
        matiere.emissiveColor = Color3.Black();
        return matiere;
    };

    /** Maillage dont une partie est à moins de REFLET.portee m de la caméra (#593) ; le ciel l'entoure toujours. */
    const proche = (m) => {
        if (m.infiniteDistance) return true;
        const { centerWorld, radiusWorld } = m.getBoundingInfo().boundingSphere;
        return dansLeReflet(Vector3.Distance(centerWorld, scene.activeCamera.globalPosition), radiusWorld);
    };

    /** Un maillage se reflète-t-il ? Liste refaite quatre fois par seconde (#683), et non à chaque image pour les 1 500 maillages d'une ville. */
    let aRefleter = null;
    let prochainTri = 0;
    const trier = () => { if (miroir) miroir.renderList = scene.meshes.filter(aRefleter); };

    const creer = () => {
        const vagues = new RawTexture(carteVagues(), TAILLE_VAGUES, TAILLE_VAGUES, Constants.TEXTUREFORMAT_RGBA, scene,
            true, false, Texture.TRILINEAR_SAMPLINGMODE);
        vagues.name = 'vagues';
        repeter(vagues);
        miroir = new MirrorTexture('reflet', { ratio: REFLET.ratio }, scene, true);
        miroir.mirrorPlane = new Plane(0, -1, 0, hauteur);
        miroir.level = REFLET.niveau;
        // Ni les instances, ni le sol pavé (vu par en dessous, il ne se reflète pas au-dessus des quais)
        aRefleter = (m) => !eaux.has(m) && !ecumes.has(m) && m.getClassName() !== 'InstancedMesh'
            && m.material?.name !== 'paves' && m.isEnabled() && m.isVisible && proche(m);
        trier();
        miroir.adaptiveBlurKernel = REFLET.flou;
        vaguesTexture = vagues;
        matiereEcume = new StandardMaterial('ecume-haute', scene);
        const ecume = new RawTexture(carteEcume(), TAILLE_ECUME, TAILLE_ECUME, Constants.TEXTUREFORMAT_RGBA, scene,
            true, false, Texture.TRILINEAR_SAMPLINGMODE);
        ecume.name = 'ecume';
        ecume.hasAlpha = true;
        repeter(ecume, { v: false }); // le long du quai seulement
        matiereEcume.diffuseTexture = ecume;
        matiereEcume.useAlphaFromDiffuseTexture = true;
        matiereEcume.specularColor = Color3.Black();
        matiereEcume.emissiveColor = new Color3(0.25, 0.25, 0.25);
    };
    const detruire = () => {
        for (const [m, origine] of eaux) m.material = origine;
        miroir?.dispose();
        vaguesTexture?.dispose();
        matiere?.dispose();
        matiereEcume?.diffuseTexture?.dispose();
        matiereEcume?.dispose();
        miroir = matiere = matiereEcume = vaguesTexture = null;
    };
    // Le plan d'eau des modèles n'a pas de coordonnées de texture : on lui en donne en mètres (VAGUES.motif m par
    // répétition de la carte de vagues), d'après la position de ses sommets dans le monde
    const coordonnees = (m) => {
        const p = m.getVerticesData(VertexBuffer.PositionKind);
        const monde = m.computeWorldMatrix(true);
        const v = new Vector3();
        const uv = [];
        for (let i = 0; i < p.length; i += 3) {
            Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], monde, v);
            uv.push(v.x / VAGUES.motif, v.z / VAGUES.motif);
        }
        m.setVerticesData(VertexBuffer.UVKind, uv, false);
    };
    const habiller = (m) => {
        if (eaux.has(m)) {
            m.material = matiereEau(eaux.get(m));
            return;
        }
        m.material = matiereEcume;
        m.setEnabled(true);
    };

    return {
        get actif() { return reglage.riche; },
        /** Maillages d'un modèle arrivé : son eau et son écume (cachée hors « haute »). */
        ajouter(maillages) {
            for (const m of maillages) {
                if (!m.material || !m.getTotalVertices()) continue;
                if (estEau(m.material)) {
                    eaux.set(m, m.material);
                    if (!m.isVerticesDataPresent(VertexBuffer.UVKind)) coordonnees(m);
                    hauteur = m.getBoundingInfo().boundingBox.maximumWorld.y;
                } else if (m.material.name === 'ecume') {
                    ecumes.add(m);
                    m.setEnabled(false);
                } else continue;
                if (reglage.riche) habiller(m);
            }
            if (miroir) miroir.mirrorPlane = new Plane(0, -1, 0, hauteur);
        },
        /** Maillages d'un modèle retiré de la scène (#683). */
        retirer(maillages) {
            for (const m of maillages) {
                eaux.delete(m);
                ecumes.delete(m);
            }
            prochainTri = 0;
        },
        regler(nouveau) {
            if (nouveau.riche === reglage.riche) {
                reglage = nouveau;
                return;
            }
            reglage = nouveau;
            if (nouveau.riche) {
                creer();
                for (const m of eaux.keys()) habiller(m);
                for (const m of ecumes) habiller(m);
            } else {
                detruire();
                for (const m of ecumes) m.setEnabled(false);
            }
        },
        /** À chaque image (`t` en secondes) : les vagues avancent (sauf mouvements réduits). */
        image(t) {
            if (miroir && t >= prochainTri) {
                prochainTri = t + 0.25;
                trier();
            }
            if (!miroir || !reglage.animee) return;
            const [u, v] = decalageVagues(t);
            vaguesTexture.uOffset = u;
            vaguesTexture.vOffset = v;
            matiereEcume.diffuseTexture.uOffset = Math.sin(t * 0.4) * 0.01;
        },
    };
}
