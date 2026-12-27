/*
 * Carreaux d'une grande ville au cran « basse » (#715) : montre chaque carreau d'un quartier en détail ou en allégé, d'après
 * src/logique/dalles.js. Les deux modèles du quartier sont alors allumés ensemble ; seuls les maillages du bon carreau se voient.
 */
import { PART_VISIBLE, tropPetit } from '../logique/quartiers.js';
import { PAS_DALLES, carreauDe, carreauxEnDetail } from '../logique/dalles.js';

/** Un objet plus grand que ceci (rayon, m) sans être un carreau (l'eau du port) suit son quartier, pas un carreau. */
const GRAND = 100;

const sphere = (m) => m.getBoundingInfo().boundingSphere;
/** Boîte au sol de `m`, ajoutée à `b`. */
const etendre = (b, m) => {
    const { minimumWorld: min, maximumWorld: max } = m.getBoundingInfo().boundingBox;
    return {
        minX: Math.min(b?.minX ?? Infinity, min.x), maxX: Math.max(b?.maxX ?? -Infinity, max.x),
        minZ: Math.min(b?.minZ ?? Infinity, min.z), maxZ: Math.max(b?.maxZ ?? -Infinity, max.z),
    };
};

/** Carreaux d'un quartier dont les deux modèles sont là : { cle, x, z, boite, detail: [maillages], allege: [maillages] }. */
function decouper(id, detail, allege) {
    const carreaux = new Map();
    const objets = [];
    const seuls = [];
    for (const [version, conteneur] of [['detail', detail], ['allege', allege]]) {
        for (const m of conteneur.meshes) {
            if (!m.getTotalVertices()) continue;
            const s = sphere(m);
            const place = carreauDe(m.name);
            if (!place) {
                if (s.radiusWorld < GRAND) objets.push([version, m]);
                else seuls.push([version, m]);
                continue;
            }
            const cle = `${id}:${place}`;
            if (!carreaux.has(cle)) carreaux.set(cle, { cle, x: s.centerWorld.x, z: s.centerWorld.z, boite: null, detail: [], allege: [] });
            const c = carreaux.get(cle);
            c[version].push(m);
            c.boite = etendre(c.boite, m);
        }
    }
    const liste = [...carreaux.values()];
    // Arbres, barques, monuments : avec le carreau le plus proche
    for (const [version, m] of objets) {
        const { x, z } = sphere(m).centerWorld;
        const c = liste.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
        c[version].push(m);
    }
    return { liste, seuls };
}

/** Coût d'un lot de maillages vus de `oeil` : `objets`, les modèles en plusieurs copies, dessinées en un appel. */
function cout(maillages, oeil, part) {
    const objets = new Set();
    let appels = 0;
    let triangles = 0;
    for (const m of maillages) {
        const s = sphere(m);
        if (tropPetit(s.radiusWorld, Math.hypot(s.centerWorld.x - oeil.x, s.centerWorld.z - oeil.z), part)) continue;
        if (m.sourceMesh || m.instances?.length) objets.add(m.sourceMesh ?? m);
        else appels += 1;
        triangles += m.getTotalIndices() / 3;
    }
    return { appels, triangles, objets: [...objets] };
}

/**
 * Rend { regler(), oublier(id), choix }. `mixtes` : quartiers montrés en détail dont les deux modèles sont là ({ id, detail, allege, proche,
 * poser(voir) } ; `voir` : Map maillage → montré ou non) ; `entiers` : les autres ({ id, version, conteneur }), qui comptent dans la vue.
 */
export function creerDalles() {
    const decoupes = new Map();
    let choix = new Set();
    let fait = null;
    return {
        /** Un quartier change de version, ou n'est plus partagé : son découpage s'en va, et le choix est à refaire. */
        oublier(id) {
            decoupes.delete(id);
            fait = null;
        },
        /** Refait le choix si le joueur a bougé, ou si l'écran ou les quartiers montrés ont changé. */
        regler({ mixtes, entiers, position, champ, budget }) {
            const cle = `${mixtes.map((q) => q.id + (q.proche ? '+' : '')).join()}|${entiers.map((q) => q.id + q.version).join()}|${champ.toFixed(2)}`;
            if (fait?.cle === cle && Math.hypot(position.x - fait.x, position.z - fait.z) < PAS_DALLES) return;
            fait = { cle, x: position.x, z: position.z };
            const carreaux = [];
            for (const q of mixtes) {
                if (!decoupes.has(q.id)) decoupes.set(q.id, decouper(q.id, q.detail, q.allege));
                const part = q.proche ? PART_VISIBLE.proche : PART_VISIBLE.loin;
                for (const c of decoupes.get(q.id).liste) {
                    carreaux.push({ ...c, detail: cout(c.detail, position, part), allege: cout(c.allege, position, PART_VISIBLE.proche) });
                }
            }
            // Un quartier montré en une seule version pèse dans la vue, sans choix à faire
            for (const q of entiers) {
                for (const m of q.conteneur.meshes) {
                    if (!m.getTotalVertices()) continue;
                    const prix = cout([m], position, PART_VISIBLE.proche);
                    if (carreauDe(m.name)) carreaux.push({ cle: '', boite: etendre(null, m), detail: prix, allege: prix });
                }
            }
            choix = carreauxEnDetail(carreaux, position, champ, budget, choix);
            for (const q of mixtes) {
                const { liste, seuls } = decoupes.get(q.id);
                q.voir = new Map(seuls.map(([version, m]) => [m, version === 'detail']));
                for (const c of liste) {
                    const enDetail = choix.has(c.cle) || !c.allege.length; // sans version allégée : jamais de trou
                    for (const m of c.detail) q.voir.set(m, enDetail);
                    for (const m of c.allege) q.voir.set(m, !enDetail);
                }
                q.poser(q.voir);
            }
        },
        /** Clés des carreaux en détail (essais). */
        get choix() { return choix; },
    };
}
