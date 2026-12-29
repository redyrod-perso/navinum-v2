/*
 * « Nouvelle partie » de l'écran d'entrée (#786) : seul (la ville sera effacée, après confirmation) ou à plusieurs (rien n'est effacé).
 * « Annuler », la croix et Échap : rien ne change.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/** `mission` : titre de la mission en cours, ou null ; `seul()`, `plusieurs()` : appelées une fois le panneau fermé. */
export function ouvrirNouvellePartie({ mission, seul, plusieurs }) {
    const choix = (id, titre, texte, action) => el('button', {
        type: 'button', class: 'nv-bouton wt-nouvelle__choix', 'aria-labelledby': `wt-nouvelle-${id}`, 'aria-describedby': `wt-nouvelle-${id}-texte`,
        onclick: () => panneau.fermer(action),
    }, el('strong', { id: `wt-nouvelle-${id}` }, titre), el('span', { id: `wt-nouvelle-${id}-texte` }, texte));
    const panneau = ouvrirPanneau({
        titre: 'Nouvelle partie',
        classe: 'wt-panneau--nouvelle',
        contenu: [
            choix('seul', 'Jouer seul', 'Tu recommences : la ville est effacée, après confirmation.', seul),
            choix('plusieurs', 'Jouer à plusieurs', `Rien n’est effacé : tu gardes missions réussies, objets et monuments.${
                mission ? ` Dès que tu entres dans une partie, ta mission «\u00a0${mission}\u00a0» s’arrête, à reprendre au début.` : ''}`, plusieurs),
            el('div', { class: 'wt-panneau__actions' }, el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Annuler')),
        ],
    });
    return panneau;
}
