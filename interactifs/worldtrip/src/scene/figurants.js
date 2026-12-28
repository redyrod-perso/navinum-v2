/*
 * Figurants immobiles (#558) : voyageurs assis dans la voiture d'une ligne, cochers, charretiers et matelots de la vie de
 * la ville, groupes à leur poste (#666). Un humain est posé une fois, puis figé en simple géométrie : ni squelette ni animation, et tout un groupe
 * tient en quelques maillages (un par matière de près ; de loin, les matières opaques n'en font qu'un).
 *
 * Classes du moteur données par monde.js (`babylon`), comme src/scene/vie.js : ce module n'importe rien de @babylonjs.
 */
import { APPARENCES, pieceVisible } from '../logique/voyage.js';
import { modeleDe } from '../logique/personnages.js';
import { estDisqueOmbre } from '../logique/qualite.js';

/**
 * Poses : rotations (rad) autour de l'axe des épaules du personnage, os par os, de la racine vers le bout ; positif vers
 * l'arrière. Les os sont ceux des humains de outils/blender/humains.py, avec un côté `_l` et un `_r`.
 */
const POSES = {
    debout: [],
    ouvrage: [['upperarm', -0.75], ['lowerarm', -0.85]], // debout, les mains devant soi : un étal, un bloc à tailler
    assis: [['thigh', -1.48], ['calf', 1.5], ['upperarm', -0.4], ['lowerarm', -0.6]],
    conduite: [['thigh', -1.35], ['calf', 1.05], ['upperarm', -0.65], ['lowerarm', -0.8]],
};
/** Du centre du bassin au siège (m). */
const BASSIN = 0.12;

/** Donne à tous les sommets d'un maillage la couleur `c` { r, g, b }. */
export function colorer(maillage, c) {
    const couleurs = new Float32Array(maillage.getTotalVertices() * 4);
    for (let i = 0; i < couleurs.length; i += 4) couleurs.set([c.r, c.g, c.b, 1], i);
    maillage.setVerticesData('color', couleurs, false, 4);
}

/**
 * Groupe de figurants : `gens` = [{ apparence (nom de APPARENCES), pose (POSES), x, y, z, angle }], dans le repère de
 * `parent` ; `y` : le siège pour une pose assise, le sol debout. `modeles` : conteneurs des humains par clé ;
 * `lineaire(rgb)` : couleur → Color3 ; `seulementLoin` : la version allégée seulement. Rend { detail, loin }, deux listes
 * de maillages dont une seule doit être montrée.
 */
