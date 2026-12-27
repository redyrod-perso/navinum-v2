import { BaseResource } from './BaseResource.js';
import { ValidationError } from '../core/Errors.js';

export { VISITEUR_STORAGE_KEY } from '../modules/auth/Stockage.js';

/**
 * Profil public d'un visiteur (jamais d'email ni d'information personnelle).
 * @typedef {Object} VisiteurProfil
 * @property {string} id - UUID du visiteur
 * @property {string} pseudo - Pseudo affiché
 * @property {boolean} anonyme - true pour un visiteur invité (sans compte)
 */

/**
 * Appels HTTP de l'identification des visiteurs (ressource du serveur, sans logique de session).
 *
 * La logique (session, reprise sur l'appareil, conservation, mode borne) est dans le module
 * d'authentification : **utiliser `api.auth`** dans les interactifs.
 *
 * Endpoints :
 * - `POST /api/visiteur/invite` `{ pseudo }` → `{ visiteur, token, expiresAt, appareil }` (201)
 * - `POST /api/visiteur/reprendre` `{ pseudo, appareil }` → `{ visiteur, token, expiresAt }`
 * - `POST /api/visiteur/renouveler` (Bearer) → `{ token, expiresAt }`
 * - `POST /api/visiteur/deconnexion` (Bearer) → 204
 * - `GET  /api/visiteur/moi` (Bearer) → `{ visiteur }`
 *
 * Les opérations CRUD héritées de BaseResource (`/api/visiteurs`) sont réservées à l'admin (401 sinon).
 *
 * @class
 */
export class VisiteurAPI extends BaseResource {
    constructor(client) {
        super(client, 'visiteur', { basePath: '/api/visiteurs' });
    }

    /**
     * Crée un visiteur invité (sans compte) à partir d'un pseudo.
     *
     * @param {string} pseudo - Pseudo, 2 à 40 caractères
     * @returns {Promise<{visiteur: VisiteurProfil, token: string, expiresAt: string, appareil: string}>} Le profil,
     *          le jeton visiteur (30 min, renouvelable) et le secret de l'appareil (pour reprendre le profil)
     * @throws {ValidationError} Si le pseudo est vide ou invalide (400)
     * @throws {NetworkError} En cas d'erreur réseau
     *
     * @example
     * const { visiteur, token } = await api.visiteurs.inviter('Alice');
     */
    async inviter(pseudo) {
        const value = typeof pseudo === 'string' ? pseudo.trim() : '';
        if (value.length < 2 || value.length > 40) {
            throw new ValidationError('Le pseudo doit faire entre 2 et 40 caractères', { pseudo: 'invalide' });
        }
        return this.client.post('/api/visiteur/invite', { pseudo: value });
    }

