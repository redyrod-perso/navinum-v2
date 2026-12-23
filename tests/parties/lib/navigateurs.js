/**
 * Navigateur des joueurs (#449) : le Chrome du système, au format de chaque appareil. Options de la 3D : carte graphique
 * (`NAVINUM_CARTE_GRAPHIQUE=1`), sinon rendu logiciel SwiftShader pour les scènes 3D.
 */
import { chromium, devices } from '@playwright/test';

/** WebGL sans carte graphique : rendu logiciel, lent, tout au processeur. */
export const SWIFTSHADER = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/**
 * Carte NVIDIA d'un PC à deux cartes, sans écran : l'environnement choisit son pilote, sinon la carte intégrée est prise.
 * `NAVINUM_CARTE_GRAPHIQUE=integree` laisse le système choisir.
 */
const NVIDIA = { __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia', __EGL_VENDOR_LIBRARY_FILENAMES: '/usr/share/glvnd/egl_vendor.d/10_nvidia.json' };

/** Options de lancement de Chrome. */
export function optionsChrome({ scene3d = false, env = process.env } = {}) {
    const carte = env.NAVINUM_CARTE_GRAPHIQUE;
    const chrome = env.NAVINUM_CHROME ? { executablePath: env.NAVINUM_CHROME } : { channel: 'chrome' };
    if (carte) return { ...chrome, args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'], env: { ...env, ...(carte === 'integree' ? {} : NVIDIA) } };
    return { ...chrome, args: scene3d ? SWIFTSHADER : [] };
}

const ouverts = new Map();

/** Contexte neuf pour cet appareil, dans le Chrome du système (un par processus de test et par réglage de la 3D). */
export async function ouvrirAppareil(appareil, { scene3d = false } = {}) {
    if (!ouverts.has(scene3d)) ouverts.set(scene3d, chromium.launch(optionsChrome({ scene3d })));
    const chrome = await ouverts.get(scene3d);
    // `defaultBrowserType` (WebKit pour un iPhone) est ignoré : Chrome prend le format du modèle
    const { defaultBrowserType, ...modele } = appareil.modele ? devices[appareil.modele] : { viewport: appareil.ecran };
    return chrome.newContext({ ...modele, locale: 'fr-FR' });
}

export async function fermerNavigateurs() {
    const tous = await Promise.allSettled([...ouverts.values()]);
    ouverts.clear();
    await Promise.allSettled(tous.map((r) => r.value?.close()));
}
