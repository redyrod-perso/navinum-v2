/*
 * Mesure des performances (#520), sans DOM ni moteur 3D (testé par `npm test`). Sert à l'outil `?perf=1`
 * (src/scene/perf.js) et au parcours de mesure (outils/mesure/).
 *
 * On garde la durée des dernières images (fenêtre glissante) et on en tire : les images par seconde moyennes, la
 * durée du « 1 % le plus lent » (99e centile de la durée d'une image, en ms : 33 ms = une image sur cent tient 30 i/s
 * au plus), et les moyennes des temps processeur et carte graphique donnés par l'appelant.
 */

/** Fenêtre glissante par défaut : les 10 dernières secondes. */
export const FENETRE = 10000;

/**
 * Durées des images, en ms → { ips, lent1 } : `ips` = images par seconde moyennes (nombre d'images ÷ durée totale),
 * `lent1` = durée de la plus rapide des images du 1 % le
 * plus lent (ms ; 99e centile). null si aucune image.
 */
export function statistiques(durees) {
    if (!durees.length) return null;
    const total = durees.reduce((s, d) => s + d, 0);
    const tri = [...durees].sort((a, b) => a - b);
    // La plus rapide des images du 1 % le plus lent (au moins une image)
    const rang = tri.length - Math.max(1, Math.ceil(tri.length * 0.01));
    return { ips: total > 0 ? (durees.length * 1000) / total : 0, lent1: tri[rang] };
}

const moyenne = (valeurs) => {
    const v = valeurs.filter((x) => Number.isFinite(x));
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

/**
 * Mesure en continu. `image(maintenant, { cpu, gpu })` à chaque image rendue (ms ; `cpu` : calcul de l'image côté
 * processeur, `gpu` : côté carte graphique, null si le navigateur ne le donne pas). `resume()` → { ips, lent1, cpu,
 * gpu, images } sur la fenêtre, null avant la deuxième image. `reprendre()` vide la fenêtre (début d'un segment du
 * parcours, retour d'un onglet caché : la pause n'est pas une image lente).
 */
export function creerMesure({ fenetre = FENETRE } = {}) {
    let precedente = null;
    let images = []; // { t, duree, cpu, gpu }
    return {
        image(maintenant, { cpu = null, gpu = null } = {}) {
            if (precedente !== null) images.push({ t: maintenant, duree: maintenant - precedente, cpu, gpu });
            precedente = maintenant;
            while (images.length && images[0].t < maintenant - fenetre) images.shift();
        },
        resume() {
            const s = statistiques(images.map((i) => i.duree));
            if (!s) return null;
            return {
                ...s,
                cpu: moyenne(images.map((i) => i.cpu)),
                gpu: moyenne(images.map((i) => i.gpu)),
                images: images.length,
            };
        },
        reprendre() {
            precedente = null;
            images = [];
        },
    };
}

/**
 * Mémoire occupée par des textures (octets, estimation) : 4 octets par pixel (RGBA 8 bits), × 4/3 avec leurs niveaux
 * de détail (mipmaps), × 6 pour une carte d'environnement (cube). `textures` : [{ largeur, hauteur, mipmaps, cube,
 * source }]. `source` : la texture de la carte graphique ; plusieurs textures de même source (copies d'un modèle,
 * matières clonées) ne comptent qu'une fois (Sprint 17 : chaque PNJ comptait les textures de son modèle).
 */
export function memoireTextures(textures) {
    let total = 0;
    const vues = new Set();
    for (const t of textures) {
        if (t.source != null) {
            if (vues.has(t.source)) continue;
            vues.add(t.source);
        }
        const base = t.largeur * t.hauteur * 4 * (t.cube ? 6 : 1);
        total += t.mipmaps ? Math.round((base * 4) / 3) : base;
    }
    return total;
}

/**
 * Texte de l'affichage `?perf=1`, lisible d'un coup d'œil (valeurs arrondies, « – » si inconnue) ; `depasse` : mesures
 * hors du budget du cran (depassements() de qualite.js), annoncées en tête.
 */
export function texteMesure(resume, { cran, appels, triangles, textures }, depasse = []) {
    const n = (v, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(d));
    return [
        ...(depasse.length ? [`hors budget du cran : ${depasse.join(', ')}`] : []),
        `${n(resume?.ips)} i/s · 1 % lent ${n(resume?.lent1, 1)} ms · ${cran}`,
        `image : processeur ${n(resume?.cpu, 1)} ms · carte ${n(resume?.gpu, 1)} ms`,
        `${appels} appels de dessin · ${Math.round(triangles / 1000)} k triangles · textures ${n(textures / 1048576, 1)} Mo`,
    ].join('\n');
}
