/**
 * Navigateurs des joueurs (#449) : Chrome du système, Firefox et WebKit de Playwright (`npx playwright install firefox
 * webkit`), un de chaque par processus de test. Options de la 3D : carte graphique (`NAVINUM_CARTE_GRAPHIQUE=1`), sinon
 * rendu logiciel SwiftShader pour les scènes 3D.
 */
import { chromium, firefox, webkit, devices } from '@playwright/test';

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

/** Options de Firefox : la même carte que Chrome. */
export function optionsFirefox(env = process.env) {
    return env.NAVINUM_CARTE_GRAPHIQUE === '1' ? { env: { ...env, ...NVIDIA }, firefoxUserPrefs: { 'webgl.force-enabled': true } } : {};
}

/** Navigateur non installé, ou bibliothèques système manquantes : seuls cas où Chrome le remplace. */
const ABSENT = /Executable doesn't exist|missing dependencies/;

const ouverts = new Map();

/** Navigateur d'un moteur ; `remplace` : WebKit ou Firefox absent de ce PC, Chrome prend le profil à sa place. */
async function navigateur(moteur, scene3d) {
    const cle = moteur === 'chrome' ? `chrome-${scene3d}` : moteur;
    if (!ouverts.has(cle)) {
        ouverts.set(cle, moteur === 'chrome'
            ? chromium.launch(optionsChrome({ scene3d })).then((n) => ({ n, remplace: false }))
            : { firefox, webkit }[moteur].launch(moteur === 'firefox' ? optionsFirefox() : {}).then((n) => ({ n, remplace: false }), async (e) => {
                if (!ABSENT.test(e.message)) throw e;
                return { n: (await navigateur('chrome', scene3d)).n, remplace: true };
            }));
    }
    return ouverts.get(cle);
}

/** Contexte neuf pour cet appareil. Rend `{ context, libelle }` : le libellé dit le moteur réellement utilisé. */
export async function ouvrirAppareil(appareil, { scene3d = false } = {}) {
    const { n, remplace } = await navigateur(appareil.moteur, scene3d);
    const { defaultBrowserType, ...modele } = appareil.modele ? devices[appareil.modele] : { viewport: appareil.ecran };
    const context = await n.newContext({ ...modele, locale: 'fr-FR' });
    const moteur = remplace ? `émulé dans Chrome, ${appareil.moteur} absent` : appareil.moteur;
    return { context, moteur: remplace ? 'chrome' : appareil.moteur, libelle: `${appareil.libelle} (${moteur})` };
}

export async function fermerNavigateurs() {
    const tous = await Promise.allSettled([...ouverts.values()]);
    ouverts.clear();
    await Promise.allSettled(tous.map((r) => r.value?.n.close()));
}
