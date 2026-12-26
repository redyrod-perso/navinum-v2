/** Écart entre deux relevés (ms) : court, pour voir aussi un bouton de manette pressé brièvement. */
const RELEVE = 250;
/** Inclinaison d'un stick de manette qui compte comme une action. */
const SEUIL_STICK = 0.5;
/** Pendant « Toujours là ? », seul un geste franc répond : ni un frôlement de la souris, ni le doigt qui se pose. */
export const GESTES = ['pointerdown', 'pointermove', 'wheel'];
export const REPONSES = ['keydown', 'click'];

/**
 * Temps sans action devant l'écran (#5). Comptent : toucher, souris, clavier, manette, et ce que signale la page (badge).
 * @private
 */
export class Inactivite {
    /**
     * @param {Window|null} fenetre
     * @param {Object} rappels
     * @param {function((number|null)): void} rappels.surReste - Secondes avant la fin ; null : quelqu'un a répondu
     * @param {function(): void} rappels.surFin
     * @param {function(): number} [horloge] - Heure en ms, qui ne recule jamais
     */
    constructor(fenetre, { surReste, surFin }, horloge = () => globalThis.performance.now()) {
        this.fenetre = fenetre;
        this.surReste = surReste;
        this.surFin = surFin;
        this.horloge = horloge;
        this.minuteur = null;
        this.auGeste = (e) => { if (this.reste === null && !Inactivite.immobile(e)) this.signaler(); };
        this.aLaReponse = (e) => { if (!e.repeat) this.signaler(); };
    }

    /**
     * @param {Object} delais
     * @param {number} delais.presence - Secondes sans action avant de prévenir
     * @param {number} delais.fermeture - Secondes entre l'avertissement et la fin
     * @param {boolean} [delais.prevenir=true] - Faux : pas d'avertissement, et le temps ne compte qu'après une première action
     * @param {boolean} [delais.dejaLa=false] - Quelqu'un vient de se servir de la page : le temps compte tout de suite
     */
    demarrer({ presence, fermeture, prevenir = true, dejaLa = false }) {
        this.arreter();
        this.presence = presence * 1000;
        this.total = (presence + fermeture) * 1000;
        this.prevenir = prevenir;
        this.derniere = prevenir || dejaLa ? this.horloge() : null;
        this.ecouter('addEventListener');
        this.minuteur = setInterval(() => this.relever(), RELEVE);
        this.minuteur.unref?.(); // Node (tests)
    }

    arreter() {
        this.reste = null;
        if (this.minuteur === null) return;
        clearInterval(this.minuteur);
        this.minuteur = null;
        this.ecouter('removeEventListener');
    }

    /** Une action : le temps repart de zéro. */
    signaler() {
        if (this.minuteur === null) return;
        this.derniere = this.horloge();
        if (this.reste === null) return;
        this.reste = null;
        this.surReste(null);
    }

    /** @private */
    ecouter(methode) {
        const options = { capture: true, passive: true };
        for (const type of GESTES) this.fenetre?.[methode]?.(type, this.auGeste, options);
        for (const type of REPONSES) this.fenetre?.[methode]?.(type, this.aLaReponse, options);
    }

    /** @private */
    relever() {
        if (this.manette()) this.signaler();
        if (this.derniere === null) return;
        const ecoule = this.horloge() - this.derniere;
        if (ecoule >= this.total) {
            this.arreter();
            this.surFin();
        } else if (this.prevenir && ecoule >= this.presence) {
            const reste = Math.ceil((this.total - ecoule) / 1000);
            if (reste === this.reste) return;
            this.reste = reste;
            this.surReste(reste);
        }
    }

    /** Un bouton pressé, un stick incliné ? @private */
    manette() {
        let manettes = [];
        try { manettes = this.fenetre?.navigator?.getGamepads?.() ?? []; } catch (e) { /* refusé par la page qui encadre */ }
        return [...manettes].some((m) => m && (m.buttons.some((b) => b.pressed) || m.axes.some((a) => Math.abs(a) > SEUIL_STICK)));
    }

    /** Le navigateur annonce aussi un mouvement quand la page bouge sous une souris immobile. @private */
    static immobile(e) {
        return e.type === 'pointermove' && e.movementX === 0 && e.movementY === 0;
    }
}

export default Inactivite;
