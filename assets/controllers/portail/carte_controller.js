import { Controller } from '@hotwired/stimulus';
import { api, progressionDuJoueur } from '../../portail/navinum.js';

/*
 * Carte du musée (#88) : pour un joueur connecté, chaque île affiche « n sur m explorées » d'après sa progression.
 */
export default class extends Controller {
    static targets = ['ile', 'progression'];

    async connect() {
        if (!api.auth.joueur()) return;
        const progression = await progressionDuJoueur();
        if (!progression) return;
        this.ileTargets.forEach((ile, i) => {
            const etapes = JSON.parse(ile.dataset.etapes || '[]');
            if (etapes.length === 0) return;
            const terminees = etapes.filter((id) => progression.etapes[id]?.etat === 'termine').length;
            this.progressionTargets[i].textContent = `${terminees} sur ${etapes.length} explorée${terminees > 1 ? 's' : ''}`;
        });
    }
}
