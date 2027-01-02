/*
 * Images du portail (logo, fiche, scène), dessinées par le jeu lui-même : à relancer si son dessin change.
 *   node outils/images.mjs      (dans interactifs/cartons-perces ; voir interactifs/mini-jeux/outils/dessiner.mjs)
 */
import { fileURLToPath } from 'node:url';
import { dessinerImages } from '../../mini-jeux/outils/dessiner.mjs';

await dessinerImages(fileURLToPath(new URL('../public', import.meta.url)), async () => {
    const { agrandir } = window;
    const [{ creerDessin }, { creerImages }, { mesurerAtelier }, { normaliser }, { creerPartie }, { creerEclats }] = await Promise.all([
        'cartons-perces/dessin', 'cartons-perces/images', 'cartons-perces/plan', 'cartons-perces/reglages', 'cartons-perces/regles', 'commun/dessin',
    ].map((m) => import(`/src/${m}.js`)));
    const reglages = normaliser();
    /** Le métier après `lignes` lignes justes ; `preparer(partie)` ajoute ce qu'il faut. */
    const scene = (largeur, hauteur, lignes, preparer = () => {}) => {
        const c = Object.assign(document.createElement('canvas'), { width: largeur, height: hauteur });
        const partie = creerPartie({ reglages });
        for (let n = 0; n < lignes; n++) {
            partie.modele[n].forEach((un, i) => { if (un) partie.percer(i); });
            partie.lancer();
            partie.avancer(0.6);
        }
        preparer(partie);
        const plan = mesurerAtelier({ largeur, hauteur, haut: 6, doigt: 22 }, partie.total);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        const dessin = creerDessin({ ctx, partie, reglages, eclats: creerEclats(true), reduit: true });
        dessin.changerPlan(plan);
        dessin.dessiner();
        return { toile: c, plan };
    };
    const jeu = scene(320, 180, 7, (partie) => { partie.percer(0); partie.percer(2); partie.battue = 2; });
    const fin = scene(320, 180, 12, (partie) => { partie.temps = 1.8; });
    const { etoffe } = jeu.plan;
    // Le lion seul, sans fond : les fils de soie de l'étoffe finie
    const lion = Object.assign(document.createElement('canvas'), { width: 12, height: 14 });
    const g = lion.getContext('2d');
    g.fillStyle = '#2a1710';
    g.fillRect(1, 0, 10, 14);
    g.fillRect(0, 1, 12, 12);
    reglages.motif.forEach((ligne, y) => [...ligne, ...[...ligne].reverse()].forEach((un, x) => {
        g.fillStyle = un === '1' ? reglages.soie : reglages.fond;
        g.fillRect(x + 1, y + 1, 1, 1);
    }));
    const { carton } = jeu.plan;
    // Le carton seul, détouré : coins coupés et trous de couture à jour
    const seul = Object.assign(document.createElement('canvas'), { width: carton.l + 2, height: carton.h + 2 });
    const c = seul.getContext('2d');
    c.drawImage(jeu.toile, carton.x, carton.y, carton.l, carton.h, 1, 1, carton.l, carton.h);
    for (const x of [0, carton.l - 1]) for (const y of [0, carton.h - 1]) c.clearRect(x, y, 3, 3);
    for (const x of [3, carton.l - 3]) for (const y of [5, carton.h - 6]) c.clearRect(x, y, 2, 3);
    // Affiche : le lion un peu à droite du milieu, la fiche du portail pose son texte à gauche
    const affiche = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    const a = affiche.getContext('2d');
    a.drawImage(scene(320, 180, 0).toile, 0, 0, 6, 180, 0, 0, 320, 180);
    a.drawImage(fin.toile, 9, 14, 136, 158, 114, 11, 136, 158);
    return {
        'logo.webp': agrandir(fin.toile, 5, [0, 12, 160, 160]),
        'fiche/affiche.webp': agrandir(affiche, 4),
        'fiche/metier.webp': agrandir(jeu.toile, 5),
        'scene/sol.webp': agrandir(jeu.toile, 3, [etoffe.x, etoffe.y, etoffe.l, 7 * etoffe.s]),
        'scene/lion.webp': agrandir(lion, 20),
        'scene/navette.webp': agrandir(creerImages().navette, 16),
        'scene/carton.webp': agrandir(seul, 3),
    };
});
