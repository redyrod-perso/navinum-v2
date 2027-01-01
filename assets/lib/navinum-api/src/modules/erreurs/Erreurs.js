import {
    NavinumAPIError,
    NetworkError,
    ValidationError,
    UnauthorizedError,
    NotFoundError,
    GoneError,
    ServerError
} from '../../core/Errors.js';
import { ApiClient } from '../../core/ApiClient.js';

/**
 * Actions conseillées à l'interactif (il choisit comment les présenter).
 * @readonly
 * @enum {string}
 */
export const ACTIONS = Object.freeze({
    REESSAYER: 'REESSAYER',
    RECHARGER: 'RECHARGER',
    RELANCER: 'RELANCER',
    CORRIGER: 'CORRIGER',
    SE_RECONNECTER: 'SE_RECONNECTER',
    CHOISIR_AUTRE_GROUPE: 'CHOISIR_AUTRE_GROUPE',
    ATTENDRE: 'ATTENDRE',
    AUCUNE: 'AUCUNE'
});

/**
 * Catalogue des codes d'erreur stables, indépendants des statuts HTTP.
 *
 * Chaque entrée : `titre` et `message` (français, pour le joueur), `reessayable`, `action` conseillée.
 * Les codes envoyés par le serveur (`{ "error": "…", "code": "…" }`) sont prioritaires sur le statut HTTP.
 *
 * @readonly
 * @type {Object<string, {titre: string, message: string, reessayable: boolean, action: string}>}
 */
