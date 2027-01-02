/*
 * Véhicules de la vie de la ville en 3D (#558) : fiacres, charrettes, omnibus à impériale (#757), gabares, voiliers, vapeurs à voyageurs (#865) et bateaux plats sur leurs circuits. Les boucles, les
 * positions et les nombres par cran de qualité sont dans src/logique/vie.js (FORMES_CIRCUIT), testés ; ici, seulement
 * l'affichage. L'avant est vers +z, comme le personnage.
 *
 * Coût réduit : une forme est dessinée une fois (tout le véhicule en un maillage, ses couleurs dans les sommets), et chaque
 * véhicule en est une instance ; de même le cheval et ses jambes, les roues, l'ombre et l'homme de conduite. Fiacres, charrettes,
 * chevaux et roues (src/scene/attelage.js, #730) ont une version simple pour le loin, que chaque instance choisit selon sa distance.
 *
 * Dessins plausibles, pas des relevés (#549) : aucun texte du jeu ne doit les présenter comme des faits.
 */
import { FORMES_CIRCUIT } from '../logique/vie.js';
import { creerFigurants, colorer } from './figurants.js';
import {
    CHEVAUX_OMNIBUS, JAMBES, ROUES_CALECHE, ROUES_CHARRETTE, ROUES_OMNIBUS, SIEGES_OMNIBUS, formesCaleche, formesCharrette, formesCheval, formesJambe, formesOmnibus,
    formesRoue, poseCheval,
} from './attelage.js';
import { creerOutils, poserJambes, rvb } from './vehicule.js';

/** Allure du cheval, par forme : le trot du fiacre, le pas de la charrette (src/scene/attelage.js). */
const ALLURE = { fiacre: 'trot', charrette: 'pas', omnibus: 'trot' };
/** Au-delà de cette distance (m) de la caméra, jambes et roues ne bougent plus : on ne les distingue pas. */
export const PORTEE_ANIMATION = 70;

/** Teintes par défaut (RVB 0-255) ; `couleurs` du plan de la scène les remplace. */
const TEINTES = {
    fiacre: [38, 40, 48], fiacreCapote: [24, 24, 26], charrette: [128, 98, 66], roue: [92, 66, 42], fer: [44, 42, 42], cheval: [120, 82, 54],
    crin: [38, 30, 26], cuir: [40, 30, 24], banquette: [104, 62, 42], barrique: [122, 86, 54], coqueGabare: [74, 58, 43], pont: [150, 118, 82], voile: [214, 200, 172], coqueVoilier: [52, 50, 54], mat: [109, 85, 59],
    coqueVapeur: [40, 44, 48], vapeurCabine: [232, 226, 210], vapeurBande: [150, 52, 42], vapeurVitre: [70, 84, 96], vapeurToit: [188, 180, 160],
    coquePlate: [66, 54, 44], sac: [190, 172, 136], omnibus: [150, 112, 44], omnibusClair: [226, 212, 170], omnibusToit: [92, 84, 74],
};

/**
 * Prépare les formes `noms` (clés de FORMES_CIRCUIT). `couleurs` : celles du plan ; `figurants` : { modeles, lineaire,
 * babylon } (figurants.js). Rend { creer(forme, nom) → { noeud, animer(metres) }, avec des instances, regler(distance) : là où
 * commence la version simple (m) }.
 */
