/*
 * Accueil (#433) : les écrans communs d'entrée en partie de la librairie (`api.multijoueur.entree`, #426) : créer une
 * partie, la rejoindre par son code à 4 caractères ou par le lien partagé, jouer seul, salle d'attente, lancement.
 * Le jeu n'a ni liste de groupes ni salle d'attente à lui. Sur une borne, il demande d'abord le nom du joueur.
 */
import { el } from '../affichage/dom.js';
import { api, app, etatLocal } from '../etat.js';
import { agir } from '../jeu/actions.js';
import { afficher, afficherPage, alerte } from './commun.js';

/** Écrans communs, créés une fois pour la partie de la page et affichés à nouveau à chaque retour à l'accueil. */
function entree() {
    etatLocal.entree ??= api.multijoueur.entree(etatLocal.partie, {
        nom: () => etatLocal.pseudo, // vide : le pseudo du joueur connecté
        // « Lancer la partie » (créateur) : l'épreuve est la liste des énigmes ; le serveur vérifie chaque réponse
        lancer: async (partie) => {
            await partie.demarrer(null, { epreuve: '/enigmes' });
            const etat = partie.etat();
            api.gamification.evenement('enigmes.demarrees', { joueurs: etat.joueurs.length, groupe: etat.groupe }).catch(() => null);
        },
        seulChoisi: () => jouerSeul(), // x-navinum.joueurs.seul du manifeste
    });
    return etatLocal.entree;
}

/** « Jouer seul » : la partie est créée puis lancée aussitôt (erreurs affichées par les écrans communs). */
async function jouerSeul() {
    await entree().creer();
    if (etatLocal.partie.etat().etape === 'lobby') await entree().lancer();
}

/** Mode borne : le nom du joueur, saisi sur place (rien n'est conservé sur l'appareil), avant les écrans communs. */
function ecranNom() {
    afficher(el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: (e) => {
            e.preventDefault();
            const pseudo = String(new FormData(e.target).get('pseudo') || '').trim();
            agir(async () => {
                await api.auth.connecter({ pseudo, memoriser: false });
                etatLocal.pseudo = pseudo;
            });
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    alerte(),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', disabled: etatLocal.occupe }, 'Continuer')));
}

/** Écrans communs affichés dans la page ? (chaque changement de la partie redessine : ils se suivent seuls) */
function entreeAffichee() {
    return Boolean(etatLocal.zoneEntree && app.contains(etatLocal.zoneEntree));
}

/**
 * Accueil et salle d'attente : les écrans communs en pleine page, la présentation du jeu dessous, visible seulement
 * avec le premier choix (créer, rejoindre, jouer seul).
 */
export function ecranAccueil() {
    if (etatLocal.config.modeBorne && !etatLocal.pseudo) return ecranNom();
    if (entreeAffichee()) return undefined;
    const zone = el('div', { class: 'en-entree' });
    const presentation = el('section', { class: 'nv-panneau nv-pile en-presentation' },
        el('p', {}, 'Résolvez les énigmes avant les autres, ou tous ensemble.'),
        etatLocal.memoire.record > 0 ? el('p', { class: 'nv-doux' }, `Votre record : ${etatLocal.memoire.record}`) : null);
    afficherPage(zone, presentation);
    app.classList.add('en-page--entree'); // les écrans communs occupent toute la page, sans titre ni marges du jeu
    const commun = entree();
    const retirerVue = commun.afficher(zone);
    const suivre = (vue) => { presentation.hidden = vue.ecran !== 'choix'; };
    const arret = commun.onChange(suivre);
    suivre(commun.modele());
    etatLocal.zoneEntree = zone;
    etatLocal.retirerEntree = () => { retirerVue(); arret(); };
    return undefined;
}

/** Entrée par le lien partagé (`?nvgroupe=<code>`), une fois l'accueil affiché. @returns {Promise<boolean>} */
export function entrerParLien() {
    return entree().demarrer();
}
