import { Controller } from '@hotwired/stimulus';

/*
 * Page du portail montrée dans un cadre de l'admin (#819) : aucun lien n'y est suivi. Un jeu touché est annoncé à la page qui
 * l'encadre (`navinum:apercu-touche`, `{ etape }`), qui peut demander d'aller devant un jeu (`navinum:apercu-montrer`, `{ etape }`).
 * Même origine des deux côtés, vérifiée.
 */
export default class extends Controller {
    connect() {
        this.ecouteur = new AbortController();
        const { signal } = this.ecouteur;
        // Avant les contrôleurs de la page : ils ne voient pas le clic
        window.addEventListener('click', (event) => this.toucher(event), { capture: true, signal });
        window.addEventListener('submit', (event) => event.preventDefault(), { capture: true, signal });
        window.addEventListener('message', (event) => this.montrer(event), { signal });
    }

    disconnect() {
        this.ecouteur.abort();
    }

    toucher(event) {
        const lien = event.target.closest?.('a[href]');
        if (!lien || lien.getAttribute('href').startsWith('#')) return;
        event.preventDefault();
        event.stopPropagation();
        const etape = lien.dataset.etapeId ?? lien.dataset.jeu?.replace(/^jeu-/, '');
        if (etape && window.parent !== window) window.parent.postMessage({ type: 'navinum:apercu-touche', etape }, window.location.origin);
    }

    montrer({ source, origin, data }) {
        if (source !== window.parent || origin !== window.location.origin || data?.type !== 'navinum:apercu-montrer') return;
        const page = document.querySelector('[data-controller~="portail--exposition"]');
        this.application.getControllerForElementAndIdentifier(page, 'portail--exposition')?.montrerJeu(data.etape);
    }
}
