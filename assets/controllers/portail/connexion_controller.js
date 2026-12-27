import { Controller } from '@hotwired/stimulus';
import { api, SUR_POSTE } from '../../portail/navinum.js';
import { demanderPseudo, suites } from '../../portail/poste.js';
import { noterOuvert, suivrePartie } from '../../portail/retour.js';
import { cheminDeRetour, estInteractif, garderInvite, inviteGarde, oublierInvite } from '../../portail/connexion.js';

/*
 * Écran de connexion du portail (#89) : invité (pseudo), compte (e-mail + mot de passe, création), fournisseurs
 * OAuth. Une fois connecté, retour à la page demandée (`?retour=` : ce site, ou un interactif de son sous-domaine,
 * #118) ou à l'accueil. Retour vers un interactif : toujours par un lancement neuf (#173, #681), qui lui remet le joueur (il ne
 * voit pas le stockage de ce site). Du `?nv=` de `retour` ne sont repris que l'étape et l'exposition.
 *
 * Invité d'un jeu (#677, #688) : son lancement (`?nv=` de `retour`) dit qui il est, et le remet au moment de se connecter.
 * - `?invite=1` : il crée son compte, par un fournisseur ou une adresse e-mail, et garde sa progression ;
 * - `?invite=compte` : il en a déjà un. Un fournisseur reçoit quand même l'invité : sans compte existant, il devient ce compte.
 * Un bouton passe de l'un à l'autre. Le joueur du portail n'est pas remis d'office : ce serait revenir en invité.
 *
 * Écran du musée (#5) : badge, pseudo au clavier de l'écran ou compte par e-mail. Les fournisseurs n'y sont pas proposés : ils
 * garderaient leur propre session dans ce navigateur partagé.
 */
