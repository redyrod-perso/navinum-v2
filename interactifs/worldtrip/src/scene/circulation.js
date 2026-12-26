/*
 * Véhicules de la vie de la ville en 3D (#558) : fiacres, charrettes, gabares, voiliers et bateaux plats sur leurs circuits. Les boucles, les
 * positions et les nombres par cran de qualité sont dans src/logique/vie.js (FORMES_CIRCUIT), testés ; ici, seulement
 * l'affichage. L'avant est vers +z, comme le personnage.
 *
 * Coût réduit : une forme est dessinée une fois (tout le véhicule en un maillage, ses couleurs dans les sommets), et chaque
 * véhicule en est une instance ; de même les jambes du cheval, les roues, l'ombre et l'homme de conduite.
 *
 * Dessins plausibles, pas des relevés (#549) : aucun texte du jeu ne doit les présenter comme des faits.
 */
import { FORMES_CIRCUIT } from '../logique/vie.js';
import { creerFigurants, colorer } from './figurants.js';
import { HANCHE, JAMBES, creerOutils, piecesCheval, piecesJambe } from './vehicule.js';

/** Amplitude (rad) du mouvement des jambes, par forme : le trot du fiacre, le pas de la charrette. */
const BALANCEMENT = { fiacre: 0.48, charrette: 0.3 };
/** Au-delà de cette distance (m) de la caméra, jambes et roues ne bougent plus : on ne les distingue pas. */
export const PORTEE_ANIMATION = 70;

/** Teintes par défaut (RVB 0-255) ; `couleurs` du plan de la scène les remplace. */
const TEINTES = {
    fiacre: [38, 40, 48], fiacreCapote: [24, 24, 26], charrette: [128, 98, 66], roue: [92, 66, 42], fer: [44, 42, 42], cheval: [120, 82, 54],
    crin: [38, 30, 26], barrique: [122, 86, 54], coqueGabare: [74, 58, 43], pont: [150, 118, 82], voile: [214, 200, 172], coqueVoilier: [52, 50, 54], mat: [109, 85, 59],
    coquePlate: [66, 54, 44], sac: [190, 172, 136],
};

