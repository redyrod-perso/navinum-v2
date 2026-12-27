/*
 * Ombres portées et post-traitement (#520, partie 2/3), selon le cran de qualité (src/logique/qualite.js,
 * reglagesRendu()) : rien dans les crans « basse » et « minimale » (téléphone), qui gardent l'éclairage cuit et le ciel.
 *
 * - Ombres : une carte d'ombre du soleil, carrée, qui suit le joueur (« cascade courte » : `etendue` m de côté autour
 *   de lui). Seuls le joueur, le compagnon, les PNJ, les autres joueurs, les objets à ramasser et le ferry-boat en
 *   portent (`porter()`) ; le décor les reçoit (`recevoir()`), son ombre à lui est cuite (outils/blender/ville.py).
 *   La carte avance par pas d'un texel : pas de scintillement du bord des ombres quand le joueur marche. Le disque
 *   d'ombre peint sous les objets (crans légers) est caché quand les vraies ombres sont là ; celui des personnages l'est
 *   toujours, remplacé dans les crans légers par une ombre douce (src/scene/ombres.js, #714).
 * - Post-traitement : correction tonale ACES, anticrénelage (MSAA ou FXAA), occlusion ambiante à l'écran légère, halo
 *   discret des reflets du soleil sur l'eau. La baisse automatique de qualité le coupe en premier (surveillerDebit()).
 *
 * Les matières du décor sont figées (monde.js : freeze()) : un changement de réglage les dégèle le temps d'une image,
 * pour qu'elles se recompilent (ombres reçues ou non, correction tonale faite par le post-traitement ou par elles).
 */
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { estDisqueOmbre, estDisquePersonnage, pasOmbre } from '../logique/qualite.js';

/** Réglages fins (partagés par les crans qui ont ces effets) ; l'obscurité des ombres et la correction tonale viennent
 * de l'ambiance (src/logique/ambiance.js, #520 partie 3). */
export const OMBRE = { biais: 0.0015, biaisNormal: 0.02, recul: 80 };
export const HALO = { seuil: 0.95, poids: 0.22, noyau: 48, echelle: 0.5 };
export const SSAO = { ratio: 0.5, rayon: 1.2, force: 0.7, echantillons: 8, portee: 300 };

/**
 * `ambiance` : ambiance de lumière (lireAmbiance()), pour l'obscurité des ombres et la correction tonale ;
 * `figees` : Set des matières figées du décor (dégelées une image à chaque changement) ; `ciel` : matière du dôme
 * (src/scene/ciel.js), dont la couleur passe en espace linéaire quand le post-traitement fait la correction gamma.
 * Rend { regler({ ombres, post }), porter(maillages), retirer(maillages), recevoir(maillages), image(cible), get ombres, get post }.
 */
