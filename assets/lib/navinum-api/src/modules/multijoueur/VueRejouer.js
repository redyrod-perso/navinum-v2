import { Vue, deNom } from './Vue.js';

/**
 * Rendu DOM du panneau « Rejouer avec d'autres » (#499), sans logique (voir {@link Rejouer}).
 *
 * L'élément reçu prend la classe `nv nv-rejouer` ; il est masqué (`hidden`) dans la salle d'attente et pendant la partie.
 * Styles : composant `nv-rejouer` du thème (`/theme/navinum.css`).
 */
export class VueRejouer extends Vue {
    /**
     * @param {HTMLElement} element - Où afficher le panneau (le jeu le place dans son écran de fin)
     * @param {Rejouer} rejouer
     */
    constructor(element, rejouer) {
        super(element);
        this.rejouer = rejouer;
        element.classList.add('nv', 'nv-rejouer');
        this.arret = rejouer.onChange((modele) => this.rendre(modele));
        this.rendre(rejouer.modele());
    }

    /** @private */
    rendre(m) {
        // Saisie du code : mise à jour sur place (frappe, parties qui s'ouvrent ailleurs), le clavier du téléphone reste ouvert
        if (m.visible && m.saisie && this.saisie) {
            this.mettreAJourCode({ ...m, ...m.saisie });
            return;
        }
        const cle = this.cleActive();
        const change = Boolean(m.saisie) !== Boolean(this.saisie); // vers la saisie, ou retour à la liste
        this.saisie = null;
        this.element.hidden = !m.visible;
        this.element.replaceChildren(...(m.visible ? this.contenu(m) : []));
        if (!cle || !m.visible) return;
        if (change) {
            this.element.querySelector(`[data-cle="${m.saisie ? 'code' : 'par-code'}"]`)?.focus({ preventScroll: !m.saisie });
            return;
        }
        // Partie disparue de la liste : le focus reste dans le panneau
        const cible = this.element.querySelector(`[data-cle="${cle}"]`) || this.element.querySelector('[data-cle="titre"]');
        if (cible) cible.focus({ preventScroll: true });
    }

    /** @private */
    contenu(m) {
        const r = this.rejouer;
        if (m.saisie) return this.contenuCode({ ...m, ...m.saisie });
        const occupe = (cle) => (m.occupe === cle ? 'true' : null);
        const action = (cle, classe, onclick, ...contenu) => this.el('button', { type: 'button', class: `nv-bouton ${classe}`, 'data-cle': cle, 'aria-busy': occupe(cle), onclick }, ...contenu);
        return [
            this.el('h2', { class: 'nv-rejouer__titre', tabindex: '-1', 'data-cle': 'titre' }, m.titre),
            m.texte ? this.el('p', { class: 'nv-rejouer__texte' }, m.texte) : null,
            m.parties.length ? this.el('ul', { class: 'nv-rejouer__liste', 'aria-label': 'Parties ouvertes' }, ...m.parties.map((p, rang) => this.el('li', { class: 'nv-rejouer__partie' },
                this.pastille(p.initiale, rang),
                this.el('span', { class: 'nv-entree__joueur-texte nv-rejouer__detail' },
                    this.el('span', { class: 'nv-entree__joueur-nom' }, p.rendezVous || `Partie ${deNom(p.hote)}`),
                    p.titre ? this.el('span', { class: 'nv-entree__joueur-etat' }, p.titre) : null,
                    this.el('span', { class: 'nv-rejouer__places' }, p.places)),
                action(p.id, 'nv-bouton--principal nv-rejouer__rejoindre', () => r.rejoindre(p.id), 'Rejoindre', this.el('span', { class: 'nv-lecteur' }, p.rendezVous ? ` : ${p.rendezVous}` : ` la partie ${deNom(p.hote)}`))))) : null,
            m.reste ? this.el('p', { class: 'nv-rejouer__texte' }, `Et ${m.reste}.`) : null,
            this.el('p', { class: 'nv-rejouer__texte', role: 'status' }, m.chargement ? 'Recherche des parties ouvertes…' : m.info),
            this.el('p', { class: 'nv-entree__erreur', role: 'alert' }, m.erreur || ''),
            m.montrer ? action('montrer', 'nv-bouton--principal nv-rejouer__action', () => r.seMontrer(), this.icone('oeil'), 'Me montrer aux autres') : null,
            m.chargement ? null : action('creer', 'nv-rejouer__action nv-rejouer__creer', () => r.creer(), this.icone('plus'), m.creer),
            this.bouton('par-code', 'nv-bouton nv-rejouer__action', () => r.demanderCode(), this.icone('entrer'), 'Rejoindre avec un code'),
            m.seul || m.retour ? this.el('div', { class: 'nv-rejouer__suite' },
                m.seul ? this.bouton('seul', 'nv-bouton nv-rejouer__action', () => r.rejouerSeul(), 'Rejouer seul') : null,
                m.retour ? this.bouton('retour', 'nv-bouton nv-rejouer__action', () => r.retour(), 'Retour au musée') : null) : null,
        ].filter(Boolean);
    }

    /** Saisie d'un code, à la place de la liste. @private */
    contenuCode(m) {
        const r = this.rejouer;
        return [
            this.el('h2', { class: 'nv-rejouer__titre', tabindex: '-1', 'data-cle': 'titre' }, 'Rejoindre avec un code'),
            this.el('p', { class: 'nv-rejouer__texte' }, 'Saisis le code à 4 caractères que t\'a donné la personne qui a créé la partie.'),
            this.formulaireCode(m, { classe: 'nv-rejouer__code', id: 'nv-rejouer-code', saisir: (code) => r.saisirCode(code), rejoindre: () => r.rejoindreParCode() }),
            this.bouton('annuler-code', 'nv-bouton nv-rejouer__action', () => r.fermerCode(), this.icone('retour'), 'Retour'),
        ];
    }

    /** Retire l'affichage (l'élément reste, vide et masqué). */
    detruire() {
        this.arret();
        this.element.replaceChildren();
        this.element.hidden = true;
    }
}

export default VueRejouer;