/**
 * Prépare les formes `noms` (clés de FORMES_CIRCUIT). `couleurs` : celles du plan ; `figurants` : { modeles, lineaire,
 * babylon } (figurants.js). Rend { creer(forme, nom) → { noeud, animer(metres) }, avec des instances }.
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
    /** Coque pontée : `couples` = [[z, demi-largeur au plat-bord, altitude du plat-bord, demi-largeur sous l'eau], …], de la poupe à la proue. */
    const coque = (couples) => {
        const fond = -0.5; // sous l'eau
        const c = couples.map(([z, l, y, b]) => [[-b, fond, z], [-l, y, z], [l, y, z], [b, fond, z]]);
        const faces = [];
        const quad = (p, q, r, t) => faces.push([p, q, r], [p, r, t]);
        for (let i = 1; i < c.length; i++) for (let k = 0; k < 3; k++) quad(c[i - 1][k], c[i][k], c[i][k + 1], c[i - 1][k + 1]);
        quad(...c[0]);
        quad(...c.at(-1).slice().reverse());
        return facettes('coque', faces);
    };
    /** Homme de conduite, figé dans le repère du véhicule. */
    const homme = (nom, qui) => {
        const { loin } = creerFigurants(scene, [qui], { nom, seulementLoin: true, ...figurants });
        return loin.map(cacher);
    };
    let roue = null;
    /** Roue de rayon 1, dans le plan yz : jante à douze pans et trois rayons doubles. */
    const roueCommune = () => {
        roue ??= modele([
            [teinte.fer, Array.from({ length: 12 }, (_, k) => (2 * Math.PI * k) / 12).map((a) => boite('jante', [0.09, 0.54, 0.09], [0, Math.cos(a) * 0.95, Math.sin(a) * 0.95], a + Math.PI / 2))],
            [teinte.roue, [0, 1, 2].map((k) => boite('rayon', [0.05, 1.86, 0.1], [0, 0, 0], (k * Math.PI) / 3)).concat(boite('moyeu', [0.22, 0.24, 0.24], [0, 0, 0]))],
        ]);
        return roue;
    };
    let jambe = null;
    const jambeCommune = () => {
        if (!jambe) {
            const p = piecesJambe(outils, 0);
            jambe = modele([[teinte.cheval, [p.jambe]], [teinte.crin, [p.sabot]]]);
        }
        return jambe;
    };

    const dessins = {
        /** Voiture de place fermée à un cheval : caisse, cocher devant, deux roues basses devant, deux hautes derrière. */
        fiacre() {
            const cheval = piecesCheval(outils, 0, 2.55);
            const cotes = [-1, 1];
            return {
                corps: modele([
                    [teinte.fiacre, [
                        boite('caisse', [1.3, 0.75, 1.5], [0, 0.98, -0.75]),
                        boite('dos', [1.3, 0.72, 0.1], [0, 1.7, -1.45]), boite('devant', [1.3, 0.3, 0.08], [0, 1.5, -0.04]),
                        ...cotes.flatMap((s) => [-1.42, -0.72, -0.04].map((z) => boite('montant', [0.07, 0.72, 0.09], [s * 0.62, 1.7, z]))),
                        boite('siege', [1.0, 0.5, 0.5], [0, 1.1, 0.35]), boite('tablier', [1.0, 0.55, 0.06], [0, 0.95, 0.98], 0.35),
                        boite('plancher', [0.95, 0.07, 0.75], [0, 0.72, 0.6]),
                    ]],
                    [teinte.fiacreCapote, [
                        boite('toit', [1.42, 0.09, 1.66], [0, 2.1, -0.75]),
                        ...cotes.flatMap((s) => [-1.07, -0.38].map((z) => boite('vitre', [0.02, 0.6, 0.6], [s * 0.6, 1.72, z]))), // glaces sombres
                    ]],
                    [teinte.fer, [
                        boite('essieu', [1.6, 0.08, 0.08], [0, 0.52, -0.95]), boite('essieu', [1.5, 0.08, 0.08], [0, 0.42, 0.55]),
                        ...cotes.flatMap((s) => [boite('ressort', [0.06, 0.1, 0.8], [s * 0.5, 0.62, -0.95]), boite('lanterne', [0.12, 0.22, 0.12], [s * 0.72, 1.55, 0.1])]),
                    ]],
                    [teinte.roue, cotes.map((s) => boite('brancard', [0.07, 0.07, 2.4], [s * 0.42, 0.93, 1.85], -0.04))],
                    [teinte.cheval, cheval.robe], [teinte.crin, cheval.crin],
                ]),
                homme: homme('cocher', { apparence: FORMES_CIRCUIT.fiacre.homme, pose: 'conduite', x: 0, y: 1.35, z: 0.32, angle: 0 }),
                roues: cotes.flatMap((s) => [{ x: s * 0.78, z: -0.95, r: 0.52 }, { x: s * 0.72, z: 0.55, r: 0.42 }]),
                cheval: 2.55,
                ombre: [1.7, 5.4, 1.1],
            };
        },
        /** Charrette à deux hautes roues, chargée de barriques, au pas ; le charretier assis sur le devant. */
        charrette() {
            const cheval = piecesCheval(outils, 0, 2.35);
            const cotes = [-1, 1];
            const barrique = (x, y, z) => fuseau('barrique', x, [[y, z - 0.45, 0.24, 0.24], [y, z - 0.2, 0.31, 0.31], [y, z + 0.2, 0.31, 0.31], [y, z + 0.45, 0.24, 0.24]]);
            return {
                corps: modele([
                    [teinte.charrette, [
                        boite('plateau', [1.3, 0.09, 2.9], [0, 0.98, -0.55]),
                        ...cotes.flatMap((s) => [boite('ridelle', [0.06, 0.08, 2.8], [s * 0.64, 1.42, -0.6]), boite('longeron', [0.09, 0.1, 5.1], [s * 0.42, 0.9, 0.6]),
                            ...[-1.9, -1.2, -0.5, 0.2].map((z) => boite('ranchet', [0.05, 0.45, 0.05], [s * 0.64, 1.22, z]))]),
                    ]],
                    [teinte.fer, [boite('essieu', [1.75, 0.1, 0.1], [0, 0.72, -0.55])]],
                    [teinte.barrique, [-1.5, -0.5].flatMap((z) => cotes.map((s) => barrique(s * 0.32, 1.34, z))).concat(barrique(0, 1.85, -1))],
                    [teinte.cheval, cheval.robe], [teinte.crin, cheval.crin],
                ]),
                homme: homme('charretier', { apparence: FORMES_CIRCUIT.charrette.homme, pose: 'conduite', x: 0, y: 1.05, z: 0.5, angle: 0 }),
                roues: cotes.map((s) => ({ x: s * 0.85, z: -0.55, r: 0.72 })),
                cheval: 2.35,
                ombre: [1.8, 5.6, 0.8],
            };
        },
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
            const jambes = f.cheval === undefined ? [] : JAMBES.map(({ cote, avant, phase }) => {
                const j = poser(jambeCommune(), 'jambe');
                j.position.set(cote, HANCHE, f.cheval + avant);
                return { j, phase };
            });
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
                    const a = foulee > 0 ? BALANCEMENT[forme] * Math.sin((2 * Math.PI * metres) / foulee) : 0;
                    for (const { j, phase } of jambes) j.rotation.x = a * phase;
                    for (const { m, r } of roues) m.rotation.x = (metres / r) % (2 * Math.PI);
                },
            };
        },
    };
}
