import { Vue } from '../multijoueur/Vue.js';

/**
 * « Toujours là ? » (#5), par-dessus la page ou le jeu : la même fenêtre partout, composant `nv-presence` du thème. La réponse
 * n'est pas lue ici : n'importe quelle touche, ou un toucher n'importe où, compte ({@link Inactivite}).
 * @private
 */
export class VuePresence extends Vue {
    /** @param {Document} doc */
    constructor(doc) {
        super(doc.createElement('dialog'));
        this.element.className = 'nv nv-presence';
        this.element.setAttribute('aria-labelledby', 'nv-presence-titre');
        this.element.setAttribute('aria-describedby', 'nv-presence-texte');
        this.element.addEventListener('cancel', (e) => e.preventDefault()); // Échap est une réponse comme une autre
        this.nombre = this.el('strong', { class: 'nv-presence__nombre' });
        this.unite = this.doc.createTextNode('');
        this.element.append(
            this.el('h2', { class: 'nv-presence__titre', id: 'nv-presence-titre' }, 'Toujours là ?'),
            this.el('p', { class: 'nv-presence__texte', id: 'nv-presence-texte' }, 'Sans réponse, ta place se libère dans ', this.nombre, this.unite),
            this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-presence__oui', autofocus: true }, 'Oui, je joue'),
        );
    }

    /** @param {number|null} reste - Secondes ; null : retire la fenêtre */
    rendre(reste) {
        if (reste === null) {
            this.element.close?.();
            this.element.remove();
            return;
        }
        this.nombre.textContent = String(reste);
        this.unite.data = reste > 1 ? ' secondes.' : ' seconde.';
        if (this.element.isConnected) return;
        this.doc.body.append(this.element);
        if (this.element.showModal) this.element.showModal();
        else this.element.setAttribute('open', '');
    }
}

export default VuePresence;
