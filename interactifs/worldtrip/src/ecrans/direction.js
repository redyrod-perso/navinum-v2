/*
 * Chevrons de direction (#779) : trois chevrons au bord de l'écran, du côté où tourner, sans texte ; fixes en mouvements réduits. Ils ne
 * prennent ni le focus ni les touchers. Quand, et de quel côté : src/logique/direction.js.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { placerChevrons } from '../logique/direction.js';

/** Lus par les lecteurs d'écran seulement. */
const TEXTES = { gauche: 'C’est à gauche', droite: 'C’est à droite', 'demi-tour': 'Fais demi-tour' };

/** `obstacles()` : éléments à ne pas recouvrir. Rend { noeud, annonce, montrer({ cote, type } ou null) }. */
export function chevronsDirection({ obstacles }) {
    const noeud = el('div', { class: 'wt-direction', 'aria-hidden': 'true', hidden: true }, icone('tourner'), icone('tourner'), icone('tourner'));
    // Zone polie à part, vidée quand ils partent : la même phrase est lue à nouveau la fois suivante
    const annonce = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    let affiche = null;

    const rectangle = (element) => {
        const r = element.getBoundingClientRect();
        return { gauche: r.left, haut: r.top, droite: r.right, bas: r.bottom };
    };
    function placer(cote) {
        noeud.dataset.cote = cote;
        const { x, y } = placerChevrons({
            cote,
            taille: { largeur: noeud.offsetWidth, hauteur: noeud.offsetHeight },
            ecran: { largeur: window.innerWidth, hauteur: window.innerHeight },
            obstacles: obstacles().filter((o) => o && o.getClientRects().length > 0).map(rectangle),
        });
        noeud.style.left = `${Math.round(x)}px`;
        noeud.style.top = `${Math.round(y)}px`;
    }

    return {
        noeud,
        annonce,
        /** À chaque image ; null : cachés. */
        montrer(direction) {
            const cle = direction ? `${direction.type}|${direction.cote}` : null;
            if (cle === affiche) return;
            const texte = direction ? TEXTES[direction.type === 'demi-tour' ? 'demi-tour' : direction.cote] : '';
            affiche = cle;
            noeud.hidden = !direction;
            if (annonce.textContent !== texte) annonce.textContent = texte;
            if (direction) placer(direction.cote);
        },
    };
}
