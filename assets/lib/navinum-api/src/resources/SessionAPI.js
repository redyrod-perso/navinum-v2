import { BaseResource } from './BaseResource.js';
import { ValidationError } from '../core/Errors.js';

/**
 * API pour gérer les sessions multi-joueurs.
 *
 * Joueur (#58) : chaque appel porte le **jeton visiteur** du joueur (`options.visiteurToken`, joint en
 * `Authorization: Bearer`) ; le serveur reconnaît le joueur par ce jeton, `playerName` n'est que son libellé (unique
 * dans le groupe). Sans jeton : `NON_IDENTIFIE` (401). Le module {@link Partie} le joint lui-même (`api.auth`).
 *
 * Partie (#146) : une partie est retrouvée par **interactif + nom du groupe**. `create` et `join` désignent
 * l'interactif (`launchToken` ou `interactif` dans le corps) ; les appels suivants le repassent (`options.interactif`,
 * paramètre d'URL `?interactif=`), tel que le serveur l'a retenu dans `session.interactif`.
 *
 * @typedef {Object} OptionsSession
 * @property {(string|function(): (string|undefined))} [visiteurToken] - Jeton visiteur du joueur (`nvv2.…`), ou fonction
 *           qui le renvoie au moment de l'appel (jeton renouvelé entre-temps)
 * @property {(string|null)} [interactif] - Interactif de la partie (`session.interactif`), pour les appels qui suivent
 *           `create` / `join`
 */
export class SessionAPI extends BaseResource {
    constructor(client) {
        super(client, 'session', { basePath: '/api/session' });
    }

    /**
     * Chemin d'une session : l'identifiant (nom du groupe) est encodé (espaces, `?`, `#`, accents…).
     * @param {string} sessionId
     * @returns {string}
     * @private
     */
    /**
     * Options HTTP d'un appel de session : le jeton visiteur du joueur (en-tête) et l'interactif de la partie (URL).
     * @param {OptionsSession} [options]
     * @returns {Object}
     * @private
     */
    static bearer(options = {}) {
        const jeton = typeof options.visiteurToken === 'function' ? options.visiteurToken() : options.visiteurToken;
        return {
            ...(jeton ? { headers: { Authorization: `Bearer ${jeton}` } } : {}),
            ...(options.interactif ? { params: { interactif: options.interactif } } : {}),
        };
    }

    path(sessionId) {
        if (!sessionId) {
            throw new ValidationError('Identifiant de session manquant', { sessionId: 'requis' });
        }
        return `/api/session/${encodeURIComponent(sessionId)}`;
    }

    /**
     * Quitte la session quand la page est fermée ou rechargée (requête `keepalive`, envoyée même
     * si la page disparaît) : le joueur ne reste pas « fantôme » dans le lobby.
     *
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { playerName }
     * @param {OptionsSession} [options] - Jeton visiteur du joueur (une fonction : relu au départ)
     * @returns {function(): void} Fonction de retrait (à appeler quand le joueur quitte normalement)
     *
     * @example
     * const stop = api.sessions.quitterEnPartant('Classe 4B', { playerName: 'Léa' }, { visiteurToken: () => api.auth.joueur()?.token });
     * // départ normal :
     * stop(); await api.sessions.leave('Classe 4B', { playerName: 'Léa' }, { visiteurToken: api.auth.joueur()?.token });
     */
    quitterEnPartant(sessionId, data, options = {}) {
        if (typeof window === 'undefined' || !window.addEventListener) {
            return () => {};
        }
        const path = `${this.path(sessionId)}/leave`;
        const onPageHide = () => {
            this.client.executeRequest('POST', path, data, { keepalive: true, ...SessionAPI.bearer(options) }).catch(() => {});
        };
        window.addEventListener('pagehide', onPageHide);
        return () => window.removeEventListener('pagehide', onPageHide);
    }

    /**
     * Crée une nouvelle session ou rejoint une session existante. La réponse porte l'autorisation d'abonnement au
     * canal privé de la partie (`mercure`, voir {@link TempsReel#suivre}).
     * @param {Object} data - { playerName, sessionId?, rfidGroupeName?, launchToken?, interactif? } — `launchToken` (jeton
     *        `?nv=`) fixe le nombre maximum de joueurs (`joueursMax` de la configuration du lancement ; 8 sans jeton) et
     *        la configuration de la partie ; `interactif` (identifiant) la désigne en mode autonome
     * @param {OptionsSession} [options] - Jeton visiteur du joueur (requis par le serveur)
     * @throws {NavinumAPIError} code `GROUPE_COMPLET` (409) si le groupe est plein, `NOM_DEJA_PRIS` (409) si un autre
     *         joueur du groupe porte ce nom, `NON_IDENTIFIE` (401) sans jeton visiteur
     */
    async create(data, options = {}) {
        return this.client.post('/api/session/create', data, SessionAPI.bearer(options));
    }

