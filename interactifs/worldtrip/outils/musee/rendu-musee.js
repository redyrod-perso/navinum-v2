/*
 * Rendu « musée » (#672, partie 1) : remplace les ombres et le post-traitement du cran « haute » d'un monde déjà créé par le jeu
 * (src/scene/monde.js, inchangé). Essai seulement, jamais dans le jeu livré.
 *
 * - ombres du soleil sur toute la vue : quatre cascades de 4096 px, portées par tout le décor ;
 * - occlusion à l'écran en pleine résolution ; brume et affichage repoussés, tous les quartiers en détail (page.js) ;
 * - filtrage anisotrope 16 (4 par défaut) ; reflet de l'eau en pleine résolution ;
 * - en option : TAA à la place du MSAA, reflets à l'écran (SSR), profondeur de champ.
 */
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import { SSRRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssrRenderingPipeline';
import { TAARenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/taaRenderingPipeline';
import { DepthOfFieldEffectBlurLevel } from '@babylonjs/core/PostProcesses/depthOfFieldEffect';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';

/** Effets, dans l'ordre du panneau ; `defaut` : actif au départ. */
export const EFFETS = {
    ombres: { titre: 'Ombres sur toute la vue', defaut: true },
    occlusion: { titre: 'Occlusion fine', defaut: true },
    lointain: { titre: 'Affichage au loin, en détail', defaut: true },
    nettete: { titre: 'Textures nettes de biais', defaut: true },
    reflet: { titre: 'Reflet de l’eau en pleine résolution', defaut: true },
    taa: { titre: 'Lissage TAA (sinon MSAA)', defaut: false },
    ssr: { titre: 'Reflets à l’écran', defaut: false },
    champ: { titre: 'Profondeur de champ', defaut: false },
};
/** Affichage : distance (m) et début de la brume. */
export const LOINTAIN = { distance: 2600, debut: 700 };
const OMBRES = { taille: 4096, cascades: 4, portee: 520, lambda: 0.82 };

/** Applique les `effets` (Set) au monde ; à appeler une fois, juste après sa création. */
export function appliquerMusee(monde, { effets, ambiance, distanceNette = 42 }) {
    const { scene } = monde;
    const engine = scene.getEngine();
    const camera = scene.activeCamera;
    const soleil = scene.getLightByName('soleil');

    // Plus rien du rendu du jeu
    for (const p of [...scene.postProcessRenderPipelineManager.supportedPipelines]) p.dispose();
    scene.disablePrePassRenderer?.();

    // Matières plus figées : les cascades changent à chaque image
    const degeler = (m) => { m.unfreeze?.(); };
    scene.materials.forEach(degeler);
    scene.onNewMaterialAddedObservable.add((m) => { m.freeze = () => {}; });
    for (const m of scene.materials) m.freeze = () => {};

    if (effets.has('ombres')) {
        soleil.getShadowGenerator()?.dispose();
        const g = new CascadedShadowGenerator(OMBRES.taille, soleil, true, camera);
        g.numCascades = OMBRES.cascades;
        g.lambda = OMBRES.lambda;
        g.shadowMaxZ = OMBRES.portee;
        g.stabilizeCascades = true;
        g.cascadeBlendPercentage = 0.08;
        g.depthClamp = true;
        g.usePercentageCloserFiltering = true;
        g.filteringQuality = ShadowGenerator.QUALITY_HIGH;
        g.bias = 0.004;
        g.normalBias = 0.02;
        g.setDarkness(ambiance.ombres.obscurite);
        soleil.shadowEnabled = true;
        // Tout le décor porte une ombre, sauf l'eau, le ciel, l'écume et les disques d'ombre peints
        g.getShadowMap().renderList = null;
        g.getShadowMap().renderListPredicate = (m) => m.isVisible && !m.infiniteDistance && Boolean(m.material)
            && !/eau|mer-claire|ecume|ciel|ombre|fumee|lointain/.test(m.material.name);
        for (const m of scene.meshes) if (!m.infiniteDistance && m.getClassName() !== 'InstancedMesh') m.receiveShadows = true;
    }

    if (effets.has('nettete')) {
        const max = engine.getCaps().maxAnisotropy;
        const net = (t) => { if (t.anisotropicFilteringLevel && !t.isRenderTarget) t.anisotropicFilteringLevel = Math.min(16, max); };
        scene.textures.forEach(net);
        scene.onNewTextureAddedObservable.add(net);
    }
    if (effets.has('reflet')) scene.textures.find((t) => t.name === 'reflet')?.resize({ ratio: 1 });

    if (effets.has('occlusion')) {
        const s = new SSAO2RenderingPipeline('occlusion-musee', scene, { ssaoRatio: 1, blurRatio: 1 }, [camera]);
        s.radius = 2.2;
        s.totalStrength = 0.95;
        s.samples = 24;
        s.expensiveBlur = true;
        s.maxZ = 400;
        s.minZAspect = 0.3;
    }
    if (effets.has('ssr')) {
        const r = new SSRRenderingPipeline('reflets-musee', scene, [camera]);
        r.maxDistance = 200;
        r.step = 2;
        r.maxSteps = 200;
        r.thickness = 1;
        r.strength = 0.8;
        r.roughnessFactor = 0.2;
        r.reflectivityThreshold = 0.03;
        r.useFresnel = true;
        r.inputTextureColorIsInGammaSpace = false;
        r.generateOutputInGammaSpace = false;
        // Pavés un peu polis par le passage : sinon rien ne s'y reflète
        for (const m of scene.materials) if (m.name === 'paves') m.roughness = 0.45;
    }
    if (effets.has('taa')) {
        const t = new TAARenderingPipeline('taa-musee', scene, [camera]);
        t.samples = 8;
        t.factor = 0.12;
        t.disableOnCameraMove = false;
        t.reprojectHistory = true;
        t.clampHistory = true;
    }
    const p = new DefaultRenderingPipeline('rendu-musee', true, scene, [camera]);
    p.samples = effets.has('taa') ? 1 : 4;
    p.imageProcessingEnabled = true;
    const t = p.imageProcessing;
    t.toneMappingEnabled = true;
    t.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    t.exposure = ambiance.tons.exposition;
    t.contrast = ambiance.tons.contraste;
    t.colorCurvesEnabled = true;
    t.colorCurves = new ColorCurves();
    t.colorCurves.globalSaturation = ambiance.tons.saturation;
    p.bloomEnabled = true;
    p.bloomThreshold = 0.95;
    p.bloomWeight = 0.22;
    p.bloomKernel = 64;
    p.bloomScale = 0.5;
    if (effets.has('champ')) {
        p.depthOfFieldEnabled = true;
        p.depthOfFieldBlurLevel = DepthOfFieldEffectBlurLevel.Medium;
        p.depthOfField.focusDistance = distanceNette * 1000;
        p.depthOfField.focalLength = 85;
        p.depthOfField.fStop = 1.8;
        p.depthOfField.lensSize = 50;
    }
}
