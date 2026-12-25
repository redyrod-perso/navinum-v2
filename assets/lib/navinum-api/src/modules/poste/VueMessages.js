import { Vue } from '../multijoueur/Vue.js';

/** Lecture d'un message bref (ms). */
const DUREE_AVIS = 6000;

/**
 * Messages d'un écran du musée par-dessus un jeu (#5) : bref, sans rien demander (`nv-avis`), ou de fin, qui couvre tout
 * (`nv-fin-session`). En `popover` pour passer devant une fenêtre ouverte par le jeu.
 * @private
 */
export class VueMessages extends Vue {
    /** @param {Document} doc */
    constructor(doc) {
        super(doc.body);
        const creer = (classe) => this.el('div', { class: `nv ${classe}`, popover: 'manual', role: 'status', hidden: true });
        this.elementAvis = creer('nv-avis');
        this.elementFin = creer('nv-fin-session');
        this.element.append(this.elementAvis, this.elementFin); // présents d'avance : le texte ajouté est annoncé
    }

    /** @param {string} texte */
    avis(texte) {
        this.cacher(); // remontré : passe devant une fenêtre ouverte entre-temps
        this.montrer(this.elementAvis, texte);
        this.effacement = setTimeout(() => this.cacher(), DUREE_AVIS);
        this.effacement.unref?.(); // Node (tests)
    }

    cacher() {
        clearTimeout(this.effacement);
        if (this.elementAvis.hidden) return;
        this.elementAvis.hidePopover?.();
        this.elementAvis.hidden = true;
    }

    /** Opaque : plus rien du joueur n'est lisible. @param {string} texte */
    fin(texte) {
        this.cacher();
        this.montrer(this.elementFin, texte);
    }

    /** @private */
    montrer(element, texte) {
        element.hidden = false;
        element.showPopover?.();
        element.textContent = texte;
    }
}

export default VueMessages;
