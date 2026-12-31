/*
 * Images du portail (logo, fiche, scène), dessinées par le jeu lui-même : à relancer si son dessin change.
 *   node outils/images.mjs      (dans interactifs/rayon-de-soleil ; voir interactifs/mini-jeux/outils/dessiner.mjs)
 */
import { fileURLToPath } from 'node:url';
import { dessinerImages } from '../../mini-jeux/outils/dessiner.mjs';

await dessinerImages(fileURLToPath(new URL('../public', import.meta.url)), async () => {
    const { agrandir } = window;
    const [{ creerDessin }, { creerImages }, { normaliser }, { creerPartie, mesurerTerrain }, { creerEclats }, { creerVoyageur }] = await Promise.all([
        'rayon-de-soleil/dessin', 'rayon-de-soleil/images', 'rayon-de-soleil/reglages', 'rayon-de-soleil/regles', 'commun/dessin', 'commun/voyageur',
    ].map((m) => import(`/src/${m}.js`)));
    const reglages = normaliser();
    /** La chapelle, avec les vitres que choisit `allumee(vitre)`. */
    const scene = (largeur, hauteur, allumee, preparer = () => {}) => {
        const c = Object.assign(document.createElement('canvas'), { width: largeur, height: hauteur });
        const terrain = mesurerTerrain(largeur, hauteur);
        const partie = creerPartie({ reglages, terrain, hasard: () => 0.5 });
        for (const v of partie.vitres) if (allumee(v)) { v.allumee = true; partie.allumees += 1; }
        const dessin = creerDessin({ ctx: c.getContext('2d'), reglages, image: null, voyageur: creerVoyageur(), eclats: creerEclats(true), reduit: true });
        dessin.changerTerrain(terrain);
        preparer(partie, terrain);
        dessin.dessiner(partie);
        return c;
    };
    const rayon = (partie, { largeur, miroir }) => {
        const [x, y] = [largeur / 2 + 24, miroir - 34];
        Object.assign(partie.miroir, { x: largeur / 2 - 4, enMarche: 1, marche: 0.02 });
        partie.rayons.push({ x, y, vx: 1, vy: -1, trace: Array.from({ length: 9 }, (_, i) => [x - i * 2.4, y + i * 3]) });
    };
    const jeu = scene(240, 180, (v) => v.rang >= 3 && v.fenetre !== 0, rayon);
    const pleine = scene(320, 180, () => true, (partie) => { partie.final = { gagne: true, temps: 3, depart: 1 }; });
    const { figures: [roi, , soleil, , oiseau] } = creerImages();
    return {
        'logo.webp': agrandir(jeu, 5, [40, 14, 160, 160]),
        'fiche/affiche.webp': agrandir(pleine, 4),
        'fiche/miroir.webp': agrandir(jeu, 5),
        'scene/sol.webp': agrandir(pleine, 3, [60, 94, 200, 86]),
        'scene/roi.webp': agrandir(roi, 20),
        'scene/soleil.webp': agrandir(soleil, 20),
        'scene/oiseau.webp': agrandir(oiseau, 20),
    };
});
