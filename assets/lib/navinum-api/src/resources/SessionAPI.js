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
 * Étape de la partie (#591) : une entrée (`create` dans un groupe public ouvert, `join`, `rejoindreParCode`,
 * `accepterInvitation`) depuis une autre étape que celle de la partie est refusée (409) : `AUTRE_ETAPE`, avec
 * `{ etape, lancement: { url, expiresAt } }` (lancement à ce joueur, à ouvrir avant de recommencer), ou
 * `ETAPE_INACCESSIBLE`. Le module {@link Partie} y conduit la page lui-même.
 *
 * @typedef {Object} OptionsSession
 * @property {(string|function(): (string|undefined))} [visiteurToken] - Jeton visiteur du joueur (`nvv2.…`), ou fonction
 *           qui le renvoie au moment de l'appel (jeton renouvelé entre-temps)
 * @property {(string|null)} [interactif] - Interactif de la partie (`session.interactif`), pour les appels qui suivent
 *           `create` / `join`
 * @property {string[]} [attendus] - Codes d'erreur normaux pour cet appel (#628) : levés, jamais remontés comme incidents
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
            ...(options.attendus ? { attendus: options.attendus } : {}),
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
     * si la page disparaît) : le joueur ne reste pas « fantôme » dans le lobby. Avec `revenir: true` (#276), le joueur
     * d'une partie en cours y garde sa place pendant le délai de retour (`session.retour.delai`).
     *
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { playerName, revenir? }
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
     * Entre dans un groupe par son code d'invitation (#105), public ou privé (un groupe privé ne se rejoint que
     * ainsi). Le code est remis en forme par le serveur (majuscules, espaces et tirets ignorés). Réponse :
     * `{ sessionId, session, mercure }` — `sessionId` est l'identifiant de la partie pour les appels suivants.
     * @param {string} code - Code du groupe (6 caractères)
     * @param {Object} data - { playerName, launchToken?, interactif? }
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @throws {NavinumAPIError} `SESSION_INTROUVABLE` (404) code inconnu, `EXCLU` (403), `GROUPE_COMPLET`,
     *         `PARTIE_EN_COURS`, `NOM_DEJA_PRIS` (409), `TROP_DE_TENTATIVES` (429), `NON_IDENTIFIE` (401)
     */
    async rejoindreParCode(code, data, options = {}) {
        const c = typeof code === 'string' ? code.trim() : '';
        if (!c) {
            throw new ValidationError('Code du groupe manquant', { code: 'requis' });
        }
        return this.client.post(`/api/session/code/${encodeURIComponent(c)}/join`, data, SessionAPI.bearer(options));
    }

    /**
     * Entre dans une partie ouverte aux autres visiteurs (#498), par son identifiant opaque (liste
     * `api.portails.partiesOuvertes()`, ou `?nvouverte=`), sans code. Réponse comme {@link SessionAPI#rejoindreParCode}.
     * Préférer `partie.rejoindreOuverte()`.
     * @param {string} id - Identifiant de la partie ouverte (24 caractères hexadécimaux)
     * @param {Object} data - { playerName, launchToken?, interactif? } (page du joueur, #591)
     * @param {OptionsSession} [options] - `visiteurToken`
     * @returns {Promise<{sessionId: string, session: Object, mercure: Object}>}
     * @throws {NavinumAPIError} `PROFIL_CACHE` (403, compte qui ne se montre pas, ou invité), `SESSION_INTROUVABLE` (404,
     *         plus ouverte), `GROUPE_COMPLET`, `NOM_DEJA_PRIS` (409), `EXCLU` (403), `NON_IDENTIFIE` (401)
     */
    async rejoindreOuverte(id, data, options = {}) {
        return this.client.post(`/api/session/ouverte/${encodeURIComponent(id)}/join`, data, SessionAPI.bearer({ visiteurToken: options.visiteurToken }));
    }

    /**
     * Invitations nominatives (#426) : le créateur invite des joueurs présents, désignés par la clé que donne la
     * présence (`api.presence.visibles`). Chaque invitation réserve une place pendant 10 minutes.
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { cles: string[] } (20 au plus)
     * @param {OptionsSession} [options]
     * @returns {Promise<{session: Object, invites: number, indisponibles: number}>}
     * @throws {NavinumAPIError} `NON_LEADER` (403), `GROUPE_COMPLET`, `JOUEUR_INDISPONIBLE`, `PARTIE_DEMARREE` (409),
     *         `VALIDATION` (400), `TROP_DE_REQUETES` (429)
     */
    async inviter(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/inviter`, data, SessionAPI.bearer(options));
    }

    /**
     * QR code du lien d'invitation (#649), pour le créateur dans le lobby. Le serveur construit le lien : l'adresse du jeu
     * de la partie, avec son code.
     * @param {string} sessionId - Identifiant de la session
     * @param {OptionsSession} [options]
     * @returns {Promise<{lien: string, image: string}>} `image` : SVG en `data:`, pour le `src` d'une image
     * @throws {NavinumAPIError} `NON_LEADER`, `NON_AUTORISE` (403), `SESSION_INTROUVABLE` (404), `PARTIE_DEMARREE`,
     *         `ETAPE_INACCESSIBLE` (409 : injouable depuis un autre appareil, borne…), `TROP_DE_REQUETES` (429)
     */
    async invitationQr(sessionId, options = {}) {
        return this.client.get(`${this.path(sessionId)}/invitation-qr`, SessionAPI.bearer(options));
    }

    /**
     * Invitations nominatives reçues par le visiteur (#426), encore valables, et l'autorisation de suivre son canal.
     * @param {Object} [filtre={}] - { interactif? } : seulement celles de cet interactif
     * @param {OptionsSession} [options] - `visiteurToken`
     * @returns {Promise<{invitations: Array<Object>, mercure: {hub: string, jeton: string, expire: string, topic: string}}>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` (401), `TROP_DE_REQUETES` (429)
     */
    async invitations(filtre = {}, options = {}) {
        return this.client.get('/api/invitations', SessionAPI.bearer({ visiteurToken: options.visiteurToken, interactif: filtre.interactif }));
    }

    /**
     * Accepte une invitation nominative (#426) : l'invité entre dans la partie (réponse comme {@link SessionAPI#join}).
     * @param {string} id - Identifiant de l'invitation
     * @param {Object} data - { playerName, launchToken?, interactif? } (page du joueur, #591)
     * @param {OptionsSession} [options] - `visiteurToken`
     * @returns {Promise<{sessionId: string, session: Object, mercure: Object}>}
     * @throws {NavinumAPIError} `INVITATION_INTROUVABLE` (404), `NOM_DEJA_PRIS` (409), `EXCLU` (403)…
     */
    async accepterInvitation(id, data, options = {}) {
        return this.client.post(`/api/invitations/${encodeURIComponent(id)}/accepter`, data, SessionAPI.bearer({ visiteurToken: options.visiteurToken }));
    }

    /**
     * Refuse une invitation nominative (#426) : sa place est libérée.
     * @param {string} id - Identifiant de l'invitation
     * @param {OptionsSession} [options] - `visiteurToken`
     * @returns {Promise<{status: string}>}
     * @throws {NavinumAPIError} `INVITATION_INTROUVABLE` (404)
     */
    async refuserInvitation(id, options = {}) {
        return this.client.post(`/api/invitations/${encodeURIComponent(id)}/refuser`, {}, SessionAPI.bearer({ visiteurToken: options.visiteurToken }));
    }

    /**
     * Réglages du groupe par l'hôte, dans le lobby (#105) : nom d'un groupe privé, options libres publiées au groupe.
     * Niveau de difficulté (#571, jeu qui déclare `x-navinum.difficultes`) : `{ difficulte?, figer? }`, permis aussi une
     * fois la partie démarrée, sans autre réglage, tant que le niveau n'est pas figé (`session.difficulte.figee`).
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { nom?, options?, ouverte?, difficulte?, figer? } (`options` : objet, ou null pour l'effacer ;
     *        `ouverte` (#498) : partie ouverte aux autres visiteurs, ou non ; `difficulte` : `id` d'un niveau proposé ; `figer: true` : le niveau ne change plus)
     * @param {OptionsSession} [options]
     * @returns {Promise<{session: Object}>}
     * @throws {NavinumAPIError} `NON_LEADER` (403), `PARTIE_DEMARREE` (409), `VALIDATION`, `SESSION_INVALIDE` (400),
     *         `DIFFICULTE_INVALIDE` (400), `DIFFICULTE_FIGEE`, `PARTIE_TERMINEE` (409), `PROFIL_CACHE` (409, `ouverte` :
     *         l'hôte ne se montre pas aux autres)
     */
    async reglages(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/reglages`, data, SessionAPI.bearer(options));
    }

    /**
     * L'hôte exclut un joueur du lobby (#105) ; le joueur exclu ne peut plus revenir dans le groupe.
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { joueur } (nom du joueur)
     * @param {OptionsSession} [options]
     * @returns {Promise<{session: Object}>}
     * @throws {NavinumAPIError} `NON_LEADER` (403), `PARTIE_DEMARREE` (409), `VALIDATION` (400)
     */
    async exclure(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/exclure`, data, SessionAPI.bearer(options));
    }

    /**
     * Crée une nouvelle session ou rejoint une session existante. La réponse porte l'autorisation d'abonnement au
     * canal privé de la partie (`mercure`, voir {@link TempsReel#suivre}).
     * @param {Object} data - { playerName, sessionId?, nom?, prive?, ouverte?, rfidGroupeName?, launchToken?, interactif? } —
     *        `ouverte: true` (#498) : ouverte aux autres visiteurs dès la création (409 `PROFIL_CACHE` sinon) ;
     *        `prive` (#105) : groupe rejoint par son code seulement (identifiant `#<code>`, `nom` = libellé) ; sans nom,
     *        le serveur en génère un ; chaque groupe reçoit un code (`session.code`) ; `launchToken` (jeton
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
     * @param {Object} data - { playerName, launchToken?, reprendre? } — `reprendre: true` (#276) : revenir seulement
     *        (partie finie : 404 `SESSION_INTROUVABLE`, sans ouvrir de nouveau lobby)
     * @param {OptionsSession} [options] - Jeton visiteur du joueur ; le même visiteur qui revient retrouve sa place,
     *        y compris dans une partie en cours pendant le délai de retour (#276)
     * @throws {NavinumAPIError} code `GROUPE_COMPLET` (409) si le groupe est plein, `PARTIE_EN_COURS` (409),
     *         `NOM_DEJA_PRIS` (409), `NON_IDENTIFIE` (401), `SESSION_INTROUVABLE` (404, aussi pour un groupe privé),
     *         `EXCLU` (403)
     */
    async join(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/join`, data, SessionAPI.bearer(options));
    }

    /**
     * Quitte une session (le joueur désigné par le jeton visiteur)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} [data] - { playerName (facultatif, ignoré par le serveur), revenir? } — `revenir: true` (#276) :
     *        départ involontaire (page fermée), le joueur d'une partie en cours garde sa place pendant le délai de retour ;
     *        launchToken? (#5) : sur un écran du musée, prouve le joueur quand son jeton ne vaut plus
     * @param {OptionsSession} [options]
     * @param {boolean} [options.keepalive=false] - Envoi qui survit à la page (page en train de se fermer)
     */
    async leave(sessionId, data = {}, options = {}) {
        return this.client.post(`${this.path(sessionId)}/leave`, data, {
            ...(options.keepalive ? { keepalive: true } : {}), ...SessionAPI.bearer(options),
        });
    }

    /**
     * Démarre une session (le jeu), par le leader désigné par le jeton visiteur
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - { variante?, epreuve? } — `epreuve` : éléments secrets à trouver (pointeur dans la
     *        configuration), vérifiés par le serveur
     * @param {OptionsSession} [options]
     */
    async start(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/start`, data, SessionAPI.bearer(options));
    }

    /**
     * Met à jour le score d'un joueur (partie en cours, +1 au plus par appel ; renvoyer le même score est sans effet)
     * @param {string} sessionId - Identifiant de la session
     * @param {Object} data - `{ score, bot? }` ; `bot` (#332) : au nom de ce bot, animé par l'appareil du joueur
     * @param {OptionsSession} [options] - Le joueur qui marque (jeton visiteur)
     * @throws {NavinumAPIError} code `SCORE_REFUSE` (409) si le score n'est pas plausible ; `NON_AUTORISE` (403) pour
     *         un bot inconnu ou animé par un autre appareil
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
     * Épreuve : propose une réponse, comparée par le serveur au secret de la configuration.
     * @param {string} sessionId
     * @param {Object} data - { reponse, element? } (ex. `reponse: { x, y }` ; `element` : rang de l'élément visé,
     *        obligatoire quand chaque joueur a ses propres essais ou son propre temps par élément, #590)
     * @param {OptionsSession} [options]
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null), debloques: number[], attente: (Object|undefined), session: Object}>}
     *          `attente` (#258) : activations d'un élément conjoint (voir `partie.onAttente()`)
     * @throws {NavinumAPIError} `PARTIE_TERMINEE` (409), `NON_AUTORISE` (403), `VALIDATION` (400), `CONFLIT` (409) ; temps limité par élément
     *         (#586) : `TEMPS_ECOULE` (409, corps `{ error, code, index, revele, session }`), `ELEMENT_NON_COMMENCE` (409) ; activité (#850)
     *         réussie trop vite : `TROP_TOT` (409, corps `{ error, code, attendre }`, ms)
     */
    async verifier(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/verifier`, data, SessionAPI.bearer(options));
    }

    /**
     * Épreuve : indice, compté au joueur : texte suivant d'un élément (#259, `{ texte, rang, reste, index }`) ou zone
     * élargie autour d'un élément non trouvé (`{ x, y, r, index }`). Préférer `partie.indice()`.
     * @param {string} sessionId
     * @param {Object} [data] - `{ element? }` : rang de l'élément visé
     * @param {OptionsSession} [options]
     * @returns {Promise<{indice: Object, session: Object}>}
     * @throws {NavinumAPIError} `CONFLIT` (409, plus d'indice), `VERROUILLE` (409), `VALIDATION` (400)
     */
    async indice(sessionId, data = {}, options = {}) {
        return this.client.post(`${this.path(sessionId)}/indice`, data, SessionAPI.bearer(options));
    }

    /**
     * Épreuve : passe des éléments (#345, `x-navinum.epreuve.passer`), réglés sans point. Préférer `partie.passer()`.
     * @param {string} sessionId
     * @param {Object} data - `{ elements: number[] }` : rangs des éléments à passer
     * @param {OptionsSession} [options]
     * @returns {Promise<{passes: number[], revele: Object<string, Object>, session: Object}>}
     * @throws {NavinumAPIError} `CONFLIT` (409, option absente), `VALIDATION` (400, rang hors partie), `VERROUILLE`
     *         (409), `PARTIE_TERMINEE` (409)
     */
    async passer(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/passer`, data, SessionAPI.bearer(options));
    }

    /**
     * Épreuve : le joueur commence un élément (#566) ; le serveur garde l'heure du premier appel. Préférer
     * `partie.commencerElement()`.
     * @param {string} sessionId
     * @param {Object} data - `{ element: number }` : rang de l'élément montré au joueur
     * @param {OptionsSession} [options]
     * @returns {Promise<{element: number, debut: number, ecoule: number}>}
     * @throws {NavinumAPIError} `VALIDATION` (400, rang hors partie), `VERROUILLE` (409), `PARTIE_TERMINEE` (409)
     */
    async commencer(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/commencer`, data, SessionAPI.bearer(options));
    }

    /**
     * Épreuve : à l'échéance, demande la fin de la partie (le serveur décide ; sans effet avant l'échéance).
     * @param {string} sessionId
     * @param {OptionsSession} [options] - Un joueur de la partie
     * @returns {Promise<{session: Object}>}
     */
    async fin(sessionId, options = {}) {
        return this.client.post(`${this.path(sessionId)}/fin`, {}, SessionAPI.bearer(options));
    }

    /**
     * Épreuves enchaînées (#467, `x-navinum.partie.enchainement`) : le leader lance l'épreuve suivante dans la même
     * partie. Préférer `partie.epreuveSuivante()`.
     * @param {string} sessionId
     * @param {Object} data - `{ epreuve, variante? }` : pointeur des éléments de la nouvelle épreuve, variante libre
     * @param {OptionsSession} [options] - Le leader
     * @returns {Promise<{status: string, session: Object}>}
     * @throws {NavinumAPIError} `NON_LEADER` (403), `EPREUVE_EN_COURS` (409), `ENCHAINEMENT_NON_DECLARE` (409),
     *         `PARTIE_TERMINEE` (409), `VALIDATION` (400)
     */
    async epreuve(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/epreuve`, data, SessionAPI.bearer(options));
    }

    /**
     * Épreuves enchaînées (#467) : le leader termine la partie (l'épreuve en cours est terminée d'abord). Préférer
     * `partie.terminer()`.
     * @param {string} sessionId
     * @param {OptionsSession} [options] - Le leader
     * @returns {Promise<{status: string, session: Object}>}
     * @throws {NavinumAPIError} `NON_LEADER` (403), `ENCHAINEMENT_NON_DECLARE` (409), `PARTIE_TERMINEE` (409)
     */
    async terminer(sessionId, options = {}) {
        return this.client.post(`${this.path(sessionId)}/terminer`, {}, SessionAPI.bearer(options));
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

    /**
     * Signal éphémère au groupe (#255) : publié aux joueurs (`partie.signal` → `{ joueur, type, donnees }`), jamais
     * gardé. Préférer `partie.signaler()` (module multijoueur), qui respecte l'intervalle du groupe. Jamais renvoyé par
     * cette méthode si le réseau manque (#609) : une position est vite périmée.
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {{type: string, donnees: *, bot: (string|undefined)}} data - `type` : `^[a-z][a-z0-9._-]{0,31}$` ;
     *        `donnees` : 512 octets au plus en JSON ; `bot` (#332) : au nom de ce bot, animé par l'appareil du joueur
     *        (publié avec son libellé et `bot`)
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @param {number} [options.delai] - Temps laissé au serveur pour répondre (ms), `config.timeout` par défaut
     * @returns {Promise<{status: string}>} 202
     * @throws {NavinumAPIError} `VALIDATION` (400), `NON_AUTORISE` (403), `SESSION_INTROUVABLE` (404),
     *         `TROP_DE_REQUETES` (429, signal ignoré), `RESEAU`
     */
    async signal(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/signal`, data, {
            tentatives: 1, ...(options.delai ? { delai: options.delai } : {}), ...SessionAPI.bearer(options),
        });
    }

    /**
     * Journal du navigateur (#425) : envoie un lot d'événements temps réel, écrits par le serveur dans le journal
     * `temps_reel`. Préférer `api.tempsReel.journal` (qui groupe et envoie seul). Ni nouvelle tentative, ni erreur
     * signalée aux écouteurs de `api.onError()` : le journal ne gêne jamais le jeu.
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {{evenements: Array<{evenement: string, date: number, donnees?: Object}>}} data - 50 événements au plus
     * @param {Object} [options] - Jeton visiteur du joueur et interactif (comme {@link OptionsSession})
     * @param {boolean} [options.keepalive=false] - Envoi qui survit à la page (page cachée ou quittée)
     * @param {AbortSignal} [options.signal] - Pour abandonner l'envoi
     * @returns {Promise<{recus: number}>} 202
     * @throws {NavinumAPIError} `VALIDATION` (400), `NON_IDENTIFIE` (401), `NON_AUTORISE` (403),
     *         `SESSION_INTROUVABLE` (404), `TROP_DE_REQUETES` (429)
     */
    async journal(sessionId, data, options = {}) {
        return this.client.executeRequest('POST', `${this.path(sessionId)}/journal`, data, {
            ...(options.keepalive ? { keepalive: true } : {}), ...(options.signal ? { signal: options.signal } : {}), ...SessionAPI.bearer(options),
        });
    }

    /**
     * État partagé de la partie (#256) : petit JSON libre commun au groupe. Préférer `partie.etatPartage` (module
     * multijoueur).
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{etat: *, version: number}>} `etat` null et `version` 0 tant que personne n'a écrit
     * @throws {NavinumAPIError} `NON_AUTORISE` (403), `SESSION_INTROUVABLE` (404)
     */
    async lireEtat(sessionId, options = {}) {
        return this.client.get(`${this.path(sessionId)}/etat`, SessionAPI.bearer(options));
    }

    /**
     * Écrit l'état partagé de la partie (#256), publié au groupe (`partie.etat-partage`).
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {{etat: *, version: number}} data - `version` : celle lue (obligatoire) ; `etat` : 16 Ko au plus en JSON
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{etat: *, version: number}>} Nouvelle version
     * @throws {NavinumAPIError} `CONFLIT` (409 : l'état a changé depuis la lecture), `VALIDATION` (400),
     *         `PARTIE_TERMINEE` (409), `NON_AUTORISE` (403), `SESSION_INTROUVABLE` (404)
     */
    async ecrireEtat(sessionId, data, options = {}) {
        return this.client.put(`${this.path(sessionId)}/etat`, data, SessionAPI.bearer(options));
    }

    /**
     * Part du joueur (#257) : ses éléments des listes réparties (`x-navinum.repartition`), jamais ceux d'un autre.
     * Préférer `partie.part()` (module multijoueur).
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{part: Array<{element: string, valeur: *}>, partages: Array<{element: string, joueur: string, valeur: *, a: number}>}>}
     * @throws {NavinumAPIError} `NON_AUTORISE` (403), `SESSION_INTROUVABLE` (404)
     */
    async part(sessionId, options = {}) {
        return this.client.get(`${this.path(sessionId)}/part`, SessionAPI.bearer(options));
    }

    /**
     * Partage un élément de sa part avec le groupe (#257) : il devient public (`session.repartition.partages`).
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {{element: string}} data - Élément reçu dans la part
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{partage: {element: string, joueur: string, valeur: *, a: number}, session: Object}>}
     * @throws {NavinumAPIError} `NON_AUTORISE` (403 : pas dans sa part), `VALIDATION` (400), `PARTIE_TERMINEE` (409)
     */
    async partager(sessionId, data, options = {}) {
        return this.client.post(`${this.path(sessionId)}/partager`, data, SessionAPI.bearer(options));
    }

    /**
     * Envoie un message vocal au groupe (#265), en multipart : publié aux joueurs (`partie.vocal` → `{ joueur, url,
     * duree }`). Préférer le module `api.voix`, qui enregistre, envoie et lit les messages.
     *
     * @param {string} sessionId - Identifiant de la session (nom du groupe)
     * @param {{fichier: Blob, duree: number}} data - Enregistrement (WebM/Opus, Ogg/Opus ou MP4/AAC) et sa durée en ms
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{url: string, duree: number}>} 201
     * @throws {NavinumAPIError} `VALIDATION` (400 : type, taille, durée), `NON_AUTORISE` (403 : pas joueur, messages
     *         désactivés, moins de deux joueurs), `SESSION_INTROUVABLE` (404), `PARTIE_TERMINEE` (409 : partie pas en
     *         cours), `TROP_DE_REQUETES` (429 : messages trop rapprochés, ou place du serveur épuisée)
     */
    async envoyerVocal(sessionId, data, options = {}) {
        const formulaire = new FormData();
        const type = (data && data.fichier && data.fichier.type) || '';
        const extension = type.includes('ogg') ? 'ogg' : (type.includes('mp4') ? 'm4a' : 'webm');
        formulaire.append('fichier', data.fichier, `message.${extension}`);
        formulaire.append('duree', String(Math.round(data.duree)));
        return this.client.post(`${this.path(sessionId)}/vocal`, formulaire, SessionAPI.bearer(options));
    }

    /**
     * Lit un message vocal du groupe (#265) avec le jeton du joueur : `url` est celle publiée dans `partie.vocal`.
     *
     * @param {string} url - Adresse publiée par le serveur (`/api/session/<groupe>/vocal/<fichier>?interactif=…`)
     * @param {OptionsSession} [options] - Jeton visiteur du joueur (l'interactif est déjà dans `url`)
     * @returns {Promise<Blob>} Le fichier audio
     * @throws {NavinumAPIError} `INTROUVABLE` (404 : effacé à la fin de la partie), `NON_AUTORISE` (403)
     */
    async lireVocal(url, options = {}) {
        return this.client.get(SessionAPI.adresseVocal(url), { ...SessionAPI.bearer({ visiteurToken: options.visiteurToken }), reponse: 'blob' });
    }

    /**
     * Signale un message vocal reçu (#265) : journalisé pour l'organisateur ; le message reste lisible.
     *
     * @param {string} url - Adresse du message (celle publiée dans `partie.vocal`)
     * @param {OptionsSession} [options] - Jeton visiteur du joueur
     * @returns {Promise<{status: string}>} 202
     * @throws {NavinumAPIError} `INTROUVABLE` (404), `NON_AUTORISE` (403)
     */
    async signalerVocal(url, options = {}) {
        const adresse = new URL(SessionAPI.adresseVocal(url), 'http://navinum.invalid');
        return this.client.post(`${adresse.pathname}/signaler${adresse.search}`, {}, SessionAPI.bearer({ visiteurToken: options.visiteurToken }));
    }

    /**
     * Adresse d'un message vocal, contrôlée : un chemin relatif de Navinum (`/api/session/…/vocal/…`), jamais une autre
     * origine (le jeton du joueur n'est envoyé qu'au serveur Navinum).
     * @param {string} url
     * @returns {string}
     * @private
     */
    static adresseVocal(url) {
        const chemin = typeof url === 'string' ? url.split('?')[0] : '';
        if (!/^\/api\/session\/[^/?#]+\/vocal\/[^/?#]+(\?[^#]*)?$/.test(url) || /(^|\/)(\.|%2e){1,2}(\/|$)/i.test(chemin)) {
            throw new ValidationError('Adresse de message vocal invalide', { url: 'chemin /api/session/…/vocal/… attendu' });
        }
        return url;
    }
}

export default SessionAPI;
