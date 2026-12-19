/*
 * Outil de mesure `?perf=1` (#520) : chargé à la demande par monde.js seulement avec ce paramètre (jamais exécuté en
 * temps normal ; le code des instruments de Babylon.js, lui, rejoint le fichier du moteur, sans être appelé). Affiche en haut à gauche
 * les images par seconde (moyenne et 1 % le plus lent, sur les 10 dernières secondes), le temps d'une image côté
 * processeur (notre boucle, rendu compris) et côté carte graphique (EXT_disjoint_timer_query, « – » sans elle), les
 * appels de dessin, les triangles et la mémoire des textures (estimation). Statistiques : src/logique/mesure.js.
 */
import '@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery';
import '@babylonjs/core/Engines/Extensions/engine.query'; // temps de la carte graphique (EXT_disjoint_timer_query)
import { EngineInstrumentation } from '@babylonjs/core/Instrumentation/engineInstrumentation';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';

import { creerMesure, memoireTextures, texteMesure } from '../logique/mesure.js';
import { depassements } from '../logique/qualite.js';

/** Rend { debut(), fin(maintenant, cran), releve(), reprendre(), arreter() } ; `releve()` sert au parcours de mesure. */
export function creerPerf(engine, scene) {
    const moteur = new EngineInstrumentation(engine);
    try {
        moteur.captureGPUFrameTime = true;
    } catch {
        // sans l'extension du navigateur : le temps de la carte reste « – »
    }
    const instruments = new SceneInstrumentation(scene);
    const mesure = creerMesure();
    const panneau = document.createElement('pre');
    panneau.className = 'wt-perf';
    panneau.setAttribute('aria-hidden', 'true');
    document.body.append(panneau);
    let debut = 0;
    let derniereMaj = 0;
    let cranEnCours = '';

    const textures = () => memoireTextures(scene.textures.map((t) => {
        const taille = t.getSize?.() ?? { width: 0, height: 0 };
        return { largeur: taille.width, hauteur: taille.height, mipmaps: !t.noMipmap, cube: !!t.isCube, source: t.getInternalTexture?.() ?? null };
    }));
    const releve = () => ({
        ...(mesure.resume() ?? {}),
        cran: cranEnCours,
        appels: instruments.drawCallsCounter.current,
        triangles: Math.round(scene.getActiveIndices() / 3),
        textures: textures(),
        rendu: engine.getGlInfo().renderer,
    });

    return {
        debut() { debut = performance.now(); },
        fin(maintenant, cran) {
            cranEnCours = cran;
            const gpu = moteur.gpuFrameTimeCounter.lastSecAverage; // ns
            mesure.image(maintenant, { cpu: performance.now() - debut, gpu: gpu > 0 ? gpu / 1e6 : null });
            if (maintenant - derniereMaj < 500) return;
            derniereMaj = maintenant;
            const r = releve();
            panneau.textContent = texteMesure(mesure.resume(), r, depassements(cran, r));
        },
        releve,
        reprendre() { mesure.reprendre(); },
        arreter() {
            moteur.dispose();
            instruments.dispose();
            panneau.remove();
        },
    };
}

