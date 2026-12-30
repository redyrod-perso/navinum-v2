/**
 * Outils de rendu DOM communs aux écrans de la librairie ({@link VueEntree}, {@link VueRejouer}), sans framework.
 * Les textes sont insérés comme texte, jamais comme HTML.
 * @private
 */

import { codeApresSaisie } from './Code.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Place du champ du code : de quoi coller un code, même avec des espaces, sur celui qui est déjà là. */
const PLACE_CODE = 32;
/** Touches qui parcourent le champ (lecteur d'écran) : le curseur est laissé où elles le mettent. */
const PARCOURS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

/** Icônes (tracés 24 × 24, trait de la couleur du texte). */
const ICONES = {
    plus: ['M12 5v14M5 12h14'],
    entrer: ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'm10 17 5-5-5-5', 'M15 12H3'],
    seul: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M5 21a7 7 0 0 1 14 0'],
    retour: ['m15 18-6-6 6-6'],
    partager: ['M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'm8.6 13.5 6.8 4M15.4 6.5l-6.8 4'],
    courriel: ['M3 6h18v12H3z', 'm3 7 9 6 9-6'],
    copier: ['M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
    qr: ['M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z', 'M14 14h2v2M20 14v2M14 20h2M20 20h-1'],
    coche: ['M20 6 9 17l-5-5'],
    inviter: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M19 8v6M22 11h-6'],
    loupe: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.3-4.3'],
    horloge: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
    fermer: ['M18 6 6 18M6 6l12 12'],
    oeil: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
};

/** « de Malo », « d'Inès » (h et y laissés sans élision, faute de savoir). @private */
export const deNom = (nom) => (/^[aeiouàâäéèêëîïôöùûü]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

/** @private */
export class Vue {
    /** @param {HTMLElement} element - Où afficher */
    constructor(element) {
        this.element = element;
        this.doc = element.ownerDocument;
    }

    /** @private */
    el(balise, attributs = {}, ...enfants) {
        const el = this.doc.createElement(balise);
        Object.entries(attributs).forEach(([nom, valeur]) => {
            if (valeur === false || valeur === null || valeur === undefined) return;
            if (nom === 'onclick') el.addEventListener('click', valeur);
            else if (nom === 'oninput') el.addEventListener('input', valeur);
            else if (nom === 'onsubmit') el.addEventListener('submit', valeur);
            else if (nom === 'onchange') el.addEventListener('change', valeur);
            else if (nom === 'onkeydown') el.addEventListener('keydown', valeur);
            else if (nom === 'checked') el.checked = Boolean(valeur);
            else el.setAttribute(nom, valeur === true ? '' : String(valeur));
        });
        enfants.flat().forEach((e) => {
            if (e === null || e === undefined || e === false) return;
            el.append(typeof e === 'string' ? this.doc.createTextNode(e) : e);
        });
        return el;
    }

    /** @private */
    icone(nom) {
        const svg = this.doc.createElementNS(SVG, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', 'nv-entree__icone');
        ICONES[nom].forEach((d) => {
            const p = this.doc.createElementNS(SVG, 'path');
            p.setAttribute('d', d);
            svg.append(p);
        });
        return svg;
    }

    /** @private */
    bouton(cle, classe, action, ...contenu) {
        return this.el('button', { type: 'button', class: classe, 'data-cle': cle, onclick: action }, ...contenu);
    }

    /** Pastille d'un joueur. @private */
    pastille(initiale, rang) {
        return this.el('span', { class: 'nv-entree__pastille', 'aria-hidden': 'true', style: `--nv-entree-couleur: var(--nv-joueur-${(rang % 6) + 1})` }, initiale);
    }

    /**
     * Saisie d'un code de partie : cases, champ réel posé dessus, message et « Rejoindre ». Commun à {@link VueEntree} et
     * {@link VueRejouer} ; ensuite, {@link Vue#mettreAJourCode} sans recréer le champ (le clavier du téléphone reste ouvert).
     * Le champ est invisible (#790) : il ne garde que ce que montrent les cases, et son curseur est toujours à la fin.
     * @param {Object} m - Modèle (`modeleCode()` de `Entree.js`, plus `erreur` et `occupe`)
     * @param {{classe: string, id: string, saisir: function(string): void, rejoindre: function(): void}} options
     * @private
     */
    formulaireCode(m, { classe, id, saisir, rejoindre }) {
        const cases = m.cases.map(() => this.el('span', { class: 'nv-entree__case', 'aria-hidden': 'true' }));
        let selection = null;
        const curseurALaFin = () => {
            const n = saisie.value.length;
            if (saisie.selectionStart === saisie.selectionEnd && saisie.selectionStart !== n) saisie.setSelectionRange(n, n);
        };
        const saisie = this.el('input', {
            id, class: 'nv-entree__saisie', 'data-cle': 'code', maxlength: PLACE_CODE, autocomplete: 'off',
            autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': `${id}-etat`,
            onclick: curseurALaFin,
            onkeydown: (ev) => { if (!PARCOURS.includes(ev.key)) curseurALaFin(); },
            oninput: () => {
                const { code: avant, refuse } = this.codeMontre;
                saisir(codeApresSaisie({ avant, valeur: saisie.value, selection, refuse }));
                selection = null;
                if (saisie.value !== this.codeMontre.code) saisie.value = this.codeMontre.code; // rien de changé : caractère en trop retiré
                curseurALaFin();
            },
        });
        saisie.addEventListener('beforeinput', () => { selection = [saisie.selectionStart, saisie.selectionEnd]; });
        const etat = this.el('p', { id: `${id}-etat`, role: 'status' });
        const valider = this.el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-entree__action', 'data-cle': 'valider' }, 'Rejoindre');
        Object.assign(this, { saisie, cases, etat, valider, codeMontre: null });
        this.mettreAJourCode(m);
        return this.el('form', { class: classe, novalidate: true, onsubmit: (ev) => { ev.preventDefault(); rejoindre(); } },
            this.el('label', { class: 'nv-entree__libelle', for: id }, 'Code de la partie'),
            this.el('div', { class: 'nv-entree__cases' }, ...cases, saisie),
            etat,
            valider);
    }

    /** Cases, message et bouton de la saisie du code, sans toucher au champ s'il porte déjà le code. @private */
    mettreAJourCode(m) {
        const refuse = Boolean(m.complet && m.erreur);
        const prochaine = refuse ? 0 : m.code.length; // case du prochain caractère : après un refus, il commence un nouveau code
        const vientDEtreRefuse = refuse && Boolean(this.codeMontre && this.codeMontre.occupe);
        this.codeMontre = { code: m.code, refuse, occupe: Boolean(m.occupe) };
        this.cases.forEach((c, i) => {
            c.textContent = m.cases[i];
            c.className = `nv-entree__case${i === prochaine ? ' nv-entree__case--active' : ''}${refuse ? ' nv-entree__case--erreur' : ''}`;
        });
        if (this.saisie.value !== m.code) this.saisie.value = m.code;
        if (refuse) this.saisie.setAttribute('aria-invalid', 'true'); else this.saisie.removeAttribute('aria-invalid');
        this.etat.textContent = m.erreur || m.reste;
        this.etat.className = `nv-entree__etat${m.erreur ? ' nv-entree__etat--erreur' : ''}`;
        this.valider.disabled = !m.peutRejoindre;
        if (m.occupe) this.valider.setAttribute('aria-busy', 'true'); else this.valider.removeAttribute('aria-busy');
        // « Rejoindre », désactivé pendant l'appel, a perdu le focus : retour au champ, sauf si le joueur est allé ailleurs
        if (vientDEtreRefuse && [null, this.doc.body, this.valider].includes(this.doc.activeElement)) this.saisie.focus({ preventScroll: true });
    }

    /** Clé (`data-cle`) du contrôle qui a le focus dans l'élément, ou null. @private */
    cleActive() {
        const actif = this.doc.activeElement;
        return actif && this.element.contains(actif) ? actif.getAttribute('data-cle') : null;
    }
}
