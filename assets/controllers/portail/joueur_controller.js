import { Controller } from '@hotwired/stimulus';
import { api, etapesDeLaPage, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Joueur du portail (#88) : en-tête (XP, avatar ou « Se connecter ») et récapitulatif (Reprendre, étapes jouées,
 * médailles, niveau). Le joueur est celui conservé sur l'appareil par @navinum/api ; sans joueur, la page reste
 * celle d'un visiteur non connecté, déjà rendue par le serveur.
 */
export default class extends Controller {
    static targets = ['xp', 'avatar', 'menu', 'menuNom', 'connexion', 'salut', 'recapInvite', 'recapJoueur', 'reprendre', 'reprendreImage',
        'reprendreTitre', 'reprendreDetail', 'joues', 'medailles', 'niveau', 'jauge'];

    async connect() {
        const joueur = api.auth.joueur();
        const progression = joueur ? await progressionDuJoueur() : null;
        if (!joueur || !progression) return;
        this.menuTarget.hidden = false;
        this.menuNomTarget.textContent = `Connecté : ${joueur.pseudo}`;

        if (this.hasSalutTarget) this.salutTarget.textContent = `Bonjour ${joueur.pseudo}`;
        this.xpTarget.textContent = `${progression.totalXp} XP`;
        this.xpTarget.hidden = false;
        if (joueur.avatar) {
            const image = document.createElement('img');
            image.src = `/theme/avatars/${joueur.avatar}.svg`;
            image.alt = '';
            this.avatarTarget.replaceChildren(image);
        } else {
            this.avatarTarget.textContent = (joueur.pseudo || '?').charAt(0).toUpperCase();
        }
        this.connexionTarget.hidden = true;

        if (!this.hasRecapJoueurTarget) return;
        this.recapInviteTarget.hidden = true;
        this.recapJoueurTarget.hidden = false;
        this.jouesTarget.textContent = progression.etapesJouees;
        this.medaillesTarget.textContent = progression.medailles;
        this.niveauTarget.textContent = `N${progression.niveau.numero}`;
        this.jaugeTarget.style.setProperty('--nv-valeur', `${progression.niveau.pourcentage}%`);
        this.jaugeTarget.setAttribute('aria-valuenow', progression.niveau.pourcentage);

        const etape = progression.reprendre ? etapesDeLaPage()[progression.reprendre.etape] : null;
        if (etape && etape.lancable) {
            this.etapeAReprendre = progression.reprendre.etape;
            this.reprendreTitreTarget.textContent = etape.titre;
            this.reprendreDetailTarget.textContent = `${etape.exposition} · ${etape.parcours}`;
            if (etape.image) this.reprendreImageTarget.src = etape.image; else this.reprendreImageTarget.hidden = true;
            this.reprendreTarget.hidden = false;
        }
    }

    /** Déconnexion : session de l'appareil révoquée, retour à l'accueil non connecté. */
    async deconnecter() {
        await api.auth.deconnecter();
        window.location.assign('/');
    }

    async reprendre(event) {
        event.preventDefault();
        if (!this.etapeAReprendre) return;
        this.reprendreTarget.setAttribute('aria-busy', 'true');
        try {
            window.location.href = await api.portail.lancer(this.etapeAReprendre);
        } catch {
            this.reprendreTarget.removeAttribute('aria-busy');
        }
    }
}
