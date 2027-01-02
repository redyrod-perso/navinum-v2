/*
 * Mini-jeu d'une étape de mission (#850), par-dessus la ville : tout l'écran, dans un <dialog> modal au-dessus du panneau de l'étape. Le
 * cœur du jeu vient de interactifs/mini-jeux, dans son propre fichier, chargé quand l'étape s'ouvre ; ici, seulement son cadre. Il ne
 * parle pas au serveur : src/main.js s'en charge.
 */
import { el } from '../affichage/dom.js';
import { PASSER_APRES } from '../logique/mini-jeux.js';

/** Un import() par jeu : chacun son fichier, le cadre commun est partagé. */
const COEURS = {
    'lever-de-rideau': () => import('@navinum/mini-jeux/lever-de-rideau').then((m) => m.leverDeRideau),
    'rayon-de-soleil': () => import('@navinum/mini-jeux/rayon-de-soleil').then((m) => m.rayonDeSoleil),
    'tour-du-sonneur': () => import('@navinum/mini-jeux/tour-du-sonneur').then((m) => m.tourDuSonneur),
    'cartons-perces': () => import('@navinum/mini-jeux/cartons-perces').then((m) => m.cartonsPerces),
    rouages: () => import('@navinum/mini-jeux/rouages').then((m) => m.rouages),
};

/** Charge le cadre et le jeu `id` → { monter, jeu }. Un échec (connexion) est levé ; l'appel suivant réessaie. */
export async function chargerMiniJeu(id) {
    const [{ monter }, jeu] = await Promise.all([import('@navinum/mini-jeux'), COEURS[id](), import('@navinum/mini-jeux/cadre.css')]);
    return { monter, jeu };
}

/** Comment on joue, à lire avant de commencer (le jeu s'ouvre sans sa carte de départ). */
export const gesteDuMiniJeu = async ({ jeu: id, reglages }) => {
    const { jeu } = await chargerMiniJeu(id);
    return jeu.textes(jeu.normaliser(reglages)).geste;
};

/**
 * Ouvre le mini-jeu `{ jeu, reglages }` et le commence. `perdus` : essais déjà perdus à cette étape. `surDebut()` : un essai commence ;
 * `surPerdu()`, `surGagne()` : il finit. Rend { fin, ouvrirSuite(texte), fermer() } : `fin`, promesse de 'gagne', 'passe' ou 'quitte' une fois
 * l'écran refermé (réussir une fois suffit, même en rejouant) ; `ouvrirSuite()` : un coéquipier a réussi, le joueur peut continuer quand il veut.
 */
export async function ouvrirMiniJeu({ jeu: id, reglages }, { perdus = 0, reduit, surDebut, surPerdu, surGagne }) {
    const { monter, jeu } = await chargerMiniJeu(id);
    const scene = el('div', { class: 'wt-minijeu__scene' });
    const racine = el('dialog', { class: 'wt-minijeu', 'aria-label': jeu.textes(jeu.normaliser(reglages)).titre }, scene);
    document.getElementById('app').append(racine);
    racine.showModal(); // avant monter() : le jeu mesure sa place
    let gagne = false;
    let issue = 'quitte';
    let partie = null;
    const finir = (comment) => {
        issue = comment;
        racine.close();
    };
    const fin = new Promise((rendre) => {
        racine.addEventListener('close', () => {
            partie?.detruire();
            racine.remove();
            rendre(gagne ? 'gagne' : issue);
        }, { once: true });
    });
    // Échap et le geste « retour » du téléphone mettent en pause ; la carte de pause a le bouton pour sortir
    racine.addEventListener('cancel', (e) => {
        e.preventDefault();
        partie?.pause();
    });
    let avant = null;
    try {
        partie = await monter(scene, jeu, {
            reglages, perdus, reduit, passerApres: PASSER_APRES, direct: true, anecdote: false,
            suite: { texte: 'Continuer la mission' },
            sortie: { texte: 'Quitter le jeu' },
            surSuite: () => finir('continue'),
            surPasser: () => finir('passe'),
            surSortie: () => finir('quitte'),
            // Reprendre après une pause n'est pas un nouvel essai
            surEtat: (etat) => {
                if (etat === 'jeu' && avant !== 'pause') surDebut?.();
                avant = etat;
            },
            // Jeu où l'on ne perd jamais : un départ raté compte, la partie continue
            surRate: () => surPerdu?.(),
            surFin: (r) => {
                if (r.gagne && !gagne) surGagne?.();
                gagne ||= r.gagne;
                if (!r.gagne) surPerdu?.();
            },
        });
    } catch (e) {
        racine.close();
        throw e;
    }
    if (!racine.open) partie.detruire(); // refermé pendant le chargement des images
    return { fin, ouvrirSuite: (texte) => partie.ouvrirSuite(texte), fermer: () => racine.close() };
}
