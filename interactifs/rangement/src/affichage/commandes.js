/*
 * Commandes du jeu : croix tactile (4 boutons) et clavier (flèches ou ZQSD, U annuler, C carnet). Maintenir une
 * direction répète le pas (5 pas par seconde) ; la dernière direction enfoncée l'emporte. L'écouteur clavier ne vit que
 * pendant le jeu (`brancher()` / `debrancher()`) et ignore les touches tapées dans un champ ou un panneau ouvert.
 */
import { el } from './dom.js';

/** Intervalle entre deux pas quand une direction est tenue (ms) : 5 pas par seconde. */
export const REPETITION = 200;

const TOUCHES = {
    ArrowUp: 'haut', ArrowDown: 'bas', ArrowLeft: 'gauche', ArrowRight: 'droite',
    z: 'haut', s: 'bas', q: 'gauche', d: 'droite',
};
const FLECHES = { haut: '▲', gauche: '◀', droite: '▶', bas: '▼' };
const LIBELLES = { haut: 'Monter', gauche: 'Aller à gauche', droite: 'Aller à droite', bas: 'Descendre' };

export class Commandes {
    /**
     * @param {{onPas: (sens: string) => void, onTouche: (touche: string) => boolean}} options - `onTouche` : autre
     *   touche (U…) ; vrai si elle a été prise en compte
     */
    constructor({ onPas, onTouche }) {
        this.onPas = onPas;
        this.onTouche = onTouche;
        this.tenues = [];
        this.minuteur = null;
        this.clavierBas = (e) => {
            if (e.target.closest?.('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
            const sens = TOUCHES[e.key] || TOUCHES[e.key.toLowerCase?.()];
            if (sens) {
                e.preventDefault();
                if (!e.repeat) this.tenir(sens);
                return;
            }
            if (this.onTouche(e.key.toLowerCase())) e.preventDefault();
        };
        this.clavierHaut = (e) => {
            const sens = TOUCHES[e.key] || TOUCHES[e.key.toLowerCase?.()];
            if (sens) this.lacher(sens);
        };
        this.toutLacher = () => { this.tenues = []; this.arreter(); };
    }

    brancher() {
        window.addEventListener('keydown', this.clavierBas);
        window.addEventListener('keyup', this.clavierHaut);
        window.addEventListener('blur', this.toutLacher);
    }

    debrancher() {
        window.removeEventListener('keydown', this.clavierBas);
        window.removeEventListener('keyup', this.clavierHaut);
        window.removeEventListener('blur', this.toutLacher);
        this.toutLacher();
    }

    /** Direction enfoncée : un pas tout de suite, puis un pas toutes les 200 ms tant qu'elle est tenue. */
    tenir(sens) {
        this.tenues = [...this.tenues.filter(d => d !== sens), sens];
        this.onPas(sens);
        this.arreter();
        this.minuteur = setInterval(() => {
            const actuelle = this.tenues.at(-1);
            if (actuelle) this.onPas(actuelle);
            else this.arreter();
        }, REPETITION);
    }

    lacher(sens) {
        this.tenues = this.tenues.filter(d => d !== sens);
        if (!this.tenues.length) this.arreter();
    }

    arreter() {
        clearInterval(this.minuteur);
        this.minuteur = null;
    }

    /** Croix tactile : 4 boutons (52 px), appui maintenu = pas répétés. */
    croix() {
        const boutons = Object.keys(FLECHES).map((sens) => {
            const bouton = el('button', { type: 'button', class: `en-fleche en-fleche--${sens}`, 'aria-label': LIBELLES[sens] }, FLECHES[sens]);
            bouton.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                bouton.setPointerCapture?.(e.pointerId);
                bouton.classList.add('en-fleche--appuyee');
                this.tenir(sens);
            });
            const lacher = () => {
                bouton.classList.remove('en-fleche--appuyee');
                this.lacher(sens);
            };
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bouton.addEventListener(type, lacher);
            bouton.addEventListener('contextmenu', (e) => e.preventDefault());
            // Clavier sur le bouton (Entrée, Espace) : un pas
            bouton.addEventListener('click', (e) => { if (e.detail === 0) this.onPas(sens); });
            return bouton;
        });
        return el('div', { class: 'en-croix', role: 'group', 'aria-label': 'Déplacements' }, boutons);
    }
}
