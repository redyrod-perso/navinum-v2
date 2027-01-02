/*
 * Images du portail (logo, fiche, scène), dessinées par le jeu lui-même : à relancer si son dessin change.
 *   node outils/images.mjs      (dans interactifs/rouages ; voir interactifs/mini-jeux/outils/dessiner.mjs)
 */
import { fileURLToPath } from 'node:url';
import { dessinerImages } from '../../mini-jeux/outils/dessiner.mjs';

await dessinerImages(fileURLToPath(new URL('../public', import.meta.url)), async () => {
    const { agrandir } = window;
    const [{ creerDessin, forger }, { creerImages }, { mesurerAtelier }, { normaliser }, { creerPartie }, { creerEclats }] = await Promise.all([
        'rouages/dessin', 'rouages/images', 'rouages/atelier', 'rouages/reglages', 'rouages/regles', 'commun/dessin',
    ].map((m) => import(`/src/${m}.js`)));
    const toile = (largeur, hauteur) => Object.assign(document.createElement('canvas'), { width: largeur, height: hauteur });
    /** Le troisième mécanisme, avec ces roues posées (un rang de roue par axe, ou null). */
    const scene = (largeur, hauteur, poses, preparer = () => {}) => {
        const reglages = normaliser();
        const c = toile(largeur, hauteur);
        const partie = creerPartie({ reglages: { ...reglages, mecanismes: [reglages.mecanismes[2]] } });
        poses.forEach((roue, axe) => { if (roue !== null) { partie.prendre(roue); partie.poser(axe); } });
        preparer(partie);
        const plan = mesurerAtelier({ largeur, hauteur, haut: 4, doigt: 22 }, partie.mecanisme);
        const dessin = creerDessin({ ctx: c.getContext('2d'), partie, reglages, eclats: creerEclats(true), reduit: false });
        dessin.changerPlan(plan);
        dessin.dessiner();
        return { toile: c, plan };
    };
    const jeu = scene(320, 180, [1, 2, null, null, null], (partie) => partie.prendre(0));
    const { coq } = creerImages();
    const { petite, moyenne, grande } = normaliser();
    const roues = [[5, 9, grande], [3, 9, petite], [4, 9, moyenne]].map(([rayon, s, couleur]) => forger(rayon, s, couleur, 0.3, false));
    const moteur = forger(4, 9, '#b8483a', 0, true);
    /** Des planches de bois. */
    const planches = (largeur, hauteur, [fond, trait, clair], haut) => {
        const c = toile(largeur, hauteur);
        const g = c.getContext('2d');
        for (const [couleur, decalage, h] of [[fond, 0, haut], [clair, 0, 1], [trait, haut - 1, 1]]) {
            g.fillStyle = couleur;
            for (let y = 0; y < hauteur; y += haut) g.fillRect(0, y + decalage, largeur, h);
        }
        return c;
    };
    /** Le coq, perché sur des roues ; `cx` : son milieu. */
    const perche = (largeur, hauteur, cx, sol, autour) => {
        const c = toile(largeur, hauteur);
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.drawImage(planches(largeur, hauteur, ['#2f2033', '#241828', '#35253a'], 20), 0, 0);
        for (const [image, x, y] of autour) g.drawImage(image, x - (image.width >> 1), y - (image.height >> 1));
        g.drawImage(coq.chante, cx - 33, sol - coq.chante.height * 3, coq.chante.width * 3, coq.chante.height * 3);
        return c;
    };
    const [bleue, jaune, orange] = roues;
    return {
        'logo.webp': agrandir(perche(128, 128, 66, 74, [[moteur, 64, 110], [jaune, 8, 84], [bleue, 142, 112]]), 5),
        // Affiche : le coq à droite du milieu, la fiche du portail pose son texte à gauche
        'fiche/affiche.webp': agrandir(perche(320, 180, 218, 104, [[moteur, 216, 140], [bleue, 292, 112], [jaune, 166, 101], [orange, 121, 145]]), 4),
        'fiche/plateau.webp': agrandir(jeu.toile, 4),
        'scene/sol.webp': agrandir(planches(32, 32, ['#95592f', '#5d3520', '#b06f3d'], 8), 6),
        'scene/coq.webp': agrandir(coq.debout, 10),
        'scene/grande-roue.webp': agrandir(bleue, 3),
        'scene/petite-roue.webp': agrandir(jaune, 4),
    };
});
