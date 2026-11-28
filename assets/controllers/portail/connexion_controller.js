import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';

/*
 * Écran de connexion du portail (#89) : invité (pseudo), compte (e-mail + mot de passe, création), fournisseurs
 * OAuth. Une fois connecté, retour à la page demandée (`?retour=`, même site uniquement) ou à l'accueil.
 */
export default class extends Controller {
    static targets = ['erreur', 'info', 'fournisseurs'];

    async connect() {
        try {
            // Retour d'un fournisseur OAuth (#navinum-oauth=…) : terminer la connexion
            if (await api.auth.retourConnexion()) return this.partir();
        } catch (error) {
            this.afficherErreur(error);
        }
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

    invite(event) {
        event.preventDefault();
        const pseudo = new FormData(event.target).get('pseudo');
        this.essayer(() => api.auth.connecter({ pseudo }));
    }

    compte(event) {
        event.preventDefault();
        const donnees = new FormData(event.target);
        const identifiants = { email: donnees.get('email'), motDePasse: donnees.get('motDePasse') };
        this.essayer(() => (event.submitter?.value === 'creer'
            ? api.auth.creerCompte(identifiants)
            : api.auth.connecter({ mode: 'compte', ...identifiants })));
    }

    async oublie() {
        const email = this.element.querySelector('input[name=email]').value;
        this.cacher();
        try {
            const { message } = await api.auth.motDePasseOublie(email);
            this.infoTarget.textContent = message;
            this.infoTarget.hidden = false;
        } catch (error) {
            this.afficherErreur(error);
        }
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

    /** Page où revenir : `?retour=` s'il désigne ce site, sinon l'accueil. */
    partir() {
        const retour = new URLSearchParams(window.location.search).get('retour');
        let cible = '/';
        try {
            const url = new URL(retour || '/', window.location.origin);
            if (url.origin === window.location.origin && url.pathname !== '/connexion') cible = url.pathname + url.search + url.hash;
        } catch {
            // adresse invalide : accueil
        }
        window.location.assign(cible);
    }

    afficherErreur(error) {
        const info = window.NavinumAPI.erreurs.decrire(error);
        this.erreurTarget.textContent = `${info.titre} : ${info.message}`;
        this.erreurTarget.hidden = false;
    }

    cacher() {
        this.erreurTarget.hidden = true;
        this.infoTarget.hidden = true;
    }
}
