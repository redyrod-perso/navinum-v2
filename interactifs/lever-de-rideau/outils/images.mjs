/*
 * Images du portail (logo, fiche, scène), dessinées par le jeu lui-même : à relancer si son dessin change.
 *   node outils/images.mjs      (dans interactifs/lever-de-rideau ; voir interactifs/mini-jeux/outils/dessiner.mjs)
 */
import { fileURLToPath } from 'node:url';
import { dessinerImages } from '../../mini-jeux/outils/dessiner.mjs';

await dessinerImages(fileURLToPath(new URL('../public', import.meta.url)), async () => {
    const { agrandir } = window;
    const [{ creerDessin, mesurerTerrain }, { creerImages }, { normaliser }, { creerPartie }, { creerEclats }, { creerVoyageur }] = await Promise.all([
        'lever-de-rideau/dessin', 'lever-de-rideau/images', 'lever-de-rideau/reglages', 'lever-de-rideau/regles', 'commun/dessin', 'commun/voyageur',
    ].map((m) => import(`/src/${m}.js`)));
    const reglages = normaliser();
    const scene = (largeur, hauteur, preparer) => {
        const c = Object.assign(document.createElement('canvas'), { width: largeur, height: hauteur });
        const terrain = mesurerTerrain(largeur, hauteur);
        const partie = creerPartie({ reglages, terrain, hasard: () => 0.5 });
        const dessin = creerDessin({ ctx: c.getContext('2d'), reglages, fournies: { decor: null, artistes: [], pieges: [] }, voyageur: creerVoyageur(), eclats: creerEclats(true), reduit: true });
        dessin.changerTerrain(terrain);
        preparer(partie, terrain);
        dessin.dessiner(partie, { debut: 0, fin: largeur });
        return c;
    };
    const tombe = (artiste, x, y, piege = null) => ({ artiste, piege, x, y, phase: 0 });
    const enJeu = (partie, { centre, sol, haut }) => {
        Object.assign(partie.joueur, { x: centre - 10, enMarche: 1, marche: 0.02 });
        Object.assign(partie.machiniste, { x: centre + 45, but: centre + 45 });
        partie.pris.splice(0, 4, 2, 1, 2, 0);
        partie.objets.push(tombe(0, centre - 10, sol - 34), tombe(1, centre + 38, haut + 62), tombe(null, centre + 62, sol - 22, 0));
    };
    const final = (partie) => {
        partie.pris.fill(partie.voulus);
        partie.final = { temps: 2.65, prets: 4, gagne: true, rideau: 0.86 };
    };
    const { objets } = creerImages();
    const jeu = scene(240, 180, enJeu);
    return {
        'logo.webp': agrandir(jeu, 5, [30, 20, 160, 160]),
        'fiche/affiche.webp': agrandir(scene(320, 180, final), 4),
        'fiche/panier.webp': agrandir(jeu, 5),
        'scene/sol.webp': agrandir(scene(320, 180, final), 3, [60, 60, 200, 86]),
        ...Object.fromEntries(['couronne', 'masque', 'eventail'].map((nom) => [`scene/${nom}.webp`, agrandir(objets[nom], 20)])),
    };
});
