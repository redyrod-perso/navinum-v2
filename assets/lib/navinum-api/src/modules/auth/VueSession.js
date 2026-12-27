import { marquer } from '../boutons/Boutons.js';
import { Vue } from '../multijoueur/Vue.js';

/**
 * « Ta session a expiré » (#671), par-dessus le jeu : même fenêtre que « Toujours là ? » (composant `nv-presence` du thème).
 * @private
 */
export class VueSession extends Vue {
    /**
     * @param {Document} doc
     * @param {Object} actions
     * @param {function(): Promise<void>} actions.reconnecter - Quitte la page pour la connexion du portail
     * @param {function(): void} actions.continuer - Reste dans le jeu, sans joueur
     */
    constructor(doc, { reconnecter, continuer }) {
        super(doc.createElement('dialog'));
        let parti = false;
        this.element.className = 'nv nv-presence';
        this.element.setAttribute('aria-labelledby', 'nv-session-titre');
        this.element.setAttribute('aria-describedby', 'nv-session-texte');
        // Échap : rester dans le jeu
        this.element.addEventListener('cancel', (e) => { e.preventDefault(); if (!parti) continuer(); });
        // Les touches ne commandent pas le jeu, derrière
        for (const type of ['keydown', 'keyup']) this.element.addEventListener(type, (e) => e.stopPropagation());
        const partir = () => {
            if (parti) return;
            parti = true;
            this.element.setAttribute('aria-busy', 'true');
            marquer(this.element.querySelector('.nv-bouton--principal'));
            reconnecter();
        };
        this.element.append(
            this.el('h2', { class: 'nv-presence__titre', id: 'nv-session-titre' }, 'Ta session a expiré'),
            this.el('p', { class: 'nv-presence__texte', id: 'nv-session-texte' }, 'Reconnecte-toi pour jouer et garder ta progression. Tu reviendras ici juste après.'),
            this.el('div', { class: 'nv-presence__choix' },
                this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', autofocus: true, onclick: partir }, 'Me reconnecter'),
                this.el('button', { type: 'button', class: 'nv-bouton', onclick: () => { if (!parti) continuer(); } }, 'Continuer la visite')),
        );
    }

    montrer() {
        this.doc.body.append(this.element);
        if (this.element.showModal) this.element.showModal();
        else this.element.setAttribute('open', '');
    }

    retirer() {
        this.element.close?.();
        this.element.remove();
    }
}

export default VueSession;
