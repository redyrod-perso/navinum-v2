/*
 * Véhicules d'une grande scène en 3D : le ferry-boat (#492) et la voiture d'une ligne, tirée par des chevaux (#555)
 * ou automotrice (#662).
 * Les formes du ferry-boat sont dans src/scene/bateau.js (#729).
 * Leurs cotes (plancher, places, caisse, emprise) sont dans src/logique/ferry.js GABARITS, où les tests et la caméra les
 * lisent ; ici, seulement l'affichage. L'avant est vers +z, comme le personnage.
 *
 * La voiture est un dessin plausible, pas un relevé : ni l'impériale, ni les couleurs, ni le nombre de chevaux ne sont
 * sourcés (#549) ; la forme de l'automotrice non plus (#658). Aucun texte du jeu ne doit les présenter comme des faits.
 *
 * Classes du moteur données par monde.js (`babylon`), comme src/scene/vie.js : ce module n'importe rien de @babylonjs.
 */
import { CAISSE, GABARITS } from '../logique/ferry.js';
import { TAILLE_BOIS, cartesBois, formesBateau } from './bateau.js';

/** Distance (m) parcourue pendant un cycle des jambes d'un cheval au trot, et amplitude du balancement (rad). */
const FOULEE = 3.4;
const BALANCEMENT = 0.5;
/** Position (m) des chevaux dans le repère de la voiture : l'un à côté de l'autre, devant la plate-forme du cocher. */
const CHEVAUX = { cotes: [-0.52, 0.52], z: 5.35 };

/** Hauteur (m) des hanches d'un cheval ; ses jambes : côté et avant (m), et sens au trot (en diagonale, ensemble). */
export const HANCHE = 0.98;
export const JAMBES = [[-0.16, 0.52, 1], [0.16, 0.52, -1], [-0.16, -0.68, -1], [0.16, -0.68, 1]]
    .map(([cote, avant, phase]) => ({ cote, avant, phase }));

/** Cheval sans ses jambes, en `x`, centré en `z0` : corps, encolure, tête (`robe`), crinière, queue, harnais (`crin`). */
export function piecesCheval({ boite, fuseau }, x, z0) {
    const cotes = [-1, 1];
    return {
        robe: [
            fuseau('corps', x, [[1.12, z0 - 0.92, 0.12, 0.16], [1.16, z0 - 0.78, 0.25, 0.29], [1.14, z0 - 0.45, 0.3, 0.34], [1.08, z0, 0.29, 0.33],
                [1.1, z0 + 0.42, 0.27, 0.34], [1.15, z0 + 0.66, 0.2, 0.27], [1.17, z0 + 0.78, 0.1, 0.14]]),
            fuseau('encolure', x, [[1.12, z0 + 0.5, 0.17, 0.27], [1.42, z0 + 0.78, 0.12, 0.2], [1.72, z0 + 0.98, 0.09, 0.14], [1.84, z0 + 1.04, 0.07, 0.1]]),
            fuseau('tete', x, [[1.9, z0 + 0.94, 0.08, 0.1], [1.84, z0 + 1.08, 0.11, 0.14], [1.68, z0 + 1.28, 0.08, 0.1], [1.52, z0 + 1.46, 0.065, 0.075]]),
            ...cotes.map((s) => boite('oreille', [0.04, 0.13, 0.05], [x + s * 0.06, 2.02, z0 + 0.98], -0.2)),
        ],
        crin: [
            fuseau('criniere', x, [[1.42, z0 + 0.5, 0.03, 0.08], [1.72, z0 + 0.78, 0.035, 0.1], [1.95, z0 + 0.94, 0.03, 0.06]], 6),
            fuseau('queue', x, [[1.22, z0 - 0.9, 0.04, 0.05], [1.05, z0 - 1.08, 0.07, 0.07], [0.6, z0 - 1.14, 0.03, 0.04]], 6),
            fuseau('collier', x, [[1.08, z0 + 0.5, 0.29, 0.37], [1.14, z0 + 0.6, 0.27, 0.35]]),
            ...cotes.map((s) => boite('trait', [0.02, 0.05, 2.1], [x + s * 0.31, 0.98, z0 - 0.5], 0.08)),
            boite('sellette', [0.62, 0.05, 0.12], [x, 1.42, z0 + 0.05]),
        ],
    };
}

/** Une jambe de cheval en `x`, sous sa hanche (y = 0), et son sabot. */
export function piecesJambe({ boite, fuseau }, x) {
    return {
        jambe: fuseau('jambe', x, [[0.1, 0, 0.09, 0.12], [-0.4, 0.02, 0.055, 0.07], [-0.52, 0.02, 0.06, 0.07], [-0.84, -0.01, 0.04, 0.045]], 6),
        sabot: boite('sabot', [0.11, 0.13, 0.14], [x, -0.91, 0.01]),
    };
}

