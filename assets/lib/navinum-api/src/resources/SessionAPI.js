import { BaseResource } from './BaseResource.js';
import { ValidationError } from '../core/Errors.js';

/**
 * API pour gérer les sessions multi-joueurs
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
     * @returns {function(): void} Fonction de retrait (à appeler quand le joueur quitte normalement)
     *
     * @example
     * const stop = api.sessions.quitterEnPartant('Classe 4B', { playerName: 'Léa' });
     * // départ normal :
     * stop(); await api.sessions.leave('Classe 4B', { playerName: 'Léa' });
     */
    quitterEnPartant(sessionId, data) {
        if (typeof window === 'undefined' || !window.addEventListener) {
            return () => {};
        }
        const path = `${this.path(sessionId)}/leave`;
        const onPageHide = () => {
            this.client.executeRequest('POST', path, data, { keepalive: true }).catch(() => {});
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
     * @throws {NavinumAPIError} code `GROUPE_COMPLET` (409) si le groupe est plein
     */
    async create(data) {
        return this.client.post('/api/session/create', data);
    }

    /**
     * Rejoint une session existante (réponse : `{ session, mercure }`, comme `create`)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { playerName, launchToken? }
     * @throws {NavinumAPIError} code `GROUPE_COMPLET` (409) si le groupe est plein, `PARTIE_EN_COURS` (409)
     */
    async join(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/join`, data);
    }

    /**
     * Quitte une session
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { playerName }
     */
    async leave(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/leave`, data);
    }

    /**
     * Démarre une session (le jeu)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { theme, playerName, cle? } — `cle` : jeu à trouvailles (secret à chercher)
     */
    async start(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/start`, data);
    }

    /**
     * Met à jour le score d'un joueur (partie en cours, +1 au plus par appel ; renvoyer le même score est sans effet)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { playerName, score }
     * @throws {NavinumAPIError} code `SCORE_REFUSE` (409) si le score n'est pas plausible
     */
    async updateScore(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/score`, data);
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
     * Récupère les informations d'une session
     * @param {string} sessionId - Identifiant de la session
     */
    async get(sessionId) {
        return this.client.get(this.path(sessionId));
    }

    /**
     * Jeu à trouvailles (#100) : propose une réponse, comparée par le serveur au secret de la configuration.
     * @param {string} sessionId
     * @param {Object} data - { playerName, reponse } (ex. `reponse: { x, y }`)
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null), session: Object}>}
     * @throws {NavinumAPIError} `PARTIE_TERMINEE` (409), `NON_AUTORISE` (403), `CONFLIT` (409)
     */
    async verifier(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/verifier`, data);
    }

    /**
     * Jeu à trouvailles : indice (zone élargie autour d'un élément non trouvé), compté au joueur.
     * @param {string} sessionId
     * @param {Object} data - { playerName }
     * @returns {Promise<{indice: {x: number, y: number, r: number, index: number}, session: Object}>}
     */
    async indice(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/indice`, data);
    }

    /**
     * Jeu à trouvailles : à l'échéance, demande la fin de la partie (le serveur décide ; sans effet avant l'échéance).
     * @param {string} sessionId
     * @returns {Promise<{session: Object}>}
     */
    async fin(sessionId) {
        return this.client.post(`${this.path(sessionId)}/fin`, {});
    }

    /**
     * Renouvelle l'autorisation d'abonnement d'un joueur au canal privé de sa partie (jeton expiré, page rechargée).
     * `create` et `join` la renvoient déjà (`mercure`).
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {Object} data - { playerName }
     * @returns {Promise<{mercure: Abonnement}>} `mercure` = `{ hub, jeton, expire, topics: { partie } }`
     * @throws {NavinumAPIError} `NON_AUTORISE` (403) si le joueur n'est pas dans le groupe, `SESSION_INTROUVABLE` (404)
     */
    async abonnement(sessionId, data) {
        return this.client.post(`${this.path(sessionId)}/abonnement`, data);
    }
}

export default SessionAPI;
