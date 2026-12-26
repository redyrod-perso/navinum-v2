/*
 * Séquence du photographe (#655) : par-dessus la scène, le texte du plan, « Ne bougeons plus ! » et « Passer », là dès la
 * première image (bouton ou Échap). Un panneau comme les autres : les commandes du jeu sont coupées, styles.css cache le HUD.
 */
import { el } from '../affichage/dom.js';
import { CONSIGNE, estUnMouvement } from '../logique/sequence.js';
import { ouvrirPanneau } from './panneau.js';

/** `surGeste()` : le joueur a bougé (touche, doigt, souris) ; `surFermer()` : fin, « Passer », ou groupe parti. Rend { montrer(etat, bouge), fermer() }. */
export function ouvrirSequence({ surGeste, surFermer }) {
    const passer = el('button', { type: 'button', class: 'nv-bouton wt-sequence__passer', onclick: () => panneau.fermer() }, 'Passer');
    const consigne = el('p', { class: 'wt-sequence__consigne', role: 'status' });
    const compte = el('p', { class: 'wt-sequence__compte', 'aria-hidden': 'true' });
    const texte = el('p', { class: 'wt-sequence__texte', role: 'status' });
    const panneau = ouvrirPanneau({
        titre: 'La photo de 1880',
        classe: 'wt-panneau--sequence',
        contenu: [passer, el('div', { class: 'wt-sequence__pose' }, consigne, compte), texte],
        focus: passer,
        croix: false,
        surFermer,
    });
    for (const type of ['keydown', 'pointerdown', 'pointermove']) {
        panneau.racine.addEventListener(type, (e) => { if (estUnMouvement(e, passer.contains(e.target))) surGeste(); });
    }
    // Écrit seulement ce qui change : un lecteur d'écran ne relit pas à chaque image
    const ecrire = (noeud, valeur) => { if (noeud.textContent !== valeur) noeud.textContent = valeur; };
    return {
        montrer(etat, bouge) {
            ecrire(consigne, etat.consigne ? CONSIGNE : '');
            ecrire(compte, etat.compte);
            ecrire(texte, bouge ? 'Tu as bougé : tu seras un peu flou sur la photo.' : etat.plan.texte);
        },
        fermer: () => panneau.fermer(),
    };
}
