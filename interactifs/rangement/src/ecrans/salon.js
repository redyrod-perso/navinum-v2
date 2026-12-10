/** Salon (lobby, #347) : code de l'équipe, joueurs ; l'hôte lance la partie. */
import { el } from '../affichage/dom.js';
import { app, etat } from '../etat.js';
import { afficher, annoncerErreur } from './commun.js';

/** Redessiné à chaque changement de la partie (`surPartie`) ; le focus va au premier bouton à l'arrivée. */
export function rendreSalon(e) {
    const premier = etat.ecran !== 'salon';
    etat.ecran = 'salon';
    afficher(el('section', { class: 'nv-panneau nv-pile en-accueil' },
        el('h1', {}, `Équipe « ${e.nomGroupe} »`),
        el('p', {}, 'Code à donner aux autres joueurs : ', el('strong', { class: 'en-code' }, e.code || '')),
        el('h2', {}, `Dockers (${e.joueurs.length}${Number.isInteger(e.joueursMax) ? ` / ${e.joueursMax}` : ''})`),
        el('ul', { class: 'en-joueurs' }, e.joueurs.map(j => el('li', {}, j.nom, j.leader ? ' (hôte)' : '', j.moi ? ' (vous)' : '',
            !j.moi && e.presents.length && !e.presents.includes(j.nom) ? ' : connexion…' : ''))),
        e.leader ? null : el('p', { class: 'nv-doux' }, 'L\'hôte lance la partie quand tout le monde est là.'),
        el('div', { class: 'en-choix' },
            e.leader ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: lancerPartie },
                e.joueurs.length > 1 ? 'Lancer la partie' : 'Lancer la partie (avec un bot)') : null,
            el('button', { type: 'button', class: 'nv-bouton', onclick: () => etat.partie.quitter() }, 'Quitter l\'équipe'))));
    if (premier) app.querySelector('button')?.focus();
}

async function lancerPartie(ev) {
    ev.target.disabled = true;
    try {
        await etat.partie.demarrer('rangement', etat.entrainement ? {} : { epreuve: '/objets' });
    } catch (err) {
        ev.target.disabled = false;
        annoncerErreur(err);
    }
}
