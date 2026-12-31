/*
 * Véhicules d'une grande scène en 3D : le ferry-boat (#492) et la voiture d'une ligne, tirée par des chevaux (#555)
 * ou automotrice (#662).
 * Les formes du ferry-boat sont dans src/scene/bateau.js (#729), celles des voitures et des chevaux dans src/scene/attelage.js (#730).
 * Leurs cotes (plancher, places, caisse, emprise) sont dans src/logique/ferry.js GABARITS, où les tests et la caméra les
 * lisent ; ici, seulement l'affichage. L'avant est vers +z, comme le personnage.
 *
 * La voiture est un dessin plausible, pas un relevé : ni l'impériale, ni les couleurs, ni le nombre de chevaux ne sont
 * sourcés (#549) ; la forme de l'automotrice non plus (#658). Aucun texte du jeu ne doit les présenter comme des faits.
 *
 * Classes du moteur données par monde.js (`babylon`), comme src/scene/vie.js : ce module n'importe rien de @babylonjs.
 */
import { GABARITS } from '../logique/ferry.js';
import { HANCHE, JAMBES, ROUES_VOITURE, formesCheval, formesEssieu, formesJambe, formesVoiture, poseCheval } from './attelage.js';
import { TAILLE_BOIS, cartesBois, formesBateau } from './bateau.js';

/** Distance (m) parcourue pendant un cycle des jambes des chevaux : un long trot. */
const FOULEE = 4;
/** Position (m) des chevaux dans le repère de la voiture : l'un à côté de l'autre, devant la plate-forme du cocher. */
const CHEVAUX = { cotes: [-0.52, 0.52], z: 5.35 };

/**
 * Construit le véhicule de `forme` (GABARITS) : { noeud, animer(metres), detail, loin }. `couleurs` : Color3 par partie ;
 * `animer` fait tourner les roues et marcher les chevaux selon la distance parcourue (null : à l'arrêt), sans effet sur un bateau.
 * `detail` et `loin` : maillages dont un seul lot doit être montré (vides pour le bateau, toujours entier).
 */
export function construireVehicule(scene, forme, couleurs, babylon) {
    const outils = creerOutils(scene, babylon);
    return GABARITS[forme].coque ? construireBateau(outils, couleurs, GABARITS[forme]) : construireVoiture(outils, couleurs, GABARITS[forme]);
}

/** Color3 par nom → [r, v, b] par nom, pour les formes calculées. */
export const rvb = (couleurs) => Object.fromEntries(Object.entries(couleurs).map(([nom, c]) => [nom, [c.r, c.g, c.b]]));

