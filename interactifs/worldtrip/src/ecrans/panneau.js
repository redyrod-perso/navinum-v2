/*
 * Panneaux par-dessus la scène (dialogue, fiche, carnet, « Autour de moi », menu) : un <dialog> modal du navigateur,
 * qui garde le focus à l'intérieur, se ferme par Échap et rend le focus à l'élément d'avant. Un seul à la fois.
 */
import { el } from '../affichage/dom.js';

let ouvert = null;

/** Un panneau est-il ouvert ? (les commandes du jeu sont alors coupées) */
export const panneauOuvert = () => Boolean(ouvert?.racine.open); // `open` tombe dès close(), l'événement « close » vient après

/** Ferme le panneau ouvert, s'il y en a un (le groupe part vers la destination suivante, #406). */
export function fermerPanneau() {
    ouvert?.fermer();
}

/**
 * Ouvre un panneau : `titre` (h2), `contenu` (nœuds), `classe` (variante), `surFermer()` après la fermeture.
 * Rend { racine, corps, fermer() }. `focus` : l'élément qui prend le focus (sinon le premier bouton).
 */
export function ouvrirPanneau({ titre, contenu = [], classe = '', surFermer, focus, decrit }) {
    ouvert?.fermer();
    const idTitre = `wt-panneau-titre-${Date.now()}`;
    const corps = el('div', { class: 'wt-panneau__corps' }, contenu);
    const racine = el('dialog', { class: `wt-panneau nv-panneau ${classe}`.trim(), 'aria-labelledby': idTitre },
        el('h2', { id: idTitre, class: 'wt-panneau__titre' }, titre), corps);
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
    racine.showModal();
    (focus ?? racine.querySelector('button, input'))?.focus();
    return panneau;
}
