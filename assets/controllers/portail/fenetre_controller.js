import { Controller } from '@hotwired/stimulus';

/*
 * « Se connecter » en popin (#317) : le lien de l'en-tête ouvre l'écran de connexion par-dessus la page en cours,
 * avec un bouton Fermer (aussi Échap et un clic sur le fond). L'écran n'est créé qu'à la première ouverture : son
 * contrôleur (portail--connexion) interroge l'API, inutile à chaque page. Au retour d'un fournisseur OAuth sur la
 * page (#navinum-oauth=…), la popin s'ouvre d'elle-même pour terminer la connexion.
 */
export default class extends Controller {
    static targets = ['connexion', 'modele'];

    connect() {
        if (this.hasConnexionTarget && window.location.hash.includes('navinum-oauth')) this.afficher();
    }

    ouvrirConnexion(event) {
        // Pas de popin sur la page /connexion elle-même : le lien suit son cours
        if (!this.hasConnexionTarget) return;
        event.preventDefault();
        this.afficher();
    }

    afficher() {
        const fenetre = this.connexionTarget;
        if (this.hasModeleTarget) {
            this.modeleTarget.replaceWith(this.modeleTarget.content.cloneNode(true));
        }
        fenetre.classList.remove('portail-popin--ferme');
        if (!fenetre.open) fenetre.showModal();
    }

    fermer() {
        const fenetre = this.connexionTarget;
        if (!fenetre.open) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return fenetre.close();
        fenetre.classList.add('portail-popin--ferme');
        const fin = (event) => {
            if (event.target !== fenetre) return;
            fenetre.removeEventListener('animationend', fin);
            fenetre.classList.remove('portail-popin--ferme');
            fenetre.close();
        };
        fenetre.addEventListener('animationend', fin);
    }

    /** Clic sur le fond (hors de la fenêtre) : fermeture. */
    clicFond(event) {
        if (event.target === this.connexionTarget) this.fermer();
    }

    /** Échap : fermeture animée plutôt que la fermeture sèche du navigateur. */
    annuler(event) {
        event.preventDefault();
        this.fermer();
    }
}
