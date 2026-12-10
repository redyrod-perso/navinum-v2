/** Accueil (#370) : pseudo, créer ou rejoindre une équipe, s'entraîner seul. */
import { el } from '../affichage/dom.js';
import { api, app, etat } from '../etat.js';
import { afficher, aide, alerteDans, erreurBloquante } from './commun.js';
import { entrer } from './salle.js';

export function ecranPseudo() {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (e) => {
            e.preventDefault();
            const pseudo = String(new FormData(e.target).get('pseudo') || '').trim();
            if (!pseudo) return;
            formulaire.querySelector('button').disabled = true;
            try {
                // Borne : joueur créé sur place, rien n'est conservé sur l'appareil
                etat.joueur = await api.auth.connecter({ pseudo, memoriser: false });
                apresIdentification();
            } catch (err) {
                erreurBloquante(err);
            }
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Jouer'));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

export function ecranAccueil(message = null) {
    const invitation = api.multijoueur.codeInvitation();
    afficher(
        message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null,
        el('section', { class: 'nv-panneau nv-pile' },
            etat.enigmes.length ? el('h2', {}, `Mission : ${etat.mission.titre}`) : null,
            el('p', {}, etat.enigmes.length
                ? `2049. Les Archives ont fermé leurs portes il y a dix ans. Entrez en équipe : ${etat.enigmes.length} énigmes se cachent dans les objets de ses ${etat.salles.length} salles, et les portes ne s’ouvrent qu’au fil des énigmes. Chacun de vous détient une partie des indices : partagez-les !`
                : '2049. Les Archives ont fermé leurs portes il y a dix ans. Entrez en équipe dans les archives : des objets y attendent quelqu’un pour raconter leur histoire.'),
            aide(),
            el('div', { class: 'ao-choix' },
                el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: creerEquipe }, 'Créer une équipe'),
                el('button', { class: 'nv-bouton nv-bouton--large', onclick: () => ecranRejoindre(invitation) }, 'Rejoindre une équipe'),
                el('button', { class: 'nv-bouton nv-bouton--large', onclick: sEntrainer }, 'S’entraîner seul'))),
    );
    app.querySelector('button')?.focus();
}

/**
 * Entraînement en solo (q32) : avec des énigmes, une partie à un seul joueur, lancée tout de suite (le serveur vérifie
 * les réponses ; un mécanisme à deux se fait en deux temps) ; sans énigme, la salle seule, hors ligne (phase 1).
 */
async function sEntrainer(e) {
    if (!etat.enigmes.length) return entrer();
    e.target.disabled = true;
    etat.entrainement = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // surPartie lance la partie dès le salon
    } catch (err) {
        etat.entrainement = false;
        erreurBloquante(err);
    }
    return undefined;
}

/** Joueur identifié : ouvert par un lien d'invitation, on propose tout de suite d'entrer dans l'équipe. */
export function apresIdentification() {
    const invitation = api.multijoueur.codeInvitation();
    return invitation ? ecranRejoindre(invitation) : ecranAccueil();
}

function nomDuJoueur() {
    // Libellé du joueur (son pseudo Navinum), jamais son nom réel
    return etat.joueur?.pseudo || 'Archiviste';
}

async function creerEquipe(e) {
    e.target.disabled = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // groupe privé, nom généré ; le salon s'affiche (surPartie)
    } catch (err) {
        erreurBloquante(err);
    }
}

/** Rejoindre une équipe par son code (saisi, ou lu dans le lien d'invitation : `?nvgroupe=`). */
function ecranRejoindre(code = null) {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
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
                alerteDans(formulaire, err);
            }
        },
    },
    el('p', {}, 'Demandez le code de l’équipe à son hôte (6 lettres et chiffres), ou ouvrez le lien qu’il vous a envoyé.'),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Code de l’équipe'),
        el('input', { class: 'nv-saisie ao-code', name: 'code', required: true, maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code || '' })),
    el('div', { class: 'ao-choix' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Rejoindre'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => ecranAccueil() }, 'Retour')));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}
