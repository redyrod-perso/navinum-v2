/*
 * Accueil (#346, #347) : hors ligne, le joueur part avec son bot ; en ligne, les écrans communs d'entrée en partie de
 * la librairie (#426 : créer une équipe, la rejoindre par son code ou le lien, jouer seul, salle d'attente).
 */
import { el } from '../affichage/dom.js';
import { api, app, erreurs, etat, nomBot, textes } from '../etat.js';
import { partirHorsLigne } from '../jeu/partie.js';
import { afficher } from './commun.js';

function presentation() {
    const t = textes();
    return [
        el('h1', {}, etat.config.titre || t.titre),
        el('p', {}, etat.config.consigne || t.consigne),
        el('p', { class: 'en-ordre' }, t.ordre),
        el('p', { class: 'nv-doux' }, t.accueil),
        etat.entrainement ? el('p', { class: 'nv-doux' }, t.entrainement) : null,
    ];
}

/** Hors ligne : le joueur et son bot sur cet appareil. */
export function ecranAccueilHorsLigne() {
    etat.ecran = 'accueil';
    afficher(el('section', { class: 'nv-panneau nv-pile en-accueil' }, ...presentation(),
        el('p', { class: 'nv-doux' }, `${nomBot()} (bot) joue avec vous.`),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: partirHorsLigne }, 'Partir')));
}

/** Écrans communs d'entrée en partie (#426), créés une fois pour la partie du jeu. */
function entree() {
    etat.entree ??= api.multijoueur.entree(etat.partie, {
        nom: nomDuJoueur,
        lancer: (partie) => demarrer(partie),
        // Seul : la partie se crée et se lance aussitôt ; le serveur ajoute un bot (x-navinum.bot)
        seulChoisi: () => jouerSeul(),
    });
    return etat.entree;
}

function demarrer(partie) {
    return partie.demarrer('rangement', etat.entrainement ? {} : { epreuve: '/objets' });
}

async function jouerSeul() {
    try {
        await etat.partie.creer(nomDuJoueur());
        await demarrer(etat.partie);
    } catch (err) {
        await etat.partie.quitter().catch(() => null);
        ecranAccueil(erreurs.decrire(err).message);
    }
}

/**
 * En ligne : la présentation sous les écrans communs (créer une équipe, la rejoindre par son code ou le lien, jouer
 * seul avec un bot, salle d'attente et lancement), qui suivent seuls la salle d'attente et se masquent au départ.
 */
export function ecranAccueil(message = null) {
    etat.ecran = 'accueil';
    const presentationEnLigne = el('section', { class: 'nv-panneau nv-pile en-accueil' }, ...presentation(),
        el('p', { class: 'nv-doux' }, 'De 1 à 4 joueurs ; seul, un bot joue avec vous (le serveur lui choisit un nom).'));
    const zone = el('div', { class: 'en-entree' });
    afficher(message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null, zone, presentationEnLigne);
    etat.retirerEntree?.();
    const commun = entree();
    const retirerVue = commun.afficher(zone);
    const suivre = (modele) => {
        presentationEnLigne.hidden = modele.ecran !== 'choix';
        if (modele.ecran === 'salle') etat.ecran = 'salon';
    };
    const arret = commun.onChange(suivre);
    suivre(commun.modele());
    etat.zoneEntree = zone;
    etat.retirerEntree = () => { retirerVue(); arret(); };
    return zone.querySelector('button')?.focus();
}

/** Écrans communs affichés dans la page (salle d'attente retrouvée après un rechargement : à afficher). */
export function entreeAffichee() {
    return Boolean(etat.zoneEntree && app.contains(etat.zoneEntree));
}

/** Entrée par le lien partagé (`?nvgroupe=<code>`), une fois l'accueil affiché. @returns {Promise<boolean>} */
export function entrerParLien() {
    return entree().demarrer();
}

function nomDuJoueur() {
    return etat.joueur?.pseudo || 'Docker';
}
