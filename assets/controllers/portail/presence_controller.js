import { Controller } from '@hotwired/stimulus';
import { api, estUnCompte, publierPresence, textesPresence } from '../../portail/navinum.js';
import { nombreAu, phrasePresence } from '../../portail/presence.js';
import { jeuxOuverts } from '../../portail/retour.js';

/*
 * « En ce moment » (#400) : la page compte parmi les présents (api.presence.suivre, avec son exposition) et affiche
 * les nombres reçus dans ses cibles `nombre` :
 *   data-lieu="musee" | "exposition:<id>" | "etape:<id>" (les autres joueurs, jamais soi-même, #703) ; un enfant [data-n] reçoit le nombre, un enfant
 *   [data-phrase] « 12 joueurs ici » dans les mots du musée (#504), dans le mode de la page ou celui de son exposition
 *   (`data-mode`, à l'accueil, #313). La cible est cachée quand personne n'est là ou que le serveur ne
 *   sait pas (disponible: false).
 * Pour un compte connecté (et seulement si la page en a l'usage, valeur `visibles`), elle lit aussi les visiteurs qui
 * se montrent, au plus toutes les 15 s, pour la présentation des jeux. Les contrôleurs des pages lisent l'état partagé
 * (etatPresence, événement portail:presence).
 */
const LECTURE_VISIBLES = 15000;

export default class extends Controller {
    static targets = ['nombre'];
    static values = { exposition: String, visibles: Boolean };

    connect() {
        this.lu = 0;
        this.arreter = api.presence.suivre({ exposition: this.expositionValue || null, lancements: () => jeuxOuverts() }, (nombres) => {
            this.afficherNombres(nombres);
            publierPresence({ nombres });
            this.lireVisibles();
        });
    }

    disconnect() {
        this.arreter?.();
        clearTimeout(this.minuterie);
    }

    afficherNombres(nombres) {
        this.nombreTargets.forEach((el) => {
            const [type, id] = (el.dataset.lieu || 'musee').split(':');
            const n = nombreAu(nombres, type, id);
            el.hidden = n === 0;
            const nombre = el.querySelector('[data-n]');
            if (nombre) nombre.textContent = String(n);
            const phrase = el.querySelector('[data-phrase]');
            if (phrase) phrase.textContent = phrasePresence(textesPresence(el.dataset.mode), type, n);
        });
    }

    /** Visiteurs qui se montrent : comptes seulement, pas plus d'une lecture toutes les 15 s. */
    lireVisibles() {
        if (!this.visiblesValue || !estUnCompte() || this.minuterie) return;
        const attente = Math.max(0, this.lu + LECTURE_VISIBLES - Date.now());
        this.minuterie = setTimeout(async () => {
            this.minuterie = null;
            this.lu = Date.now();
            try {
                const visibles = await api.presence.visibles({ exposition: this.expositionValue || undefined });
                publierPresence({ visibles });
            } catch (e) {
                // Liste indisponible (jeton expiré, trop de requêtes) : la page garde les nombres
            }
        }, attente);
    }
}
