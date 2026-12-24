/*
 * Panneaux par-dessus la scène (dialogue, fiche, carnet, « Autour de moi », menu) : un <dialog> modal du navigateur,
 * qui garde le focus à l'intérieur, se ferme par la croix (#592) ou Échap et rend le focus à l'élément d'avant. Un seul à
 * la fois.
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
 * Rend { racine, corps, fermer() }. `focus` : l'élément qui prend le focus (sinon le premier bouton du contenu, jamais la
 * croix). `croix` faux : le contenu a déjà son bouton pour sortir, en haut (« Passer » du tutoriel). `modal` faux (aperçu de
 * l'admin, #580) : simplement affiché, sans prendre le focus, qui est dans le formulaire de l'admin.
 */
export function ouvrirPanneau({ titre, contenu = [], classe = '', surFermer, focus, decrit, croix = true, modal = true }) {
    ouvert?.fermer();
    const idTitre = `wt-panneau-titre-${Date.now()}`;
    const corps = el('div', { class: 'wt-panneau__corps' }, contenu);
    // Barre sans hauteur, collée en haut : la croix reste à l'écran quand le contenu défile (styles.css)
    const barre = croix ? el('div', { class: 'wt-panneau__barre' }, el('button', {
        type: 'button', class: 'nv-bouton wt-panneau__croix', 'aria-label': 'Fermer', title: 'Fermer', onclick: () => panneau.fermer(),
    }, icone('croix'))) : null;
    const racine = el('dialog', { class: `wt-panneau nv-panneau ${classe}`.trim(), 'aria-labelledby': idTitre }, barre,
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
    if (!modal) {
        racine.setAttribute('open', '');
        return panneau;
    }
    racine.showModal();
    (focus ?? corps.querySelector('button, input'))?.focus();
    return panneau;
}
