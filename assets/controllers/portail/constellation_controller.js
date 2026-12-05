import { Controller } from '@hotwired/stimulus';

/*
 * Page d'une exposition en arbre (#317) : un clic sur un parcours replie ou déplie ses interactifs, un clic sur
 * l'exposition replie ou déplie ses parcours (et, avec eux, leurs interactifs). L'état est porté par aria-expanded.
 */
export default class extends Controller {
    static targets = ['exposition', 'parcours', 'trait', 'branche'];

    basculerParcours(event) {
        this.basculer(event.currentTarget);
    }

    basculerExposition(event) {
        this.basculer(event.currentTarget);
    }

    basculer(bouton) {
        bouton.setAttribute('aria-expanded', String(bouton.getAttribute('aria-expanded') !== 'true'));
        this.appliquer();
    }

    appliquer() {
        const ouverte = this.expositionTarget.getAttribute('aria-expanded') === 'true';
        const deplies = new Set(this.parcoursTargets.filter((p) => p.getAttribute('aria-expanded') === 'true').map((p) => p.dataset.parcours));
        [...this.parcoursTargets, ...this.traitTargets].forEach((el) => el.classList.toggle('portail-replie', !ouverte));
        this.brancheTargets.forEach((el) => el.classList.toggle('portail-replie', !ouverte || !deplies.has(el.dataset.branche)));
    }
}
