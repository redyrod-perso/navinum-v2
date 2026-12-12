import { Controller } from '@hotwired/stimulus';
import { api, estUnCompte, pastille, publierPresence } from '../../portail/navinum.js';

/*
 * « En ce moment » (#400) : la page compte parmi les présents (api.presence.suivre, avec son exposition) et affiche
 * les nombres reçus dans ses cibles `nombre` :
 *   data-lieu="musee" | "exposition:<id>" | "interactif:<id>" ; un enfant [data-n] reçoit le nombre, un enfant
 *   [data-mot] le texte data-un ou data-plusieurs. La cible est cachée quand personne n'est là ou que le serveur ne
 *   sait pas (disponible: false).
 * Pour un compte connecté (et seulement si la page en a l'usage, valeur `visibles`), elle lit aussi les visiteurs qui
 * se montrent, au plus toutes les 15 s, pour la section « Ils se montrent en ce moment » de l'accueil et la bulle des
 * jeux. Les autres pages lisent l'état partagé (etatPresence, événement portail:presence).
 */
const LECTURE_VISIBLES = 15000;
const PASTILLES = 5;

export default class extends Controller {
    static targets = ['nombre', 'presents', 'presentsListe', 'visibilite', 'inviter'];
    static values = { exposition: String, visibles: Boolean };

    connect() {
        this.lu = 0;
        this.arreter = api.presence.suivre({ exposition: this.expositionValue || null }, (nombres) => {
            this.afficherNombres(nombres);
            publierPresence({ nombres });
            this.lireVisibles();
        });
        this.preparerSection();
    }

    disconnect() {
        this.arreter?.();
        clearTimeout(this.minuterie);
    }

    afficherNombres(nombres) {
        this.nombreTargets.forEach((el) => {
            const [type, id] = (el.dataset.lieu || 'musee').split(':');
            const n = !nombres.disponible ? 0 : type === 'musee' ? nombres.musee : (nombres[`${type}s`] || {})[id] || 0;
            el.hidden = n === 0;
            const nombre = el.querySelector('[data-n]');
            if (nombre) nombre.textContent = String(n);
            const mot = el.querySelector('[data-mot]');
            if (mot) mot.textContent = n > 1 ? mot.dataset.plusieurs : mot.dataset.un;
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
                this.afficherPresents(visibles);
            } catch (e) {
                // Liste indisponible (jeton expiré, trop de requêtes) : la page garde les nombres
            }
        }, attente);
    }

    /** Section de l'accueil : les visiteurs qui se montrent pour un compte, sinon l'invitation à se connecter. */
    async preparerSection() {
        if (!this.hasPresentsTarget) return;
        const joueur = api.auth.joueur();
        if (!estUnCompte(joueur)) {
            // Invité : il ne peut ni se montrer ni voir qui se montre. Sans joueur, le récapitulatif invite déjà à se connecter
            this.inviterTarget.hidden = !joueur;
            return;
        }
        this.presentsTarget.hidden = false;
        try {
            const profil = await api.auth.profil();
            const visible = profil?.montrerAuxAutres === true;
            this.visibiliteTarget.dataset.visible = String(visible);
            this.visibiliteTarget.querySelector('[data-texte]').textContent = visible
                ? 'Vous êtes visible des autres'
                : 'Les autres ne vous voient pas';
            this.visibiliteTarget.hidden = false;
        } catch (e) {
            // Sans profil, la ligne reste cachée
        }
    }

    afficherPresents({ joueurs, total }) {
        if (!this.hasPresentsListeTarget) return;
        const liste = this.presentsListeTarget;
        if (joueurs.length === 0) {
            const vide = document.createElement('li');
            vide.className = 'portail-presents-vide nv-doux';
            vide.textContent = 'Personne ne se montre en ce moment.';
            liste.replaceChildren(vide);
            return;
        }
        const elements = joueurs.slice(0, PASTILLES).map((j) => {
            const li = document.createElement('li');
            const nom = document.createElement('span');
            nom.className = 'portail-presents-pseudo';
            nom.textContent = j.pseudo;
            li.append(pastille(j), nom);
            return li;
        });
        const autres = Math.max(total, joueurs.length) - PASTILLES;
        if (autres > 0) {
            const li = document.createElement('li');
            li.className = 'portail-presents-autres';
            li.innerHTML = '<span class="portail-pastille portail-pastille--autres"></span><span class="portail-presents-pseudo nv-doux">autres</span>';
            li.firstElementChild.textContent = `+${autres}`;
            elements.push(li);
        }
        liste.replaceChildren(...elements);
    }
}
