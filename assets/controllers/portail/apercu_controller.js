import { Controller } from '@hotwired/stimulus';
import { publierPresence, textesPresence } from '../../portail/navinum.js';
import { ecrireNombres } from '../../portail/presence.js';

/*
 * Page du portail montrée dans un cadre de l'admin (#819, #820) : aucun lien n'y est suivi. Ce qui est touché est annoncé à la page qui
 * l'encadre, `navinum:apercu-touche` avec un de : `etape`, `exposition` (et `question` : la sienne), `presence` (nombre de joueurs),
 * `accueil` (retour). Elle peut demander d'aller devant un jeu (`navinum:apercu-montrer`, `{ etape }`). Même origine des deux côtés, vérifiée.
 * `data-apercu-joueurs` sur <body> : des nombres d'exemple, dans les mots du musée ; personne n'est compté.
 */
/** Joueurs d'exemple, scène après scène : un seul, plusieurs, personne. */
const EXEMPLES = [12, 1, 5, 0, 3];

export default class extends Controller {
    connect() {
        this.ecouteur = new AbortController();
        const { signal } = this.ecouteur;
        // Avant les contrôleurs de la page : ils ne voient pas le clic
        window.addEventListener('click', (event) => this.toucher(event), { capture: true, signal });
        window.addEventListener('submit', (event) => event.preventDefault(), { capture: true, signal });
        window.addEventListener('toggle', ({ target }) => this.ouvrirQuestion(target), { capture: true, signal });
        window.addEventListener('message', (event) => this.montrer(event), { signal });
        if (document.body.dataset.apercuJoueurs !== undefined) this.montrerDesJoueurs();
    }

    disconnect() {
        this.ecouteur.abort();
    }

    annoncer(quoi) {
        if (window.parent !== window) window.parent.postMessage({ type: 'navinum:apercu-touche', ...quoi }, window.location.origin);
    }

    toucher(event) {
        const lien = event.target.closest?.('a[href]');
        if (!lien) {
            const depart = event.target.closest?.('.portail-carrefour')?.closest('[data-exposition]');
            if (depart) this.annoncer({ exposition: depart.dataset.exposition });
            return;
        }
        if (lien.getAttribute('href').startsWith('#')) return;
        event.preventDefault();
        event.stopPropagation();
        const etape = lien.dataset.etapeId ?? lien.dataset.jeu?.replace(/^jeu-/, '');
        const exposition = (lien.closest('[data-exposition]') ?? lien.querySelector('[data-exposition]'))?.dataset.exposition;
        if (etape) this.annoncer({ etape });
        else if (lien.matches('.portail-accueil-presents')) this.annoncer({ presence: true });
        else if ('/' === lien.pathname) this.annoncer({ accueil: true });
        else if (exposition) this.annoncer({ exposition });
    }

    /** Question ouverte par le visiteur, et non par la page (`data-apercu-ouverte`, accueil_controller). */
    ouvrirQuestion(details) {
        const question = details.closest?.('[data-question]');
        if (!question || !details.open) return;
        if (details.dataset.apercuOuverte !== undefined) delete details.dataset.apercuOuverte;
        else this.annoncer({ exposition: question.dataset.question, question: true });
    }

    /** Nombres d'exemple, une fois la page prête à les dessiner. */
    montrerDesJoueurs() {
        const lieux = { expositions: {}, etapes: {} };
        document.querySelectorAll('.portail-scene[data-exposition], .portail-scene[data-etape]').forEach(({ dataset }, i) => {
            const [type, id] = dataset.exposition ? ['expositions', dataset.exposition] : ['etapes', dataset.etape];
            lieux[type][id] = EXEMPLES[i % EXEMPLES.length];
        });
        const ici = document.querySelector('.portail-accueil--expo')?.dataset.exposition;
        if (ici) lieux.expositions[ici] = EXEMPLES[0];
        const nombres = { disponible: true, musee: 27, ...lieux };
        ecrireNombres(document.querySelectorAll('[data-portail--presence-target="nombre"]'), nombres, textesPresence);
        publierPresence({ nombres });
    }

    montrer({ source, origin, data }) {
        if (source !== window.parent || origin !== window.location.origin || data?.type !== 'navinum:apercu-montrer') return;
        const page = document.querySelector('[data-controller~="portail--exposition"]');
        this.application.getControllerForElementAndIdentifier(page, 'portail--exposition')?.montrerJeu(data.etape);
    }
}
