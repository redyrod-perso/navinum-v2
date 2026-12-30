/*
 * Séquence du photographe (#655) : par-dessus la scène, le texte du plan, « Ne bougeons plus ! » et « Passer », là dès la
 * première image (bouton ou Échap). Un panneau comme les autres : les commandes du jeu sont coupées, styles.css cache le HUD.
 */
import { el } from '../affichage/dom.js';
import { estUnMouvement, texteConsigne, texteDuPlan } from '../logique/sequence.js';
import { enumerer } from '../logique/photo.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * `etat` : sequenceA() de la première image ; `textes` : ceux de la configuration (lirePhoto()) ; `attente` : coéquipiers
 * attendus (#656). `surGeste()` : le joueur a bougé (touche, doigt, souris) ; `surFermer(passee)` : fin ou groupe parti ; `passee` vrai pour
 * « Passer » ou Échap : le joueur ne veut pas de la photo (#809). Rend
 * { montrer(etat, { bouge, attente }), fermer() }.
 */
export function ouvrirSequence({ etat, textes = {}, attente = [], surGeste, surFermer }) {
    const texteDe = (e, { bouge = false, attente: qui = [] } = {}) => {
        if (qui.length) return `Le photographe attend ${enumerer(qui)}…`;
        return bouge ? 'Tu as bougé : tu seras un peu flou sur la photo.' : texteDuPlan(e.plan, textes);
    };
    let passee = false;
    const passer = el('button', {
        type: 'button', class: 'nv-bouton wt-sequence__passer', onclick: () => {
            passee = true;
            panneau.fermer();
        },
    }, 'Passer');
    const consigne = el('p', { class: 'wt-sequence__consigne', role: 'status' });
    const compte = el('p', { class: 'wt-sequence__compte', 'aria-hidden': 'true' });
    const texte = el('p', { class: 'wt-sequence__texte', id: 'wt-sequence-texte', role: 'status' }, texteDe(etat, { attente }));
    const panneau = ouvrirPanneau({
        titre: 'La photo de 1880',
        classe: 'wt-panneau--grand wt-panneau--sequence',
        contenu: [passer, el('div', { class: 'wt-sequence__pose' }, consigne, compte), texte],
        focus: passer,
        // Le premier texte est déjà là à l'ouverture : lu comme description, les suivants comme des annonces
        decrit: 'wt-sequence-texte',
        croix: false,
        surFermer: () => surFermer(passee),
    });
    panneau.racine.addEventListener('cancel', () => { passee = true; }); // Échap
    for (const type of ['keydown', 'pointerdown', 'pointermove']) {
        panneau.racine.addEventListener(type, (e) => { if (estUnMouvement(e, passer.contains(e.target))) surGeste(); });
    }
    // Écrit seulement ce qui change : un lecteur d'écran ne relit pas à chaque image
    const ecrire = (noeud, valeur) => { if (noeud.textContent !== valeur) noeud.textContent = valeur; };
    return {
        montrer(e, etats = {}) {
            ecrire(consigne, e.consigne ? texteConsigne(textes) : '');
            ecrire(compte, e.compte);
            ecrire(texte, texteDe(e, etats));
        },
        fermer: () => panneau.fermer(),
    };
}
