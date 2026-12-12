/*
 * Commandes : les commandes communes de Navinum (api.commandes, #427) : flèches, ZQSD ou WASD au clavier, joystick
 * translucide à droite sur un écran tactile. Le curseur avance tant qu'une direction est tenue (décision du porteur,
 * q19) ; au clavier, la dernière touche enfoncée l'emporte. Le joystick n'est visible que pendant le jeu (masqué
 * pendant le cartel, le quiz et la pause). Échap met en pause ou reprend, même quand les commandes sont inactives
 * (quiz du cartel) : `onPause` dit s'il l'a pris en compte.
 */
export class Commandes {
    /**
     * @param {Object} api - instance de @navinum/api
     * @param {{onPause: () => boolean}} options - onPause : vrai si la touche a mis en pause ou repris la partie
     */
    constructor(api, { onPause }) {
        this.actifInterne = false;
        this.communes = api.commandes.ecouter({ actif: () => this.actifInterne });
        this.masquerJoystick(true);
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && onPause()) e.preventDefault();
        });
    }

    /** Le curseur suit-il les commandes ? Le joystick n'est affiché que dans ce cas. */
    get actif() { return this.actifInterne; }

    set actif(valeur) {
        this.actifInterne = Boolean(valeur);
        this.masquerJoystick(!this.actifInterne);
    }

    /** Direction tenue ('haut', 'bas', 'gauche', 'droite'), ou null. */
    direction() {
        return this.communes.directionCardinale();
    }

    masquerJoystick(masque) {
        if (this.communes.joystick) this.communes.joystick.hidden = masque;
    }
}
