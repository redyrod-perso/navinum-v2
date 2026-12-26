import { Controller } from '@hotwired/stimulus';
import { api, SUR_POSTE } from '../../portail/navinum.js';
import { demanderPseudo, suites } from '../../portail/poste.js';

/*
 * Écran de connexion du portail (#89) : invité (pseudo), compte (e-mail + mot de passe, création), fournisseurs
 * OAuth. Une fois connecté, retour à la page demandée (`?retour=` : ce site, ou un interactif de son sous-domaine,
 * #118) ou à l'accueil. Retour vers un interactif lancé (`?nv=`) : le joueur est d'abord rattaché au lancement, pour
 * que l'interactif puisse le récupérer (il ne voit pas le stockage de ce site). Interactif ouvert directement, sans
 * `?nv=` (#173) : un lancement sans étape est créé pour lui remettre le joueur.
 *
 * Invité d'un jeu qui crée son compte (`?invite=1`, #677) : son lancement (`?nv=` de `retour`) dit qui il est, et le remet au moment
 * de créer le compte. Seul « Créer un compte » est proposé : une autre connexion laisserait sa progression derrière lui.
 *
 * Écran du musée (#5) : badge, pseudo au clavier de l'écran ou compte par e-mail. Les fournisseurs n'y sont pas proposés : ils
 * garderaient leur propre session dans ce navigateur partagé.
 */
export default class extends Controller {
    static targets = ['erreur', 'fournisseurs', 'titre', 'intro', 'jouer', 'compte', 'creation', 'invite'];
    static values = { interactifs: String, retour: String };

    async connect() {
        // Lien vers une rubrique repliée : /connexion#connexion-compte, /connexion#connexion-creer
        const rubrique = [...this.element.querySelectorAll('details')].find(({ id }) => window.location.hash === `#${id}`);
        if (rubrique) rubrique.open = true;
        // Changement de joueur demandé par un interactif (« Ce n'est pas moi ») : le joueur de ce site est déconnecté,
        // puis la page se recharge sans le paramètre (en-tête du portail à jour)
        const adresse = new URL(window.location.href);
        if (adresse.searchParams.get('changer') === '1') {
            adresse.searchParams.delete('changer');
            suites.fin = adresse.toString();
            try { await api.auth.deconnecter(); } catch { /* déjà déconnecté */ }
            window.location.replace(adresse.toString());
            return;
        }
        if (!SUR_POSTE && !this.retourValue && adresse.searchParams.get('invite') === '1' && await this.accueillirInvite()) return;
        // Envoyé par un interactif : un badge passé ici y ramène, au lieu d'ouvrir la destination de l'écran
        if (SUR_POSTE && this.estInteractif(this.cheminDeRetour(this.retourDemande()))) suites.connexion = () => this.partir();
        try {
            // Retour d'un fournisseur OAuth (#navinum-oauth=…) : terminer la connexion
            if (await api.auth.retourConnexion()) return this.partir();
            // Envoyé par un interactif alors que le joueur est déjà connecté ici : il lui est remis tout de suite (#173)
            const retour = this.retourDemande();
            if (retour && this.estInteractif(this.cheminDeRetour(retour)) && await api.auth.reprendre()) return this.partir();
        } catch (error) {
            this.afficherErreur(error);
        }
        if (SUR_POSTE) return;
        try {
            for (const f of await api.auth.fournisseursOAuth()) {
                const bouton = document.createElement('button');
                bouton.type = 'button';
                bouton.className = 'nv-bouton nv-bouton--large';
                bouton.textContent = `Continuer avec ${f.libelle}`;
                bouton.addEventListener('click', () => this.essayer(() => api.auth.connecter({ mode: 'oauth', fournisseur: f.nom })));
                this.fournisseursTarget.append(bouton);
            }
        } catch {
            // Sans fournisseur joignable : les autres modes restent disponibles
        }
    }

    /** Invité venu d'un jeu (#677). Rend faux si le lancement n'est pas celui d'un invité (déjà un compte) : écran habituel. */
    async accueillirInvite() {
        const retour = this.cheminDeRetour(this.retourDemande());
        const lancement = this.estInteractif(retour) ? new URL(retour).searchParams.get('nv') : null;
        if (!lancement) return false;
        this.jouerTarget.hidden = true;
        this.compteTarget.hidden = true;
        try {
            const visiteur = (await api.launch(lancement))?.visiteur;
            if (visiteur?.anonyme !== true) {
                this.jouerTarget.hidden = false;
                this.compteTarget.hidden = false;
                return false;
            }
            this.titreTarget.textContent = 'Crée ton compte';
            this.introTarget.textContent = `${visiteur.pseudo}, ta progression, tes points et tes médailles sont gardés dans ton compte.`;
            this.creationTarget.querySelector('[name=pseudo]').value = visiteur.pseudo;
            this.creationTarget.open = true;
            this.inviteTarget.hidden = false;
            this.transfert = true;
        } catch (error) {
            this.creationTarget.hidden = true; // sans l'invité, ce serait un compte vide
            this.afficherErreur(error);
        }
        return true;
    }