/**
 * Construit le véhicule de `forme` (GABARITS) : { noeud, animer(metres) }. `couleurs` : Color3 par partie ; `animer`
 * bouge les jambes des chevaux selon la distance parcourue (null : à l'arrêt), sans effet sur un bateau ni une automotrice.
 */
export function construireVehicule(scene, forme, couleurs, babylon) {
    const outils = creerOutils(scene, babylon);
    return forme === 'bateau' ? construireBateau(outils, couleurs) : construireVoiture(outils, couleurs, GABARITS[forme]);
}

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
    return { noeud: (nom) => new Mesh(nom, scene), matiere, boite, fusion, fuseau, facettes, carte };
}

/**
 * Ferry-boat (#492, d'après les photographies anciennes depuis #729) : formes de src/scene/bateau.js, en deux maillages, bois
 * et toile d'un côté (couleurs par sommet, veines et joints des planches), fer de l'autre. Le tendelet couvre l'avant ; les
 * passagers se tiennent à l'arrière, à ciel ouvert : la caméra, derrière eux, voit le port.
 */
function construireBateau({ noeud: creer, matiere, carte }, { coque, toile, bois, fer }) {
    const noeud = creer('ferry');
    const formes = formesBateau(Object.fromEntries(Object.entries({ coque, toile, bois, fer }).map(([n, c]) => [n, [c.r, c.g, c.b]])));
    const poser = (nom, { positions, normales, uvs, couleurs, indices }, m) => {
        const maillage = creer(nom);
        for (const [genre, valeurs] of Object.entries({ position: positions, normal: normales, uv: uvs, color: couleurs })) {
            maillage.setVerticesData(genre, new Float32Array(valeurs));
        }
        maillage.setIndices(indices);
        maillage.material = m;
        maillage.parent = noeud;
        maillage.isPickable = false;
    };
    const blanc = coque.clone().set(1, 1, 1); // la couleur vient des sommets
    const planches = matiere('ferry-bois', blanc, 0.85);
    const { couleur, relief } = cartesBois();
    planches.albedoTexture = carte('ferry-bois', couleur, TAILLE_BOIS);
    planches.bumpTexture = carte('ferry-bois-relief', relief, TAILLE_BOIS);
    poser('ferry-coque', formes.bois, planches);
    poser('ferry-fer', formes.fer, matiere('ferry-fer', blanc, 0.45));
    return { noeud, animer() {} };
}

/**
 * Voiture d'une ligne (#555) : une caisse vitrée sur quatre roues basses, la plate-forme du cocher devant, une grande
 * plate-forme découverte derrière pour les joueurs, et deux chevaux attelés de front, au trot. Automotrice (#662, gabarit
 * avec un `reservoir`) : ni attelage ni chevaux, une plate-forme avant plus longue où un réservoir cylindrique se tient
 * debout devant le conducteur, sous le toit : ni cheminée, ni fumée.
 */
