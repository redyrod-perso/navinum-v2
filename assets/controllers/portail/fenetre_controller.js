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
        // Après les autres contrôleurs : la popin passe devant une fenêtre qu'ils ouvrent aussi à l'arrivée (#602)
        if (this.hasConnexionTarget && window.location.hash.includes('navinum-oauth')) setTimeout(() => this.afficher());
    }

    ouvrirConnexion(event) {
        // Pas de popin sur la page /connexion elle-même : le lien suit son cours
        if (!this.hasConnexionTarget) return;
        event.preventDefault();
        this.afficher(event.params.rubrique);
    }

    /** @param {'compte'|'creer'} [rubrique] - partie de l'écran à déplier ; sinon il reste comme il est */
    afficher(rubrique) {
        const fenetre = this.connexionTarget;
        if (this.hasModeleTarget) {
            this.modeleTarget.replaceWith(this.modeleTarget.content.cloneNode(true));
        }
        // La page a pu changer d'adresse depuis son arrivée (présentation d'un jeu, #602) : on y revient une fois connecté
        const { pathname, search } = window.location;
        fenetre.querySelector('[data-controller="portail--connexion"]').setAttribute('data-portail--connexion-retour-value', pathname + search);
        fenetre.classList.remove('portail-popin--ferme');
        if (!fenetre.open) fenetre.showModal();
        const choisie = rubrique && fenetre.querySelector(`#connexion-${rubrique}`);
        if (!choisie) return;
        for (const partie of fenetre.querySelectorAll('details.portail-rubrique')) partie.open = partie === choisie;
        choisie.scrollIntoView({ block: 'nearest' });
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
