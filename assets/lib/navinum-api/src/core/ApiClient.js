import {
    NetworkError,
    ValidationError,
    UnauthorizedError,
    NotFoundError,
    GoneError,
    ServerError,
    NavinumAPIError
} from './Errors.js';

/**
 * Client HTTP pour l'API Navinum
 */
export class ApiClient {
    constructor(config) {
        this.config = config;
        this.requestInterceptors = [];
        this.responseInterceptors = [];
        this.errorListeners = [];
        /** Reprise de la session du joueur ({@link Session}, #671) ; null : aucune. */
        this.session = null;
    }

    /**
     * Ajoute un écouteur appelé pour chaque erreur levée par une requête (après les tentatives), avec la requête
     * en cause `{ method, endpoint, attendus }` (remontée des incidents, #546 ; `attendus` : codes d'erreur que l'appelant
     * attend, #628).
     * @param {function(Error, {method: string, endpoint: string, attendus: (string[]|undefined)}): void} fn
     * @returns {function(): void} Fonction de retrait
     */
    addErrorListener(fn) {
        this.errorListeners.push(fn);
        return () => { this.errorListeners = this.errorListeners.filter(l => l !== fn); };
    }

    /** @private */
    notifyError(error, requete = null) {
        for (const listener of this.errorListeners) {
            try { listener(error, requete); } catch (e) { /* un écouteur ne doit jamais casser la requête */ }
        }
    }

    /**
     * Ajoute un intercepteur avant la requête
     */
    addRequestInterceptor(fn) {
        this.requestInterceptors.push(fn);
    }

    /**
     * Ajoute un intercepteur après la réponse
     */
    addResponseInterceptor(fn) {
        this.responseInterceptors.push(fn);
    }

    /**
     * Exécute les intercepteurs de requête
     */
    async runRequestInterceptors(config) {
        let modifiedConfig = { ...config };
        for (const interceptor of this.requestInterceptors) {
            modifiedConfig = await interceptor(modifiedConfig);
        }
        return modifiedConfig;
    }

    /**
     * Exécute les intercepteurs de réponse
     */
    async runResponseInterceptors(response) {
        let modifiedResponse = response;
        for (const interceptor of this.responseInterceptors) {
            modifiedResponse = await interceptor(modifiedResponse);
        }
        return modifiedResponse;
    }

    /**
     * Construit l'URL complète
     */
    buildURL(endpoint, params = {}) {
        const url = new URL(endpoint, this.config.baseURL);

        // Ajouter les paramètres query
        Object.keys(params).forEach(key => {
            if (params[key] !== null && params[key] !== undefined) {
                url.searchParams.append(key, params[key]);
            }
        });

        return url.toString();
    }

    /**
     * Message d'erreur renvoyé par le serveur, quel que soit son format :
     * `{ error }` (contrôleurs Navinum), `{ detail }` / `{ description }` (API Platform),
     * `{ message }`, ou texte brut.
     * @private
     */
    static serverMessage(response) {
        if (typeof response === 'string') {
            return response.trim() && response.length <= 300 ? response.trim() : null;
        }
        if (!response || typeof response !== 'object') {
            return null;
        }
        const message = response.error || response.message || response.detail || response.description || response['hydra:description'];
        return typeof message === 'string' && message.trim() ? message.trim() : null;
    }

    /**
     * Gère les erreurs HTTP : lève l'erreur typée correspondante, avec le message du serveur.
     */
    handleError(status, response) {
        const error = ApiClient.withBody(ApiClient.errorFor(status, response), response);
        error.status = status; // ex. 422 et non 400 pour une ValidationError d'API Platform
        throw error;
    }

    /**
     * Attache le corps de la réponse et le code métier éventuel (`code`) à l'erreur.
     * @private
     */
    static withBody(error, response) {
        error.body = response ?? null;
        const code = response && typeof response === 'object' ? response.code : null;
        error.code = typeof code === 'string' && code ? code : null;
        return error;
    }

    /**
     * Erreur typée correspondant à un statut HTTP, avec le message du serveur.
     * @private
     */
    static errorFor(status, response) {
        const message = ApiClient.serverMessage(response);
        switch (status) {
            case 400:
            case 422:
                return new ValidationError(message || 'Données invalides', response?.errors || response?.violations || {});
            case 401:
                return new UnauthorizedError(message || undefined);
            case 404:
                return new NotFoundError(message || undefined);
            case 410:
                return new GoneError(message || undefined);
            case 500:
            case 502:
            case 503:
                return new ServerError(message || 'Erreur serveur', status);
            default:
                // ex. 409 (conflit : partie déjà en cours…), 403 : message du serveur et code HTTP dans error.status
                return new NavinumAPIError(message || `Erreur HTTP ${status}`, status, response);
        }
    }

    /**
     * Effectue une requête HTTP avec retry. `options.tentatives` : nombre d'essais de cet appel si le réseau manque
     * (`config.retryAttempts` par défaut ; 1 : jamais renvoyé, pour une donnée vite périmée). `options.attendus` :
     * codes d'erreur normaux pour cet appel (#628), levés comme les autres mais jamais remontés comme incidents.
     */
    async requestWithRetry(method, endpoint, data = null, options = {}, attempt = 1) {
        try {
            return await this.executerAvecSession(method, endpoint, data, options);
        } catch (error) {
            // Retry seulement pour les erreurs réseau
            const tentatives = options.tentatives ?? this.config.retryAttempts;
            if (error instanceof NetworkError && attempt < tentatives) {
                this.config.log(`Retry ${attempt}/${tentatives - 1} après ${this.config.retryDelay}ms...`);
                await new Promise(resolve => setTimeout(resolve, this.config.retryDelay));
                return this.requestWithRetry(method, endpoint, data, options, attempt + 1);
            }
            this.notifyError(error, { method, endpoint, attendus: options.attendus });
            throw error;
        }
    }

