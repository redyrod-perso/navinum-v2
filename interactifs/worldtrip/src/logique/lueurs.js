/*
 * Lumignons aux fenêtres et cheminées qui fument (#865), sans DOM ni moteur 3D (testé par `npm test`) ; affichage dans src/scene/lueurs.js.
 *
 * Deux sources, toutes deux facultatives :
 * - `lueurs` de la scène (src/scenes/<id>/lueurs.json, écrit par outils/blender/lumignons.py, en décimètres, chargé avec la ville) : `facades` et `cheminees` ;
 * - `vie.lumignons` du plan : { allumes: [{ x, z, rayon }], poses: [{ x, z, angle, hauteur }] }. Il fait jour : un lumignon n'est allumé que dans un
 *   des cercles `allumes` (la fin d'un niveau), et partout pendant une photo. `poses` : rangées ailleurs qu'à une fenêtre (un étal), à `hauteur` m du sol.
 * Une « rangée » est ce que porte un appui de fenêtre : quelques petits verres côte à côte. On n'en montre que les plus proches, devant la caméra.
 */

/** Rangées de lumignons, et cheminées qui fument, au plus à la fois par cran de qualité : des copies d'un même petit modèle. */
export const LUEURS = Object.freeze({
    haute: { rangees: 220, cheminees: 12 },
    moyenne: { rangees: 180, cheminees: 8 },
    basse: { rangees: 140, cheminees: 5 },
    minimale: { rangees: 40, cheminees: 0 },
});
/** Au-delà (m), une rangée de verres ne fait plus un point à l'écran. */
export const PORTEE_LUMIGNONS = 75;
/** Et une fumée de cheminée se perd dans le ciel. */
export const PORTEE_CHEMINEES = 260;
/** Le choix des plus proches est refait quand la caméra a bougé d'autant (m), ou tourné d'autant (cosinus de 15°). */
export const PAS_LUEURS = 4;
const TOURNE = Math.cos(Math.PI / 12);
/** Ce que la caméra regarde : à moins de 65° de son axe (le plus large des écrans, et la marge de TOURNE), ou tout près d'elle (m). */
const CONE = { cos: Math.cos((65 * Math.PI) / 180), pres: 8 };
/** Toutes les rangées d'une ville ne sont relues que tous les VOISINAGE m. */
const VOISINAGE = 20;
/** Devant le mur (m) : le milieu de la tablette qui porte les verres. */
const AVANCEE = 0.1;

const nombre = (v) => typeof v === 'number' && Number.isFinite(v);
const liste = (v) => (Array.isArray(v) ? v : []);

/** Fenêtres d'une façade [x0, z0, x1, z1, fenêtres par étage, ...altitudes] (dm) → rangées { x, y, z, angle }, tournées vers la rue. */
function rangeesDeFacade(f) {
    const [ax, az, bx, bz, n, ...appuis] = f.map((v, i) => (i === 4 ? v : v / 10));
    const lg = Math.hypot(bx - ax, bz - az);
    if (!lg) return [];
    // La rue est à gauche de a → b (emprises d'aire négative de outils/blender/ville.py)
    const [nx, nz] = [-(bz - az) / lg, (bx - ax) / lg];
    const angle = Math.atan2(nx, nz);
    return appuis.flatMap((y) => Array.from({ length: n }, (_, k) => {
        const t = (k + 0.5) / n;
        return { x: ax + (bx - ax) * t + nx * AVANCEE, y, z: az + (bz - az) * t + nz * AVANCEE, angle };
    }));
}

/**
 * Scène → { rangees: [{ x, y, z, angle, allumee }], cheminees: [{ x, y, z }] }, éléments abîmés ignorés ; vide sans `lueurs` ni `vie.lumignons`.
 * `sol(x, z)` : hauteur du sol, pour les rangées posées.
 */
export function lireLueurs(plan, sol = () => 0) {
    const { facades, cheminees } = plan?.lueurs ?? {};
    const { allumes, poses } = plan?.vie?.lumignons ?? {};
    const cercles = liste(allumes).filter((c) => nombre(c?.x) && nombre(c?.z) && nombre(c.rayon) && c.rayon > 0);
    const rangees = [
        ...liste(facades).filter((f) => Array.isArray(f) && f.length > 5 && f.every(nombre) && f[4] >= 1).flatMap(rangeesDeFacade),
        ...liste(poses).filter((p) => nombre(p?.x) && nombre(p?.z))
            .map((p) => ({ x: p.x, y: sol(p.x, p.z) + (nombre(p.hauteur) ? p.hauteur : 0), z: p.z, angle: nombre(p.angle) ? p.angle : 0 })),
    ].map((r) => ({ ...r, allumee: cercles.some((c) => Math.hypot(r.x - c.x, r.z - c.z) < c.rayon) }));
    return {
        rangees,
        cheminees: liste(cheminees).filter((c) => Array.isArray(c) && c.length === 3 && c.every(nombre)).map(([x, y, z]) => ({ x: x / 10, y: y / 10, z: z / 10 })),
    };
}

/** Nombres { rangees, cheminees } du cran ({ nom } de qualite.js). */
export const lueursDuCran = (cran) => LUEURS[cran?.nom] ?? LUEURS.minimale;

/** Faut-il choisir de nouveau ? `avant`, `vue` : { x, z, dx, dz }, place de la caméra et direction du regard (longueur 1). */
export const lueursARevoir = (avant, vue) => !avant || Math.hypot(vue.x - avant.x, vue.z - avant.z) > PAS_LUEURS || vue.dx * avant.dx + vue.dz * avant.dz < TOURNE;

/**
 * Choix des rangées d'une ville : choisir(vue, n) rend les `n` plus proches à moins de PORTEE_LUMIGNONS m, du côté que la caméra regarde. Sans cela, un
 * téléphone dépensait les siennes derrière lui et la façade d'en face restait nue.
 */
export function choixDesRangees(rangees) {
    let centre = null;
    let voisines = [];
    return (vue, n) => {
        if (!centre || Math.hypot(vue.x - centre.x, vue.z - centre.z) > VOISINAGE) {
            centre = { x: vue.x, z: vue.z };
            voisines = rangees.filter((r) => Math.hypot(r.x - centre.x, r.z - centre.z) < PORTEE_LUMIGNONS + VOISINAGE);
        }
        return voisines.map((r) => ({ r, d: Math.hypot(r.x - vue.x, r.z - vue.z) }))
            .filter(({ r, d }) => d < CONE.pres || (d < PORTEE_LUMIGNONS && (r.x - vue.x) * vue.dx + (r.z - vue.z) * vue.dz > CONE.cos * d))
            .sort((a, b) => a.d - b.d).slice(0, n).map(({ r }) => r);
    };
}