    /**
     * Profil du visiteur correspondant à un jeton (vérifie aussi que le jeton est toujours valide).
     *
     * @param {string} token - Jeton visiteur (`nvv1.…`)
     * @returns {Promise<{visiteur: VisiteurProfil}>}
     * @throws {UnauthorizedError} Si le jeton est absent ou invalide (401)
     *
     * @example
     * const { visiteur } = await api.visiteurs.moi(saved.token);
     */
    async moi(token) {
        if (!token) {
            throw new ValidationError('Jeton visiteur manquant', { token: 'requis' });
        }
        return this.client.get('/api/visiteur/moi', { reprise: false, headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Reprend le visiteur conservé sur cet appareil après expiration de sa session (30 min d'inactivité,
     * 12 h au plus) : même profil (XP, médailles) si le pseudo et le secret de l'appareil correspondent.
     *
     * @param {Object} data - `{ pseudo, appareil }` (secret d'appareil `nva1.…`), ou `{ pseudo, ancienJeton }`
     *        pour échanger un ancien jeton `nvv1` (renvoie alors aussi `appareil`)
     * @param {Object} [options] - Options de l'appel (`tentatives`)
     * @returns {Promise<{visiteur: VisiteurProfil, token: string, expiresAt: string, appareil?: string}>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE` : appareil inconnu ou révoqué, pseudo différent
     */
    async reprendre(data, options = {}) {
        return this.client.post('/api/visiteur/reprendre', data, options);
    }

    /**
     * Prolonge une session encore valide de 30 min (12 h au plus depuis l'identification).
     *
     * @param {string} token - Jeton visiteur en cours
     * @returns {Promise<{token: string, expiresAt: string}>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE` : session expirée ou révoquée
     */
    async renouveler(token) {
        return this.client.post('/api/visiteur/renouveler', {}, { reprise: false, headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Déconnecte cet appareil côté serveur (ses jetons deviennent invalides immédiatement). Idempotent.
     *
     * @param {string} token - Jeton visiteur en cours
     * @returns {Promise<void>}
     */
    async deconnexion(token) {
        await this.client.post('/api/visiteur/deconnexion', {}, { reprise: false, headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Crée un compte (e-mail + mot de passe). Avec le jeton d'un **invité**, c'est lui qui devient un compte
     * (mêmes XP et médailles) ; la réponse n'inclut alors pas de nouveau secret d'appareil.
     *
     * @param {{email: string, motDePasse: string, pseudo?: string, newsletter?: boolean, fermerAutresSessions?: boolean}} data -
     *        `fermerAutresSessions` : les autres appareils de l'invité sont déconnectés (#677)
     * @param {string} [jetonInvite] - Jeton visiteur de l'invité à transformer
     * @returns {Promise<{visiteur: VisiteurProfil, token: string, expiresAt: string, appareil?: string}>}
     * @throws {ValidationError} code `VALIDATION` ; {NavinumAPIError} `EMAIL_DEJA_UTILISE` (409), `TROP_DE_TENTATIVES` (429)
     */
    async inscription(data, jetonInvite) {
        return this.client.post('/api/visiteur/inscription', data,
            jetonInvite ? { headers: { Authorization: `Bearer ${jetonInvite}` } } : {});
    }

    /**
     * Connexion à un compte (e-mail + mot de passe) : nouvel appareil, jeton de 30 min.
     *
     * @param {{email: string, motDePasse: string}} data
     * @returns {Promise<{visiteur: VisiteurProfil, token: string, expiresAt: string, appareil: string}>}
     * @throws {UnauthorizedError} code `IDENTIFIANTS_INVALIDES` ; {NavinumAPIError} `TROP_DE_TENTATIVES` (429)
     */
    async connexion(data) {
        return this.client.post('/api/visiteur/connexion', data);
    }

    /**
     * Profil privé du visiteur connecté (#91) : pseudo, avatar, et pour un compte e-mail, prénom, nom, date de
     * naissance, genre (`femme`, `homme` ou null, #669), code postal, ville, consentement newsletter.
     * @param {string} token
     * @returns {Promise<ProfilVisiteur>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE`
     */
    async profil(token) {
        return this.client.get('/api/visiteur/moi/profil', { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Modifie le profil : seuls les champs envoyés changent (chaîne vide = effacer).
     * @param {string} token
     * @param {Object} donnees
     * @returns {Promise<ProfilVisiteur>} le profil à jour
     * @throws {ValidationError} code `VALIDATION` ; {UnauthorizedError} `NON_IDENTIFIE`
     */
    async modifierProfil(token, donnees) {
        return this.client.patch('/api/visiteur/moi/profil', donnees, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Toutes les données du visiteur (RGPD, #92) : profil, compte, XP, médailles, parties.
     * @param {string} token
     * @returns {Promise<Object>}
     */
    async exporter(token) {
        return this.client.get('/api/visiteur/moi/export', { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Mémoire du joueur pour un interactif (#176) : `GET /api/visiteur/moi/memoire/{interactif}`.
     * @param {string} token - Jeton visiteur
     * @param {string} interactif - Identifiant (UUID) de l'interactif
     * @returns {Promise<{etat: Object|null, modifieeLe: string|null}>}
     */
    async memoire(token, interactif) {
        return this.client.get(`/api/visiteur/moi/memoire/${encodeURIComponent(interactif)}`, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Remplace la mémoire du joueur pour un interactif : `PUT /api/visiteur/moi/memoire/{interactif}`.
     * @param {string} token
     * @param {string} interactif
     * @param {Object} etat - Objet JSON, 32 Ko au plus
     * @param {Object} [options]
     * @param {boolean} [options.keepalive=false] - Page cachée ou quittée : la requête part même si la page disparaît
     * @returns {Promise<{etat: Object, modifieeLe: string}>}
     */
    async ecrireMemoire(token, interactif, etat, { keepalive = false } = {}) {
        return this.client.put(`/api/visiteur/moi/memoire/${encodeURIComponent(interactif)}`, { etat }, {
            headers: { Authorization: `Bearer ${token}` }, ...(keepalive ? { keepalive: true } : {}),
        });
    }

    /**
     * Efface la mémoire du joueur pour un interactif : `DELETE /api/visiteur/moi/memoire/{interactif}`.
     * @param {string} token
     * @param {string} interactif
     * @returns {Promise<void>}
     */
    async effacerMemoire(token, interactif) {
        return this.client.delete(`/api/visiteur/moi/memoire/${encodeURIComponent(interactif)}`, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Supprime le compte du visiteur (RGPD, #92) : anonymisation définitive.
     * @param {string} token
     * @returns {Promise<void>}
     * @throws {ValidationError} code `VALIDATION` (confirmation manquante)
     */
    async supprimer(token) {
        return this.client.requestWithRetry('DELETE', '/api/visiteur/moi', { confirmation: 'SUPPRIMER' }, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Badge du compte connecté (#5) : `GET /api/visiteur/moi/badge`.
     * @param {string} token
     * @returns {Promise<{badge: ({depuis: string}|null)}>}
     */
    async badge(token) {
        return this.client.get('/api/visiteur/moi/badge', { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Rattache un badge au compte connecté : `POST /api/visiteur/moi/badge`. Passer par `api.rfid.activer()`, qui lit le badge.
     * @param {string} token
     * @param {{numero: string, remplacer?: boolean}} donnees - `remplacer: true` exigé si un autre badge est actif
     * @returns {Promise<{badge: {depuis: string}, identifiant: (string|null)}>} `identifiant` : à écrire sur le badge (Web
     *          NFC), donné cette seule fois ; null si ce badge était déjà celui du compte
     * @throws {NavinumAPIError} `BADGE_DEJA_ENREGISTRE`, `BADGE_DEJA_UTILISE`, `BADGE_DESACTIVE`, `BADGE_RESERVE` (409), `BADGE_INCONNU` (404)…
     */
    async activerBadge(token, donnees) {
        return this.client.post('/api/visiteur/moi/badge', donnees, { discret: true, headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Détache le badge du compte connecté : `DELETE /api/visiteur/moi/badge`.
     * @param {string} token
     * @returns {Promise<void>}
     */
    async retirerBadge(token) {
        await this.client.delete('/api/visiteur/moi/badge', { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Renvoie le lien de vérification de l'adresse du compte connecté (3 e-mails par 24 h au plus).
     * @param {string} token - Jeton visiteur d'un compte
     * @returns {Promise<{emailVerifie: boolean, envoye: boolean}>}
     * @throws {UnauthorizedError} code `NON_IDENTIFIE` (pas un compte, ou jeton expiré)
     */
    async renvoyerVerification(token) {
        return this.client.post('/api/visiteur/email/renvoyer', {}, { headers: { Authorization: `Bearer ${token}` } });
    }

    /**
     * Confirme l'adresse avec le jeton du lien reçu par e-mail.
     * @param {string} jeton
     * @returns {Promise<{emailVerifie: true}>}
     * @throws {ValidationError} code `LIEN_COMPTE_INVALIDE`
     */
    async verifierEmail(jeton) {
        return this.client.post('/api/visiteur/email/verifier', { jeton });
    }

    /**
     * Demande un lien de réinitialisation du mot de passe. Même réponse que le compte existe ou non.
     * @param {string} email
     * @param {string} [retour] - Chemin de ce site où revenir après la reconnexion (suit le lien de l'e-mail)
     * @returns {Promise<{message: string}>}
     * @throws {ValidationError} code `VALIDATION` ; {NavinumAPIError} `TROP_DE_TENTATIVES` (429)
     */
    async motDePasseOublie(email, retour) {
        return this.client.post('/api/visiteur/mot-de-passe/oublie', retour ? { email, retour } : { email });
    }

    /**
     * Nouveau mot de passe avec le jeton du lien reçu par e-mail (1 h, une seule fois) ; toutes les sessions du
     * compte sont révoquées.
     * @param {string} jeton
     * @param {string} motDePasse - 8 caractères au moins
     * @returns {Promise<{message: string}>}
     * @throws {ValidationError} codes `LIEN_COMPTE_INVALIDE`, `VALIDATION`
     */
    async reinitialiserMotDePasse(jeton, motDePasse) {
        return this.client.post('/api/visiteur/mot-de-passe/reinitialiser', { jeton, motDePasse });
    }

    /**
     * Fournisseurs OAuth actifs sur ce Navinum (Google, Microsoft, Facebook… selon la configuration du serveur).
     * @returns {Promise<Array<{nom: string, libelle: string}>>}
     */
    async fournisseursOAuth() {
        const res = await this.client.get('/api/visiteur/oauth/fournisseurs');
        return (res && res.fournisseurs) || [];
    }

    /**
     * Démarre une connexion OAuth : rend l'adresse où envoyer le joueur (une étape de Navinum qui lie la connexion à
     * ce navigateur, puis le fournisseur).
     * @param {string} nom - Fournisseur (`google`, `microsoft`, `facebook`…)
     * @param {{retour: string, memoriser?: boolean, fermerAutresSessions?: boolean}} data - Page de retour (même site) ;
     *   `fermerAutresSessions` : si l'invité transmis devient un compte, ses sessions d'avant sont fermées (#688)
     * @param {string} [jetonConnecte] - Joueur connecté : le fournisseur lui sera lié
     * @returns {Promise<{url: string}>}
     */
    async demarrerOAuth(nom, data, jetonConnecte) {
        return this.client.post(`/api/visiteur/oauth/${encodeURIComponent(nom)}/demarrer`, data,
            jetonConnecte ? { headers: { Authorization: `Bearer ${jetonConnecte}` } } : {});
    }

    /**
     * Échange le code à usage unique reçu au retour du fournisseur contre la session du joueur.
     * @param {string} code
     * @returns {Promise<{visiteur: VisiteurProfil, token: string, expiresAt: string, appareil: string, fournisseur: string, memoriser: boolean}>}
     */
    async echangeOAuth(code) {
        return this.client.post('/api/visiteur/oauth/echange', { code });
    }
}

export default VisiteurAPI;
