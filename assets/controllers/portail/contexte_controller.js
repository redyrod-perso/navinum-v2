import { Controller } from '@hotwired/stimulus';

/*
 * En-tête d'une page d'exposition (#317) : quand il a défilé sous l'en-tête du portail, la classe `portail--contexte`
 * sur <body> fait apparaître le titre de l'exposition et le retour dans l'en-tête du portail (animation en CSS).
 */
export default class extends Controller {
    connect() {
        const bandeau = document.querySelector('body > .portail-entete');
        const hauteur = bandeau ? bandeau.offsetHeight : 0;
        this.observateur = new IntersectionObserver(([entree]) => {
            document.body.classList.toggle('portail--contexte', !entree.isIntersecting && entree.boundingClientRect.top < hauteur);
        }, { rootMargin: `-${hauteur}px 0px 0px 0px` });
        this.observateur.observe(this.element);
    }

    disconnect() {
        this.observateur?.disconnect();
        document.body.classList.remove('portail--contexte');
    }
}
