/** Salon de l'équipe (#370) : code, lien, joueurs ; l'hôte lance la partie. */
import { annoncer, el, remplacer } from '../affichage/dom.js';
import { app, erreurs, etat } from '../etat.js';
import { codeLisible } from '../reseau/equipe.js';
import { ecranAccueil } from './accueil.js';

/** Salon de l'équipe (lobby) : code, lien, joueurs ; l'hôte lance la partie. Redessiné à chaque changement. */
export function rendreSalon(e) {
    const lien = etat.partie.lienInvitation();
    const copier = async (ev) => {
        try {
            await navigator.clipboard.writeText(lien);
            ev.target.textContent = 'Lien copié';
            annoncer('Lien d’invitation copié.');
        } catch {
            ev.target.textContent = 'Copie impossible : sélectionnez le lien';
        }
    };
    const joueurs = el('ul', { class: 'ao-equipe' }, e.joueurs.map((j) => el('li', {},
        j.nom, j.leader ? ' (hôte)' : '', j.moi ? ' (vous)' : '',
        !j.moi && e.presents.length && !e.presents.includes(j.nom) ? ' — connexion…' : '')));
    app.className = 'nv-conteneur ao-page';
    remplacer(app,
        el('h1', {}, etat.nom),
        el('section', { class: 'nv-panneau nv-pile', 'aria-labelledby': 'ao-salon-titre' },
            el('h2', { id: 'ao-salon-titre' }, `Équipe « ${e.nomGroupe} »`),
            el('p', {}, 'Code à donner aux autres joueurs : ', el('strong', { class: 'ao-code-equipe' }, codeLisible(e.code))),
            lien ? el('p', { class: 'ao-lien' },
                el('input', { class: 'nv-saisie', readonly: true, value: lien, 'aria-label': 'Lien d’invitation', onfocus: (ev) => ev.target.select() }),
                el('button', { type: 'button', class: 'nv-bouton', onclick: copier }, 'Copier le lien')) : null,
            el('h3', {}, `Joueurs (${e.joueurs.length}${Number.isInteger(e.joueursMax) ? ` / ${e.joueursMax}` : ''})`),
            joueurs,
            e.leader
                ? el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', 'data-cle': 'lancer', onclick: lancerPartie },
                    e.joueurs.length > 1 ? 'Lancer la partie' : 'Lancer la partie (seul pour l’instant)')
                : el('p', { class: 'nv-doux' }, 'L’hôte lance la partie quand tout le monde est là.'),
            el('button', { type: 'button', class: 'nv-bouton', onclick: quitterEquipe }, 'Quitter l’équipe')),
    );
}

export async function lancerPartie(ev) {
    if (ev) ev.target.disabled = true;
    try {
        // Avec des énigmes : épreuve vérifiée par le serveur (`enigmes` de la configuration : solutions, dépendances,
        // validation à deux, indices ; durée et mode lus par le serveur dans la configuration)
        await etat.partie.demarrer('salle-archives', etat.enigmes.length ? { epreuve: '/enigmes' } : {});
    } catch (err) {
        if (ev) ev.target.disabled = false;
        if (etat.entrainement) {
            etat.entrainement = false;
            rendreSalon(etat.partie.etat()); // l'hôte (seul) peut relancer, ou quitter
        }
        annoncer(erreurs.decrire(err).message);
    }
}

async function quitterEquipe() {
    await etat.partie.quitter();
    ecranAccueil();
}
