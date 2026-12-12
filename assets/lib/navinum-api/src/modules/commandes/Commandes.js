/**
 * Commandes de déplacement communes aux jeux (#427) : clavier (flèches, ZQSD, WASD) et joystick virtuel tactile.
 * Les calculs sont des fonctions pures (testées) ; la classe {@link Commandes} ne fait
 * qu'écouter le DOM et dessiner le joystick (composant `nv-joystick` du thème).
 *
 * Le joystick est placé à droite, sous le pouce, translucide, et ne s'affiche que sur un écran tactile ; le clavier
 * marche toujours.
 *
 * @module commandes/Commandes
 */

/**
 * Direction demandée par le joueur, à l'écran : (x, y) de longueur 1 ou nulle (y vers le bas), `intensite` de 0 à 1
 * (1 au clavier ; selon l'écart du doigt au joystick).
 * @typedef {Object} Direction
 * @property {number} x
 * @property {number} y
 * @property {number} intensite
 */

/** Touches reconnues (`KeyboardEvent.key`, en minuscules) → direction à l'écran. ZQSD (AZERTY) et WASD (QWERTY). */
export const TOUCHES = Object.freeze({
    arrowup: [0, -1], z: [0, -1], w: [0, -1],
    arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], q: [-1, 0], a: [-1, 0],
    arrowright: [1, 0], d: [1, 0],
});

/** Aucune direction. */
const IMMOBILE = Object.freeze({ x: 0, y: 0, intensite: 0 });

/**
 * La touche sert-elle au déplacement ?
 * @param {string} cle - `KeyboardEvent.key`
 * @returns {boolean}
 */
export function estToucheDeplacement(cle) {
    return Object.prototype.hasOwnProperty.call(TOUCHES, String(cle).toLowerCase());
}

/**
 * Touches enfoncées → direction à l'écran (composantes −1, 0 ou 1 ; deux touches opposées s'annulent).
 * @param {Iterable<string>} enfoncees
 * @returns {{x: number, y: number}}
 */
export function directionClavier(enfoncees) {
    let dx = 0;
    let dy = 0;
    for (const cle of enfoncees) {
        const d = TOUCHES[String(cle).toLowerCase()];
        if (d) { dx += d[0]; dy += d[1]; }
    }
    return { x: Math.sign(dx), y: Math.sign(dy) };
}

/**
 * Joystick : écart du doigt (dx, dy) au centre, en pixels → direction et intensité. Sous la zone morte, rien ; au-delà
 * du rayon, intensité 1.
 * @param {number} dx
 * @param {number} dy
 * @param {number} rayon - Rayon utile, en pixels
 * @param {number} [zoneMorte=0.2] - Part du rayon sans effet
 * @returns {Direction}
 */
export function directionJoystick(dx, dy, rayon, zoneMorte = 0.2) {
    const distance = Math.hypot(dx, dy);
    if (!(rayon > 0) || distance <= rayon * zoneMorte) return { ...IMMOBILE };
    const intensite = Math.min(1, (distance - rayon * zoneMorte) / (rayon * (1 - zoneMorte)));
    return { x: dx / distance, y: dy / distance, intensite };
}

/**
 * Position du bouton du joystick, ramenée dans son cercle.
 * @param {number} dx
 * @param {number} dy
 * @param {number} rayon
 * @returns {{x: number, y: number}}
 */
export function borneJoystick(dx, dy, rayon) {
    const distance = Math.hypot(dx, dy);
    if (distance <= rayon || distance === 0) return { x: dx, y: dy };
    return { x: (dx / distance) * rayon, y: (dy / distance) * rayon };
}

/**
 * Direction réduite à l'une des quatre directions (jeux sur une grille) : la composante la plus forte l'emporte.
 * @param {Direction} direction
 * @returns {('haut'|'bas'|'gauche'|'droite'|null)}
 */
export function directionCardinale(direction) {
    if (!direction || !(direction.intensite > 0) || (!direction.x && !direction.y)) return null;
    if (Math.abs(direction.x) >= Math.abs(direction.y)) return direction.x > 0 ? 'droite' : 'gauche';
    return direction.y > 0 ? 'bas' : 'haut';
}

/** Une saisie ou un panneau a le focus : toutes ses touches lui reviennent. */
function focusSurUneSaisie(cible) {
    return Boolean(cible && typeof cible.closest === 'function' && cible.closest('input, textarea, select, dialog, [contenteditable]'));
}

/** Un bouton ou un lien a le focus : Entrée l'active lui (les flèches restent au jeu). */
function focusSurUneCommande(cible) {
    return focusSurUneSaisie(cible) || Boolean(cible && typeof cible.closest === 'function' && cible.closest('button, a'));
}

