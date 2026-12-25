import { Vue } from '../multijoueur/Vue.js';

/**
 * « Ce jeu doit être relancé », par-dessus la page : même fenêtre que « Toujours là ? » (composant `nv-presence` du thème).
 * @private
 */
export class VueRelance extends Vue {
    /**
     * @param {Document} doc
     * @param {function(): void} partir - Retour au portail
     */
    constructor(doc, partir) {
        super(doc.createElement('dialog'));
        this.element.className = 'nv nv-presence';
        this.element.setAttribute('aria-labelledby', 'nv-relance-titre');
        this.element.setAttribute('aria-describedby', 'nv-relance-texte');
        this.element.addEventListener('cancel', (e) => e.preventDefault()); // rien à retrouver derrière
        this.element.append(
            this.el('h2', { class: 'nv-presence__titre', id: 'nv-relance-titre' }, 'Ce jeu doit être relancé'),
            this.el('p', { class: 'nv-presence__texte', id: 'nv-relance-texte' }, 'Cette page est restée ouverte trop longtemps, ou son lien ne marche plus. Retourne à l’accueil pour relancer le jeu.'),
            this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-presence__oui', autofocus: true, onclick: partir }, 'Retour à l’accueil'),
        );
    }

    montrer() {
        this.doc.body.append(this.element);
        if (this.element.showModal) this.element.showModal();
        else this.element.setAttribute('open', '');
    }
}

export default VueRelance;
