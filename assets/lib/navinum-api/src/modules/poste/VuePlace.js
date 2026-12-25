import { Vue } from '../multijoueur/Vue.js';

/** Temps pour répondre (s) ; ensuite, la place est laissée. */
export const DUREE_PLACE = 10;

/**
 * « Laisser la place ? » (#5), par-dessus un jeu qui continue : un autre badge vient de passer. Aucun pseudo n'est montré.
 * Même fenêtre que « Toujours là ? » (composant `nv-presence` du thème).
 * @private
 */
export class VuePlace extends Vue {
    /**
     * @param {Document} doc
     * @param {function(boolean): void} repondre - true : le joueur continue
     */
    constructor(doc, repondre) {
        super(doc.createElement('dialog'));
        this.element.className = 'nv nv-presence';
        this.element.setAttribute('aria-labelledby', 'nv-place-titre');
        this.element.setAttribute('aria-describedby', 'nv-place-texte');
        this.element.addEventListener('cancel', (e) => { e.preventDefault(); repondre(true); });
        this.nombre = this.el('strong', { class: 'nv-presence__nombre' });
        this.unite = this.doc.createTextNode('');
        this.element.append(
            this.el('h2', { class: 'nv-presence__titre', id: 'nv-place-titre' }, 'Laisser la place ?'),
            this.el('p', { class: 'nv-presence__texte', id: 'nv-place-texte' }, 'Un autre badge vient de passer. Sans réponse, la place est laissée dans ', this.nombre, this.unite),
            this.el('div', { class: 'nv-presence__choix' },
                this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-presence__oui', autofocus: true, onclick: () => repondre(true) }, 'Je continue'),
                this.el('button', { type: 'button', class: 'nv-bouton nv-presence__oui', onclick: () => repondre(false) }, 'Laisser la place')),
        );
    }

    /** @param {number} reste - Secondes */
    rendre(reste) {
        this.nombre.textContent = String(reste);
        this.unite.data = reste > 1 ? ' secondes.' : ' seconde.';
        if (this.element.isConnected) return;
        this.doc.body.append(this.element);
        if (this.element.showModal) this.element.showModal();
        else this.element.setAttribute('open', '');
    }

    retirer() {
        this.element.close?.();
        this.element.remove();
    }
}

export default VuePlace;