export const CODES = Object.freeze({
    RESEAU: { titre: 'Connexion impossible', message: 'Le serveur Navinum ne répond pas. Vérifie le réseau puis réessaie.', reessayable: true, action: ACTIONS.REESSAYER },
    SERVEUR: { titre: 'Erreur du serveur', message: 'Le serveur a rencontré un problème. Réessaie dans un instant.', reessayable: true, action: ACTIONS.REESSAYER },
    VALIDATION: { titre: 'Données invalides', message: 'Certaines informations sont invalides.', reessayable: false, action: ACTIONS.CORRIGER },
    NON_IDENTIFIE: { titre: 'Identification requise', message: 'Ton identification a expiré ou est invalide. Identifie-toi à nouveau.', reessayable: false, action: ACTIONS.SE_RECONNECTER },
    NON_AUTORISE: { titre: 'Action non autorisée', message: 'Tu n’as pas le droit de faire cette action.', reessayable: false, action: ACTIONS.AUCUNE },
    INTROUVABLE: { titre: 'Introuvable', message: 'L’élément demandé n’existe pas ou plus.', reessayable: false, action: ACTIONS.RECHARGER },
    CONFLIT: { titre: 'Action impossible', message: 'Cette action n’est pas possible pour le moment.', reessayable: true, action: ACTIONS.ATTENDRE },
    LIEN_INVALIDE: { titre: 'Lien invalide', message: 'Ce lien de lancement est invalide. Relance l’interactif depuis Navinum.', reessayable: false, action: ACTIONS.RELANCER },
    LIEN_EXPIRE: { titre: 'Lien expiré', message: 'Ce lien a expiré. Relance l’interactif depuis Navinum.', reessayable: false, action: ACTIONS.RELANCER },
    DEJA_RATTACHE: { titre: 'Partie déjà attribuée', message: 'Cette partie est déjà rattachée à un autre visiteur.', reessayable: false, action: ACTIONS.RELANCER },
    SESSION_INTROUVABLE: { titre: 'Groupe introuvable', message: 'Ce groupe n’existe pas ou plus.', reessayable: false, action: ACTIONS.CHOISIR_AUTRE_GROUPE },
    SESSION_INVALIDE: { titre: 'Nom de groupe invalide', message: 'Ce nom de groupe contient des caractères non autorisés.', reessayable: false, action: ACTIONS.CORRIGER },
    PARTIE_EN_COURS: { titre: 'Partie en cours', message: 'Une partie est en cours dans ce groupe : attends la fin ou choisis un autre groupe.', reessayable: true, action: ACTIONS.CHOISIR_AUTRE_GROUPE },
    JEU_OUVERT_AILLEURS: { titre: 'Jeu ouvert dans un autre onglet', message: 'Ce jeu est déjà ouvert dans un autre onglet : continue là-bas, ou ferme-le puis recharge cette page.', reessayable: false, action: ACTIONS.RECHARGER },
    AUTRE_ETAPE: { titre: 'Autre étape', message: 'Cette partie se joue dans une autre étape.', reessayable: false, action: ACTIONS.RELANCER },
    ETAPE_INACCESSIBLE: { titre: 'Étape inaccessible', message: 'Cette partie se joue dans une étape qui n’est pas accessible depuis cet appareil.', reessayable: false, action: ACTIONS.CHOISIR_AUTRE_GROUPE },
    PARTIE_DEMARREE: { titre: 'Partie déjà commencée', message: 'La partie a déjà commencé.', reessayable: false, action: ACTIONS.AUCUNE },
    VERROUILLE: { titre: 'Pas encore accessible', message: 'Cet élément s’ouvrira quand ceux qu’il requiert seront réglés.', reessayable: false, action: ACTIONS.AUCUNE },
    PARTIE_TERMINEE: { titre: 'Partie terminée', message: 'La partie est terminée : plus aucune réponse n’est acceptée.', reessayable: false, action: ACTIONS.AUCUNE },
    TEMPS_ECOULE: { titre: 'Temps écoulé', message: 'Le temps est écoulé : cette réponse n’est pas prise en compte.', reessayable: false, action: ACTIONS.AUCUNE },
    ELEMENT_NON_COMMENCE: { titre: 'Pas encore commencé', message: 'Cet élément n’a pas encore commencé.', reessayable: true, action: ACTIONS.REESSAYER },
    TROP_TOT: { titre: 'Trop rapide', message: 'Cette partie a été trop courte pour compter.', reessayable: true, action: ACTIONS.REESSAYER },
    JOUEURS_INSUFFISANTS: { titre: 'Pas assez de joueurs', message: 'Il manque des joueurs pour lancer la partie : attends qu’ils arrivent.', reessayable: true, action: ACTIONS.ATTENDRE },
    GROUPE_COMPLET: { titre: 'Groupe complet', message: 'Ce groupe est complet : choisis-en un autre.', reessayable: false, action: ACTIONS.CHOISIR_AUTRE_GROUPE },
    NOM_DEJA_PRIS: { titre: 'Nom déjà pris', message: 'Un autre joueur du groupe porte déjà ce nom : choisis-en un autre.', reessayable: false, action: ACTIONS.CORRIGER },
    EXCLU: { titre: 'Retiré du groupe', message: 'L’hôte t’a retiré de ce groupe : tu ne peux pas le rejoindre.', reessayable: false, action: ACTIONS.CHOISIR_AUTRE_GROUPE },
    INVITATION_INTROUVABLE: { titre: 'Invitation plus valable', message: 'Cette invitation n’est plus valable : elle a expiré, ou la partie a commencé.', reessayable: false, action: ACTIONS.AUCUNE },
    PROFIL_CACHE: { titre: 'Profil caché', message: 'Les parties ouvertes sont réservées aux comptes qui se montrent aux autres visiteurs : coche « Me montrer aux autres visiteurs » dans ton profil.', reessayable: false, action: ACTIONS.AUCUNE },
    JOUEUR_INDISPONIBLE: { titre: 'Joueurs indisponibles', message: 'Ces joueurs ne sont plus disponibles : ils sont partis, ou déjà invités.', reessayable: false, action: ACTIONS.AUCUNE },
    EPREUVE_EN_COURS: { titre: 'Épreuve en cours', message: 'L’épreuve en cours n’est pas terminée : finis-la avant de lancer la suivante.', reessayable: false, action: ACTIONS.AUCUNE },
    ENCHAINEMENT_NON_DECLARE: { titre: 'Une seule épreuve', message: 'Ce jeu n’enchaîne pas ses épreuves : la partie se termine avec l’épreuve.', reessayable: false, action: ACTIONS.AUCUNE },
    DIFFICULTE_INVALIDE: { titre: 'Niveau non proposé', message: 'Ce niveau de difficulté n’est pas proposé ici : choisis-en un autre.', reessayable: false, action: ACTIONS.CORRIGER },
    DIFFICULTE_FIGEE: { titre: 'Niveau déjà fixé', message: 'Le niveau de difficulté est déjà fixé pour cette partie : il ne change plus.', reessayable: false, action: ACTIONS.AUCUNE },
    NON_LEADER: { titre: 'Réservé au leader', message: 'Seul le leader du groupe peut faire cette action.', reessayable: false, action: ACTIONS.AUCUNE },
    SCORE_REFUSE: { titre: 'Score refusé', message: 'Ce score n’a pas été accepté par le serveur.', reessayable: false, action: ACTIONS.AUCUNE },
    MEDAILLE_NON_ATTRIBUABLE: { titre: 'Médaille non attribuable', message: 'Cette médaille ne peut pas être attribuée par cet interactif.', reessayable: false, action: ACTIONS.AUCUNE },
    MEDAILLE_INCONNUE: { titre: 'Médaille inconnue', message: 'Cette médaille n’existe pas.', reessayable: false, action: ACTIONS.AUCUNE },
    EMAIL_DEJA_UTILISE: { titre: 'Adresse déjà utilisée', message: 'Un compte existe déjà avec cette adresse : connecte-toi.', reessayable: false, action: ACTIONS.SE_RECONNECTER },
    IDENTIFIANTS_INVALIDES: { titre: 'Connexion impossible', message: 'Adresse e-mail ou mot de passe incorrect.', reessayable: false, action: ACTIONS.CORRIGER },
    LIEN_COMPTE_INVALIDE: { titre: 'Lien plus valable', message: 'Ce lien a expiré ou a déjà servi : demandes-en un nouveau.', reessayable: false, action: ACTIONS.AUCUNE },
    BADGE_DEJA_ENREGISTRE: { titre: 'Badge déjà enregistré', message: 'Tu as déjà un badge : confirme son remplacement.', reessayable: false, action: ACTIONS.CORRIGER },
    BADGE_DEJA_UTILISE: { titre: 'Badge déjà utilisé', message: 'Ce badge est déjà utilisé par un autre visiteur.', reessayable: false, action: ACTIONS.AUCUNE },
    BADGE_DESACTIVE: { titre: 'Badge désactivé', message: 'Ce badge est désactivé : demande un autre badge à l’accueil.', reessayable: false, action: ACTIONS.AUCUNE },
    BADGE_RESERVE: { titre: 'Badge réservé', message: 'Ce badge est réservé au personnel du musée.', reessayable: false, action: ACTIONS.AUCUNE },
    BADGE_INCONNU: { titre: 'Badge non reconnu', message: 'Ce badge n’est pas reconnu : demande à l’accueil.', reessayable: false, action: ACTIONS.AUCUNE },
    BADGE_A_REPASSER: { titre: 'Repasse ton badge', message: 'Repasse ton badge pour continuer.', reessayable: true, action: ACTIONS.REESSAYER },
    POSTE_REQUIS: { titre: 'Écran non enregistré', message: 'Cet écran n’est pas un poste du musée.', reessayable: false, action: ACTIONS.AUCUNE },
    BADGE_NON_LU: { titre: 'Aucun badge lu', message: 'Aucun badge n’a été lu : réessaie en gardant ton badge contre le lecteur.', reessayable: true, action: ACTIONS.REESSAYER },
    LECTEUR_INDISPONIBLE: { titre: 'Lecture de badge impossible', message: 'Cet appareil ne peut pas lire de badge.', reessayable: true, action: ACTIONS.REESSAYER },
    TROP_DE_TENTATIVES: { titre: 'Trop de tentatives', message: 'Trop de tentatives : réessaie dans quelques minutes.', reessayable: true, action: ACTIONS.ATTENDRE },
    TROP_DE_REQUETES: { titre: 'Trop rapide', message: 'Trop de messages envoyés coup sur coup : ralentis.', reessayable: true, action: ACTIONS.ATTENDRE },
    CONNEXION_ANNULEE: { titre: 'Connexion annulée', message: 'La connexion a été annulée.', reessayable: true, action: ACTIONS.REESSAYER },
    CONNEXION_INTERROMPUE: { titre: 'Connexion interrompue', message: 'Recommence la connexion depuis ce navigateur.', reessayable: true, action: ACTIONS.REESSAYER },
    MICRO_INDISPONIBLE: { titre: 'Micro inaccessible', message: 'Le micro n’est pas accessible : autorise-le dans le navigateur pour envoyer un message vocal.', reessayable: true, action: ACTIONS.REESSAYER },
    MODE_INDISPONIBLE: { titre: 'Connexion indisponible', message: 'Ce mode de connexion n’est pas encore disponible.', reessayable: false, action: ACTIONS.AUCUNE },
    EDITEUR_HORS_ADMIN: { titre: 'Éditeur hors de l’admin', message: 'Cet éditeur s’ouvre depuis la configuration de l’interactif, dans l’admin de Navinum.', reessayable: false, action: ACTIONS.AUCUNE },
    INCONNU: { titre: 'Erreur inattendue', message: 'Une erreur inattendue est survenue.', reessayable: true, action: ACTIONS.REESSAYER }
});

