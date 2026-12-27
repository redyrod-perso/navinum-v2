/*
 * Fenêtres par-dessus la scène (dialogue, fiche, carnet, menu) : un <dialog> modal du navigateur, qui garde le focus à
 * l'intérieur et le rend à l'élément d'avant. Une seule à la fois. Volet à trait doré (#710) : en bas quand l'écran est debout,
 * à droite quand il est couché ; `wt-panneau--grand` : au milieu et en grand (carte, photo, tutoriel).
 * À l'écran, une seule façon de fermer : la croix (Échap aussi). Pas de bouton « Fermer » ou « Plus tard » dans le contenu.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';

let ouvert = null;

/** Un panneau est-il ouvert ? (les commandes du jeu sont alors coupées) */
export const panneauOuvert = () => Boolean(ouvert?.racine.open); // `open` tombe dès close(), l'événement « close » vient après

/** Ferme le panneau ouvert, s'il y en a un (le groupe part vers la destination suivante, #406). */
export function fermerPanneau() {
    ouvert?.fermer();
}

/**
 * Ouvre un panneau : `titre` (h2), `contenu` (nœuds), `classe` (variante), `surFermer()` après la fermeture.
 * Rend { racine, corps, fermer() }. `focus` : l'élément qui prend le focus (sinon le premier bouton du contenu ; la croix
 * seulement s'il n'y en a pas). `croix` faux : le contenu a déjà son bouton pour sortir, en haut (« Passer » du tutoriel). `modal` faux (aperçu de
 * l'admin, #580) : simplement affiché, sans prendre le focus, qui est dans le formulaire de l'admin.
 */
export function ouvrirPanneau({ titre, contenu = [], classe = '', surFermer, focus, decrit, croix = true, modal = true }) {
    ouvert?.fermer();
    const idTitre = `wt-panneau-titre-${Date.now()}`;
    const corps = el('div', { class: 'wt-panneau__corps' }, contenu);
    const fermeture = croix ? el('button', {
        type: 'button', class: 'nv-bouton wt-panneau__croix', 'aria-label': 'Fermer', title: 'Fermer', onclick: () => panneau.fermer(),
    }, icone('croix')) : null;
    const racine = el('dialog', { class: `wt-panneau nv-panneau ${classe}`.trim(), 'aria-labelledby': idTitre },
        el('div', { class: 'wt-panneau__tete' }, el('h2', { id: idTitre, class: 'wt-panneau__titre' }, titre), fermeture), corps);
    if (decrit) racine.setAttribute('aria-describedby', decrit);
    const panneau = {
        racine,
        corps,
        fermer() {
            if (racine.open) racine.close();
        },
    };
    racine.addEventListener('close', () => {
        racine.remove();
        if (ouvert === panneau) ouvert = null;
        surFermer?.();
    }, { once: true });
    document.getElementById('app').append(racine);
    ouvert = panneau;
    if (!modal) {
        racine.setAttribute('open', '');
        return panneau;
    }
    racine.showModal();
    (focus ?? corps.querySelector('button, input') ?? fermeture)?.focus();
    return panneau;
}
