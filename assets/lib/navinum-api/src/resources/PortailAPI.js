/**
 * Appels HTTP du portail visiteur (#88) : catalogue, lancement d'une étape, progression du joueur, analyse d'un
 * portrait pour l'avatar (#405).
 * Aucune logique ici : voir le module {@link Portail} (`api.portail`).
 *
 * @class
 */
export class PortailAPI {
    /**
     * @param {ApiClient} client
     */
    constructor(client) {
        this.client = client;
    }

    /**
     * Expositions en cours ou à venir, leurs parcours et leurs étapes (public).
     * @returns {Promise<{expositions: Array<Object>}>}
     */
    async catalogue() {
        return this.client.get('/api/portail/catalogue');
    }

    /**
     * Crée un lancement pour une étape et rend l'adresse de l'interactif (`?nv=`).
     * @param {string} etapeId - Identifiant de l'étape (placement de l'interactif dans un parcours)
     * @param {string} [token] - Jeton visiteur : la partie lui est rattachée
     * @param {string} [exposition] - Identifiant de l'exposition où se trouve le visiteur
     * @returns {Promise<{url: string, expiresAt: string}>}
     * @throws {NotFoundError} code `INTROUVABLE` ; {NavinumAPIError} `VERROUILLE` (409 : jeu du parcours à finir d'abord, `body.avant`
     *         `{ id, titre }`, #818), `TROP_DE_TENTATIVES` (429)
     */
    async lancer(etapeId, token, exposition) {
        return this.client.post(`/api/portail/etapes/${encodeURIComponent(etapeId)}/lancer`, exposition ? { exposition } : {},
            token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    }

    /**
     * Crée un lancement neuf pour un interactif hébergé (#173, #681) et rend son adresse (`?nv=`) : le joueur lui est remis.
     * @param {string} interactifId - Identifiant de l'interactif
     * @param {string} token - Jeton visiteur (obligatoire)
     * @param {string} [lancement] - Jeton du lancement d'où vient le joueur : son étape et son exposition sont reprises
     * @returns {Promise<{url: string, expiresAt: string, etape: ?string}>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` (401), `INTROUVABLE` (404), `VERROUILLE` (409, comme `lancer`), `TROP_DE_TENTATIVES` (429)
     */
    async lancerInteractif(interactifId, token, lancement) {
        return this.client.post(`/api/portail/interactifs/${encodeURIComponent(interactifId)}/lancer`, lancement ? { lancement } : {},
            { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Signale qu'une page du portail est toujours ouverte sur un poste du musée (#128) : le serveur le reconnaît à son cookie.
     * @returns {Promise<string>} réponse vide (204)
     * @interne Réservé au portail.
     */
    async contactDuPoste() {
        return this.client.post('/api/portail/poste/contact');
    }

    /**
     * Progression du joueur connecté.
     * @param {string} token - Jeton visiteur
     * @param {string} [lancement] - Jeton de lancement (`?nv=`) d'une partie : la réponse porte aussi ses `gains`
     * @returns {Promise<Progression>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE`
     */
    async progression(token, lancement) {
        const requete = lancement ? `?lancement=${encodeURIComponent(lancement)}` : '';
        return this.client.get(`/api/visiteur/moi/progression${requete}`, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Médailles du joueur connecté, puis celles qu'il peut gagner (#603).
     * @param {string} token - Jeton visiteur
     * @returns {Promise<{medailles: Array<MedailleDuJoueur>}>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE`
     */
    async medailles(token) {
        return this.client.get('/api/visiteur/moi/medailles', { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Composition de l'avatar d'après une photo (#405) : service configuré, et joueur autorisé à envoyer une photo.
     * @param {string} [token] - Jeton visiteur (sans jeton, `autorise` vaut null)
     * @returns {Promise<{disponible: boolean, autorise: ?boolean}>}
     */
    async analysePortrait(token) {
        return this.client.get('/api/portail/avatar/analyse', token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    }

    /**
     * Envoie un portrait (JPEG ou WebP en base64) et rend les réglages proposés.
     * @param {string} token - Jeton visiteur (obligatoire)
     * @param {{image: string, consentement: true}} donnees
     * @returns {Promise<{proposition: Object}>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` (401), `VALIDATION` (400), `NON_AUTORISE` (403),
     *         `TROP_DE_TENTATIVES` (429), `SERVEUR` (503)
     */
    async analyserPortrait(token, donnees) {
        return this.client.post('/api/portail/avatar/analyse', donnees, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Jeton d'abonnement au canal de présence du portail (#400) : la page qui s'abonne compte parmi les présents.
     * @param {{exposition: (string|null), interactif: (string|null), lancement: (string|undefined)}} lieu - Où est la page ;
     *        `lancement` : jeton `?nv=` d'une page de jeu, d'où le serveur tire l'étape (#703)
     * @param {string} [token] - Jeton visiteur (sans lui, la page compte sans identité)
     * @returns {Promise<{mercure: {hub: string, jeton: string, expire: string, topic: string}}>}
     * @throws {NavinumAPIError} `TROP_DE_REQUETES` (429)
     */
    async presenceAbonnement(lieu, token) {
        return this.client.post('/api/portail/presence/abonnement', lieu,
            token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    }

    /**
     * Nombres de la présence (#400), publics : `{ disponible, musee, expositions, interactifs, etapes, parties, partiesParEtape }`.
     * `etapes` ne compte jamais le demandeur (#703).
     * @param {string[]} [lancements] - Repères des jeux ouverts par ce navigateur, à ne pas compter
     * @param {string} [token] - Jeton visiteur du demandeur, à ne pas compter
     * @returns {Promise<Object>}
     */
    async presence(lancements = [], token) {
        return this.client.get(`/api/portail/presence${lancements.length ? `?lancements=${lancements.join(',')}` : ''}`,
            token ? { headers: { Authorization: `Bearer ${token}` } } : {});
    }

    /**
     * Visiteurs présents qui se montrent aux autres (#400), pour un compte connecté.
     * @param {{exposition?: string, interactif?: string, q?: string}} filtre
     * @param {string} token - Jeton visiteur d'un compte
     * @returns {Promise<{disponible: boolean, total: number, joueurs: Array<Object>}>}
     * @throws {UnauthorizedError} `NON_IDENTIFIE` (401, invité compris) ; {NavinumAPIError} `TROP_DE_REQUETES` (429)
     */
    async presenceVisibles(filtre, token) {
        const params = new URLSearchParams();
        if (filtre.exposition) params.set('exposition', filtre.exposition);
        if (filtre.interactif) params.set('interactif', filtre.interactif);
        if (filtre.q) params.set('q', filtre.q);
        const requete = params.toString();
        return this.client.get(`/api/portail/presence/visibles${requete ? `?${requete}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Parties ouvertes aux autres visiteurs (#498), pour un compte connecté qui se montre. Préférer
     * `api.multijoueur.ouvertes.lister()`.
     * @param {{exposition?: string, interactif?: string}} filtre
     * @param {string} token - Jeton visiteur d'un compte
     * @returns {Promise<{total: number, parties: Array<Object>}>}
     * @throws {UnauthorizedError} `NON_IDENTIFIE` (401, invité compris) ; {NavinumAPIError} `PROFIL_CACHE` (403, avec
     *         `total` dans le corps), `TROP_DE_REQUETES` (429)
     */
    async partiesOuvertes(filtre, token) {
        const params = new URLSearchParams();
        if (filtre.exposition) params.set('exposition', filtre.exposition);
        if (filtre.interactif) params.set('interactif', filtre.interactif);
        const requete = params.toString();
        return this.client.get(`/api/portail/parties-ouvertes${requete ? `?${requete}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
    }
}
