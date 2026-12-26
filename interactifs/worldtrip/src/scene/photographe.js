/*
 * Le photographe de 1880 et sa chambre en bois dans la ville (#655), pendant la séquence de la photo souvenir : les deux
 * modèles (#654) posés, le geste en cours à l'instant voulu, l'image renversée du groupe sur le verre dépoli. Plans et
 * durées : src/logique/sequence.js.
 */
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { versLeMonde } from '../logique/sequence.js';
import PHOTOGRAPHE from '../photographe1880.json';

export const FICHIERS = [PHOTOGRAPHE.photographe.fichier, PHOTOGRAPHE.chambre.fichier];

/** Verre dépoli : taille de l'image (px), et sa clarté (il est à l'ombre du voile). */
const DEPOLI = { largeur: 800, hauteur: 600, clarte: 0.8 };
/** Pièces toujours là. */
const FIXES = ['chambre', 'molette', 'depoli'];

/** Noms d'un maillage : le sien, celui de sa pièce (plusieurs matières : le nœud parent), celui de sa matière. */
const noms = (m) => [m.name, m.parent?.name, m.material?.name].filter(Boolean);

/**
 * Pose les deux modèles (conteneurs glTF déjà ajoutés à la scène, animations arrêtées) sur `geste` à `instant` s, avec ses
 * seules pièces. `cacher` : noms en plus à cacher. Aussi utilisé par outils/photographe/page.js.
 */
export function montrerGeste([homme, chambre], geste, instant, cacher = []) {
    const { coiffe, pieces, duree } = PHOTOGRAPHE.gestes[geste];
    for (const { animationGroups } of [homme, chambre]) {
        for (const g of animationGroups) {
            if (g.name !== geste) {
                g.stop();
                continue;
            }
            if (!g.isStarted) g.start(false);
            g.goToFrame(g.from + (Math.min(instant, duree) * (g.to - g.from)) / duree);
            g.pause();
        }
    }
    const montrees = [...FIXES, ...pieces];
    const garder = [
        [homme, (n) => coiffe || !n.some((nom) => nom === 'coiffe' || nom === 'ruban')],
        [chambre, (n) => n.some((nom) => montrees.includes(nom))],
    ];
    for (const [modele, garde] of garder) {
        for (const m of modele.meshes) {
            const n = noms(m);
            m.isVisible = garde(n) && !n.some((nom) => cacher.includes(nom));
        }
    }
}

/**
 * Installe les deux modèles, éteints, à `place` { x, y, z, angle } (choisirPlace().chambre). `image` : négatif du groupe (canvas).
 * Rend { racines, maillages, montrer(geste, instant), ranger() }.
 */
export function installerPhotographe(scene, conteneurs, place, image) {
    const [homme] = conteneurs;
    const racines = conteneurs.map((c) => c.meshes[0]);
    const maillages = [];
    for (const c of conteneurs) {
        c.meshes[0].setEnabled(false);
        c.addAllToScene();
        for (const g of c.animationGroups) g.stop();
        for (const m of c.meshes) {
            m.isPickable = false;
            m.alwaysSelectAsActiveMesh = true; // la boîte d'un corps animé est fausse
            if (m.material) maillages.push(m);
        }
    }
    for (const r of racines) {
        r.rotationQuaternion = null;
        r.rotation.y = place.angle;
        r.position.set(place.x, place.y, place.z);
    }
    // Une chambre montre le monde à l'envers : haut et bas, gauche et droite
    const texture = new DynamicTexture('photo-depoli', { width: DEPOLI.largeur, height: DEPOLI.hauteur }, scene, false);
    const ctx = texture.getContext();
    ctx.translate(DEPOLI.largeur, DEPOLI.hauteur);
    ctx.rotate(Math.PI);
    ctx.drawImage(image, 0, 0, DEPOLI.largeur, DEPOLI.hauteur);
    texture.update(false);
    const verre = maillages.find((m) => noms(m).includes('depoli'))?.material;
    if (verre) {
        verre.emissiveTexture = texture;
        verre.emissiveColor.set(DEPOLI.clarte, DEPOLI.clarte, DEPOLI.clarte);
        verre.albedoColor.scaleInPlace(0.1);
    }
    return {
        racines,
        maillages,
        montrer(geste, instant) {
            const ici = versLeMonde(place, PHOTOGRAPHE.gestes[geste].place);
            homme.meshes[0].position.set(ici.x, ici.y, ici.z);
            montrerGeste(conteneurs, geste, instant);
        },
        ranger() {
            texture.dispose();
            for (const c of conteneurs) c.dispose();
        },
    };
}
