/*
 * Groupes à leur poste en 3D (#666) : gens immobiles d'un marché ou d'un chantier, leurs étals, leurs paniers et leurs sacs.
 * Places, bornes et nombres par cran de qualité : src/logique/vie.js, testé ; ici, seulement l'affichage.
 *
 * Coût réduit : tout un groupe est figé (ni squelette ni animation) en quelques maillages, allégés de loin (figurants.js) ;
 * ses objets n'en font qu'un, couleurs dans les sommets, et ses ombres peintes un autre.
 *
 * Dessins plausibles, pas des relevés : aucun texte du jeu ne doit les présenter comme des faits.
 */
import { creerFigurants, colorer } from './figurants.js';
import { verres } from './lueurs.js';
import { creerOutils } from './vehicule.js';

/** Teintes par défaut (RVB 0-255) ; `couleurs` du plan de la scène les remplace. */
const TEINTES = {
    etal: [140, 108, 74], etalToile: [206, 196, 172], panier: [160, 124, 74], sac: [190, 172, 136],
    poisson: [150, 164, 174], legume: [104, 134, 62], fruit: [186, 92, 44],
};
/** Hauteur (m) des ombres peintes au-dessus du sol : pas de scintillement avec le pavé. */
const DECALAGE_OMBRE = 0.04;

/**
 * Prépare les groupes `postes` (lireVie()). Rend une liste, dans le même ordre, de { montrer(niveau) } : 'detail', 'loin'
 * ou 'aucun'.
 */
export function creerPostes(scene, postes, { modeles, sol, couleurs = {}, lineaire, babylon }) {
    if (!postes.length) return [];
    const outils = creerOutils(scene, babylon);
    const { boite, fuseau, facettes } = outils;
    const teinte = Object.fromEntries(Object.entries(TEINTES).map(([cle, rgb]) => [cle, lineaire(couleurs[cle] ?? rgb)]));
    const matiere = outils.matiere('postes', lineaire([255, 255, 255]), 0.85);
    const ombre = outils.matiere('postes-ombre-sol', lineaire([20, 18, 16]), 1);
    ombre.alpha = 0.3;

    /** Panier rond évasé et son contenu en dôme ; `y` : dessous. */
    const panier = (x, y, z, contenu) => [
        [teinte.panier, [fuseau('panier', x, [[y, z, 0.19, 0.19], [y + 0.24, z, 0.26, 0.26]], 8, true)]],
        [teinte[contenu], [fuseau('contenu', x, [[y + 0.24, z, 0.24, 0.24], [y + 0.33, z, 0.13, 0.13]], 8, true)]],
    ];
    const rangsDeVerres = () => verres(boite, lineaire, [-0.28, -0.06].flatMap((z, rang) => Array.from({ length: 9 }, (_, k) => ({ x: -0.88 + 0.22 * k, z, i: k + 2 * rang }))))
        .map(([couleur, v]) => {
            v.position.y += 0.86;
            return [couleur, [v]];
        });
    /** Objets autour de l'origine, en lots [couleur, pièces]. */
    const dessins = {
        /** Table sur tréteaux, nappe de toile et quatre paniers, ou deux rangs de petits verres (#865 ; devant, la place d’une rangée de `vie.lumignons.poses`). */
        etal: (contenu) => [
            [teinte.etal, [
                boite('plateau', [2, 0.06, 0.8], [0, 0.82, 0]),
                ...[-0.75, 0.75].flatMap((x) => [boite('pied', [0.07, 0.86, 0.07], [x, 0.4, 0.16], 0.32), boite('pied', [0.07, 0.86, 0.07], [x, 0.4, -0.16], -0.32)]),
            ]],
            [teinte.etalToile, [boite('nappe', [2.04, 0.26, 0.84], [0, 0.73, 0])]],
            ...(contenu === 'lumignon' ? rangsDeVerres() : [-0.72, -0.24, 0.24, 0.72].flatMap((x) => panier(x, 0.86, 0, contenu))),
        ],
        /** Trois paniers posés par terre. */
        paniers: (contenu) => [...panier(-0.32, 0, 0.1, contenu), ...panier(0.3, 0, 0.16, contenu), ...panier(0.02, 0, -0.34, contenu)],
        /** Petit tas de sacs. */
        sacs: () => [[teinte.sac, [
            boite('sac', [0.6, 0.3, 0.9], [-0.33, 0.15, 0]), boite('sac', [0.6, 0.3, 0.9], [0.33, 0.15, 0.05]), boite('sac', [0.62, 0.28, 0.88], [0.02, 0.44, 0.02]),
        ]]],
    };
    const poserObjet = (o) => {
        const pieces = dessins[o.forme](o.contenu).flatMap(([couleur, liste]) => liste.map((p) => {
            colorer(p, couleur);
            return p;
        }));
        const m = outils.fusion(pieces, matiere, null);
        m.position.set(o.x, sol(o.x, o.z), o.z);
        m.rotation.y = o.angle;
        return m;
    };
    /** Ombre peinte : un disque à dix côtés qui suit la pente. */
    const disque = ({ x, z }, rayon) => {
        const bord = (k) => {
            const a = (2 * Math.PI * k) / 10;
            const [u, v] = [x + rayon * Math.cos(a), z + rayon * Math.sin(a)];
            return [u, sol(u, v) + DECALAGE_OMBRE, v];
        };
        const centre = [x, sol(x, z) + DECALAGE_OMBRE, z];
        return Array.from({ length: 10 }, (_, k) => [centre, bord(k + 1), bord(k)]);
    };

    return postes.map((p) => {
        const { detail, loin } = creerFigurants(scene, p.gens.map((g) => ({ ...g, y: sol(g.x, g.z) })), { nom: `poste-${p.id}`, modeles, lineaire, babylon });
        const fixes = p.objets.length ? [outils.fusion(p.objets.map(poserObjet), matiere, null)] : [];
        const ombres = facettes(`poste-${p.id}-ombre-sol`, [...p.gens.map((g) => disque(g, 0.34)), ...p.objets.map((o) => disque(o, o.rayon))].flat(), true);
        ombres.material = ombre;
        ombres.isPickable = false;
        fixes.push(ombres);
        for (const m of [...detail, ...loin, ...fixes]) m.freezeWorldMatrix(); // rien ne bouge
        let montre = null;
        const montrer = (niveau) => {
            if (niveau === montre) return;
            montre = niveau;
            for (const m of detail) m.setEnabled(niveau === 'detail');
            for (const m of loin) m.setEnabled(niveau === 'loin');
            for (const m of fixes) m.setEnabled(niveau !== 'aucun');
        };
        montrer('aucun');
        return { montrer, get montre() { return montre; } };
    });
}