/**
 * Écoute du clavier et joystick virtuel (#427), communs à tous les jeux qui déplacent un personnage.
 *
 * Le jeu lit {@link Commandes#direction} à chaque image, ou suit {@link Commandes#onChange}. Une touche d'action
 * (Entrée par défaut) appelle `onAction`, sauf si un bouton ou un lien a le focus.
 *
 * @class
 * @example
 * const commandes = api.commandes.ecouter({ actif: () => !panneauOuvert, onAction: () => examiner() });
 * function image() { const d = commandes.direction(); avancer(d.x * d.intensite, d.y * d.intensite); }
 * // jeu sur une grille : un pas par changement de direction
 * commandes.onChange((d) => { const sens = NavinumAPI.commandes.directionCardinale(d); if (sens) pas(sens); });
 * commandes.arreter(); // fin de partie : écouteurs retirés, joystick ôté de la page
 */
export class Commandes {
    /**
     * @param {Object} [options]
     * @param {Document} [options.document] - Document (tests, iframe)
     * @param {(boolean|HTMLElement)} [options.joystick=true] - `true` : joystick créé par la librairie (fixe, à droite,
     *        visible seulement sur un écran tactile) ; un élément : le joystick du jeu (il doit contenir
     *        `.nv-joystick__bouton`) ; `false` : clavier seulement
     * @param {HTMLElement} [options.parent] - Où placer le joystick créé (par défaut `<body>`)
     * @param {function(): boolean} [options.actif] - Le jeu accepte-t-il les commandes ? (pas de panneau ouvert…)
     * @param {function(): void} [options.onAction] - Touche d'action appuyée
     * @param {Array<string>} [options.touchesAction=['Enter']] - Touches d'action (`KeyboardEvent.key`)
     */
    constructor(options = {}) {
        this.doc = options.document || globalThis.document || null;
        this.fenetre = (this.doc && this.doc.defaultView) || globalThis.window || null;
        this.actif = typeof options.actif === 'function' ? options.actif : () => true;
        this.onAction = typeof options.onAction === 'function' ? options.onAction : null;
        this.touchesAction = new Set((options.touchesAction || ['Enter']).map(String));
        this.enfoncees = new Set();
        this.doigt = { ...IMMOBILE };
        this.pointeur = null;
        this.abonnes = new Set();
        this.derniere = { ...IMMOBILE };
        this.arrets = [];
        this.joystickCree = false;
        this.joystick = null;
        this.bouton = null;

        const ecouter = (cible, type, fn) => {
            if (!cible || typeof cible.addEventListener !== 'function') return;
            cible.addEventListener(type, fn);
            this.arrets.push(() => cible.removeEventListener(type, fn));
        };

        ecouter(this.fenetre, 'keydown', (e) => this.surTouche(e));
        ecouter(this.fenetre, 'keyup', (e) => {
            if (estToucheDeplacement(e.key)) { this.enfoncees.delete(String(e.key).toLowerCase()); this.signaler(); }
        });
        ecouter(this.fenetre, 'blur', () => { this.enfoncees.clear(); this.relacher(); });

        this.joystick = this.preparerJoystick(options);
        if (this.joystick) {
            this.bouton = this.joystick.querySelector ? this.joystick.querySelector('.nv-joystick__bouton') : null;
            ecouter(this.joystick, 'pointerdown', (e) => {
                this.pointeur = e.pointerId;
                try { this.joystick.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
                this.suivreDoigt(e);
                e.preventDefault();
            });
            ecouter(this.joystick, 'pointermove', (e) => { if (e.pointerId === this.pointeur) this.suivreDoigt(e); });
            ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => ecouter(this.joystick, type, (e) => {
                if (e.pointerId === this.pointeur) this.relacher();
            }));
            ecouter(this.joystick, 'contextmenu', (e) => e.preventDefault());
        }
    }

    /**
     * Direction demandée en ce moment : le joystick s'il est tenu, sinon le clavier ; immobile si le jeu n'accepte
     * pas les commandes.
     * @returns {Direction}
     */
    direction() {
        if (!this.actif()) return { ...IMMOBILE };
        if (this.doigt.intensite > 0) return { ...this.doigt };
        const c = directionClavier(this.enfoncees);
        if (!c.x && !c.y) return { ...IMMOBILE };
        const longueur = Math.hypot(c.x, c.y); // en diagonale, pas plus vite qu'en ligne droite
        return { x: c.x / longueur, y: c.y / longueur, intensite: 1 };
    }

    /**
     * Direction réduite à l'une des quatre directions, pour un jeu sur une grille : au clavier, **la dernière touche
     * enfoncée l'emporte** (on tourne sans lâcher la précédente) ; au joystick, la composante la plus forte
     * (comme {@link directionCardinale}). `null` si rien n'est tenu ou si le jeu n'accepte pas les commandes.
     * @returns {('haut'|'bas'|'gauche'|'droite'|null)}
     * @example
     * function image() { const sens = commandes.directionCardinale(); if (sens) avancer(sens); }
     */
    directionCardinale() {
        if (!this.actif()) return null;
        if (this.doigt.intensite > 0) return directionCardinale(this.doigt);
        // Dans l'ordre d'appui : surTouche replace à la fin une touche reprise
        const derniere = [...this.enfoncees].pop();
        if (!derniere) return null;
        const [x, y] = TOUCHES[derniere];
        return directionCardinale({ x, y, intensite: 1 });
    }

