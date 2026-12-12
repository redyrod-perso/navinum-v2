/**
 * Score façon arcade, dans le jeu (#427) : chiffres à largeur fixe (`012480`), vies en cœurs. Remplace le score du
 * bandeau : le jeu place le compteur où il veut (au-dessus du plateau, dans un coin), sans bloc qui prend de la place.
 * Composant `nv-arcade` du thème ; les calculs sont des fonctions pures (testées).
 *
 * @module arcade/Arcade
 */

/**
 * Score en chiffres à largeur fixe, complété par des zéros (`formaterScore(480) === '000480'`). Un score plus long
 * que `chiffres` s'affiche en entier ; négatif ou invalide, il vaut 0.
 * @param {number} valeur
 * @param {number} [chiffres=6]
 * @returns {string}
 */
export function formaterScore(valeur, chiffres = 6) {
    const n = Number.isFinite(valeur) && valeur > 0 ? Math.floor(valeur) : 0;
    const largeur = Number.isInteger(chiffres) && chiffres > 0 ? Math.min(chiffres, 12) : 6;
    return String(n).padStart(largeur, '0');
}

/**
 * Cœurs à dessiner : `true` pour une vie restante, `false` pour une vie perdue (`vies(2, 3)` → `[true, true, false]`).
 * @param {number} restantes
 * @param {number} total
 * @returns {Array<boolean>}
 */
export function vies(restantes, total) {
    const t = Number.isInteger(total) && total > 0 ? Math.min(total, 10) : 0;
    const r = Math.max(0, Math.min(t, Number.isFinite(restantes) ? Math.floor(restantes) : 0));
    return Array.from({ length: t }, (_, i) => i < r);
}

const COEUR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"></path></svg>';

/**
 * Compteur arcade dans le DOM (`.nv-arcade`) : libellé, score et, si le jeu en a, les vies. Le score s'anime quand il
 * augmente (défilement, sauf animations réduites) ; la valeur lue par les lecteurs d'écran reste le nombre exact.
 *
 * @class
 * @example
 * const hud = api.arcade.creer(document.querySelector('.hud'), { vies: 3 });
 * hud.score(12480);       // « 012480 »
 * hud.vies(2);            // ♥ ♥ ♡
 * hud.detruire();
 */
export class CompteurArcade {
    /**
     * @param {HTMLElement} parent - Où placer le compteur
     * @param {Object} [options]
     * @param {string} [options.libelle='Score']
     * @param {number} [options.chiffres=6]
     * @param {number} [options.vies=0] - Nombre de vies (0 : pas de cœurs)
     * @param {Document} [options.document]
     */
    constructor(parent, options = {}) {
        this.doc = options.document || (parent && parent.ownerDocument) || globalThis.document;
        this.chiffres = options.chiffres || 6;
        this.totalVies = Number.isInteger(options.vies) ? options.vies : 0;
        this.valeur = 0;
        this.image = null;
        this.racine = this.doc.createElement('div');
        this.racine.className = 'nv-arcade';
        const bloc = this.doc.createElement('span');
        bloc.className = 'nv-arcade__score';
        bloc.setAttribute('role', 'img');
        this.bloc = bloc;
        this.libelle = options.libelle || 'Score';
        const libelle = this.doc.createElement('span');
        libelle.className = 'nv-arcade__libelle';
        libelle.textContent = this.libelle;
        libelle.setAttribute('aria-hidden', 'true');
        this.chiffresEl = this.doc.createElement('span');
        this.chiffresEl.className = 'nv-arcade__chiffres';
        bloc.append(libelle, this.chiffresEl);
        this.viesEl = this.doc.createElement('span');
        this.viesEl.className = 'nv-arcade__vies';
        this.viesEl.setAttribute('role', 'img');
        this.racine.append(bloc, this.viesEl);
        parent.appendChild(this.racine);
        this.ecrire(0);
        this.vies(this.totalVies);
    }

    /**
     * Affiche le score ; s'il augmente, il défile jusqu'à sa nouvelle valeur (400 ms).
     * @param {number} valeur
     */
    score(valeur) {
        const nouveau = Number.isFinite(valeur) && valeur > 0 ? Math.floor(valeur) : 0;
        const avant = this.valeur;
        this.valeur = nouveau;
        const vue = this.doc.defaultView;
        if (this.image && vue) vue.cancelAnimationFrame(this.image);
        this.image = null;
        const reduit = !vue || !vue.matchMedia || vue.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (nouveau <= avant || reduit || !vue.requestAnimationFrame) { this.ecrire(nouveau); return; }
        this.racine.classList.remove('nv-arcade--gain');
        void this.racine.offsetWidth; // relance l'animation
        this.racine.classList.add('nv-arcade--gain');
        const debut = vue.performance ? vue.performance.now() : Date.now();
        const etape = (maintenant) => {
            const p = Math.min(1, (maintenant - debut) / 400);
            this.ecrire(Math.round(avant + (nouveau - avant) * p));
            this.image = p < 1 ? vue.requestAnimationFrame(etape) : null;
        };
        this.image = vue.requestAnimationFrame(etape);
    }

    /**
     * Vies restantes (sur le total donné à la création, ou sur `total`).
     * @param {number} restantes
     * @param {number} [total]
     */
    vies(restantes, total = this.totalVies) {
        this.totalVies = total;
        const liste = vies(restantes, total);
        this.viesEl.hidden = liste.length === 0;
        this.viesEl.setAttribute('aria-label', `${liste.filter(Boolean).length} vie${liste.filter(Boolean).length > 1 ? 's' : ''} sur ${liste.length}`);
        this.viesEl.innerHTML = liste.map(v => `<span class="nv-arcade__coeur${v ? '' : ' nv-arcade__coeur--perdu'}">${COEUR}</span>`).join('');
    }

    /** Retire le compteur. */
    detruire() {
        if (this.image && this.doc.defaultView) this.doc.defaultView.cancelAnimationFrame(this.image);
        this.racine.remove();
    }

    /** @private */
    ecrire(n) {
        this.chiffresEl.textContent = formaterScore(n, this.chiffres);
        this.bloc.setAttribute('aria-label', `${this.libelle} : ${n}`);
    }
}

/**
 * Score arcade : `api.arcade.creer(parent, options)` et les fonctions de calcul (`NavinumAPI.arcade.formaterScore`).
 * @type {{creer: function(HTMLElement, Object=): CompteurArcade, formaterScore: function, vies: function}}
 */
export const arcade = Object.freeze({
    creer: (parent, options) => new CompteurArcade(parent, options),
    formaterScore,
    vies,
});

export default arcade;