    /**
     * Rejoint une session existante (réponse : `{ session, mercure }`, comme `create`)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { playerName, launchToken? }
     * @param {OptionsSession} [options] - Jeton visiteur du joueur ; le même visiteur qui revient retrouve sa place
     * @throws {NavinumAPIError} code `GROUPE_COMPLET` (409) si le groupe est plein, `PARTIE_EN_COURS` (409),
     *         `NOM_DEJA_PRIS` (409), `NON_IDENTIFIE` (401)
     */
    async join(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/join`, data, SessionAPI.bearer(options));
    }

    /**
     * Quitte une session (le joueur désigné par le jeton visiteur)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} [data] - { playerName } (facultatif, ignoré par le serveur)
     * @param {OptionsSession} [options]
     */
    async leave(sessionId, data = {}, options = {}) {
        return this.client.post(`${this.path(sessionId)}/leave`, data, SessionAPI.bearer(options));
    }

    /**
     * Démarre une session (le jeu), par le leader désigné par le jeton visiteur
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { theme, cle?, questions? } — `cle` : jeu à trouvailles (secret à chercher) ; `questions` :
     *        jeu à questions (#149, liste dont chaque élément porte un champ secret)
     * @param {OptionsSession} [options]
     */
    async start(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/start`, data, SessionAPI.bearer(options));
    }

    /**
     * Met à jour le score d'un joueur (partie en cours, +1 au plus par appel ; renvoyer le même score est sans effet)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { score }
     * @param {OptionsSession} [options] - Le joueur qui marque (jeton visiteur)
     * @throws {NavinumAPIError} code `SCORE_REFUSE` (409) si le score n'est pas plausible
     */
    async updateScore(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/score`, data, SessionAPI.bearer(options));
    }

    /**
     * Réinitialise une session
     * @param {string} sessionId - Identifiant de la session
     */
    async reset(sessionId) {
        return this.client.post(`${this.path(sessionId)}/reset`);
    }

    /**
     * Supprime toutes les sessions
     */
    async clearAll() {
        return this.client.post('/api/sessions/clear');
    }

    /**
     * Récupère l'état d'une session : réservé à ses joueurs (`NON_AUTORISE`, 403, sinon)
     * @param {string} sessionId - Identifiant de la session
     * @param {OptionsSession} [options]
     */
    async get(sessionId, options = {}) {
        return this.client.get(this.path(sessionId), SessionAPI.bearer(options));
    }

    /**
     * Jeu à trouvailles (#100) : propose une réponse, comparée par le serveur au secret de la configuration.
     * Jeu à questions (#149) : `{ question, reponse }` → `{ juste, deja, attendu, session }`.
     * @param {string} sessionId
     * @param {Object} data - { reponse } (ex. `reponse: { x, y }`), ou { question, reponse } (jeu à questions)
     * @param {OptionsSession} [options]
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null), session: Object}>}
     * @throws {NavinumAPIError} `PARTIE_TERMINEE` (409), `NON_AUTORISE` (403), `CONFLIT` (409)
     */
    async verifier(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/verifier`, data, SessionAPI.bearer(options));
    }

    /**
     * Jeu à trouvailles : indice (zone élargie autour d'un élément non trouvé), compté au joueur.
     * @param {string} sessionId
     * @param {Object} [data] - {}
     * @param {OptionsSession} [options]
     * @returns {Promise<{indice: {x: number, y: number, r: number, index: number}, session: Object}>}
     */
    async indice(sessionId, data = {}, options = {}) {
        return this.client.post(`${this.path(sessionId)}/indice`, data, SessionAPI.bearer(options));
    }

    /**
     * Jeu à trouvailles : à l'échéance, demande la fin de la partie (le serveur décide ; sans effet avant l'échéance).
     * @param {string} sessionId
     * @param {OptionsSession} [options] - Un joueur de la partie
     * @returns {Promise<{session: Object}>}
     */
    async fin(sessionId, options = {}) {
        return this.client.post(`${this.path(sessionId)}/fin`, {}, SessionAPI.bearer(options));
    }

    /**
     * Renouvelle l'autorisation d'abonnement d'un joueur au canal privé de sa partie (jeton expiré, page rechargée).
     * `create` et `join` la renvoient déjà (`mercure`).
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {Object} [data] - {}
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{mercure: Abonnement}>} `mercure` = `{ hub, jeton, expire, topics: { partie } }`
     * @throws {NavinumAPIError} `NON_AUTORISE` (403) si le joueur n'est pas dans le groupe, `SESSION_INTROUVABLE` (404)
     */
    async abonnement(sessionId, data = {}, options = {}) {
        return this.client.post(`${this.path(sessionId)}/abonnement`, data, SessionAPI.bearer(options));
    }
}

export default SessionAPI;
