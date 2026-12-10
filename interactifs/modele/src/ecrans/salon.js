/** Salon (lobby) : les joueurs du groupe ; le leader lance la partie. */
import { el } from '../affichage/dom.js';
import { api, etatLocal } from '../etat.js';
import { agir } from '../jeu/actions.js';
import { afficher, alerte } from './commun.js';

export function ecranLobby(etat) {
    afficher(el('section', { class: 'nv-panneau nv-pile' },
        el('h2', {}, `Groupe « ${etat.groupe} »`),
        el('ul', { class: 'en-joueurs', 'aria-label': 'Joueurs du groupe' },
            etat.joueurs.map((j) => el('li', {}, `${j.leader ? '👑' : '👤'} ${j.nom}${j.moi ? ' (vous)' : ''}`))),
        etat.leader
            ? el('button', {
                class: 'nv-bouton nv-bouton--principal nv-bouton--large',
                disabled: etatLocal.occupe,
                // Épreuve : la liste des énigmes de la configuration ; le serveur vérifie chaque réponse
                onclick: () => agir(async () => {
                    await etatLocal.partie.demarrer(null, { epreuve: '/enigmes' });
                    api.gamification.evenement('enigmes.demarrees', { joueurs: etat.joueurs.length, groupe: etat.groupe }).catch(() => null);
                }),
            }, 'Lancer la partie')
            : el('p', { class: 'nv-doux' }, 'Le leader lance la partie…'),
        alerte(),
        el('button', { class: 'nv-bouton nv-bouton--discret', onclick: () => etatLocal.partie.quitter() }, 'Quitter le groupe')));
}