export function creerFigurants(scene, gens, { nom, parent = null, modeles, lineaire, babylon, seulementLoin = false }) {
    const { Mesh, PBRMaterial } = babylon;
    const axe = new babylon.Vector3(1, 0, 0);
    const lots = { detail: new Map(), loin: new Map() }; // clé de matière → { matiere, morceaux }
    const jetables = [];
    for (const [i, g] of gens.entries()) {
        const apparence = APPARENCES[g.apparence];
        const cle = modeleDe(apparence);
        const copie = modeles[cle].instantiateModelsToScene((n) => `${nom}-${i}-${n}`, true);
        // Un modèle peut avoir sa propre pose (une jupe se plie autrement que deux jambes, #728) ; sinon celle de POSES
        const propre = copie.animationGroups.find((a) => a.name.endsWith(`-${g.pose}`));
        const racine = copie.rootNodes[0];
        racine.rotationQuaternion = null;
        racine.position.setAll(0);
        racine.rotation.setAll(0);
        for (const a of copie.animationGroups) {
            if (propre ? a === propre : a.name.endsWith('repos')) {
                a.start(false);
                a.goToFrame(a.from);
            }
            a.stop();
        }
        const os = Object.fromEntries(racine.getChildTransformNodes().map((n) => [n.name.slice(`${nom}-${i}-`.length), n]));
        const evaluer = () => { for (const n of [racine, ...racine.getChildTransformNodes()]) n.computeWorldMatrix(true); };
        evaluer();
        for (const [partie, angle] of propre ? [] : POSES[g.pose]) {
            for (const cote of ['l', 'r']) os[`${partie}_${cote}`].rotate(axe, angle, 1); // 1 : axes du monde (Space.WORLD)
            evaluer();
        }
        const bassin = POSES[g.pose].some(([partie]) => partie === 'thigh') ? os.pelvis.getAbsolutePosition().y - BASSIN : 0;
        for (const s of copie.skeletons) s.prepare(true);
        const morceaux = racine.getChildMeshes().filter((m) => m.material && m.getTotalVertices() && !estDisqueOmbre(m.material.name)
            && pieceVisible(apparence, m.material.name.split('-').pop()));
        // Sommets posés, lus avant que la racine ne bouge
        for (const m of morceaux) {
            const [positions, normales] = [m.getPositionData(true), m.getNormalsData(true)].map((d) => Float32Array.from(d));
            m.makeGeometryUnique();
            m.setVerticesData('position', positions);
            m.setVerticesData('normal', normales);
            m.skeleton = null;
            for (const poids of ['matricesIndices', 'matricesWeights']) if (m.isVerticesDataPresent(poids)) m.removeVerticesData(poids);
        }
        const [s, c] = [Math.sin(g.angle), Math.cos(g.angle)];
        racine.position.set(g.x, g.y - bassin, g.z);
        racine.rotation.y = Math.atan2(s, c);
        racine.computeWorldMatrix(true);
        for (const m of morceaux) {
            m.computeWorldMatrix(true);
            const loin = m.name.includes('loin') || m.parent?.name.includes('loin');
            if (!loin && seulementLoin) continue;
            const matiere = m.material.name.split('-').pop();
            const { r, g: v, b } = Array.isArray(apparence[matiere]) ? lineaire(apparence[matiere]) : m.material.albedoColor;
            colorer(m, { r, g: v, b });
            // De loin, les matières opaques n'en font qu'une, sans texture ; les cheveux gardent leur découpe
            const uni = loin && !m.material.needAlphaTesting() && !m.material.needAlphaBlending();
            const lot = lots[loin ? 'loin' : 'detail'];
            const k = uni ? 'uni' : `${cle}-${matiere}`;
            if (!lot.has(k)) lot.set(k, { matiere: uni ? null : m.material, morceaux: [] });
            lot.get(k).morceaux.push(m);
        }
        jetables.push(copie);
    }
    const gardees = new Set();
    const fusionner = (lot, suffixe) => [...lot].map(([k, { matiere, morceaux }]) => {
        const f = Mesh.MergeMeshes(morceaux, false, true);
        f.name = `${nom}-${suffixe}-${k}`;
        f.isPickable = false;
        if (matiere) {
            matiere.albedoColor.set(1, 1, 1); // la teinte de chacun est dans ses sommets
            gardees.add(matiere);
            f.material = matiere;
        } else {
            f.material = new PBRMaterial(f.name, scene);
            f.material.metallic = 0;
            f.material.roughness = 0.85;
        }
        f.parent = parent;
        return f;
    });
    const groupe = { detail: fusionner(lots.detail, 'detail'), loin: fusionner(lots.loin, 'loin') };
    // Les copies n'ont servi qu'à la pose : squelettes, animations, maillages et matières en trop sont libérés
    for (const copie of jetables) {
        const matieres = new Set(copie.rootNodes[0].getChildMeshes().map((m) => m.material).filter(Boolean));
        for (const a of copie.animationGroups) a.dispose();
        for (const r of copie.rootNodes) r.dispose();
        for (const s of copie.skeletons) s.dispose();
        for (const m of matieres) if (!gardees.has(m)) m.dispose(); // les textures sont partagées avec le modèle : gardées
    }
    return groupe;
}
