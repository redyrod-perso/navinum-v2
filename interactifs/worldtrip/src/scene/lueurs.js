/*
 * Lumignons et fumées des cheminées en 3D (#865). Places, allumage et nombres par cran : src/logique/lueurs.js, testé ; ici, seulement l'affichage.
 *
 * Coût réduit : une rangée de verres est une instance d'un petit modèle, éteint ou allumé, soit deux appels de dessin en tout, trois avec le halo.
 * Aucune lampe : un lumignon allumé est une matière qui ne dépend pas du soleil (`unlit`), ses couleurs dans les sommets.
 * Rien ne bouge : rien à arrêter en mouvements réduits.
 */
import { PORTEE_CHEMINEES, choixDesRangees, lireLueurs, lueursARevoir, lueursDuCran } from '../logique/lueurs.js';
import { lesPlusProches } from '../logique/vie.js';
import { colorer } from './figurants.js';
import { creerOutils } from './vehicule.js';

/** Teintes par défaut (RVB 0-255) ; `couleurs` du plan de la scène les remplace. */
const TEINTES = { lumignonTablette: [122, 100, 76], lumignonFlamme: [255, 244, 190], lumignonHalo: [255, 176, 72] };
/** Verres d'une rangée : blancs ou de couleur, leur teinte éteinte et allumée. */
const VERRES = [
    { x: -0.36, eteint: [222, 230, 232], allume: [255, 206, 120] },
    { x: -0.12, eteint: [176, 70, 60], allume: [255, 122, 62] },
    { x: 0.12, eteint: [222, 230, 232], allume: [255, 206, 120] },
    { x: 0.36, eteint: [86, 124, 160], allume: [150, 190, 255] },
];
/** Un verre (m), un peu plus grand que nature pour se voir de la rue. */
const VERRE = { cote: 0.1, haut: 0.13 };

/** Pièces [couleur, maillage] des verres, debout sur y = 0 ; les étals s'en servent aussi (postes.js). */
export function verres(boite, lineaire, places, { allumes = false } = {}) {
    return places.map(({ x, z = 0, i }) => {
        const v = VERRES[i % VERRES.length];
        return [lineaire(allumes ? v.allume : v.eteint), boite('verre', [VERRE.cote, VERRE.haut, VERRE.cote], [x, VERRE.haut / 2, z])];
    });
}

/**
 * Prépare les lueurs de la scène `plan`. Rend { regler(cran), image(), illuminer(photo), fumees, compte }, d'après la caméra de la scène ; `fumees` : les cheminées
 * à montrer, que la fumée de src/scene/vie.js suit. Null sans rien à montrer.
 */
