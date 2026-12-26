/*
 * Carte d'avis (#685) : « Monument découvert : La porte Cailhau », sous la mission du HUD, quelques secondes. Elle ne prend ni le focus
 * ni les commandes ; la toucher ouvre ce dont elle parle. Quand et dans quel ordre : src/logique/avis.js.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';

/** `surOuvrir(avis)` : carte touchée. Rend { noeud, montrer(avis) }. */
export function carteAvis({ surOuvrir }) {
    const titre = el('strong', { class: 'wt-avis__titre' });
    const detail = el('span', { class: 'wt-avis__detail' });
    const signe = el('span', { class: 'wt-avis__signe', 'aria-hidden': 'true' });
    const noeud = el('button', {
        type: 'button', class: 'wt-avis', hidden: true, onpointerdown: (e) => e.preventDefault(), onclick: () => affiche?.ouvrir && surOuvrir(affiche),
    }, signe, el('span', { class: 'wt-avis__textes' }, titre, detail));
    let affiche = null;
    return {
        noeud,
        /** À chaque image : l'avis, ou null (cachée). */
        montrer(avis) {
            if (avis === affiche) return;
            affiche = avis;
            noeud.hidden = !avis;
            if (!avis) return;
            titre.textContent = avis.titre;
            detail.textContent = avis.detail ?? '';
            noeud.disabled = !avis.ouvrir; // rien à ouvrir : un simple message
            signe.replaceChildren(icone(avis.icone ?? 'coche'));
        },
    };
}