export function creerRendu(scene, { camera, soleil, figees, ciel, ambiance }) {
    const { tons, ombres: { obscurite } } = ambiance;
    const porteurs = new Set();
    const disques = new Set();
    let generateur = null;
    let pipeline = null;
    let ssao = null;
    let reglage = { ombres: null, post: null };
    const direction = soleil.direction.clone().normalize();
    const centre = new Vector3();

    const degeler = () => {
        for (const m of figees) m.unfreeze();
        scene.onAfterRenderObservable.addOnce(() => { for (const m of figees) m.freeze(); });
    };

    const creerOmbres = (o) => {
        soleil.autoUpdateExtends = false;
        soleil.shadowFrustumSize = o.etendue;
        soleil.shadowMinZ = 0;
        soleil.shadowMaxZ = 2 * OMBRE.recul;
        const g = new ShadowGenerator(o.taille, soleil, true);
        g.usePercentageCloserFiltering = true;
        g.filteringQuality = o.filtre === 'moyen' ? ShadowGenerator.QUALITY_MEDIUM : ShadowGenerator.QUALITY_LOW;
        g.bias = OMBRE.biais;
        g.normalBias = OMBRE.biaisNormal;
        g.setDarkness(obscurite);
        for (const m of porteurs) g.addShadowCaster(m, false);
        return g;
    };

    const creerPost = (p) => {
        if (p.ssao) {
            ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: SSAO.ratio, blurRatio: SSAO.ratio }, [camera]);
            ssao.radius = SSAO.rayon;
            ssao.totalStrength = SSAO.force;
            ssao.samples = SSAO.echantillons;
            ssao.expensiveBlur = false;
            // Pas au-delà : au loin, la profondeur est trop peu précise et l'occlusion fait des taches (#593)
            ssao.maxZ = Math.min(camera.maxZ, SSAO.portee);
        }
        pipeline = new DefaultRenderingPipeline('rendu', true, scene, [camera]);
        pipeline.samples = p.msaa;
        pipeline.fxaaEnabled = p.fxaa;
        pipeline.imageProcessingEnabled = true;
        const t = pipeline.imageProcessing;
        t.toneMappingEnabled = p.aces;
        t.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
        t.exposure = tons.exposition;
        t.contrast = tons.contraste;
        // ACES ternit le ciel et les façades : un peu de saturation rend les couleurs du thème
        t.colorCurvesEnabled = true;
        t.colorCurves = new ColorCurves();
        t.colorCurves.globalSaturation = tons.saturation;
        pipeline.bloomEnabled = p.halo;
        pipeline.bloomThreshold = HALO.seuil;
        pipeline.bloomWeight = HALO.poids;
        pipeline.bloomKernel = HALO.noyau;
        pipeline.bloomScale = HALO.echelle;
    };

    const detruirePost = () => {
        ssao?.dispose(true);
        ssao = null;
        pipeline?.dispose();
        pipeline = null;
        scene.disablePrePassRenderer?.(); // sinon un retour en « haute » retrouverait un prépassage détruit
        scene.imageProcessingConfiguration.applyByPostProcess = false;
    };

    return {
        get ombres() { return generateur; },
        get post() { return pipeline; },
        regler(nouveau) {
            if (JSON.stringify(nouveau) === JSON.stringify(reglage)) return;
            const avant = reglage;
            reglage = nouveau;
            if (JSON.stringify(nouveau.ombres) !== JSON.stringify(avant.ombres)) {
                generateur?.dispose();
                generateur = nouveau.ombres ? creerOmbres(nouveau.ombres) : null;
                soleil.shadowEnabled = Boolean(generateur);
                for (const d of disques) d.isVisible = !generateur;
            }
            if (JSON.stringify(nouveau.post) !== JSON.stringify(avant.post)) {
                detruirePost();
                if (nouveau.post) creerPost(nouveau.post);
            }
            // Le post-traitement fait la conversion gamma : le ciel (couleurs déjà « écran ») passe en linéaire
            ciel?.setFloat('lineaire', nouveau.post ? 1 : 0);
            degeler();
        },
        /** Maillages qui portent une ombre (chacun, sans ses enfants) ; les disques peints sont cachés avec les ombres. */
        porter(maillages) {
            for (const m of maillages) {
                if (estDisquePersonnage(m.material?.name)) {
                    m.isVisible = false; // ombre douce dans les crans légers (src/scene/ombres.js, #714)
                    continue;
                }
                if (estDisqueOmbre(m.material?.name)) {
                    disques.add(m);
                    m.isVisible = !generateur;
                    continue;
                }
                porteurs.add(m);
                generateur?.addShadowCaster(m, false);
            }
        },
        /** Maillages supprimés de la scène : ils ne portent plus d'ombre (costumes de la photo, #653). */
        retirer(maillages) {
            for (const m of maillages) {
                porteurs.delete(m);
                generateur?.removeShadowCaster(m, false);
            }
        },
        /** Maillages qui reçoivent les ombres (décor). */
        recevoir(maillages) {
            for (const m of maillages) m.receiveShadows = true;
        },
        /** À chaque image : la carte d'ombre suit `cible` { x, y, z } (le joueur), par pas d'un texel. */
        image(cible) {
            if (!generateur) return;
            const pas = pasOmbre(reglage.ombres);
            centre.set(Math.round(cible.x / pas) * pas, Math.round(cible.y / pas) * pas, Math.round(cible.z / pas) * pas);
            centre.subtractToRef(direction.scale(OMBRE.recul), soleil.position);
        },
    };
}
