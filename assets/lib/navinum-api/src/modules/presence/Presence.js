import { subscribe, enveloppe } from '../../core/Realtime.js';
import { erreurs } from '../erreurs/Erreurs.js';

/**
 * @typedef {Object} NombresPresence
 * @property {boolean} disponible - Faux si le serveur ne sait pas (hub injoignable) : ne rien afficher
 * @property {number} musee - Visiteurs au musée (un visiteur connecté compte une fois, une page sans visiteur pour un)
 * @property {Object<string, number>} expositions - Visiteurs par identifiant d'exposition
 * @property {Object<string, number>} interactifs - Joueurs par identifiant d'interactif
 * @property {number} parties - Parties ouvertes aux autres visiteurs (#498), 0 si le serveur ne le dit pas
 */

/** Objet `identifiant → nombre` (le serveur peut rendre `[]` quand il n'y a personne). @private */
function compte(objet) {
    const resultat = {};
    if (objet && typeof objet === 'object' && !Array.isArray(objet)) {
        for (const [cle, n] of Object.entries(objet)) {
            if (Number.isInteger(n) && n > 0) resultat[cle] = n;
        }
    }
    return resultat;
}

/**
 * Nombres de la présence remis en forme (#400).
 * @param {*} brut - Réponse de `GET /api/portail/presence` ou données de `presence.nombres`
 * @returns {NombresPresence}
 */
export function normaliserNombres(brut) {
    const b = brut && typeof brut === 'object' ? brut : {};
    return {
        disponible: b.disponible !== false,
        musee: Number.isInteger(b.musee) && b.musee > 0 ? b.musee : 0,
        expositions: compte(b.expositions),
        interactifs: compte(b.interactifs),
        parties: Number.isInteger(b.parties) && b.parties > 0 ? b.parties : 0,
    };
}

/**
 * Présence du portail, « En ce moment » (#400) : combien de visiteurs sont au musée, dans une exposition, dans un
 * jeu, et qui se montre aux autres.
 *
 * - Une page **compte parmi les présents tant qu'elle suit le canal** ({@link Presence#suivre}) : le serveur remet un
 *   jeton qui porte, signé, le visiteur connecté et le lieu de la page ; rien n'est gardé quand la page se ferme.
 * - Les **interactifs** sont comptés sans rien faire : `api.configuration.charger()` suit le canal avec l'identifiant
 *   de l'interactif (et l'exposition du lancement). Option `new NavinumAPI({ presence: false })` pour ne pas compter.
 * - À la **déconnexion** (ou à la connexion d'un autre joueur), l'abonnement est refermé et rouvert sans l'identité
 *   précédente.
 * - Une page **quittée** ne compte plus (`pagehide`), même gardée en mémoire par le navigateur pour le retour
 *   arrière ; elle compte de nouveau si le visiteur y revient (`pageshow`).
 * - Les nombres sont publics (borne comprise) ; la liste des visiteurs qui se montrent est réservée aux comptes.
 *
 * @class
 * @example
 * const stop = api.presence.suivre({ exposition: expo.id }, (n) => afficher(n.expositions[expo.id] || 0));
 * const { joueurs } = await api.presence.visibles({ exposition: expo.id });   // compte connecté seulement
 */
export class Presence {
    /**
     * @param {NavinumAPI} api
     */
    constructor(api) {
        this.api = api;
    }

    /**
     * Nombres de la présence, relus au serveur (cache de 15 s côté serveur). Ne lève jamais : `disponible: false` si
     * le serveur ne répond pas.
     * @returns {Promise<NombresPresence>}
     */
    async nombres() {
        try {
            return normaliserNombres(await this.api.portails.presence());
        } catch (e) {
            this.api.config.log('Présence indisponible', e);
            return normaliserNombres({ disponible: false });
        }
    }