export default class extends Controller {
    static targets = ['erreur', 'fournisseurs', 'titre', 'intro', 'jouer', 'compte', 'creation', 'invite', 'fournisseursInvite', 'reprendre'];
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
        const demande = SUR_POSTE || this.retourValue ? null : adresse.searchParams.get('invite');
        // Envoyé par un interactif : un badge passé ici y ramène, au lieu d'ouvrir la destination de l'écran
        if (SUR_POSTE && this.versInteractif()) suites.connexion = () => this.partir();
        let refus = null;
        try {
            // Retour d'un fournisseur OAuth (#navinum-oauth=…) : terminer la connexion
            const joueur = await api.auth.retourConnexion();
            if (joueur) return demande === '1' && this.autreQueLInvite(joueur) ? this.retrouver(joueur) : this.partir();
        } catch (error) {
            refus = error;
        }
        if (demande && await this.accueillirInvite(demande)) {
            if (refus) this.afficherErreur(refus);
            return;
        }
        try {
            if (refus) throw refus;
            // Envoyé par un interactif alors que le joueur est déjà connecté ici : il lui est remis tout de suite (#173). Un invité ne
            // l'est pas à qui veut se connecter à son compte (#688)
            if (this.versInteractif()) {
                const joueur = await api.auth.reprendre();
                if (joueur && (SUR_POSTE || !joueur.anonyme || rubrique !== this.compteTarget)) return this.partir();
            }
        } catch (error) {
            this.afficherErreur(error);
        }
        if (!SUR_POSTE) await this.proposerFournisseurs(this.fournisseursTarget);
    }

    /** Boutons « Continuer avec … » ; l'invité d'un jeu est transmis. */
    async proposerFournisseurs(...cibles) {
        try {
            const fournisseurs = await api.auth.fournisseursOAuth();
            for (const cible of cibles) {
                cible.replaceChildren(...fournisseurs.map((f) => {
                    const bouton = document.createElement('button');
                    bouton.type = 'button';
                    bouton.className = 'nv-bouton nv-bouton--large';
                    bouton.textContent = `Continuer avec ${f.libelle}`;
                    bouton.addEventListener('click', () => this.essayer(bouton, async () => api.auth.connecter({ mode: 'oauth', fournisseur: f.nom, invite: await this.inviteDuJeu() })));
                    return bouton;
                }));
            }
        } catch {
            // Sans fournisseur joignable : les autres modes restent disponibles
        }
    }

    /**
     * Invité venu d'un jeu (#677). Rend faux si le lancement n'est pas celui d'un invité (déjà un compte) : écran habituel.
     * @param {string} demande - `?invite=` de l'adresse
     */
    async accueillirInvite(demande) {
        const nv = this.lancementDuJeu();
        if (!nv) return false;
        this.jouerTarget.hidden = true;
        this.compteTarget.hidden = true;
        try {
            // Lu sans devenir le lancement de cette page : le joueur qui se connecte ici n'y est pas rattaché
            this.lancementInvite = await api.launches.resolve(nv);
            const visiteur = this.lancementInvite?.visiteur;
            if (visiteur?.anonyme !== true) {
                this.jouerTarget.hidden = false;
                this.compteTarget.hidden = false;
                return false;
            }
            this.pseudoInvite = visiteur.pseudo;
            this.creationTarget.querySelector('[name=pseudo]').value = visiteur.pseudo;
            this.inviteTarget.hidden = false;
            this.montrerInvite(demande === 'compte');
            await this.proposerFournisseurs(this.fournisseursInviteTarget, this.fournisseursTarget);
        } catch (error) {
            this.creationTarget.hidden = true; // sans l'invité, ce serait un compte vide
            this.compteTarget.hidden = demande !== 'compte';
            this.afficherErreur(error);
        }
        return true;
    }

    /** Les deux écrans d'un invité (#688) : créer son compte, ou se connecter au sien. */
    montrerInvite(aUnCompte) {
        this.aUnCompte = aUnCompte;
        this.titreTarget.textContent = aUnCompte ? 'Connecte-toi' : 'Crée ton compte';
        this.introTarget.textContent = aUnCompte
            ? 'Tu continues avec ton compte. Les points et les médailles gagnés en invité n’y seront pas ajoutés.'
            : `${this.pseudoInvite}, ta progression, tes points et tes médailles sont gardés dans ton compte.`;
        this.fournisseursInviteTarget.hidden = aUnCompte;
        this.creationTarget.hidden = aUnCompte;
        this.creationTarget.open = !aUnCompte;
        this.compteTarget.hidden = !aUnCompte;
        this.compteTarget.open = aUnCompte;
        this.inviteTarget.textContent = aUnCompte ? 'Créer un compte' : 'J’ai déjà un compte';
    }

    /** « J'ai déjà un compte » ou « Créer un compte » : l'adresse suit, pour un rechargement ou le retour d'un fournisseur. */
    changerInvite() {
        this.cacher();
        this.montrerInvite(!this.aUnCompte);
        const adresse = new URL(window.location.href);
        adresse.searchParams.set('invite', this.aUnCompte ? 'compte' : '1');
        adresse.hash = '';
        window.history.replaceState(window.history.state, '', adresse);
        this.titreTarget.scrollIntoView({ block: 'nearest' });
        this.titreTarget.focus({ preventScroll: true });
    }

    /** Le fournisseur a mené à un autre joueur que l'invité transmis : il avait déjà un compte. */
    autreQueLInvite(joueur) {
        const invite = inviteGarde(this.lancementDuJeu());
        return invite !== null && invite.id !== joueur.id;
    }

    /** Compte existant retrouvé en voulant en créer un (#688) : dit avant de revenir au jeu. */
    retrouver(joueur) {
        for (const cible of [this.jouerTarget, this.compteTarget, this.creationTarget]) cible.hidden = true;
        this.titreTarget.textContent = `Te revoilà, ${joueur.pseudo} !`;
        this.introTarget.textContent = 'Tu avais déjà un compte : tu le retrouves. Les points et les médailles gagnés en invité n’y sont pas ajoutés.';
        // Page rechargée : la connexion est faite, on revient au jeu
        oublierInvite();
        const adresse = new URL(window.location.href);
        adresse.searchParams.delete('invite');
        window.history.replaceState(window.history.state, '', adresse);
        this.reprendreTarget.hidden = false;
        this.reprendreTarget.focus();
        // « Fermer » rouvrirait le jeu avec l'invité : il y ramène comme le bouton
        this.element.closest('.portail-feuille')?.querySelector('.portail-bulle-fermer')?.addEventListener('click', (event) => {
            event.preventDefault();
            this.partir();
        });
    }

    /** L'invité du jeu, remis une seule fois : gardé si la connexion est à recommencer. Undefined hors de ce cas. */
    async inviteDuJeu() {
        if (!this.lancementInvite) return undefined;
        const nv = this.lancementDuJeu();
        try {
            return inviteGarde(nv) ?? garderInvite(nv, await api.auth.inviteDuLancement(this.lancementInvite));
        } catch (error) {
            // Il a déjà un compte : il s'y connecte quand même, sans l'invité
            if (this.aUnCompte && window.NavinumAPI.erreurs.est(error, 'NON_IDENTIFIE')) return undefined;
            throw error;
        }
    }

    invite(event) {
        event.preventDefault();
        const pseudo = new FormData(event.target).get('pseudo');
        this.essayer(event.submitter, () => api.auth.connecter({ pseudo }));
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
        this.essayer(event.submitter, () => api.auth.connecter({ mode: 'compte', email: donnees.get('email'), motDePasse: donnees.get('motDePasse') }));
    }

    /** Inscription courte (#91) : e-mail, mot de passe, pseudo, conditions d'utilisation ; le reste dans « Mon profil ». */
    creer(event) {
        event.preventDefault();
        const donnees = new FormData(event.target);
        this.essayer(event.submitter, async () => api.auth.creerCompte({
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
        if (this.retourDemande()) lien.searchParams.set('retour', this.destination());
        event.currentTarget.href = lien.pathname + lien.search;
    }

    /** Bouton en cours jusqu'à ce que la page s'en aille ; rendu sur un échec. Un second appui est ignoré. */
    async essayer(bouton, action) {
        this.cacher();
        try {
            await api.boutons.occuper(bouton, async () => {
                await action();
                await this.partir();
            }, { texte: 'Connexion…', garder: true });
        } catch (error) {
            this.afficherErreur(error);
        }
    }

    /** « Retour au jeu ». */
    rejouer({ currentTarget }) {
        return api.boutons.occuper(currentTarget, () => this.partir(), { garder: true });
    }

    /** Page où revenir : `?retour=` s'il désigne ce site ou un interactif, sinon l'accueil. */
    async partir() {
        oublierInvite();
        const destination = this.destination();
        let adresse = destination;
        if (this.versInteractif()) {
            // L'adresse garde ses paramètres (invitation, partie ouverte, #503)
            const id = new URL(destination).pathname.match(/\/interactifs\/([0-9a-f-]{36})\//i)?.[1];
            try {
                const lancement = id && await api.portail.relancerInteractif(id, { depuis: destination });
                if (lancement) {
                    adresse = lancement.url;
                    const nv = new URL(adresse).searchParams.get('nv');
                    noterOuvert(api.presence.constructor.repere(nv));
                    if (!SUR_POSTE) suivrePartie(lancement.etape, nv);
                }
            } catch {
                // Jamais bloquant : l'interactif propose de se connecter, ou s'arrête (exigerJoueur) au lieu de boucler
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

    destination() {
        return cheminDeRetour(this.retourDemande(), { site: window.location.origin, interactifs: this.interactifsValue });
    }

    versInteractif() {
        return estInteractif(this.destination(), this.interactifsValue);
    }

    /** Jeton du lancement du jeu d'où l'on vient, ou null. */
    lancementDuJeu() {
        return this.versInteractif() ? new URL(this.destination()).searchParams.get('nv') : null;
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
