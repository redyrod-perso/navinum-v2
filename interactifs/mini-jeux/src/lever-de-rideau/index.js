/*
 * « Lever de rideau » : rattraper les costumes qui tombent des cintres, éviter les pièges ; le final montre ce qu'on a sauvé.
 * Un mini-jeu décrit ses textes et rend une partie ; le cadre (`../commun/cadre.js`) s'occupe du reste.
 */
import { chargerImage } from '../commun/dessin.js';
import { creerVoyageur } from '../commun/voyageur.js';
import { creerDessin, mesurerTerrain } from './dessin.js';
import { normaliser } from './reglages.js';
import { creerPartie } from './regles.js';

const FINS = {
    parfait: { titre: 'Quel succès !', texte: 'Les artistes sont superbes, et toute la salle applaudit.' },
    gagne: { titre: 'Le public est ravi !', texte: 'Il manquait bien un petit quelque chose… mais la salle a adoré !' },
    perdu: { titre: 'La salle rit aux éclats !', texte: 'Ce n’était pas prévu… Il manque trop de costumes. On rejoue la scène ?' },
};

export const leverDeRideau = {
    id: 'lever-de-rideau',
    normaliser,
    textes: (reglages) => ({
        titre: reglages.titre,
        consigne: reglages.consigne,
        geste: 'Glisse le doigt n’importe où : ton panier suit. Au clavier : flèches gauche et droite.',
        anecdote: reglages.anecdote,
        scene: 'Une scène de théâtre : des costumes tombent d’en haut, un personnage les rattrape avec un panier.',
    }),
    /** Images de la configuration ; une image absente laisse le dessin du jeu. */
    async charger(reglages) {
        const toutes = (liste) => Promise.all(liste.map((e) => chargerImage(e.image)));
        const [decor, artistes, pieges] = await Promise.all([chargerImage(reglages.decor.image), toutes(reglages.artistes), toutes(reglages.pieges)]);
        return { decor, artistes, pieges };
    },
    creer({ ctx, taille, reglages, charge, douce, reduit, sons, eclats, dire, finir }) {
        const dessin = creerDessin({ ctx, reglages, fournies: charge, voyageur: creerVoyageur(), eclats, reduit });
        const terrain = mesurerTerrain(taille.largeur, taille.hauteur);
        dessin.changerTerrain(terrain);

        const reactions = {
            lacher: ({ piege }) => sons.note(piege ? 170 : 520, { duree: 0.16, onde: 'triangle', glisse: piege ? -60 : -200 }),
            pris({ x }) {
                sons.suite([587, 880], { pas: 0.06, volume: 0.045 });
                eclats.jeter(x, partie.terrain.sol - 18, 8, ['#e9c46a', '#fbf7ee', '#e76f51'], { vitesse: 55, chute: 90 });
            },
            complet({ x, artiste }) {
                reactions.pris({ x });
                sons.suite([523, 659, 784, 1047], { pas: 0.06, volume: 0.045 });
                dire(reglages.artistes[artiste].pret, 1200);
            },
            piege({ x, piege, perdu }) {
                sons.bruit({ duree: 0.3, volume: 0.14, frequence: 200 });
                eclats.jeter(x, partie.terrain.sol - 16, 14, ['#d9c49a', '#a98a5c', '#7a5236'], { vitesse: 60, chute: 200 });
                dire(perdu ? reglages.pieges[piege].message : 'Aïe !', perdu ? 1500 : 800);
            },
            'piege-au-sol'({ x }) {
                sons.bruit({ volume: 0.1, frequence: 160 });
                eclats.jeter(x, partie.terrain.sol - 2, 12, ['#d9c49a', '#a98a5c'], { vitesse: 45, chute: 120 });
            },
            rate({ x }) {
                sons.note(140, { duree: 0.12, volume: 0.03 });
                eclats.jeter(x, partie.terrain.sol - 2, 5, ['#a9b4c9'], { vitesse: 30, chute: 120 });
            },
            'trois-coups'() {
                sons.suite([196, 0, 196, 0, 196], { pas: 0.17, volume: 0.07 });
                dire('Toc ! Toc ! Toc !', 1500);
            },
            salle({ gagne, parfait }) {
                const { centre, gauche, droite, haut } = partie.terrain;
                if (gagne) {
                    sons.bruit({ duree: 0.06, volume: 0.07, frequence: 1500 + Math.random() * 1500 });
                    sons.bruit({ duree: 0.06, volume: 0.05, frequence: 2500, retard: 0.04 });
                    eclats.jeter(centre + (Math.random() - 0.5) * (droite - gauche), haut + 30, 2, ['#e76f51', '#e9c46a', '#f2e8cf', '#5cc2b5'], { vitesse: 30, chute: 50, vie: 2 });
                }
                if (!parfait) sons.note(300 + Math.random() * 180, { onde: 'triangle', glisse: -90 });
            },
            fini: ({ gagne, parfait }) => finir({ gagne, ...FINS[gagne ? (parfait ? 'parfait' : 'gagne') : 'perdu'] }),
        };
        const partie = creerPartie({ reglages, terrain, douce, annoncer: (type, details) => reactions[type](details) });

        return {
            partie,
            allure: () => partie.allure,
            adoucir: (douceur) => partie.adoucir(douceur),
            avancer: (dt, entrees) => partie.avancer(dt, entrees),
            attendre: (dt) => partie.attendre(dt),
            dessiner: (libre) => dessin.dessiner(partie, libre),
            redimensionner(nouvelle) {
                const mesure = mesurerTerrain(nouvelle.largeur, nouvelle.hauteur);
                partie.changerTerrain(mesure);
                dessin.changerTerrain(mesure);
            },
            info: () => (partie.final
                ? { texte: 'Le rideau se lève…', part: 1 }
                : { texte: `Acte ${dessin.acte(partie)} · ${partie.secondesRestantes()} s`, part: partie.temps / partie.duree }),
        };
    },
};
export { normaliser, DEFAUTS } from './reglages.js';
