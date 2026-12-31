/*
 * Images du portail (logo, fiche, scène), dessinées par le jeu lui-même : à relancer si son dessin change.
 *   node outils/images.mjs      (dans interactifs/tour-du-sonneur ; voir interactifs/mini-jeux/outils/dessiner.mjs)
 */
import { fileURLToPath } from 'node:url';
import { dessinerImages } from '../../mini-jeux/outils/dessiner.mjs';

await dessinerImages(fileURLToPath(new URL('../public', import.meta.url)), async () => {
    const { agrandir } = window;
    const [{ creerDessin }, { creerImages }, { creerCamera }, { normaliser }, { creerPartie }, { creerEclats }, { creerVoyageur }] = await Promise.all([
        'tour-du-sonneur/dessin', 'tour-du-sonneur/images', 'tour-du-sonneur/camera', 'tour-du-sonneur/reglages', 'tour-du-sonneur/regles', 'commun/dessin', 'commun/voyageur',
    ].map((m) => import(`/src/${m}.js`)));
    const reglages = normaliser();
    /** La tour, au moment que prépare `preparer(partie, camera)`. */
    const scene = (largeur, hauteur, preparer) => {
        const c = Object.assign(document.createElement('canvas'), { width: largeur, height: hauteur });
        const partie = creerPartie({ reglages });
        const camera = creerCamera(true);
        preparer(partie, camera);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        const dessin = creerDessin({ ctx, partie, camera, reglages, voyageur: creerVoyageur(), eclats: creerEclats(true), reduit: true });
        dessin.changerTaille({ largeur, hauteur });
        dessin.dessiner();
        return c;
    };
    /** Le voyageur saute de la deuxième planche vers la troisième, un pigeon plus loin. */
    const saut = (partie, camera) => {
        Object.assign(partie.joueur, { u: 212, alt: 70, sol: null, vu: 60 });
        Object.assign(partie.tour.pigeons[0], { u: 176, alt: 84 });
        Object.assign(camera, { theta: 112, alt: 62 });
        partie.reste = partie.total * 0.72;
    };
    const jeu = scene(240, 180, saut);
    const sommet = scene(320, 180, (partie, camera) => {
        Object.assign(partie.joueur, { u: partie.tour.cloche - 8, alt: partie.tour.hauteur, sol: partie.tour.plateformes.at(-1) });
        Object.assign(camera, { theta: 104, alt: partie.tour.hauteur + 32 });
        partie.reste = partie.total * 0.5;
    });
    const { pigeon: [pigeon], cloche, sonneur } = creerImages();
    return {
        'logo.webp': agrandir(jeu, 5, [40, 14, 160, 160]),
        'fiche/affiche.webp': agrandir(sommet, 4),
        'fiche/montee.webp': agrandir(jeu, 5),
        'scene/sol.webp': agrandir(sommet, 3, [60, 94, 200, 86]),
        'scene/sonneur.webp': agrandir(sonneur, 20),
        'scene/pigeon.webp': agrandir(pigeon.miroir, 20),
        'scene/cloche.webp': agrandir(cloche, 20),
    };
});
