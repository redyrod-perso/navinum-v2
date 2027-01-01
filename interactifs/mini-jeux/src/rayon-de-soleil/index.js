/*
 * « Rayon de soleil » : renvoyer un rayon avec un miroir pour allumer tous les vitraux ; rien ne se casse, tout s'éclaire.
 * Un mini-jeu décrit ses textes et rend une partie ; le cadre (`../commun/cadre.js`) s'occupe du reste.
 */
import { chargerImage } from '../commun/dessin.js';
import { creerVoyageur } from '../commun/voyageur.js';
import { creerDessin } from './dessin.js';
import { normaliser } from './reglages.js';
import { FENETRE, PIERRE, VITRE, creerPartie, mesurerTerrain } from './regles.js';

const GAMME = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880];
const BRAVOS = ['Superbe !', 'Quelle lumière !', 'Et une verrière !'];
const LUMIERE = ['#ffd65a', '#d8453a', '#5a8aff', '#fbf7ee'];
const pluriel = (n) => `${n} rayon${n > 1 ? 's' : ''}`;

export const rayonDeSoleil = {
    id: 'rayon-de-soleil',
    normaliser,
    textes: (reglages) => ({
        titre: reglages.titre,
        consigne: reglages.consigne,
        geste: 'Glisse le doigt n’importe où : le miroir suit. Au clavier : flèches gauche et droite. Le bord du miroir renvoie plus de côté.',
        anecdote: reglages.anecdote,
        scene: 'Une chapelle sombre : un personnage renvoie un rayon de soleil avec un miroir, et les vitraux s’allument.',
    }),
    /** Image à révéler de la configuration ; absente, le jeu a ses propres vitraux. */
    charger: async (reglages) => ({ image: await chargerImage(reglages.image) }),
    creer({ ctx, taille, reglages, charge, douce, reduit, sons, eclats, dire, finir }) {
        const dessin = creerDessin({ ctx, reglages, image: charge.image, voyageur: creerVoyageur(), eclats, reduit });
        const terrain = mesurerTerrain(taille.largeur, taille.hauteur);
        dessin.changerTerrain(terrain);

        const reactions = {
            lancer: () => sons.note(523, { duree: 0.2, onde: 'triangle', volume: 0.06, glisse: 400 }),
            miroir({ x, ecart }) {
                sons.note(330 + ecart * 60, { volume: 0.035 });
                eclats.jeter(x, partie.terrain.miroir - 3, 4, ['#fff1c4', '#ffd65a'], { vitesse: 45, chute: -20, vie: 0.25 });
            },
            vitre({ vitre, suite }) {
                const note = GAMME[(vitre.rang * 2 + vitre.fenetre + suite) % GAMME.length];
                sons.note(note, { duree: 0.35, onde: 'triangle', volume: 0.07 });
                sons.note(note * 2, { duree: 0.2, onde: 'sine', volume: 0.03 });
                eclats.jeter(partie.terrain.x + vitre.x + VITRE.largeur / 2, partie.terrain.y + vitre.y + VITRE.hauteur / 2, 7, LUMIERE, { vitesse: 55, chute: 60, vie: 0.5 });
            },
            fenetre({ fenetre }) {
                const { x, y, hauteurVitrail } = partie.terrain;
                sons.suite([523, 659, 784, 1047], { pas: 0.07, onde: 'triangle', volume: 0.07 });
                dire(BRAVOS[fenetre % BRAVOS.length], 1100);
                eclats.jeter(x + fenetre * (FENETRE + PIERRE) + FENETRE / 2, y + hauteurVitrail / 2, 30, LUMIERE, { vitesse: 110, chute: 30, vie: 1 });
            },
            prisme() {
                sons.suite([659, 784, 988], { pas: 0.06 });
                dire('Un prisme : le rayon se partage !', 1500);
            },
            echappe({ reste }) {
                sons.suite([330, 277, 220], { pas: 0.12, onde: 'triangle' });
                dire(reste === 1 ? 'Dernier rayon !' : 'Le rayon s’échappe !', 1100);
            },
            nuage: () => sons.suite([330, 277, 220], { pas: 0.12, onde: 'triangle' }),
            illumine: () => sons.suite([392, 494, 587, 784, 988, 1175], { pas: 0.12, onde: 'triangle', volume: 0.08 }),
            fini: ({ gagne, reserve, parfait, part }) => finir(gagne
                ? { gagne, titre: reglages.bravo, texte: parfait ? 'Sans perdre un seul rayon : bravo !' : `Il te restait ${pluriel(reserve)}.` }
                : { gagne, titre: 'Un nuage passe…', texte: `${Math.floor(part * 100)} % des vitres brillent déjà. Le soleil va revenir : on recommence ?` }),
        };
        const partie = creerPartie({ reglages, terrain, douce, annoncer: (type, details) => reactions[type](details) });

        return {
            partie,
            allure: () => partie.allure,
            adoucir: (douceur) => partie.adoucir(douceur),
            avancer: (dt, entrees) => partie.avancer(dt, entrees),
            attendre: (dt) => partie.attendre(dt),
            dessiner: () => dessin.dessiner(partie),
            redimensionner(nouvelle) {
                const mesure = mesurerTerrain(nouvelle.largeur, nouvelle.hauteur);
                partie.changerTerrain(mesure);
                dessin.changerTerrain(mesure);
            },
            info: () => ({ texte: `${pluriel(partie.reserve)} · ${Math.floor(partie.part() * 100)} %`, part: partie.part() }),
        };
    },
};
export { normaliser, DEFAUTS } from './reglages.js';
