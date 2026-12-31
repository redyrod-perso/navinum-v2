/*
 * « La tour du sonneur » : grimper une tour carrée qui pivote, avant la nuit, pour sonner la cloche. Un étage, une époque.
 * Un mini-jeu décrit ses textes et rend une partie ; le cadre (`../commun/cadre.js`) s'occupe du reste.
 */
import { creerCommandes } from '../commun/commandes.js';
import { creerVoyageur } from '../commun/voyageur.js';
import { creerCamera } from './camera.js';
import { creerDessin } from './dessin.js';
import { normaliser } from './reglages.js';
import { creerPartie } from './regles.js';

const BOIS = ['#8a6242', '#c9b48a', '#54463d'];
const secondes = (n) => `${n} seconde${n > 1 ? 's' : ''}`;

export const tourDuSonneur = {
    id: 'tour-du-sonneur',
    normaliser,
    /** Se joue avec trois boutons à l'écran (téléphone, tablette) ou au clavier. */
    commandes: creerCommandes,
    textes: (reglages) => ({
        titre: reglages.titre,
        consigne: reglages.consigne,
        geste: 'Deux boutons pour marcher, un pour sauter. Au clavier : flèches et espace. Devant une porte, saute pour entrer.',
        anecdote: reglages.anecdote,
        scene: 'Une tour carrée en pierre : un personnage grimpe de planche en planche vers la cloche, pendant que le soleil se couche.',
    }),
    creer({ ctx, taille, reglages, douce, reduit, sons, eclats, dire, finir }) {
        const camera = creerCamera(reduit);
        let coups = -1;

        const reactions = {
            saut: () => sons.note(330, { duree: 0.13, volume: 0.04, glisse: 300 }),
            atterrit: () => sons.bruit({ duree: 0.06, volume: 0.05, frequence: 300 }),
            porte: () => sons.suite([392, 330, 262, 330], { pas: 0.08, onde: 'triangle' }),
            tremble: () => sons.bruit({ duree: 0.1, volume: 0.05, frequence: 900 }),
            cede({ u, alt }) {
                sons.bruit({ duree: 0.25, volume: 0.08, frequence: 500 });
                dessin.jeter(u, alt, 14, BOIS, { vitesse: 50, chute: 260 });
            },
            touche({ u, alt }) {
                sons.note(180, { duree: 0.25, onde: 'sawtooth', volume: 0.06, glisse: -110 });
                dessin.jeter(u, alt, 8, ['#fbf7ee', '#e9c46a']);
                dire('Aïe !', 700);
            },
            goutte: ({ u, alt, etage }) => dessin.jeter(u, alt, 5, dessin.couleursGoutte(etage), { vitesse: 35, vie: 0.3 }, true),
            etage({ etage, sommet }) {
                sons.suite([392, 494, 587, 784], { pas: 0.08 });
                const annonce = sommet ? 'La cloche ! Rejoins le sonneur.' : reglages.etages[etage].annonce;
                if (annonce) dire(annonce, 2600);
            },
            alerte: () => sons.note(880, { duree: 0.05, volume: 0.03 }),
            cloche: () => dire('Ding ! Dong !', 2400),
            nuit: () => sons.suite([330, 262, 196], { pas: 0.16, onde: 'triangle' }),
            fini: ({ gagne, reste, presque }) => finir(gagne
                ? { gagne, titre: reglages.bravo, texte: `${reglages.reussite} Il te restait ${secondes(reste)} de jour.` }
                : { gagne, titre: 'La nuit est tombée', texte: presque ? 'Tu y étais presque ! Le sonneur a allumé sa lanterne : il t’attend.' : 'Le sonneur a allumé sa lanterne : il t’attend. Prends ton élan au bord des planches.' }),
        };
        const partie = creerPartie({ reglages, douce, annoncer: (type, details) => reactions[type](details) });
        const dessin = creerDessin({ ctx, partie, camera, reglages, voyageur: creerVoyageur(), eclats, reduit });
        dessin.changerTaille(taille);

        /** La cloche, un peu plus de deux coups par seconde pendant l'image de fin. */
        function sonner({ temps }) {
            if (Math.trunc(temps * 2.2) === coups) return;
            coups = Math.trunc(temps * 2.2);
            sons.note(196, { duree: 1.1, onde: 'triangle', volume: 0.12 });
            sons.note(392, { duree: 0.8, onde: 'sine', volume: 0.06 });
            sons.note(494, { duree: 0.6, onde: 'sine', volume: 0.04 });
            dessin.jeter(partie.tour.cloche, partie.tour.hauteur + 44, 10, ['#e9c46a', '#fbf7ee'], { vitesse: 70, chute: 30, vie: 0.9 });
        }

        return {
            partie,
            camera,
            allure: () => partie.allure,
            adoucir: (douceur) => partie.adoucir(douceur),
            avancer(dt, entrees) {
                partie.avancer(dt, entrees);
                camera.suivre(dt, partie.joueur);
                if (partie.final?.gagne) sonner(partie.final);
            },
            attendre: (dt) => camera.flaner(dt, partie.tour.hauteur),
            dessiner: () => dessin.dessiner(),
            redimensionner: (nouvelle) => dessin.changerTaille(nouvelle),
            info() {
                const { alt } = partie.joueur;
                const etage = Math.max(1, partie.tour.bases.filter((base) => alt >= base).length);
                const lieu = alt >= partie.tour.hauteur ? 'La cloche' : `${etage} · ${reglages.etages[etage - 1].nom}`;
                return { texte: `${Math.ceil(partie.reste)} s · ${lieu}`, part: alt / partie.tour.hauteur };
            },
        };
    },
};
export { normaliser, DEFAUTS } from './reglages.js';