export function creerLueurs(scene, { plan, sol, lineaire, babylon }) {
    const { rangees, cheminees } = lireLueurs(plan, sol);
    if (!rangees.length && !cheminees.length) return null;
    const outils = creerOutils(scene, babylon);
    const { boite } = outils;
    const teinte = Object.fromEntries(Object.entries(TEINTES).map(([cle, rgb]) => [cle, lineaire(plan.couleurs?.[cle] ?? rgb)]));
    const blanc = lineaire([255, 255, 255]);
    const modele = (nom, allumes) => {
        const m = outils.matiere(nom, blanc, 0.35);
        m.unlit = allumes;
        const pieces = [
            [teinte.lumignonTablette, boite('tablette', [1, 0.04, 0.16], [0, -0.02, 0])],
            ...verres(boite, lineaire, VERRES.map(({ x }, i) => ({ x, i })), { allumes }),
            // La flamme dépasse du verre : c'est elle qu'on voit de loin
            ...(allumes ? VERRES.map(({ x }) => [teinte.lumignonFlamme, boite('flamme', [0.045, 0.1, 0.045], [x, VERRE.haut + 0.04, 0])]) : []),
        ];
        for (const [couleur, p] of pieces) colorer(p, couleur);
        const f = outils.fusion(pieces.map(([, p]) => p), m, null);
        f.name = nom;
        f.isVisible = false; // seules ses instances se voient
        return f;
    };
    const eteinte = rangees.length ? modele('lumignons-eteints', false) : null;
    const allumee = rangees.length ? modele('lumignons-allumes', true) : null;
    const halo = rangees.length ? creerHalo(scene, outils, teinte.lumignonHalo) : null;
    const reserve = (source) => ({ source, noeuds: [] });
    const reserves = { eteinte: reserve(eteinte), allumee: reserve(allumee), halo: reserve(halo) };
    const poser = ({ source, noeuds }, places) => {
        if (!source) return;
        while (noeuds.length < places.length) {
            const n = source.createInstance(`${source.name}-${noeuds.length}`);
            n.isPickable = false;
            noeuds.push(n);
        }
        noeuds.forEach((n, i) => {
            const p = places[i];
            if (n.isEnabled(false) !== Boolean(p)) n.setEnabled(Boolean(p));
            if (!p) return;
            n.unfreezeWorldMatrix();
            n.position.set(p.x, p.y, p.z);
            n.rotation.y = p.angle;
            n.freezeWorldMatrix(); // rien ne bouge jusqu'au prochain choix
        });
    };

    let n = lueursDuCran(null);
    let partout = false; // pendant une photo, tous sont allumés
    let vue = null; // { x, z, dx, dz } du dernier choix
    const choix = choixDesRangees(rangees);
    let montrees = [];
    const fumees = []; // { x, y, z } des cheminées montrées
    const regard = () => {
        const { position: p } = scene.activeCamera;
        // Sans ce calcul, getTarget() rend ce que regardait l'image d'avant : faux pour une photo, prise en une seule image (#869)
        scene.activeCamera.getViewMatrix(true);
        const cible = scene.activeCamera.getTarget();
        const lg = Math.hypot(cible.x - p.x, cible.z - p.z) || 1;
        return { x: p.x, z: p.z, dx: (cible.x - p.x) / lg, dz: (cible.z - p.z) / lg };
    };
    const choisir = (v) => {
        vue = v;
        montrees = choix(vue, n.rangees);
        const allumees = montrees.filter((r) => partout || r.allumee);
        poser(reserves.eteinte, montrees.filter((r) => !(partout || r.allumee)));
        poser(reserves.allumee, allumees);
        poser(reserves.halo, allumees);
        fumees.splice(0, fumees.length, ...lesPlusProches(cheminees, vue, n.cheminees, PORTEE_CHEMINEES).map((i) => cheminees[i]));
    };
    const image = () => {
        const v = regard();
        if (lueursARevoir(vue, v)) choisir(v);
    };
    return {
        regler(cran) {
            n = lueursDuCran(cran);
            if (vue) choisir(vue);
        },
        image,
        /** Photo et séquence du photographe : tout s'allume autour de l'appareil, puis redevient comme avant. */
        illuminer(photo) {
            if (photo !== partout) {
                partout = photo;
                choisir(regard());
            } else image();
        },
        fumees,
        /** Pour les essais (`?debug`). */
        get compte() { return { rangees: montrees.length, allumees: montrees.filter((r) => partout || r.allumee).length, cheminees: fumees.length }; },
    };
}

/** Halo d'une rangée : un ovale tourné vers la rue, derrière les flammes, plus transparent vers son bord. */
function creerHalo(scene, { facettes, matiere }, couleur) {
    const COTES = 10;
    const bord = (k) => [0.85 * Math.cos((2 * Math.PI * k) / COTES), 0.16 + 0.5 * Math.sin((2 * Math.PI * k) / COTES), 0.1];
    const milieu = [0, 0.16, 0.1];
    const h = facettes('lumignons-halo', Array.from({ length: COTES }, (_, k) => [milieu, bord(k), bord(k + 1)]), true);
    const sommets = new Float32Array(h.getTotalVertices() * 4);
    for (let i = 0; i < sommets.length; i += 4) sommets.set([couleur.r, couleur.g, couleur.b, i % 12 === 0 ? 0.55 : 0], i);
    h.setVerticesData('color', sommets, false, 4);
    h.hasVertexAlpha = true;
    h.material = matiere('lumignons-halo', couleur.clone().set(1, 1, 1), 1);
    h.material.unlit = true;
    h.isPickable = false;
    h.isVisible = false;
    return h;
}
