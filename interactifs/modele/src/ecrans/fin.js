/** Fin : titre (victoire ou non, décidée par le serveur), record battu, classement du groupe. */
import { el } from '../affichage/dom.js';
import { classement, resteAJouer, titreDeFin } from '../logique/enigmes.js';
import { etatLocal } from '../etat.js';
import { afficher } from './commun.js';

export function ecranFin(etat) {
    const titre = titreDeFin(etat);
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', { class: etat.victoire ? 'nv-titre-succes' : '' }, titre),
        etatLocal.recordBattu ? el('p', { class: 'nv-alerte nv-alerte--succes', role: 'status' }, `Nouveau record : ${etatLocal.memoire.record} !`) : null,
        resteAJouer(etat) && etatLocal.gainsEnAttente ? el('p', { class: 'nv-doux' }, 'Tes XP arrivent à la fin de la partie, même si tu quittes cet écran.') : null,
        el('ol', {}, classement(etat.joueurs).map((j) => el('li', {}, `${j.nom}${j.moi ? ' (toi)' : ''} : ${j.score}`))),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: () => etatLocal.partie.quitter() }, 'Nouvelle partie')));
}
