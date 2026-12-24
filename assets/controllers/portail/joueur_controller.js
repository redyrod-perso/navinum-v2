import { Controller } from '@hotwired/stimulus';
import { api, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Joueur du portail (#88) : en-tête (XP, avatar dessiné #404 ou « Se connecter ») et salutation de l'accueil. Le joueur
 * est celui conservé sur l'appareil par @navinum/api ; sans joueur, la page reste celle d'un visiteur non connecté,
 * déjà rendue par le serveur.
 */
export default class extends Controller {
    static targets = ['xp', 'avatar', 'menu', 'menuNom', 'connexion', 'salut'];

    async connect() {
        const joueur = api.auth.joueur();
        const progression = joueur ? await progressionDuJoueur() : null;
        if (!joueur || !progression) return;
        this.menuTarget.hidden = false;

        if (this.hasSalutTarget) this.salutTarget.textContent = `Bonjour ${joueur.pseudo}`;
        this.xpTarget.textContent = `${progression.totalXp} XP`;
        this.xpTarget.hidden = false;
        this.afficherAvatar(joueur);
        // Avatar ou pseudo changés depuis « Mon profil » (#404) : l'en-tête suit
        this.desabonner = api.auth.onChange((j) => { if (j) this.afficherAvatar(j); });
        this.connexionTarget.hidden = true;
    }

    disconnect() {
        this.desabonner?.();
    }

    /** Avatar de l'en-tête : dessiné d'après ses réglages (#404), sinon l'avatar de la galerie, sinon l'initiale. */
    afficherAvatar(joueur) {
        this.menuNomTarget.textContent = `Connecté : ${joueur.pseudo}`;
        if (joueur.avatarReglages) {
            this.avatarTarget.innerHTML = window.NavinumAPI.avatar.dessinerAvatar(joueur.avatarReglages);
        } else if (joueur.avatar) {
            const image = document.createElement('img');
            image.src = `/theme/avatars/${joueur.avatar}.svg`;
            image.alt = '';
            this.avatarTarget.replaceChildren(image);
        } else {
            this.avatarTarget.textContent = (joueur.pseudo || '?').charAt(0).toUpperCase();
        }
    }

    /** Déconnexion : session de l'appareil révoquée, retour à l'accueil non connecté. */
    async deconnecter() {
        await api.auth.deconnecter();
        window.location.assign('/');
    }
}
