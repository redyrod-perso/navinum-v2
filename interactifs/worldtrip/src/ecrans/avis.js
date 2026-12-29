/*
 * Carte d'avis (#685) : « Monument découvert : La porte Cailhau », sous la mission du HUD, quelques secondes. Elle ne prend ni le focus
 * ni les commandes ; la toucher ouvre ce dont elle parle, ou la fait partir s'il n'y a rien à ouvrir. Ce que fait un coéquipier (#769, `joueur`)
 * est une notification : sa pastille, une bordure à sa couleur, et un toucher la fait seulement partir. Quand et dans quel ordre : src/logique/avis.js.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { couleurDuJoueur, pastilleJoueur } from './pastille.js';

/** `surOuvrir(avis)` : carte touchée. Rend { noeud, montrer(avis) }. */
export function carteAvis({ surOuvrir }) {
    const titre = el('strong', { class: 'wt-avis__titre' });
    const detail = el('span', { class: 'wt-avis__detail' });
    const signe = el('span', { class: 'wt-avis__signe', 'aria-hidden': 'true' });
    const noeud = el('button', {
        type: 'button', class: 'wt-avis', hidden: true, onpointerdown: (e) => e.preventDefault(), onclick: () => affiche && surOuvrir(affiche),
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
            noeud.classList.toggle('wt-avis--joueur', Boolean(avis.joueur));
            noeud.setAttribute('style', avis.joueur ? couleurDuJoueur(avis.joueur) : '');
            signe.replaceChildren(avis.joueur ? pastilleJoueur(avis.joueur) : icone(avis.icone ?? 'coche'));
        },
    };
}