/** Outils de dessin d'un véhicule, communs avec ceux de la vie de la ville (src/scene/circulation.js, #558). */
export function creerOutils(scene, { CreateBox, Mesh, PBRMaterial, RawTexture }) {
    const matiere = (nom, couleur, rugosite = 0.8) => {
        const m = new PBRMaterial(nom, scene);
        m.albedoColor = couleur;
        m.metallic = 0;
        m.roughness = rugosite;
        return m;
    };
    const boite = (nom, [l, h, p], [x, y, z], inclinaison = 0) => {
        const b = CreateBox(nom, { width: l, height: h, depth: p }, scene);
        b.position.set(x, y, z);
        b.rotation.x = inclinaison;
        return b;
    };
    const fusion = (morceaux, m, parent) => {
        const f = Mesh.MergeMeshes(morceaux, true, true);
        f.material = m;
        f.parent = parent;
        f.isPickable = false;
        return f;
    };
    /**
     * Maillage à facettes planes : `faces` = triangles [a, b, c] de points [x, y, z], normale au bout de ab × ac.
     * `endroit` (#662) : le côté de la normale est celui qui se voit, comme pour une boîte ; sans lui, c'est l'autre.
     */
    const facettes = (nom, faces, endroit = false) => {
        const positions = [];
        const normales = [];
        for (const [a, b, c] of faces) {
            const [u, v] = [b, c].map((p) => p.map((n, i) => n - a[i]));
            const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            const lg = Math.hypot(...n) || 1;
            for (const p of [a, b, c]) {
                positions.push(...p);
                normales.push(...n.map((t) => t / lg));
            }
        }
        const m = new Mesh(nom, scene);
        m.setVerticesData('position', new Float32Array(positions));
        m.setVerticesData('normal', new Float32Array(normales));
        m.setVerticesData('uv', new Float32Array((positions.length / 3) * 2)); // comme les boîtes, pour les fusionner
        m.setIndices(faces.flatMap((_, i) => (endroit ? [3 * i, 3 * i + 2, 3 * i + 1] : [3 * i, 3 * i + 1, 3 * i + 2])));
        return m;
    };
    /**
     * Fuseau à facettes : `sections` = [[y, z, demi-largeur, demi-hauteur], …], reliées de l'une à la suivante ; chaque
     * section est un anneau à 8 côtés, perpendiculaire à la direction du fuseau (dans le plan x = `x`). `endroit` : voir facettes().
     */
    const fuseau = (nom, x, sections, cotes = 8, endroit = false) => {
        const anneaux = sections.map(([y, z, l, h], i) => {
            const [ya, za] = sections[Math.max(0, i - 1)];
            const [yb, zb] = sections[Math.min(sections.length - 1, i + 1)];
            const lg = Math.hypot(yb - ya, zb - za);
            const [ny, nz] = [(zb - za) / lg, -(yb - ya) / lg]; // « haut » de la section
            return Array.from({ length: cotes }, (_, k) => {
                const a = (2 * Math.PI * (k + 0.5)) / cotes;
                return [x + Math.cos(a) * l, y + ny * Math.sin(a) * h, z + nz * Math.sin(a) * h];
            });
        });
        const faces = [];
        for (let i = 1; i < anneaux.length; i++) {
            for (let k = 0; k < cotes; k++) {
                const [a, b, c, d] = [anneaux[i - 1][k], anneaux[i - 1][(k + 1) % cotes], anneaux[i][(k + 1) % cotes], anneaux[i][k]];
                faces.push([a, b, c], [a, c, d]);
            }
        }
        for (const [anneau, envers] of [[anneaux[0], true], [anneaux.at(-1), false]]) {
            for (let k = 1; k < cotes - 1; k++) faces.push(envers ? [anneau[0], anneau[k + 1], anneau[k]] : [anneau[0], anneau[k], anneau[k + 1]]);
        }
        return facettes(nom, faces, endroit);
    };
    /** Texture carrée répétée, lissée de loin, d'après une carte RGBA calculée (`RawTexture` n'est donnée que pour le ferry-boat). */
    const carte = (nom, pixels, cote) => {
        const t = RawTexture.CreateRGBATexture(pixels, cote, cote, scene, true, false, 3); // 3 : TRILINEAR_SAMPLINGMODE
        t.name = nom;
        t.wrapU = 1; // WRAP_ADDRESSMODE : une RawTexture est bornée par défaut
        t.wrapV = 1;
        t.anisotropicFilteringLevel = 4;
        return t;
    };
    /** Maillage d'une forme calculée (src/scene/tracer.js), couleurs par sommet. */
    const tracer = (nom, { positions, normales, uvs, couleurs, indices }, m, parent = null) => {
        const maillage = new Mesh(nom, scene);
        for (const [genre, valeurs] of Object.entries({ position: positions, normal: normales, uv: uvs, color: couleurs })) {
            maillage.setVerticesData(genre, new Float32Array(valeurs));
        }
        maillage.setIndices(indices);
        maillage.material = m;
        maillage.parent = parent;
        maillage.isPickable = false;
        return maillage;
    };
    return { noeud: (nom) => new Mesh(nom, scene), matiere, boite, fusion, fuseau, facettes, carte, tracer };
}

/**
 * Ferry-boat (#492, d'après les photographies anciennes depuis #729) : formes de src/scene/bateau.js, en deux maillages, bois
 * et toile d'un côté (couleurs par sommet, veines et joints des planches), fer de l'autre. Le tendelet couvre l'avant ; les
 * passagers se tiennent à l'arrière, à ciel ouvert : la caméra, derrière eux, voit le port.
 */
function construireBateau({ noeud: creer, matiere, carte, tracer }, { coque, toile, bois, fer }, gabarit) {
    const noeud = creer('ferry');
    const formes = formesBateau(rvb({ coque, toile, bois, fer }), gabarit);
    const blanc = coque.clone().set(1, 1, 1); // la couleur vient des sommets
    const planches = matiere('ferry-bois', blanc, 0.85);
    const { couleur, relief } = cartesBois();
    planches.albedoTexture = carte('ferry-bois', couleur, TAILLE_BOIS);
    planches.bumpTexture = carte('ferry-bois-relief', relief, TAILLE_BOIS);
    tracer('ferry-coque', formes.bois, planches, noeud);
    tracer('ferry-fer', formes.fer, matiere('ferry-fer', blanc, 0.45), noeud);
    return { noeud, animer() {}, detail: [], loin: [] };
}