    /**
     * Visiteurs présents qui ont choisi de se montrer (pseudo, avatar, lieu, en partie), vus par le compte connecté ;
     * jamais lui-même, jamais le nom, l'e-mail ni l'identifiant d'un visiteur. 50 au plus, triés par pseudo.
     * @param {Object} [filtre={}]
     * @param {string} [filtre.exposition] - Seulement les visiteurs de cette exposition
     * @param {string} [filtre.interactif] - Seulement les visiteurs de cet interactif (#426 : joueurs à inviter)
     * @param {string} [filtre.recherche] - Début d'un mot du pseudo (autocomplétion)
     * `cle` désigne le joueur pour l'inviter ({@link Partie#inviter}), propre au compte connecté.
     * @returns {Promise<{disponible: boolean, total: number, joueurs: Array<{cle: string, pseudo: string, avatar: (string|null),
     *          avatarReglages: (Object|null), expositions: string[], interactifs: string[], enPartie: boolean,
     *          partie: (string|null)}>}>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE` sans compte connecté (un invité non plus), `TROP_DE_REQUETES`
     */
    async visibles(filtre = {}) {
        const joueur = this.api.auth.joueur();
        if (!joueur || !joueur.token) throw erreurs.creer('NON_IDENTIFIE', 'Connectez-vous pour voir qui joue en ce moment.');
        const r = await this.api.portails.presenceVisibles({ exposition: filtre.exposition, interactif: filtre.interactif, q: filtre.recherche }, joueur.token);
        return { disponible: r.disponible !== false, total: Number(r.total) || 0, joueurs: Array.isArray(r.joueurs) ? r.joueurs : [] };
    }

    /**
     * Compte la page parmi les présents et suit les nombres : appelle `callback` avec les nombres à l'ouverture,
     * puis à chaque changement publié par le serveur (lu toutes les 15 s). Jamais bloquant : sans hub, rien.
     * @param {Object} [lieu={}]
     * @param {string} [lieu.exposition] - Identifiant de l'exposition de la page
     * @param {string} [lieu.interactif] - Identifiant de l'interactif de la page
     * @param {function(NombresPresence): void} [callback]
     * @returns {function(): void} Arrête de suivre (la page ne compte plus)
     */
    suivre(lieu = {}, callback = null) {
        const corps = { exposition: lieu.exposition || null, interactif: lieu.interactif || null };
        const log = (...a) => this.api.config.log(...a);
        let fini = false;
        let arret = null;
        let generation = 0;
        let identite = null;
        const signaler = (n) => { if (!fini && typeof callback === 'function') callback(n); };
        const jeton = async () => {
            const joueur = this.api.auth.joueur();
            const r = await this.api.portails.presenceAbonnement(corps, joueur && joueur.token ? joueur.token : undefined);
            return r && r.mercure ? r.mercure : null;
        };
        const ouvrir = async () => {
            const moi = ++generation;
            const joueur = this.api.auth.joueur();
            identite = joueur ? joueur.id || joueur.pseudo || null : null;
            // Les nombres tout de suite, sans attendre le jeton (refusé quand le visiteur ouvre trop de pages à la minute)
            this.nombres().then((n) => { if (moi === generation) signaler(n); });
            let mercure = null;
            try {
                mercure = await jeton();
            } catch (e) {
                log('Présence : abonnement impossible', e);
            }
            if (fini || moi !== generation) return;
            if (!mercure || !mercure.hub) return;
            let ouvertures = 0;
            arret = subscribe(mercure.hub, mercure.topic || (mercure.topics && mercure.topics[0]), (message) => {
                const e = enveloppe(message);
                if (e && e.type === 'presence.nombres') signaler(normaliserNombres(e.donnees));
            }, {
                jeton: mercure.jeton,
                renouveler: async () => ((await jeton().catch(() => null)) || {}).jeton || null,
                // Reconnexion : des changements ont pu être publiés pendant la coupure
                onOpen: () => { if (ouvertures++ > 0) this.nombres().then(signaler); },
                log,
            });
        };
        const fermer = () => {
            generation++;
            if (arret) arret();
            arret = null;
        };
        // Déconnexion ou autre joueur : l'abonnement qui portait l'identité est refermé, un nouveau est ouvert
        const arretAuth = this.api.auth.onChange((joueur) => {
            const cle = joueur ? joueur.id || joueur.pseudo || null : null;
            if (fini || cle === identite) return;
            fermer();
            ouvrir();
        });
        // Page quittée : le navigateur peut la garder en mémoire, connexion ouverte (retour arrière) ; elle ne compte plus
        const fenetre = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
        const quitter = () => { if (!fini) fermer(); };
        const revenir = (event) => { if (!fini && event && event.persisted) ouvrir(); };
        if (fenetre) {
            fenetre.addEventListener('pagehide', quitter);
            fenetre.addEventListener('pageshow', revenir);
        }
        ouvrir();
        return () => {
            if (fini) return;
            fini = true;
            fermer();
            arretAuth();
            if (fenetre) {
                fenetre.removeEventListener('pagehide', quitter);
                fenetre.removeEventListener('pageshow', revenir);
            }
        };
    }
}

export default Presence;