/**
 * Description exploitable d'une erreur, sans HTML ni design.
 * @typedef {Object} ErreurDecrite
 * @property {string} code - Code stable (voir {@link CODES})
 * @property {string} titre - Titre court pour le joueur
 * @property {string} message - Message pour le joueur (celui du serveur s'il est fourni, plus précis)
 * @property {boolean} reessayable - Réessayer plus tard peut fonctionner
 * @property {string} action - Action conseillée (voir {@link ACTIONS})
 * @property {number|null} status - Statut HTTP, ou null (réseau, erreur locale)
 * @property {Object} details - Détails (violations de validation, corps de la réponse…)
 * @property {Error|*} erreur - Erreur d'origine
 */

/**
 * Module de gestion des erreurs pour les interactifs : transforme n'importe quelle erreur
 * (erreur typée de la librairie, erreur JavaScript, chaîne…) en {@link ErreurDecrite}.
 *
 * Aucun affichage : l'interactif choisit sa présentation (bandeau, popup, écran dédié…).
 *
 * @class
 * @example
 * try {
 *     await api.sessions.join('Classe 4B', { playerName: 'Léa' });
 * } catch (err) {
 *     const info = NavinumAPI.erreurs.decrire(err);
 *     afficherBandeau(info.titre, info.message);
 *     if (info.action === 'CHOISIR_AUTRE_GROUPE') revenirAuChoixDuGroupe();
 * }
 */