export function creerFormes(scene, noms, { couleurs = {}, figurants }) {
    const { lineaire, babylon } = figurants;
    const outils = creerOutils(scene, babylon);
    const teinte = Object.fromEntries(Object.entries(TEINTES).map(([cle, rgb]) => [cle, lineaire(couleurs[cle] ?? rgb)]));
    const { boite, fuseau, facettes } = outils;
    const matiere = outils.matiere('circulation', lineaire([255, 255, 255]), 0.8);
    const ombre = outils.matiere('circulation-ombre-sol', lineaire([20, 18, 16]), 1);
    ombre.alpha = 0.32;
    /** Un maillage caché, dont seules les instances se voient : `lots` = [[Color3, [pièces]], …]. */
    const modele = (lots) => {
        for (const [couleur, pieces] of lots) for (const p of pieces) colorer(p, couleur);
        return cacher(outils.fusion(lots.flatMap(([, pieces]) => pieces), matiere, null));
    };
    const cacher = (m) => {
        m.isVisible = false;
        return m;
    };
    /** Toile ou panneau mince vu des deux côtés : quadrilatère [a, b, c, d]. */
    const toile = (nom, [a, b, c, d]) => facettes(nom, [[a, b, c], [a, c, d], [a, c, b], [a, d, c]]);
    /** Coque pontée : `couples` = [[z, demi-largeur au plat-bord, altitude du plat-bord, demi-largeur sous l'eau], …], de la poupe à la proue. `endroit` : voir facettes(). */
    const coque = (couples, endroit = false) => {
        const fond = -0.5; // sous l'eau
        const c = couples.map(([z, l, y, b]) => [[-b, fond, z], [-l, y, z], [l, y, z], [b, fond, z]]);
        const faces = [];
        const quad = (p, q, r, t) => faces.push([p, q, r], [p, r, t]);
        for (let i = 1; i < c.length; i++) for (let k = 0; k < 3; k++) quad(c[i - 1][k], c[i][k], c[i][k + 1], c[i - 1][k + 1]);
        quad(...c[0]);
        quad(...c.at(-1).slice().reverse());
        return facettes('coque', faces, endroit);
    };
    /** Homme de conduite et voyageurs, figés dans le repère du véhicule. */
    const homme = (nom, ...gens) => {
        const { loin } = creerFigurants(scene, gens, { nom, seulementLoin: true, ...figurants });
        return loin.map(cacher);
    };
    /** Forme calculée en deux versions, de près et de loin : `dessiner(fin)`. Une seule fois par nom. `part` : de la distance où commence le loin. */
    const doubles = new Map();
    const double = (nom, dessiner, part = 1) => {
        if (!doubles.has(nom)) {
            const [pres, loin] = [true, false].map((fin) => outils.tracer(`${nom}-${fin ? 'detail' : 'loin'}`, dessiner(fin), attelages));
            pres.addLODLevel(PORTEE_ANIMATION, loin); // jusqu'à regler()
            doubles.set(nom, { pres: cacher(pres), loin, part });
        }
        return doubles.get(nom).pres;
    };
    const attelages = outils.matiere('attelages', lineaire([255, 255, 255]), 0.62);
    const t = rvb(teinte);
    /** Cheval et ses jambes ; en `attelage` de plusieurs, il passe deux fois plus tôt à sa version simple (trois chevaux fins : 20 000 triangles, #757). */
    const cheval = (attelage) => {
        const [nom, part] = attelage ? ['cheval-de-front', 0.5] : ['cheval', 1];
        return {
            corps: double(nom, (fin) => formesCheval({ robe: t.cheval, crin: t.crin, cuir: t.cuir, fer: t.fer }, fin), part),
            jambes: JAMBES.map(({ devant }) => ['haut', 'bas'].map((bout) => double(`${nom}-${devant ? 'avant' : 'arriere'}-${bout}`,
                (fin) => formesJambe({ robe: t.cheval, crin: t.crin }, devant, fin)[bout], part))),
        };
    };
    const roueCommune = () => double('roue', (fin) => formesRoue({ bois: t.roue, fer: t.fer }, fin));
    const desDeuxCotes = (roues) => roues.flatMap(({ x, z, r }) => [{ x: -x, z, r }, { x, z, r }]);

    const dessins = {
        /** Voiture de place à un cheval : calèche à capote relevée, cocher devant. */
        fiacre: () => ({
            corps: double('fiacre', (fin) => formesCaleche({ caisse: t.fiacre, capote: t.fiacreCapote, bois: t.roue, fer: t.fer, cuir: t.banquette }, fin)),
            homme: homme('cocher', { apparence: FORMES_CIRCUIT.fiacre.homme, pose: 'conduite', x: 0, y: 1.35, z: 0.32, angle: 0 }),
            roues: desDeuxCotes(ROUES_CALECHE),
            chevaux: [{ x: 0, z: 2.55 }],
            ombre: [1.7, 5.4, 1.1],
        }),
        /** Charrette à deux hautes roues, chargée de barriques, au pas ; le charretier assis sur le devant. */
        charrette: () => ({
            corps: double('charrette', (fin) => formesCharrette({ bois: t.charrette, barrique: t.barrique, fer: t.fer }, fin)),
            homme: homme('charretier', { apparence: FORMES_CIRCUIT.charrette.homme, pose: 'conduite', x: 0, y: 1.05, z: 0.5, angle: 0 }),
            roues: desDeuxCotes(ROUES_CHARRETTE),
            chevaux: [{ x: 0, z: 2.35 }],
            ombre: [1.8, 5.6, 0.8],
        }),
        /** Omnibus à impériale (#757), à trois chevaux de front : le cocher et, sur le banc du toit, deux voyageurs. */
        omnibus: () => ({
            corps: double('omnibus', (fin) => formesOmnibus({ caisse: t.omnibus, clair: t.omnibusClair, bois: t.banquette, toit: t.omnibusToit, fer: t.fer }, fin)),
            homme: homme('omnibus-gens',
                { apparence: FORMES_CIRCUIT.omnibus.homme, pose: 'conduite', x: 0, ...SIEGES_OMNIBUS.cocher, angle: 0 },
                ...FORMES_CIRCUIT.omnibus.voyageurs.map((apparence, i) => {
                    const s = i % 2 ? 1 : -1;
                    return { apparence, pose: 'assis', x: s * SIEGES_OMNIBUS.haut.x, y: SIEGES_OMNIBUS.haut.y, z: -0.3 - 0.8 * i, angle: (s * Math.PI) / 2 };
                })),
            roues: desDeuxCotes(ROUES_OMNIBUS),
            chevaux: CHEVAUX_OMNIBUS,
            ombre: [2.3, 7.4, 0.8],
        }),
        /** Gabare de rivière, 18 m : coque large et basse, un mât, sa voile carrée gonflée, des barriques, un homme à la barre. */
        gabare() {
            const voile = [[9.6, 0], [8, 0.55], [6.2, 0.75], [4.4, 0.6], [3, 0.2]];
            return {
                corps: modele([
                    [teinte.coqueGabare, [
                        coque([[-9.2, 1.3, 1.5, 0.7], [-7, 2.1, 1.25, 1.6], [-3, 2.5, 1.12, 2.1], [3, 2.5, 1.12, 2.1], [6.8, 1.7, 1.35, 1.1], [9.3, 0.12, 1.9, 0.06]]),
                        boite('gouvernail', [0.12, 1.3, 1], [0, 0.5, -9.4]),
                    ]],
                    [teinte.pont, [boite('pont', [3.3, 0.1, 9.6], [0, 1.18, -0.4]), boite('rouf', [2.4, 1, 2.2], [0, 1.7, -5])]],
                    [teinte.mat, [boite('mat', [0.24, 10.4, 0.24], [0, 6.2, 1.8]), boite('vergue', [7.8, 0.18, 0.18], [0, 9.7, 1.95]), boite('barre', [0.09, 0.09, 2.4], [0, 2.05, -8.3], -0.1)]],
                    [teinte.voile, voile.slice(1).map(([y, b], i) => toile('voile',
                        [[-3.7, voile[i][0], 2 + voile[i][1]], [3.7, voile[i][0], 2 + voile[i][1]], [3.6, y, 2 + b], [-3.6, y, 2 + b]]))],
                    [teinte.barrique, [-3, -2, -1, 0].flatMap((z) => [-0.75, 0.75].map((x) => fuseau('barrique', x, [[1.45, z - 0.42, 0.24, 0.24], [1.45, z, 0.32, 0.32], [1.45, z + 0.42, 0.24, 0.24]])))],
                ]),
                homme: homme('gabarier', { apparence: FORMES_CIRCUIT.gabare.homme, pose: 'debout', x: 0.35, y: 1.27, z: -7.1, angle: 0 }),
            };
        },
        /** Petit voilier de charge à deux mâts, 20 m : voiles auriques et focs, un homme à la barre. */
        voilier() {
            const aurique = (z, pied, haut) => toile('voile', [[0, 2.4, z], [0, haut, z], [0.5, haut + 1.6, z - pied * 0.62], [0.9, 2.5, z - pied]]);
            return {
                corps: modele([
                    [teinte.coqueVoilier, [
                        coque([[-9.4, 1.4, 2.1, 0.6], [-7, 2, 1.8, 1.5], [-1, 2.35, 1.58, 2], [5, 1.8, 1.8, 1.2], [8.6, 0.7, 2.2, 0.3], [10, 0.1, 2.5, 0.05]]),
                        boite('gouvernail', [0.12, 1.5, 0.8], [0, 0.6, -9.4]),
                    ]],
                    [teinte.pont, [boite('pont', [3, 0.1, 9], [0, 1.74, -1.4]), boite('rouf', [1.8, 0.7, 2.6], [0, 1.95, -4.6]), boite('panneau', [1.5, 0.3, 2], [0, 1.8, 1.2])]],
                    [teinte.mat, [
                        boite('mat', [0.24, 13, 0.24], [0, 7.6, 3.6]), boite('mat', [0.26, 14, 0.26], [0, 8.1, -2.4]),
                        boite('beaupre', [0.18, 0.18, 4], [0, 2.1, 10.6], -0.2),
                    ]],
                    [teinte.voile, [aurique(3.4, 4.9, 9.4), aurique(-2.6, 6.4, 10.4),
                        ...[[12, 11.6], [9.4, 9.4]].map(([z, h]) => facettes('foc', [[[0, 2.6, z], [0, h, 3.9], [0.5, 2.8, z - 4.6]], [[0, 2.6, z], [0.5, 2.8, z - 4.6], [0, h, 3.9]]]))]],
                ]),
                homme: homme('barreur', { apparence: FORMES_CIRCUIT.voilier.homme, pose: 'debout', x: 0.4, y: 1.86, z: -7.4, angle: 0 }),
            };
        },
        /** Petit vapeur à voyageurs de rivière, 22 m : coque effilée, cabine vitrée à l'arrière, tente sur le pont avant, cheminée au milieu. */
        vapeur() {
            const { cheminee, homme: matelot, voyageurs } = FORMES_CIRCUIT.vapeur;
            return {
                corps: modele([
                    [teinte.coqueVapeur, [
                        coque([[-10.8, 0.9, 1.3, 0.4], [-8.6, 1.75, 1, 1.2], [-2, 2, 1, 1.7], [4, 1.9, 1, 1.5], [7.4, 1.5, 1, 0.9], [11.2, 0.08, 1.7, 0.04]], true),
                        fuseau('cheminee-coiffe', 0, [[cheminee.y - 0.5, cheminee.z, 0.3, 0.3], [cheminee.y, cheminee.z, 0.34, 0.34]], 8, true),
                    ]],
                    [teinte.vapeurBande, [
                        ...[-1, 1].map((s) => boite('liston', [0.08, 0.16, 13], [s * 1.98, 0.9, -1.5])),
                        fuseau('cheminee', 0, [[1.1, cheminee.z, 0.28, 0.28], [cheminee.y - 0.5, cheminee.z, 0.26, 0.26]], 8, true),
                    ]],
                    [teinte.pont, [boite('pont', [3.4, 0.08, 12.6], [0, 1.04, -2.2]), boite('pont', [2.9, 0.08, 3.2], [0, 1.04, 5.7]), ...[-1, 1].map((s) => boite('banc', [0.4, 0.42, 4], [s * 1.1, 1.29, 5]))]],
                    [teinte.vapeurCabine, [boite('cabine', [3, 0.85, 7.4], [0, 1.5, -4.2]), boite('haut-cabine', [3, 0.28, 7.4], [0, 2.95, -4.2]),
                        ...Array.from({ length: 6 }, (_, k) => boite('montant', [3.02, 0.95, 0.16], [0, 2.38, -7.82 + 1.448 * k]))]],
                    [teinte.vapeurVitre, [boite('vitres', [2.9, 0.95, 7.2], [0, 2.38, -4.2])]],
                    [teinte.vapeurToit, [boite('toit', [3.4, 0.1, 8], [0, 3.14, -4.2]), boite('tente', [3, 0.06, 5], [0, 3.1, 4.9])]],
                    [teinte.mat, [...[-1, 1].flatMap((s) => [2.6, 7.2].map((z) => boite('poteau', [0.07, 2.05, 0.07], [s * 1.38, 2.08, z]))), boite('mat', [0.1, 2.4, 0.1], [0, 2.5, 9])]],
                ]),
                homme: homme('vapeur-gens', { apparence: matelot, pose: 'debout', x: 0, y: 1.08, z: 2.6, angle: 0 },
                    ...voyageurs.map((apparence, i) => ({ apparence, pose: 'assis', x: i ? 1.05 : -1.05, y: 1.5, z: 4.2 + 1.3 * i, angle: i ? -Math.PI / 2 : Math.PI / 2 }))),
            };
        },
        /** Bateau plat de rivière, 12 m, sans mât ni voile (il passe sous les ponts) : sacs et barriques, un homme à la longue rame de l'arrière. */
        'bateau-plat'() {
            const sac = (x, y, z, a = 0) => boite('sac', [0.62, 0.3, 0.95], [x, y, z], a);
            return {
                corps: modele([
                    [teinte.coquePlate, [
                        coque([[-6, 0.95, 0.85, 0.8], [-4.4, 1.3, 0.62, 1.15], [3.8, 1.3, 0.62, 1.15], [5.9, 0.75, 1, 0.6]]),
                        ...[-1, 1].map((s) => boite('plat-bord', [0.14, 0.14, 8.4], [s * 1.26, 0.66, -0.3])),
                    ]],
                    [teinte.pont, [boite('plancher', [2.2, 0.06, 8.6], [0, 0.63, -0.4])]],
                    [teinte.mat, [boite('rame', [0.09, 0.09, 4.6], [0.12, 1.28, -5.5], -0.36), boite('pelle', [0.05, 0.3, 1], [0.12, 0.33, -8], -0.36)]],
                    [teinte.sac, [-1.9, -0.8, 0.3].flatMap((z) => [sac(-0.62, 0.8, z), sac(0.05, 0.8, z + 0.05), sac(0.7, 0.8, z), sac(-0.28, 1.09, z + 0.1), sac(0.38, 1.09, z)])],
                    [teinte.barrique, [1.7, 2.75].flatMap((z) => [-0.55, 0.55].map((x) => fuseau('barrique', x, [[0.96, z - 0.42, 0.24, 0.24], [0.96, z, 0.31, 0.31], [0.96, z + 0.42, 0.24, 0.24]])))],
                ]),
                homme: homme('batelier', { apparence: FORMES_CIRCUIT['bateau-plat'].homme, pose: 'ouvrage', x: 0.12, y: 0.66, z: -4.2, angle: Math.PI }),
            };
        },
    };
    const formes = Object.fromEntries([...new Set(noms)].map((nom) => {
        const f = dessins[nom]();
        if (f.ombre) {
            const [l, p, z] = f.ombre;
            f.ombreSol = cacher(outils.fusion([boite('ombre-sol', [l, 0.02, p], [0, 0.05, z])], ombre, null));
        }
        return [nom, f];
    }));

    for (const f of Object.values(formes)) if (f.chevaux) f.cheval = cheval(f.chevaux.length > 1);

    return {
        creer(forme, nom) {
            const f = formes[forme];
            const noeud = outils.noeud(nom);
            const poser = (source, suffixe, parent = noeud) => {
                const i = source.createInstance(`${nom}-${suffixe}`);
                i.parent = parent;
                i.isPickable = false;
                return i;
            };
            poser(f.corps, 'corps');
            for (const m of f.homme) poser(m, 'homme');
            if (f.ombreSol) poser(f.ombreSol, 'ombre-sol');
            // Chevaux de front : chacun un peu décalé dans sa foulée, sinon ils marcheraient comme un seul
            const attele = (f.chevaux ?? []).map(({ x, z }, i) => {
                const corps = poser(f.cheval.corps, 'cheval');
                corps.position.set(x, 0, z);
                return { x, z, decalage: 0.31 * i, corps, jambes: f.cheval.jambes.map((parts) => parts.map((p) => poser(p, 'jambe'))) };
            });
            const marcher = (metres, foulee) => {
                for (const { x, z, decalage, corps, jambes } of attele) {
                    const pose = poseCheval(metres + decalage * foulee, foulee, ALLURE[forme]);
                    corps.position.y = pose.corps;
                    poserJambes(pose, jambes, x, z);
                }
            };
            marcher(0, 0);
            const roues = (f.roues ?? []).map(({ x, z, r }) => {
                const m = poser(roueCommune(), 'roue');
                m.position.set(x, r, z);
                m.scaling.set(1, r, r);
                return { m, r };
            });
            return {
                noeud,
                /** Jambes et roues après `metres` parcourus, `foulee` m par cycle des jambes. */
                animer(metres, foulee) {
                    marcher(metres, foulee);
                    for (const { m, r } of roues) m.rotation.x = (metres / r) % (2 * Math.PI);
                },
            };
        },
        /** Version simple au-delà de `distance` m de la caméra. */
        regler(distance) {
            for (const { pres, loin, part } of doubles.values()) {
                pres.removeLODLevel(loin);
                pres.addLODLevel(distance * part, loin);
            }
        },
    };
}