    /**
     * Exécute la requête ; si elle porte le jeton d'un joueur dont la session a expiré, la session est reprise et l'appel
     * rejoué, une seule fois (#671). `options.reprise: false` : appel qui gère lui-même la session.
     * @private
     */
    async executerAvecSession(method, endpoint, data, options) {
        const jeton = /^Bearer (.+)$/.exec(options.headers?.Authorization ?? '')?.[1];
        if (!jeton || !this.session || options.reprise === false) return this.executeRequest(method, endpoint, data, options);
        const envoyer = (j) => this.executeRequest(method, endpoint, data, { ...options, headers: { ...options.headers, Authorization: `Bearer ${j}` } });
        let envoye = this.session.avantAppel(jeton, Boolean(options.keepalive));
        if (typeof envoye !== 'string') envoye = await envoye; // session valable : l'appel part tout de suite
        try {
            return await envoyer(envoye);
        } catch (error) {
            if (!(error instanceof UnauthorizedError) || options.keepalive || (error.code && error.code !== 'NON_IDENTIFIE')) throw error;
            const neuf = await this.session.apresRefus(envoye);
            if (!neuf) throw error;
            return envoyer(neuf);
        }
    }

    /**
     * Exécute la requête HTTP
     */
    async executeRequest(method, endpoint, data = null, options = {}) {
        // `reponse: 'blob'` : corps d'une réponse réussie lu en binaire (fichier audio…), erreurs toujours en JSON
        // `discret: true` : données jamais écrites dans la console, même en mode debug (numéro de badge)
        // `delai` : temps laissé au serveur pour répondre (ms), à la place de `config.timeout` ; `tentatives`, `attendus` : requestWithRetry ; `reprise` : executerAvecSession
        // `signal` : AbortSignal de l'appelant, pour abandonner la requête avant ce délai
        const { params = {}, headers = {}, reponse: typeReponse = null, discret = false, delai = this.config.timeout, tentatives, attendus, reprise, signal = null, ...fetchOptions } = options;

        // Configuration de la requête
        let requestConfig = {
            method,
            headers: this.config.mergeHeaders(headers),
            ...fetchOptions
        };

        // Ajouter le body pour POST/PUT/PATCH, et DELETE quand une confirmation est demandée
        if (data && (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')) {
            if (typeof FormData !== 'undefined' && data instanceof FormData) {
                // Formulaire multipart (fichier) : le navigateur pose lui-même le Content-Type et sa frontière
                requestConfig.body = data;
                requestConfig.headers = Object.fromEntries(Object.entries(requestConfig.headers).filter(([nom]) => nom.toLowerCase() !== 'content-type'));
            } else {
                requestConfig.body = JSON.stringify(data);
            }
        }

        // Intercepteurs de requête
        requestConfig = await this.runRequestInterceptors(requestConfig);

        const url = this.buildURL(endpoint, params);

        this.config.log(`${method} ${url}`, discret ? '(données masquées)' : data);

        // AbortController pour le timeout (minuteur toujours libéré, même si fetch échoue)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), delai);
        const abandonner = () => controller.abort();
        if (signal?.aborted) abandonner();
        else signal?.addEventListener('abort', abandonner);

        try {
            const response = await fetch(url, {
                ...requestConfig,
                signal: controller.signal
            });


            this.config.log(`Response ${response.status}:`, response);

            // Parser la réponse
            let responseData = null;
            const contentType = response.headers.get('content-type');

            // application/json, mais aussi application/ld+json (API Platform) et application/problem+json
            if (response.ok && typeReponse === 'blob') {
                responseData = await response.blob();
            } else if (contentType && /[/+]json\b/.test(contentType)) {
                responseData = await response.json();
            } else {
                responseData = await response.text();
            }

            // Gérer les erreurs HTTP
            if (!response.ok) {
                this.handleError(response.status, responseData);
            }

            // Intercepteurs de réponse
            responseData = await this.runResponseInterceptors(responseData);

            return responseData;

        } catch (error) {
            if (error.name === 'AbortError') {
                throw new NetworkError(signal?.aborted ? 'Requête abandonnée' : `Timeout après ${delai}ms`, error);
            }

            if (error instanceof NavinumAPIError) {
                throw error;
            }

            throw new NetworkError('Erreur de connexion au serveur', error);
        } finally {
            clearTimeout(timeoutId);
            signal?.removeEventListener('abort', abandonner);
        }
    }

    /**
     * Méthode GET
     */
    async get(endpoint, options = {}) {
        return this.requestWithRetry('GET', endpoint, null, options);
    }

    /**
     * Méthode POST
     */
    async post(endpoint, data = null, options = {}) {
        return this.requestWithRetry('POST', endpoint, data, options);
    }

    /**
     * Méthode PUT
     */
    async put(endpoint, data = null, options = {}) {
        return this.requestWithRetry('PUT', endpoint, data, options);
    }

    /**
     * Méthode PATCH
     */
    async patch(endpoint, data = null, options = {}) {
        return this.requestWithRetry('PATCH', endpoint, data, options);
    }

    /**
     * Méthode DELETE
     */
    async delete(endpoint, options = {}) {
        return this.requestWithRetry('DELETE', endpoint, null, options);
    }
}

export default ApiClient;
