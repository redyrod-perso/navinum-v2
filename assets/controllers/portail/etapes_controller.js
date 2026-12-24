import { Controller } from '@hotwired/stimulus';
import { api, etapesDeLaPage, progressionDuJoueur } from '../../portail/navinum.js';
import { etatJeu } from '../../portail/progression.js';

/*
 * Liste des parcours d'une exposition (#88, #317) : état de chaque étape pour le joueur (terminée ✓, en cours ou à jouer ▶,
 * bientôt ?) et progression de chaque parcours. Une étape est un lien vers sa présentation (#602).
 */
const SIGNES = { termine: '✓', en_cours: '▶', dispo: '▶', verrou: '?' };

export default class extends Controller {
    static targets = ['etape', 'compte'];

    async connect() {
        const progression = api.auth.joueur() ? await progressionDuJoueur() : null;
        if (!progression) return;
        const index = etapesDeLaPage();
        this.etapeTargets.forEach((lien) => {
            const etat = etatJeu(lien.dataset.etapeId, index[lien.dataset.etapeId], progression);
            Object.keys(SIGNES).forEach((e) => lien.classList.toggle(`portail-etape--${e}`, e === etat));
            lien.firstElementChild.textContent = SIGNES[etat];
        });
        // Progression de chaque parcours : « n sur m explorées », coche quand tout est exploré
        this.compteTargets.forEach((compte) => {
            const etapes = JSON.parse(compte.dataset.etapes || '[]');
            if (etapes.length === 0) return;
            const terminees = etapes.filter((id) => progression.etapes[id]?.etat === 'termine').length;
            compte.textContent = `${terminees} sur ${etapes.length} explorée${terminees > 1 ? 's' : ''}${terminees === etapes.length ? ' ✓' : ''}`;
        });
    }
}
