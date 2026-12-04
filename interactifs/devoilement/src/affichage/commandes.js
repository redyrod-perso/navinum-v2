/*
 * Commandes : flèches du clavier et flèches tactiles. Le curseur avance tant qu'une flèche est tenue (décision du
 * porteur, q19) ; la dernière flèche enfoncée l'emporte. Échap met en pause ou reprend, même quand les flèches sont
 * inactives (quiz du cartel) : `onPause` dit s'il l'a pris en compte.
 */
const TOUCHES = { ArrowUp: 'haut', ArrowDown: 'bas', ArrowLeft: 'gauche', ArrowRight: 'droite' };

export class Commandes {
    /** @param {{onPause: () => boolean}} options - onPause : vrai si la touche a mis en pause ou repris la partie */
    constructor({ onPause }) {
        this.tenues = [];
        this.onPause = onPause;
        this.actif = false;
        this.clavierBas = (e) => {
            if (e.key === 'Escape') {
                if (this.onPause()) e.preventDefault();
                return;
            }
            if (!this.actif) return;
            const direction = TOUCHES[e.key];
            if (!direction) return;
            e.preventDefault();
            this.tenir(direction);
        };
        this.clavierHaut = (e) => {
            const direction = TOUCHES[e.key];
            if (direction) this.lacher(direction);
        };
        this.toutLacher = () => { this.tenues = []; };
        window.addEventListener('keydown', this.clavierBas);
        window.addEventListener('keyup', this.clavierHaut);
        window.addEventListener('blur', this.toutLacher);
    }

    tenir(direction) {
        this.tenues = this.tenues.filter((d) => d !== direction);
        this.tenues.push(direction);
    }

    lacher(direction) {
        this.tenues = this.tenues.filter((d) => d !== direction);
    }

    /** Direction tenue, ou null. */
    direction() {
        return this.actif ? (this.tenues[this.tenues.length - 1] ?? null) : null;
    }

    /**
     * Branche un bouton fléché tactile : appuyé = flèche tenue, jusqu'au relâchement du doigt.
     * @param {HTMLElement} bouton
     * @param {'haut'|'bas'|'gauche'|'droite'} direction
     */
    brancherBouton(bouton, direction) {
        const lacher = () => {
            this.lacher(direction);
            bouton.classList.remove('dv-fleche--appuyee');
        };
        bouton.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            bouton.setPointerCapture?.(e.pointerId);
            bouton.classList.add('dv-fleche--appuyee');
            this.tenir(direction);
        });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bouton.addEventListener(type, lacher);
        bouton.addEventListener('contextmenu', (e) => e.preventDefault());
    }
}