    /** L'invité du jeu, demandé une seule fois : gardé si le formulaire est à corriger. Undefined hors de ce cas. */
    async inviteDuJeu() {
        if (this.transfert) this.joueurInvite ??= await api.auth.inviteDuLancement();
        return this.joueurInvite;
    }

    invite(event) {
        event.preventDefault();
        const pseudo = new FormData(event.target).get('pseudo');
        this.essayer(() => api.auth.connecter({ pseudo }));
    }

    /** « Jouer sans badge » : un pseudo, tapé au clavier de l'écran. */
    sansBadge() {
        demanderPseudo({
            valider: async (pseudo) => {
                await api.auth.connecter({ pseudo });
                await this.partir();
            },
        });
    }

    compte(event) {
        event.preventDefault();
        const donnees = new FormData(event.target);
        this.essayer(() => api.auth.connecter({ mode: 'compte', email: donnees.get('email'), motDePasse: donnees.get('motDePasse') }));
    }

    /** Inscription courte (#91) : e-mail, mot de passe, pseudo, conditions d'utilisation ; le reste dans « Mon profil ». */
    creer(event) {
        event.preventDefault();
        const donnees = new FormData(event.target);
        this.essayer(async () => api.auth.creerCompte({
            invite: await this.inviteDuJeu(),
            email: donnees.get('email'),
            motDePasse: donnees.get('motDePasse'),
            pseudo: donnees.get('pseudo') || undefined,
            conditions: donnees.get('conditions') === 'on',
        }));
    }

    /** Vers la page « Mot de passe oublié », avec l'adresse déjà saisie et la page où revenir. */
    oublie(event) {
        const lien = new URL(event.currentTarget.href, window.location.origin);
        // Adresse saisie dans « J'ai un compte », la rubrique du lien (pas celle de la création)
        const email = event.currentTarget.closest('form').querySelector('input[name=email]').value;
        if (email) lien.searchParams.set('email', email);
        const retour = this.retourDemande();
        if (retour) lien.searchParams.set('retour', this.cheminDeRetour(retour));
        event.currentTarget.href = lien.pathname + lien.search;
    }

    async essayer(action) {
        this.cacher();
        try {
            await action();
            this.partir();
        } catch (error) {
            this.afficherErreur(error);
        }
    }

    /** Page où revenir : `?retour=` s'il désigne ce site ou un interactif, sinon l'accueil. */
    async partir() {
        const destination = this.cheminDeRetour(this.retourDemande());
        let adresse = destination;
        const lancement = this.estInteractif(destination) ? new URL(destination).searchParams.get('nv') : null;
        if (lancement) {
            try {
                // Rattache le joueur au lancement : l'interactif le récupérera (api.auth.reprendre)
                await api.launch(lancement);
                await api.auth.reprendre();
            } catch {
                // Jamais bloquant : l'interactif proposera de se connecter
            }
        } else if (this.estInteractif(destination)) {
            // Interactif ouvert directement, sans lancement (#173) : un lancement sans étape lui remet le joueur, et
            // l'adresse garde ses paramètres (invitation, partie ouverte, #503)
            const id = new URL(destination).pathname.match(/\/interactifs\/([0-9a-f-]{36})\//i)?.[1];
            try {
                adresse = (id && await api.portail.lancerInteractif(id, { depuis: destination })) || destination;
            } catch {
                // Jamais bloquant : l'interactif s'arrête (exigerJoueur) au lieu de boucler
            }
        }
        // Écran du musée : « Retour » ne ramène pas à l'écran de connexion
        if (SUR_POSTE) window.location.replace(adresse);
        else window.location.assign(adresse);
    }

    /** Page où revenir demandée : celle de la popin (#317, page en cours), sinon `?retour=` de l'adresse. */
    retourDemande() {
        return this.retourValue || new URLSearchParams(window.location.search).get('retour');
    }

    /** L'adresse est-elle une page du sous-domaine des interactifs (#118) ? */
    estInteractif(adresse) {
        try {
            return Boolean(this.interactifsValue) && new URL(adresse).origin === new URL(this.interactifsValue).origin;
        } catch {
            return false;
        }
    }

    /** Page désignée par `retour` (chemin de ce site, ou adresse d'un interactif), sinon « / ». */
    cheminDeRetour(retour) {
        try {
            const url = new URL(retour || '/', window.location.origin);
            if (url.origin === window.location.origin && !url.pathname.startsWith('/connexion')) return url.pathname + url.search + url.hash;
            if (this.estInteractif(url.href)) return url.href;
        } catch {
            // adresse invalide : accueil
        }
        return '/';
    }

    afficherErreur(error) {
        const info = window.NavinumAPI.erreurs.decrire(error);
        this.erreurTarget.textContent = `${info.titre} : ${info.message}`;
        this.erreurTarget.hidden = false;
        this.erreurTarget.scrollIntoView({ block: 'nearest' }); // les rubriques sont plus bas que le message
    }

    cacher() {
        this.erreurTarget.hidden = true;
    }
}
