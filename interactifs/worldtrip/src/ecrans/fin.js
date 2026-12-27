/*
 * Fin d'un niveau (#684) ou du voyage (#503) : bilan, puis ce qui vient ensuite. La visite peut toujours continuer : rien n'est
 * fermé ni effacé.
 * - Niveau terminé : « Passer au niveau … », dans la même ville ; à plusieurs, le leader seul le propose.
 * - Voyage terminé, fait seul : « Rejouer avec d'autres », le panneau commun de la librairie
 *   (`api.multijoueur.rejouerAvecDautres`, #499) : parties ouvertes, créer la sienne, rejoindre avec un code.
 */
import { el } from '../affichage/dom.js';
import { ouvrirPanneau } from './panneau.js';

/** Appareil partagé : le panneau se referme de lui-même après ce temps (ms). */
export const FERMER_APRES = 60 * 1000;

/** « Passer au niveau 2 · Toute la ville » : le bouton de ce panneau et celui du menu. */
export const texteNiveau = (nom) => `Passer au niveau ${nom}`;

/**
 * `titre` du panneau ; `lieu` : la ville ; `bilan` : { missions, xp, monuments (phrase, facultatif) }. `suivant` : { nom,
 * passer(), verrou }, passer() null quand c'est au leader de le proposer ; ou null. `rejouer(element)` pose le panneau de la librairie dans `element` et le
 * rend (`detruire()` à la fermeture), ou null. `ephemere` (appareil partagé) : refermé après FERMER_APRES. `surFermer()` après
 * la fermeture, quelle qu'en soit la raison. `verrou` (#697, à plusieurs) : ce qui ferme encore ce niveau, ou '' ; le panneau rendu a
 * verrouiller(texte), quand cela change.
 */
export function ouvrirFin({ titre, lieu, bilan: { missions, xp, monuments = '' }, suivant = null, rejouer = null, ephemere = false, surFermer }) {
    const zone = rejouer ? el('div') : null;
    let suite = null;
    let panneau = null;
    let minuteur = null;
    const passer = suivant?.passer ? el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => { panneau.fermer(); suivant.passer(); },
    }, texteNiveau(suivant.nom)) : null;
    const verrou = el('p', { role: 'status' });
    const continuer = el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Continuer la visite');
    panneau = ouvrirPanneau({
        titre,
        classe: 'wt-panneau--fin wt-panneau--defile',
        decrit: 'wt-fin-bilan',
        contenu: [
            el('div', { class: 'wt-defile' },
                el('p', { id: 'wt-fin-bilan', class: 'wt-reussite__bilan' },
                    `${lieu} : ${missions > 1 ? `les ${missions} missions sont réussies` : 'la mission est réussie'}${xp ? ` · ${xp} XP` : ''}`),
                monuments ? el('p', { class: 'wt-reussite__bilan' }, monuments) : null,
                suivant ? verrou : null,
                zone),
            el('div', { class: 'wt-panneau__actions' }, passer, continuer),
        ],
        focus: passer && !suivant.verrou ? passer : continuer,
        surFermer: () => {
            clearTimeout(minuteur);
            suite?.detruire();
            surFermer();
        },
    });
    panneau.verrouiller = (texte) => {
        if (passer) passer.disabled = Boolean(texte);
        const phrase = texte ? `Niveau ${suivant.nom} encore fermé. ${texte}.` : passer ? '' : `Le leader de l’équipe peut faire passer tout le monde au niveau ${suivant.nom}.`;
        if (verrou.textContent !== phrase) verrou.textContent = phrase;
        verrou.hidden = !phrase;
    };
    if (suivant) panneau.verrouiller(suivant.verrou);
    if (ephemere) minuteur = setTimeout(() => panneau.fermer(), FERMER_APRES);
    if (rejouer) suite = rejouer(zone);
    return panneau;
}
