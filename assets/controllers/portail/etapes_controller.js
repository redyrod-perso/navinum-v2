import { Controller } from '@hotwired/stimulus';
import { api, etapesDeLaPage, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Chemin des étapes d'une exposition (#88) : état de chaque étape pour le joueur (terminée ✓, en cours, à jouer ▶,
 * bientôt ?), fiche de l'étape choisie et lancement de l'interactif (partie rattachée au joueur connecté).
 */
const ETATS = { termine: ['✓', 'Terminée'], en_cours: ['▶', 'Partie en cours'], dispo: ['▶', 'À jouer'], verrou: ['?', 'Bientôt disponible'] };

export default class extends Controller {
    static targets = ['etape', 'fiche', 'ficheParcours', 'ficheTitre', 'ficheDetail', 'ficheAction', 'ficheErreur'];

    async connect() {
        this.index = etapesDeLaPage();
        this.progression = api.auth.joueur() ? await progressionDuJoueur() : null;
        this.etapeTargets.forEach((bouton) => this.afficherEtat(bouton));
    }

    etat(id) {
        if (!this.index[id]?.lancable) return 'verrou';
        return this.progression?.etapes[id]?.etat || 'dispo';
    }

    afficherEtat(bouton) {
        const etat = this.etat(bouton.dataset.etapeId);
        bouton.className = `portail-etape portail-etape--${etat}`;
        bouton.firstElementChild.textContent = ETATS[etat][0];
    }

    choisir(event) {
        const bouton = event.currentTarget;
        const id = bouton.dataset.etapeId;
        const etape = this.index[id];
        const etat = this.etat(id);
        this.etapeTargets.forEach((b) => b.setAttribute('aria-pressed', String(b === bouton)));
        this.choisie = id;

        const suivi = this.progression?.etapes[id];
        let detail = ETATS[etat][1];
        if (suivi?.etat === 'termine') detail += suivi.meilleurScore !== null ? ` · meilleur score : ${suivi.meilleurScore}` : '';
        if (suivi) detail += ` · ${suivi.parties} partie${suivi.parties > 1 ? 's' : ''}`;

        this.ficheParcoursTarget.textContent = etape.parcours;
        this.ficheTitreTarget.textContent = etape.titre;
        this.ficheDetailTarget.textContent = detail;
        this.ficheActionTarget.hidden = etat === 'verrou';
        this.ficheActionTarget.textContent = { termine: 'Rejouer', en_cours: 'Reprendre' }[etat] || 'Jouer';
        this.ficheErreurTarget.hidden = true;
        this.ficheTarget.hidden = false;
    }

    async jouer() {
        if (!this.choisie) return;
        this.ficheActionTarget.setAttribute('aria-busy', 'true');
        try {
            window.location.href = await api.portail.lancer(this.choisie);
        } catch (error) {
            const info = window.NavinumAPI.erreurs.decrire(error);
            this.ficheErreurTarget.textContent = `${info.titre} : ${info.message}`;
            this.ficheErreurTarget.hidden = false;
            this.ficheActionTarget.removeAttribute('aria-busy');
        }
    }
}