export class Erreurs {
    /** Codes disponibles (voir {@link CODES}). */
    get codes() {
        return CODES;
    }

    /** Actions conseillées (voir {@link ACTIONS}). */
    get actions() {
        return ACTIONS;
    }

    /**
     * Décrit une erreur.
     *
     * @param {Error|*} erreur - N'importe quelle valeur levée
     * @returns {ErreurDecrite}
     *
     * @example
     * NavinumAPI.erreurs.decrire(err).code; // 'RESEAU', 'LIEN_EXPIRE', 'PARTIE_EN_COURS'…
     */
    decrire(erreur) {
        const code = Erreurs.codeDe(erreur);
        const entree = CODES[code] || CODES.INCONNU;
        const status = erreur instanceof NavinumAPIError ? erreur.status : null;
        // Message du serveur : en français et plus précis que celui du catalogue
        const messageServeur = erreur instanceof NavinumAPIError ? ApiClient.serverMessage(erreur.body) : null;
        // Erreur levée par la librairie elle-même, sans réponse du serveur (ex. pseudo trop court vérifié avant
        // l'appel) : son message est précis. Les erreurs réseau gardent le message du catalogue.
        const messageLocal = erreur instanceof NavinumAPIError && !(erreur instanceof NetworkError)
            && (erreur.local || erreur.body === null) && erreur.message ? erreur.message : null;

        return {
            code,
            titre: entree.titre,
            message: messageServeur || messageLocal || entree.message,
            reessayable: entree.reessayable,
            action: entree.action,
            status,
            details: Erreurs.detailsDe(erreur),
            erreur
        };
    }