/**
 * Voiture d'une ligne (#555, redessinée au #730) : une caisse vitrée sur deux essieux qui tournent, la plate-forme du cocher
 * devant, une grande plate-forme découverte derrière pour les joueurs, et deux chevaux attelés de front, au trot. Automotrice
 * (#662, gabarit avec un `reservoir`) : ni attelage ni chevaux, une plate-forme avant plus longue où un réservoir cylindrique
 * se tient debout devant le conducteur, sous le toit : ni cheminée, ni fumée.
 */
function construireVoiture({ noeud: creer, matiere, tracer }, couleurs, gabarit) {
    const noeud = creer('voiture');
    const teintes = { ...rvb(couleurs), cuir: [0.022, 0.014, 0.01] };
    const blanc = couleurs.caisse.clone().set(1, 1, 1); // la couleur vient des sommets
    const matieres = { caisse: matiere('voiture-caisse', blanc, 0.6), fer: matiere('voiture-fer', blanc, 0.5) };
    if (gabarit.reservoir) matieres.reservoir = matiere('voiture-reservoir', blanc, 0.45);
    else matieres.cheval = matiere('cheval', blanc, 0.62);
    const lots = { detail: [], loin: [] };
    const essieux = ROUES_VOITURE.z.map((z) => {
        const essieu = creer('essieu');
        essieu.parent = noeud;
        essieu.position.set(0, ROUES_VOITURE.r, z);
        return essieu;
    });
    // Chevaux : un corps, et des jambes en deux morceaux que poseCheval() place à chaque image
    const attelage = gabarit.reservoir ? [] : CHEVAUX.cotes.map((x, i) => {
        const corps = creer('cheval');
        corps.parent = noeud;
        corps.position.set(x, 0, CHEVAUX.z);
        const jambes = poseCheval(0, 0).jambes.map(() => ['haut', 'bas'].map((part) => {
            const os = creer(`jambe-${part}`);
            os.parent = noeud;
            return os;
        }));
        return { corps, jambes, decalage: i * 0.31 }; // jamais tout à fait au même pas
    });
    for (const [lot, fin] of [['detail', true], ['loin', false]]) {
        const ajouter = (nom, forme, m, parent) => {
            const maillage = tracer(`${nom}-${lot}`, forme, m, parent);
            lots[lot].push(maillage);
        };
        for (const [nom, forme] of Object.entries(formesVoiture(teintes, gabarit, fin))) ajouter(`voiture-${nom}`, forme, matieres[nom], noeud);
        for (const essieu of essieux) ajouter('voiture-essieu', formesEssieu(teintes, fin), matieres.fer, essieu);
        if (!attelage.length) continue;
        const cheval = formesCheval(teintes, fin);
        const membres = [true, false].map((devant) => formesJambe(teintes, devant, fin));
        for (const { corps, jambes } of attelage) {
            ajouter('cheval', cheval, matieres.cheval, corps);
            jambes.forEach(([haut, bas], i) => {
                const { haut: h, bas: b } = membres[JAMBES[i].devant ? 0 : 1];
                ajouter('cheval-haut', h, matieres.cheval, haut);
                ajouter('cheval-bas', b, matieres.cheval, bas);
            });
        }
    }
    const poser = (metres) => {
        for (const { corps, jambes, decalage } of attelage) {
            const pose = poseCheval((metres ?? 0) + decalage * FOULEE, metres === null ? 0 : FOULEE);
            corps.position.y = pose.corps;
            poserJambes(pose, jambes, corps.position.x, CHEVAUX.z);
        }
    };
    poser(null);
    return {
        noeud,
        ...lots,
        animer(metres) {
            poser(metres);
            if (metres !== null) for (const e of essieux) e.rotation.x = (metres / ROUES_VOITURE.r) % (2 * Math.PI);
        },
    };
}

/** Place les morceaux de jambes [[haut, bas], …] d'un cheval selon sa `pose` (poseCheval()), centré en (`x`, `z`). */
export function poserJambes(pose, jambes, x, z) {
    pose.jambes.forEach(({ genou, haut, bas }, i) => {
        const { cote, avant } = JAMBES[i];
        const [h, b] = jambes[i];
        h.position.set(x + cote, HANCHE + pose.corps, z + avant);
        h.rotation.x = haut;
        b.position.set(x + cote, genou.y, z + genou.z);
        b.rotation.x = bas;
    });
}
