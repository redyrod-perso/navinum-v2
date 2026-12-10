/** Morceaux communs aux écrans (#370) : page, erreur bloquante, événement de jeu, aide, alertes, journal de la salle. */
import { annoncer, el, remplacer } from '../affichage/dom.js';
import { api, app, erreurs, etat } from '../etat.js';

export function afficher(...contenu) {
    app.className = 'nv-conteneur ao-page';
    app.replaceChildren(el('h1', {}, etat.nom), ...contenu.filter(Boolean));
}

export function erreurBloquante(e) {
    const { titre, message } = erreurs.decrire(e);
    afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, `${titre} : ${message}`));
}

export function evenement(type, donnees) {
    api.gamification.evenement(type, donnees).catch(() => null);
}

export function aide() {
    return el('ul', { class: 'nv-doux ao-aide' },
        el('li', {}, 'Flèches ou Z Q S D : se déplacer (joystick sur écran tactile).'),
        el('li', {}, 'Entrée ou « Examiner » : examiner l’objet signalé par la loupe ; les énigmes s’y cachent.'),
        el('li', {}, 'I : vos indices et ceux de l’équipe.'));
}

export function alerteDans(formulaire, err) {
    const { titre, message } = erreurs.decrire(err);
    formulaire.querySelector('.ao-erreur')?.remove();
    formulaire.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur ao-erreur', role: 'alert' }, `${titre} : ${message}`));
}

/** Message court dans la salle (présence, signaux), annoncé aussi aux lecteurs d'écran. */
export function journal(texte) {
    const zone = etat.vues?.journal;
    if (zone) {
        zone.textContent = texte;
        zone.hidden = false;
        clearTimeout(zone.minuteur);
        zone.minuteur = setTimeout(() => { zone.hidden = true; }, 5000);
    }
    annoncer(texte);
}

/** Redessine un conteneur en gardant le focus sur le contrôle qui l'avait (même `data-cle`), et la saisie en cours. */
export function redessiner(conteneur, ...enfants) {
    const cle = conteneur.contains(document.activeElement) ? document.activeElement?.dataset?.cle : null;
    remplacer(conteneur, ...enfants);
    if (cle) {
        const cible = conteneur.querySelector(`[data-cle="${CSS.escape(cle)}"]`);
        // Bouton devenu inactif (élément arrivé en tête ou en queue) : l'autre bouton de la même ligne
        const actif = cible?.disabled ? cible.closest('li')?.querySelector('button:not([disabled])') : cible;
        actif?.focus();
    }
}
