import { Controller } from '@hotwired/stimulus';
import { borner, melanger } from '../../portail/chemin/outils.js';
import { api, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Joueur du portail (#88) : en-tête (XP, avatar dessiné #404 ou « Se connecter ») et salutation de l'accueil. Le joueur
 * est celui conservé sur l'appareil par @navinum/api ; sans joueur, la page reste celle d'un visiteur non connecté,
 * déjà rendue par le serveur. L'en-tête est aussi sur la présentation d'un jeu (#704) : chaque cible peut y être deux fois.
 */
/** Au retour d'une partie (#602), l'XP monte quand la médaille est tombée : attente, puis durée (ms). */
const ATTENTE_XP = 1600;
const DUREE_XP = 1000;

export default class extends Controller {
    static targets = ['xp', 'avatar', 'menu', 'menuNom', 'connexion', 'salut'];

    async connect() {
        const joueur = api.auth.joueur();
        const progression = joueur ? await progressionDuJoueur() : null;
        if (!joueur || !progression) return;
        for (const menu of this.menuTargets) menu.hidden = false;

        if (this.hasSalutTarget) this.salutTarget.textContent = `Bonjour ${joueur.pseudo}`;
        this.afficherXp(progression);
        for (const xp of this.xpTargets) xp.hidden = false;
        this.afficherAvatar(joueur);
        // Avatar ou pseudo changés depuis « Mon profil » (#404) : l'en-tête suit
        this.desabonner = api.auth.onChange((j) => { if (j) this.afficherAvatar(j); });
        for (const lien of this.connexionTargets) lien.hidden = true; // absent de l'écran de connexion (#688)
    }

    disconnect() {
        this.desabonner?.();
        cancelAnimationFrame(this.montee);
    }

    /** XP du joueur ; au retour d'une partie, il monte depuis sa valeur d'avant. */
    afficherXp({ totalXp, gains }) {
        const avant = totalXp - (gains?.xp ?? 0);
        const depart = performance.now() + ATTENTE_XP;
        const image = (heure) => {
            const part = borner((heure - depart) / DUREE_XP);
            const texte = `${Math.round(melanger(avant, totalXp, part)).toLocaleString('fr-FR')} XP`;
            for (const xp of this.xpTargets) xp.textContent = texte;
            if (part < 1) this.montee = requestAnimationFrame(image);
        };
        const direct = avant === totalXp || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        image(direct ? Infinity : performance.now());
    }

    /** Avatar de l'en-tête : dessiné d'après ses réglages (#404), sinon l'avatar de la galerie, sinon l'initiale. */
    afficherAvatar(joueur) {
        for (const nom of this.menuNomTargets) nom.textContent = `Connecté : ${joueur.pseudo}`;
        for (const bouton of this.avatarTargets) {
            if (joueur.avatarReglages) {
                bouton.innerHTML = window.NavinumAPI.avatar.dessinerAvatar(joueur.avatarReglages);
            } else if (joueur.avatar) {
                bouton.replaceChildren(Object.assign(document.createElement('img'), { src: `/theme/avatars/${joueur.avatar}.svg`, alt: '' }));
            } else {
                bouton.textContent = (joueur.pseudo || '?').charAt(0).toUpperCase();
            }
        }
    }

    /** Déconnexion : session de l'appareil révoquée, retour à l'accueil non connecté. */
    async deconnecter() {
        await api.auth.deconnecter();
        window.location.assign('/');
    }
}
