/*
 * Voyage terminé, fait seul (#503) : bilan, puis « Rejouer avec d'autres », le panneau commun de la librairie
 * (`api.multijoueur.rejouerAvecDautres`, #499) : parties ouvertes, créer la sienne, rejoindre avec un code. La visite peut
 * aussi continuer : rien n'est fermé ni effacé.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * `bilan` : { missions, xp }. `rejouer(element)` pose le panneau de la librairie dans `element` et le rend (`detruire()` à la
 * fermeture). `surFermer()` après la fermeture, quelle qu'en soit la raison (le joueur entre dans une salle d'attente).
 */
export function ouvrirFin(titre, { missions, xp }, { rejouer, surFermer }) {
    const zone = el('div');
    let suite = null;
    let panneau = null;
    const continuer = el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Continuer la visite');
    panneau = ouvrirPanneau({
        titre: 'Voyage terminé',
        classe: 'wt-panneau--fin wt-panneau--defile',
        decrit: 'wt-fin-bilan',
        contenu: [
            el('div', { class: 'wt-defile' },
                el('p', { id: 'wt-fin-bilan', class: 'wt-reussite__bilan' },
                    `${titre} : ${missions > 1 ? `les ${missions} missions sont réussies` : 'la mission est réussie'}${xp ? ` · ${xp} XP` : ''}`),
                zone),
            el('div', { class: 'wt-panneau__actions' }, continuer),
        ],
        focus: continuer,
        surFermer: () => {
            suite?.detruire();
            surFermer();
        },
    });
    suite = rejouer(zone);
    return panneau;
}
