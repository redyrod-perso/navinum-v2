/*
 * Bulle de direction (#675) : une flèche et deux ou trois mots qui partent de l'icône « Autour de moi » pendant la super course.
 * Elle ne prend ni le focus ni les touchers. Quand, et de quel côté : src/logique/direction.js.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { placerConseil } from '../logique/conseils.js';

const TEXTES = { gauche: 'C’est à gauche', droite: 'C’est à droite', 'demi-tour': 'Fais demi-tour' };

/** `ancre` : l'icône d'où part la bulle ; `obstacles()` : éléments à ne pas recouvrir. Rend { noeud, annonce, montrer(cote) }. */
export function bulleDirection({ ancre, obstacles }) {
    const texte = el('span', {});
    const signe = el('span', { class: 'wt-direction__signe' });
    const noeud = el('div', { class: 'wt-direction', 'aria-hidden': 'true', hidden: true }, signe, texte);
    // Zone polie à part, vidée quand la bulle part : la même phrase est lue à nouveau la fois suivante
    const annonce = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    let affiche = null;

    const rectangle = (element) => {
        const r = element.getBoundingClientRect();
        return { gauche: r.left, haut: r.top, droite: r.right, bas: r.bottom };
    };
    function placer() {
        const cible = rectangle(ancre);
        const p = placerConseil({
            cible,
            bulle: { largeur: noeud.offsetWidth, hauteur: noeud.offsetHeight },
            ecran: { largeur: window.innerWidth, hauteur: window.innerHeight },
            obstacles: obstacles().filter((o) => o && o !== ancre && o.getClientRects().length > 0).map(rectangle),
            cotes: ['gauche', 'dessous'],
        });
        noeud.style.left = `${Math.round(p.x)}px`;
        noeud.style.top = `${Math.round(p.y)}px`;
        // Elle grandit depuis le milieu de l'icône (styles.css)
        noeud.style.transformOrigin = `${Math.round((cible.gauche + cible.droite) / 2 - p.x)}px ${Math.round((cible.haut + cible.bas) / 2 - p.y)}px`;
    }

    return {
        noeud,
        annonce,
        /** À chaque image : 'gauche', 'droite', 'demi-tour', ou null (cachée). */
        montrer(cote) {
            if (cote === affiche) return;
            affiche = cote;
            noeud.hidden = !cote;
            annonce.textContent = cote ? `${TEXTES[cote]}.` : '';
            if (!cote) return;
            texte.textContent = TEXTES[cote];
            signe.replaceChildren(icone(cote === 'demi-tour' ? 'demiTour' : 'fleche'));
            noeud.dataset.cote = cote;
            placer();
        },
    };
}