    /**
     * Crée une erreur de l'interactif lui-même avec un code du catalogue (ex. groupe complet
     * détecté côté client), pour la traiter comme les erreurs de l'API.
     *
     * @param {string} code - Code du catalogue (voir {@link CODES})
     * @param {string} [message] - Message précis ; à défaut, celui du catalogue
     * @param {Object} [details={}] - Détails libres
     * @returns {NavinumAPIError}
     *
     * @example
     * throw NavinumAPI.erreurs.creer('GROUPE_COMPLET', 'Ce groupe est complet (8 joueurs maximum).');
     */
    creer(code, message, details = {}) {
        const entree = CODES[code] || CODES.INCONNU;
        const erreur = new NavinumAPIError(message || entree.message, null, details);
        erreur.code = CODES[code] ? code : 'INCONNU';
        erreur.local = Boolean(message);
        erreur.details = details;
        return erreur;
    }

    /**
     * Indique si une erreur porte un code donné.
     *
     * @param {Error|*} erreur
     * @param {...string} codes
     * @returns {boolean}
     *
     * @example
     * if (NavinumAPI.erreurs.est(err, 'LIEN_EXPIRE', 'LIEN_INVALIDE')) { … }
     */
    est(erreur, ...codes) {
        return codes.includes(Erreurs.codeDe(erreur));
    }

    /**
     * Code stable d'une erreur : code métier du serveur s'il est connu, sinon déduit du type / statut.
     * @param {Error|*} erreur
     * @returns {string}
     * @private
     */
    static codeDe(erreur) {
        if (erreur instanceof NavinumAPIError && erreur.code && CODES[erreur.code]) {
            return erreur.code;
        }
        if (erreur instanceof NetworkError) return 'RESEAU';
        if (erreur instanceof GoneError) return 'LIEN_EXPIRE';
        if (erreur instanceof UnauthorizedError) return 'NON_IDENTIFIE';
        if (erreur instanceof NotFoundError) return 'INTROUVABLE';
        if (erreur instanceof ValidationError) return 'VALIDATION';
        if (erreur instanceof ServerError) return 'SERVEUR';
        if (erreur instanceof NavinumAPIError) {
            if (erreur.status === 403) return 'NON_AUTORISE';
            if (erreur.status === 409) return 'CONFLIT';
            if (erreur.status === 429) return 'TROP_DE_TENTATIVES';
            if (erreur.status >= 500) return 'SERVEUR';
        }
        // fetch hors librairie / navigateur hors ligne
        if (erreur instanceof TypeError && /fetch|network/i.test(erreur.message || '')) return 'RESEAU';
        return 'INCONNU';
    }

    /** @private */
    static detailsDe(erreur) {
        if (!(erreur instanceof NavinumAPIError)) return {};
        if (erreur.details) return erreur.details;
        if (erreur instanceof ValidationError) return erreur.errors || {};
        return erreur.body && typeof erreur.body === 'object' ? erreur.body : {};
    }
}

/** Instance partagée (le module n'a pas d'état). */
export const erreurs = new Erreurs();

export default Erreurs;