function construireVoiture({ noeud: creer, matiere, boite, fusion, fuseau }, c, { plancher, reservoir = null, proue = 3.35 }) {
    const noeud = creer('voiture');
    const { demiLargeur: dl, arriere, avant, haut } = CAISSE;
    const long = avant - arriere;
    const milieu = (avant + arriere) / 2;
    const poupe = -4.1;
    const cotes = [-1, 1];
    const baies = 4;
    const pas = long / baies;
    const bas = plancher + 0.95; // bas des vitres
    const linteau = haut - 0.45;

    // Caisse peinte : panneaux bas, montants entre les vitres, linteaux, cloisons des bouts, tabliers des plates-formes
    const peint = matiere('voiture-caisse', c.caisse, 0.55);
    const caisse = [];
    for (const s of cotes) {
        caisse.push(boite('panneau', [0.06, bas - plancher, long], [s * (dl - 0.03), (bas + plancher) / 2, milieu]));
        caisse.push(boite('linteau', [0.06, haut - 0.12 - linteau, long], [s * (dl - 0.03), (haut - 0.12 + linteau) / 2, milieu]));
        for (let i = 0; i <= baies; i++) caisse.push(boite('montant', [0.08, linteau - bas, 0.1], [s * (dl - 0.03), (linteau + bas) / 2, arriere + i * pas]));
        for (const z of [arriere, avant]) caisse.push(boite('cloison', [0.62, haut - 0.12 - plancher, 0.06], [s * (dl - 0.31), (haut - 0.12 + plancher) / 2, z]));
    }
    caisse.push(boite('tablier', [2 * dl - 0.1, 0.95, 0.06], [0, plancher + 0.48, proue]));
    fusion(caisse, peint, noeud);

    // Bois clair : planchers, banquettes le long des vitres, toit en deux pans bas
    const bois = matiere('voiture-bois', c.bois, 0.75);
    fusion([
        boite('plancher', [2 * dl, 0.08, proue - poupe], [0, plancher - 0.04, (proue + poupe) / 2]),
        ...cotes.map((s) => boite('banquette', [0.45, 0.45, long - 0.3], [s * (dl - 0.3), plancher + 0.23, milieu])),
    ], bois, noeud);
    fusion([
        boite('toit', [2 * dl + 0.16, 0.1, proue - arriere + 0.3], [0, haut - 0.07, (proue + arriere) / 2 + 0.05]),
        boite('lanterneau', [1.1, 0.18, long - 0.4], [0, haut + 0.06, milieu]),
    ], matiere('voiture-toit', c.toit, 0.8), noeud);

    // Fer noir : roues, essieux, garde-corps et marchepieds de la plate-forme, timon, frein du cocher
    const fer = matiere('voiture-fer', c.fer, 0.5);
    const metal = [
        ...cotes.flatMap((s) => [-1.15, 1.75].flatMap((z) => [0, 1, 2, 3].map((k) => (k * Math.PI) / 8).map((a) => boite('roue', [0.09, 0.56, 0.56], [s * 0.72, 0.36, z], a)))),
        ...[-1.15, 1.75].map((z) => boite('essieu', [1.5, 0.1, 0.1], [0, 0.36, z])),
        boite('chassis', [1.5, 0.14, long + 1.6], [0, plancher - 0.16, milieu]),
        ...(reservoir ? [] : [
            boite('timon', [0.09, 0.09, 3.1], [0, 0.78, proue + 1.5]),
            boite('volee', [1.7, 0.08, 0.08], [0, 0.72, proue + 0.45]),
        ]),
        boite('frein', [0.05, 0.9, 0.05], [0.55, plancher + 0.6, proue - 0.2]),
        ...cotes.map((s) => boite('poteau', [0.05, haut - plancher - 0.1, 0.05], [s * (dl - 0.05), (haut + plancher) / 2, proue])),
        // Garde-corps : les côtés et l'arrière, ouvert près de la caisse (on monte par là)
        ...[0.5, 1].flatMap((h) => [
            boite('lisse', [2 * dl - 0.05, 0.05, 0.05], [0, plancher + h, poupe]),
            ...cotes.map((s) => boite('lisse', [0.05, 0.05, 1.9], [s * (dl - 0.05), plancher + h, poupe + 0.95])),
        ]),
        ...cotes.flatMap((s) => [poupe, poupe + 0.95, poupe + 1.9].map((z) => boite('barreau', [0.05, 1, 0.05], [s * (dl - 0.05), plancher + 0.5, z]))),
        ...cotes.map((s) => boite('marchepied', [0.3, 0.05, 0.6], [s * (dl + 0.02), 0.36, arriere - 0.36])),
    ];
    if (reservoir) {
        // Cylindre debout, à fond bombé, et ses deux cercles de fer
        const { avant: z, rayon: r, haut: h } = reservoir;
        const cylindre = (nom, sections) => fuseau(nom, 0, sections.map(([y, l]) => [plancher + y, z, l, l]), 16, true);
        for (const y of [0.3, h - 0.4]) metal.push(cylindre('cercle', [[y, r + 0.02], [y + 0.07, r + 0.02]]));
        fusion([cylindre('reservoir', [[0, r], [h - 0.16, r], [h - 0.05, r * 0.75], [h, r * 0.3]])], matiere('voiture-reservoir', c.reservoir, 0.45), noeud);
    }
    fusion(metal, fer, noeud);
    if (reservoir) return { noeud, animer() {} };

    // Chevaux : corps, encolure et tête en fuseaux ; crinière, queue, sabots et harnais à part
    const robe = matiere('cheval-robe', c.robe, 0.7);
    const crin = matiere('cheval-crin', c.crin, 0.85);
    const { z: z0 } = CHEVAUX;
    const chevaux = CHEVAUX.cotes.map((x) => piecesCheval({ boite, fuseau }, x, z0));
    fusion(chevaux.flatMap((p) => p.robe), robe, noeud);
    fusion(chevaux.flatMap((p) => p.crin), crin, noeud);

    // Jambes : une paire de maillages par rangée (les deux chevaux vont au même pas), pivotant à la hanche
    const jambes = JAMBES.map(({ cote, avant, phase }) => {
        const hanche = creer('hanche');
        hanche.parent = noeud;
        hanche.position.set(0, HANCHE, z0 + avant);
        const pieces = CHEVAUX.cotes.map((x) => piecesJambe({ boite, fuseau }, x + cote));
        fusion(pieces.map((p) => p.jambe), robe, hanche);
        fusion(pieces.map((p) => p.sabot), crin, hanche);
        return { hanche, phase };
    });
    return {
        noeud,
        animer(metres) {
            const a = metres === null ? 0 : BALANCEMENT * Math.sin((2 * Math.PI * metres) / FOULEE);
            for (const j of jambes) j.hanche.rotation.x = a * j.phase;
        },
    };
}
