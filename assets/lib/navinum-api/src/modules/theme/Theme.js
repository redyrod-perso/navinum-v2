/**
 * Module thème (#82) : applique le thème graphique de Navinum (« Exploration ») à un interactif, sans HTML imposé.
 *
 * Le thème est une feuille de styles servie par Navinum (`/theme/navinum.css`) : variables `--nv-*` (couleurs,
 * polices, rayons, durées) et composants (`nv-bouton`, `nv-carte`, `nv-saisie`, `nv-medaille`…). Un interactif
 * hébergé ailleurs reçoit le thème du Navinum qui le lance ; plus tard, chaque musée pourra le personnaliser
 * (marque blanche) sans que l'interactif change.
 *
 * Guide de style : `/theme/index.html` du serveur Navinum.
 *
 * @class
 */
export class Theme {
    /**
     * Rôles exposés par {@link Theme#variables} (noms des variables CSS sans `--nv-`). `joueur-1` à `joueur-6` (#332) :
     * couleurs des joueurs d'une partie, dans l'ordre des joueurs, distinctes entre elles et des autres rôles.
     */
    static ROLES = ['fond', 'surface', 'texte', 'texte-doux', 'accent', 'sur-accent', 'progression', 'recompense',
        'erreur', 'police', 'rayon', 'joueur-1', 'joueur-2', 'joueur-3', 'joueur-4', 'joueur-5', 'joueur-6'];

    /**
     * @param {NavinumAPI} api
     */
    constructor(api) {
        this.api = api;
    }

    /** Adresse de la feuille de styles du thème sur le serveur Navinum. */
    adresse() {
        return `${String(this.api.config.baseURL).replace(/\/+$/, '')}/theme/navinum.css`;
    }

    /**
     * Charge le thème dans la page (une seule fois) et l'active sur `<body>` (classe `nv`).
     *
     * @param {Object} [options]
     * @param {'nuit'|'sable'} [options.variante='nuit'] - `sable` : variante claire
     * @param {boolean} [options.activer=true] - ajouter la classe `nv` à `<body>` (fond, police, couleurs)
     * @param {Document} [options.document] - pour les tests ou une iframe
     * @returns {Promise<void>} résolue quand la feuille de styles est chargée (jamais rejetée : sans thème,
     *   l'interactif reste utilisable)
     *
     * @example
     * await api.theme.appliquer();                     // thème nuit
     * await api.theme.appliquer({ variante: 'sable' }); // variante claire
     * // puis, dans le HTML de l'interactif : <button class="nv-bouton nv-bouton--principal">Jouer</button>
     */
    appliquer({ variante = 'nuit', activer = true, document: doc = globalThis.document } = {}) {
        if (!doc) return Promise.resolve();
        this.variante(variante, doc);
        if (activer && doc.body) doc.body.classList.add('nv');

        let lien = doc.querySelector('link[data-navinum-theme]');
        if (lien) return this.chargement || Promise.resolve();

        lien = doc.createElement('link');
        lien.rel = 'stylesheet';
        lien.href = this.adresse();
        lien.setAttribute('data-navinum-theme', '');
        this.chargement = new Promise((resolve) => {
            lien.addEventListener('load', () => resolve());
            lien.addEventListener('error', () => {
                this.api.config.log('Thème Navinum indisponible', lien.href);
                resolve();
            });
        });
        doc.head.appendChild(lien);
        return this.chargement;
    }

    /**
     * Charge les styles des éléments posés par la librairie (coins, écran du musée) si la page ne les a pas, sans activer le
     * thème ni changer de variante.
     * @param {Document} [doc]
     * @interne
     */
    completer(doc = globalThis.document) {
        if (!doc?.querySelector || doc.querySelector('link[data-navinum-theme], link[href$="theme/navinum.css"]')) return;
        const sable = doc.documentElement?.getAttribute('data-nv-theme') === 'sable';
        this.appliquer({ activer: false, document: doc, variante: sable ? 'sable' : 'nuit' });
    }

    /**
     * Change de variante : `nuit` (par défaut) ou `sable` (claire).
     * @param {'nuit'|'sable'} nom
     */
    variante(nom, doc = globalThis.document) {
        if (!doc) return;
        if (nom === 'sable') {
            doc.documentElement.setAttribute('data-nv-theme', 'sable');
        } else {
            doc.documentElement.removeAttribute('data-nv-theme');
        }
    }

    /**
     * Valeurs actuelles des principales variables du thème, pour un canvas, un graphique ou une animation en JS.
     *
     * @returns {Object<string, string>} ex. `{ fond: '#14213d', accent: '#e76f51', joueur1: '#c1968b', … }` (vide
     *   sans thème chargé) ; les noms passent en camelCase (`texte-doux` → `texteDoux`, `joueur-1` → `joueur1`)
     *
     * @example
     * const { accent, recompense } = api.theme.variables();
     * contexte.fillStyle = accent;
     * // Couleur du joueur de rang k (0 à 5) dans une partie
     * const couleur = api.theme.variables()[`joueur${k + 1}`];
     */
    variables(doc = globalThis.document) {
        const resultat = {};
        if (!doc || typeof globalThis.getComputedStyle !== 'function') return resultat;
        const styles = globalThis.getComputedStyle(doc.body || doc.documentElement);
        for (const role of Theme.ROLES) {
            const valeur = styles.getPropertyValue(`--nv-${role}`).trim();
            if (valeur) resultat[role.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = valeur;
        }
        return resultat;
    }
}

export default Theme;
