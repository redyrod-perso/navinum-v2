/*
 * Accueil (#346, #347) : hors ligne, le joueur part avec son bot ; en ligne, il crée une équipe (groupe privé, code à
 * partager) ou en rejoint une par son code.
 */
import { el } from '../affichage/dom.js';
import { api, app, erreurs, etat, nomBot, textes } from '../etat.js';
import { partirHorsLigne } from '../jeu/partie.js';
import { afficher, annoncerErreur } from './commun.js';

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

/** En ligne : créer une équipe (groupe privé, code à partager) ou en rejoindre une par son code. */
export function ecranAccueil(message = null) {
    etat.ecran = 'accueil';
    const invitation = api.multijoueur.codeInvitation();
    if (invitation) return ecranRejoindre(invitation);
    afficher(
        message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null,
        el('section', { class: 'nv-panneau nv-pile en-accueil' }, ...presentation(),
            el('p', { class: 'nv-doux' }, 'De 1 à 4 joueurs ; seul, un bot joue avec vous (le serveur lui choisit un nom).'),
            el('div', { class: 'en-choix' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: creerEquipe }, 'Créer une équipe'),
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--large', onclick: () => ecranRejoindre() }, 'Rejoindre une équipe'))),
    );
    return app.querySelector('button')?.focus();
}

function nomDuJoueur() {
    return etat.joueur?.pseudo || 'Docker';
}

async function creerEquipe(e) {
    e.target.disabled = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // groupe privé, nom généré ; le salon s'affiche (surPartie)
    } catch (err) {
        e.target.disabled = false;
        annoncerErreur(err);
    }
}

function ecranRejoindre(code = null) {
    etat.ecran = 'rejoindre';
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile en-accueil',
        onsubmit: async (ev) => {
            ev.preventDefault();
            const saisi = String(new FormData(ev.target).get('code') || '').trim();
            if (!saisi) return;
            const bouton = formulaire.querySelector('button[type="submit"]');
            bouton.disabled = true;
            try {
                await etat.partie.rejoindreParCode(saisi, nomDuJoueur());
            } catch (err) {
                bouton.disabled = false;
                formulaire.querySelector('.en-erreur')?.remove();
                formulaire.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur en-erreur', role: 'alert' }, erreurs.decrire(err).message));
            }
        },
    },
    el('h1', {}, 'Rejoindre une équipe'),
    el('p', {}, 'Demandez le code de l\'équipe à son hôte (6 lettres et chiffres), ou ouvrez le lien qu\'il vous a envoyé.'),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Code de l\'équipe'),
        el('input', { class: 'nv-saisie', name: 'code', required: true, maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code || '' })),
    el('div', { class: 'en-choix' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Rejoindre'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => ecranAccueil() }, 'Retour')));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}