    /**
     * Suit les changements de direction (appui, relâche, glissé du doigt).
     * @param {function(Direction): void} callback
     * @returns {function(): void} Désabonnement
     */
    onChange(callback) {
        if (typeof callback !== 'function') return () => {};
        this.abonnes.add(callback);
        return () => this.abonnes.delete(callback);
    }

    /** Retire les écouteurs et le joystick créé par la librairie. */
    arreter() {
        this.arrets.splice(0).forEach((arret) => arret());
        this.enfoncees.clear();
        this.doigt = { ...IMMOBILE };
        this.abonnes.clear();
        if (this.joystickCree && this.joystick && typeof this.joystick.remove === 'function') this.joystick.remove();
        this.joystick = null;
    }

    /** @private */
    surTouche(e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (this.touchesAction.has(e.key) && !focusSurUneCommande(e.target)) {
            if (this.actif() && !e.repeat && this.onAction) this.onAction();
            if (typeof e.preventDefault === 'function') e.preventDefault();
            return;
        }
        if (!estToucheDeplacement(e.key) || focusSurUneSaisie(e.target) || !this.actif()) return;
        const cle = String(e.key).toLowerCase();
        if (!e.repeat) this.enfoncees.delete(cle); // une touche reprise passe en dernier (directionCardinale)
        this.enfoncees.add(cle);
        if (typeof e.preventDefault === 'function') e.preventDefault(); // pas de défilement de la page aux flèches
        this.signaler();
    }

    /** @private */
    suivreDoigt(e) {
        const r = this.joystick.getBoundingClientRect();
        const rayon = r.width / 2;
        const dx = e.clientX - (r.left + rayon);
        const dy = e.clientY - (r.top + rayon);
        this.doigt = directionJoystick(dx, dy, rayon * 0.8);
        const b = borneJoystick(dx, dy, rayon * 0.6);
        if (this.bouton) this.bouton.style.transform = `translate(${b.x}px, ${b.y}px)`;
        if (this.joystick.classList) this.joystick.classList.add('nv-joystick--tenu');
        this.signaler();
    }

    /** @private */
    relacher() {
        this.pointeur = null;
        this.doigt = { ...IMMOBILE };
        if (this.bouton) this.bouton.style.transform = '';
        if (this.joystick && this.joystick.classList) this.joystick.classList.remove('nv-joystick--tenu');
        this.signaler();
    }

    /** Prévient les abonnés si la direction a changé. @private */
    signaler() {
        const d = this.direction();
        const avant = this.derniere;
        if (d.x === avant.x && d.y === avant.y && d.intensite === avant.intensite) return;
        this.derniere = d;
        this.abonnes.forEach((fn) => {
            try { fn({ ...d }); } catch (err) { /* un abonné en erreur ne bloque pas les autres */ }
        });
    }

    /** @private */
    preparerJoystick(options) {
        const choix = options.joystick === undefined ? true : options.joystick;
        if (choix && typeof choix === 'object') return choix;
        if (!choix || !this.doc || typeof this.doc.createElement !== 'function') return null;
        const parent = options.parent || this.doc.body;
        if (!parent) return null;
        const racine = this.doc.createElement('div');
        racine.className = 'nv nv-joystick';
        racine.setAttribute('role', 'application');
        racine.setAttribute('aria-label', 'Joystick : glisser pour se déplacer (flèches du clavier)');
        racine.innerHTML = '<svg class="nv-joystick__fond" viewBox="0 0 100 100" aria-hidden="true">'
            + '<circle cx="50" cy="50" r="10"></circle><path d="M50 9l-5 6h10zM50 91l-5-6h10zM9 50l6-5v10zM91 50l-6-5v10z"></path></svg>'
            + '<span class="nv-joystick__bouton" aria-hidden="true"></span>';
        parent.appendChild(racine);
        this.joystickCree = true;
        return racine;
    }
}

/**
 * Commandes : `api.commandes.ecouter(options)` et les fonctions de calcul, aussi sans instance
 * (`NavinumAPI.commandes.directionCardinale(d)`).
 * @type {{ecouter: function(Object=): Commandes, TOUCHES: Object, estToucheDeplacement: function, directionClavier: function,
 *         directionJoystick: function, borneJoystick: function, directionCardinale: function}}
 */
export const commandes = Object.freeze({
    ecouter: (options) => new Commandes(options),
    TOUCHES,
    estToucheDeplacement,
    directionClavier,
    directionJoystick,
    borneJoystick,
    directionCardinale,
});

export default commandes;
