/*
 * Commandes du jeu : les commandes communes de Navinum (`api.commandes`, #427) : flèches, ZQSD ou WASD au clavier,
 * joystick translucide sur un écran tactile ; plus U (annuler) et C (carnet). Maintenir une direction répète le pas
 * (5 pas par seconde) ; au clavier, la dernière direction enfoncée l'emporte. Les commandes ne vivent que pendant le
 * jeu (`brancher()` / `debrancher()`) et ignorent les touches tapées dans un champ ou un panneau ouvert.
 */
import { el } from './dom.js';

/** Intervalle entre deux pas quand une direction est tenue (ms) : 5 pas par seconde. */
export const REPETITION = 200;

/**
 * Prochain pas quand la direction tenue change : un pas tout de suite si elle change (ou reprend), rien si elle reste
 * la même (la répétition s'en charge) ou si plus rien n'est tenu.
 * @param {string|null} avant - Direction tenue jusque-là
 * @param {string|null} maintenant - Direction tenue désormais
 * @returns {string|null}
 */
export function pasImmediat(avant, maintenant) {
    return maintenant && maintenant !== avant ? maintenant : null;
}

export class Commandes {
    /**
     * @param {Object} api - instance de @navinum/api
     * @param {{onPas: (sens: string) => void, onTouche: (touche: string) => boolean}} options - `onTouche` : autre
     *   touche (U…) ; vrai si elle a été prise en compte
     */
    constructor(api, { onPas, onTouche }) {
        this.api = api;
        this.onPas = onPas;
        this.onTouche = onTouche;
        this.communes = null;
        this.tenue = null;
        this.minuteur = null;
        // Joystick placé par le jeu (composant nv-joystick du thème) dans sa zone réservée de l'écran de jeu
        this.joystick = el('div', { class: 'nv-joystick en-joystick', 'aria-hidden': 'true' }, el('span', { class: 'nv-joystick__bouton' }));
        this.autresTouches = (e) => {
            if (e.target.closest?.('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
            if (this.onTouche(e.key.toLowerCase())) e.preventDefault();
        };
    }

    brancher() {
        if (this.communes) return;
        // Entrée reste aux boutons du jeu (touchesAction vide)
        this.communes = this.api.commandes.ecouter({ joystick: this.joystick, touchesAction: [] });
        this.communes.onChange(() => this.suivre());
        window.addEventListener('keydown', this.autresTouches);
    }

    debrancher() {
        window.removeEventListener('keydown', this.autresTouches);
        this.communes?.arreter();
        this.communes = null;
        this.tenue = null;
        this.arreter();
    }

    /** La direction tenue a changé : un pas tout de suite, puis un pas toutes les 200 ms tant qu'elle est tenue. */
    suivre() {
        const sens = this.communes?.directionCardinale() ?? null;
        const pas = pasImmediat(this.tenue, sens);
        this.tenue = sens;
        if (!sens) { this.arreter(); return; }
        if (!pas) return;
        this.onPas(pas);
        this.arreter();
        this.minuteur = setInterval(() => {
            const actuelle = this.communes?.directionCardinale();
            if (actuelle) this.onPas(actuelle);
            else { this.tenue = null; this.arreter(); }
        }, REPETITION);
    }

    arreter() {
        clearInterval(this.minuteur);
        this.minuteur = null;
    }
}
