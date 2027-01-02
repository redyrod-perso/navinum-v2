/*
 * « Cartons percés » : percer les cartons d'un métier à tisser, ligne après ligne, pour qu'un dessin apparaisse dans l'étoffe.
 * Un mini-jeu décrit ses textes et rend une partie ; le cadre (`../commun/cadre.js`) s'occupe du reste.
 */
import { chargerImage, creerImage } from '../commun/dessin.js';
import { creerDessin } from './dessin.js';
import { lignesDuLion, paletteDuLion } from './lion.js';
import { mesurerAtelier, sousLeDoigt } from './plan.js';
import { normaliser } from './reglages.js';
import { REVELATION, creerPartie } from './regles.js';

const GAMME = [392, 440, 523, 587, 659];

/** Image fine de la réussite, { ouvert, clin } (clin : null si elle ne cligne pas) : celle des réglages, sinon le lion du jeu, sinon null. */
function imageDeFin(reglages, charge) {
    if (charge?.ouvert) return charge;
    if (reglages.dessinFin !== 'lion') return null;
    const { ouvert, clin } = lignesDuLion(reglages);
    const palette = paletteDuLion(reglages);
    return { ouvert: creerImage(ouvert, palette), clin: clin && creerImage(clin, palette) };
}

export const cartonsPerces = {
    id: 'cartons-perces',
    /** On touche des cases : voir `appuis` dans commun/entrees.js. */
    appuis: true,
    normaliser,
    textes: (reglages) => ({
        titre: reglages.titre,
        consigne: reglages.consigne,
        geste: 'Touche les cases colorées : elles se percent. Touche encore : elles se rebouchent. Au clavier : 1 à 5, ou flèches et espace ; Entrée lance la navette.',
        anecdote: reglages.anecdote,
        scene: 'Un métier à tisser : en haut le modèle, au milieu l’étoffe qui se tisse, et un carton de cinq cases à percer.',
    }),
    /** Image de fin de la configuration ; absente ou illisible : voir imageDeFin(). */
    async charger({ imageFin, imageFinClin }) {
        const [ouvert, clin] = await Promise.all([chargerImage(imageFin), chargerImage(imageFin && imageFinClin)]);
        return { ouvert, clin };
    },
    creer({ ctx, taille, reglages, charge, douce, reduit, sons, eclats, dire, finir }) {
        let prevenu = false;
        const reactions = {
            percer({ rang, perce, juste }) {
                if (juste) sons.note(GAMME[rang], { duree: 0.16, onde: 'triangle', volume: 0.08 });
                else sons.note(perce ? 150 : 180, { duree: 0.1, volume: 0.035 });
            },
            battre: ({ temps }) => sons.note(temps === 'bis' ? 220 : 277, { duree: 0.07, onde: 'triangle', volume: 0.07 }),
            tisser({ fautes }) {
                sons.bruit({ duree: 0.12, volume: 0.07, frequence: 700 });
                sons.bruit({ duree: 0.08, volume: 0.09, frequence: 320, retard: 0.38 });
                if (!fautes) {
                    const { x, y } = dessin.milieu();
                    eclats.jeter(x, y, 8, [reglages.soie, '#fbf7ee'], { vitesse: 55, chute: 50, vie: 0.5 });
                } else if (!prevenu) {
                    prevenu = true;
                    dire('Un fil de travers ! Regarde bien les cases colorées.', 2200);
                }
            },
            final({ gagne }) {
                sons.suite(gagne ? [392, 494, 587, 784, 988, 1175] : [330, 294, 262], { pas: 0.12, onde: 'triangle', volume: 0.08 });
                if (gagne) eclats.jeter(taille.largeur * (plan.couche ? 0.24 : 0.5), taille.hauteur * 0.35, 40, [reglages.soie, reglages.fond, '#fbf7ee'], { vitesse: 110, chute: 40, vie: 1.1 });
            },
            fini: ({ gagne, parfait, part }) => finir(gagne
                ? { gagne, titre: reglages.bravo, texte: parfait ? 'Pas un seul fil de travers : bravo !' : `${Math.floor(part * 100)} % de cases justes.` }
                : { gagne, titre: 'Des fils de travers…', texte: `${Math.floor(part * 100)} % de cases justes, il en faut ${Math.ceil(reglages.part)}. ${reglages.rate}` }),
        };
        const fin = imageDeFin(reglages, charge);
        const partie = creerPartie({ reglages, douce, revelation: fin && !reduit ? REVELATION : 0, annoncer: (type, details) => reactions[type](details) });
        const dessin = creerDessin({ ctx, partie, reglages, eclats, reduit, fin });
        let plan;
        const mesurer = (nouvelle) => { plan = mesurerAtelier(nouvelle, partie.total); dessin.changerPlan(plan); };
        mesurer(taille);

        function jouer(appui) {
            if (appui.numero) partie.percer(appui.numero - 1);
            else if (appui.cote) partie.choisir(appui.cote);
            else if (appui.choisir) { if (partie.clavier) partie.percer(partie.curseur); else partie.choisir(0); } else if (appui.valider) partie.lancer();
            else {
                const cible = sousLeDoigt(plan, appui.x, appui.y);
                if (cible === 'navette') partie.lancer();
                else if (cible !== null) { partie.clavier = false; partie.percer(cible); }
            }
        }

        return {
            partie,
            get plan() { return plan; },
            allure: () => partie.allure,
            adoucir: (douceur) => partie.adoucir(douceur),
            avancer(dt, { appuis }) { appuis.forEach(jouer); partie.avancer(dt); },
            dessiner: () => dessin.dessiner(),
            redimensionner: mesurer,
            info: () => ({ texte: `Ligne ${Math.min(partie.ligne + 1, partie.total)} sur ${partie.total}`, part: partie.ligne / partie.total }),
        };
    },
};
export { normaliser, DEFAUTS } from './reglages.js';
