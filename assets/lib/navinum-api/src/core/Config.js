/**
 * Configuration de la librairie Navinum API
 */
export class Config {
    constructor(options = {}) {
        // Site Navinum : `window.APP_CONFIG.API_URL` (fourni par /config.js) quand l'interactif est servi sur le
        // sous-domaine des interactifs (#118), sinon l'origine de la page
        this.baseURL = options.baseURL
            || (typeof window !== 'undefined' ? (window.APP_CONFIG?.API_URL || window.location?.origin) : null)
            || 'http://localhost';
        this.timeout = options.timeout || 30000; // 30 secondes pour la production
        this.headers = options.headers || {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };
        this.debug = options.debug || false;
        this.retryAttempts = options.retryAttempts || 3; // 3 tentatives
        this.retryDelay = options.retryDelay || 2000; // 2 secondes entre les tentatives
        // Hub Mercure (temps réel) : relatif à baseURL par défaut, ou URL absolue d'un autre hub
        this.mercureHub = options.mercureHub || '/.well-known/mercure';
        // Journal temps réel du navigateur (#425) : false pour ne rien noter ni envoyer (ni en-tête de connexion)
        this.journalTempsReel = options.journalTempsReel !== false;
        // Remontée des incidents (#546) : false pour ne rien garder ni envoyer
        this.incidents = options.incidents !== false;
        // Présence du portail (#400) : un interactif chargé compte parmi les joueurs du moment ; false pour ne pas compter
        this.presence = options.presence !== false;
        // En-têtes ajoutés à chaque appel, relus à chaque fois (identifiant de connexion du journal temps réel)
        this.enTetesCommuns = () => ({});
        // Stockage du visiteur identifié (localStorage par défaut ; null pour ne rien conserver)
        this.storage = options.storage !== undefined
            ? options.storage
            : (typeof localStorage !== 'undefined' ? localStorage : null);
        // Verrous du navigateur (Web Locks) : un seul onglet par jeu et par joueur dans une partie (#506) ;
        // `navigator.locks` par défaut, null pour ne rien vérifier
        this.verrous = options.verrous !== undefined
            ? options.verrous
            : (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);
    }

    /**
     * Log en mode debug
     */
    log(...args) {
        if (this.debug) {
            console.log('[Navinum API]', ...args);
        }
    }

    /**
     * Merge des headers
     */
    mergeHeaders(customHeaders = {}) {
        return {
            ...this.headers,
            ...this.enTetesCommuns(),
            ...customHeaders
        };
    }
}

export default Config;
