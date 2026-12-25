import { subscribe, lireAbonnements, selecteurPresence, enveloppe } from '../../core/Realtime.js';
import { Horloge } from './Horloge.js';
import { Journal, idCourt } from './Journal.js';

/**
 * Autorisation d'abonnement délivrée par l'API Navinum (bloc `mercure` des réponses : partie rejointe, lancement).
 * @typedef {Object} Abonnement
 * @property {string} hub - URL du hub Mercure
 * @property {string} jeton - Jeton d'abonnement (JWT), limité aux topics de l'abonnement
 * @property {string} expire - Expiration du jeton (ISO 8601)
 * @property {Object<string, string>} topics - Topics autorisés, par rôle (`{ partie }`, `{ config }`)
 */

/**
 * Personne connectée à un canal (présence).
 * @typedef {Object} Present
 * @property {string} abonne - Identifiant de l'abonné Mercure (une connexion)
 * @property {Object} payload - Ce que le serveur a mis dans le jeton (ex. `{ joueur: 'Léa' }`)
 */

/**
 * Temps réel Navinum (#95), sans affichage : suivre un canal privé, sa présence, l'horloge commune.
 *
 * - **Enveloppe unique** : chaque événement est `{ id, type, version, date, donnees }` (voir `Evenement`).
 * - **Reprise** : reconnexion automatique avec `Last-Event-ID` (le hub rejoue l'historique manqué) et `onOpen`
 *   à chaque (re)connexion pour relire l'état complet.
 * - **Canaux privés** : le jeton de l'abonnement est envoyé au hub ; refusé (expiré), il est renouvelé par
 *   `renouveler()` puis la connexion reprend ; une coupure pendant ce renouvellement se retente (#628).
 * - **Présence** : qui est connecté au canal, avec le `payload` de son jeton (le nom du joueur).
 * - **Horloge commune** : `api.horloge` (voir {@link Horloge}).
 *
 * @class
 * @example
 * const stop = api.tempsReel.suivre(data.mercure, {
 *     presence: true,
 *     onEvenement: ev => { if (ev.type === 'partie.etat') afficher(ev.donnees.session); },
 *     onPresence: presents => afficherConnectes(presents.map(p => p.payload.joueur)),
 *     onOpen: () => relireEtat(),
 *     renouveler: async () => (await api.sessions.abonnement(groupe, { playerName })).mercure,
 * });
 */
export class TempsReel {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Journal temps réel du navigateur (#425) : `api.tempsReel.journal.noter('manche.depart', { manche: 3 })`. */
        this.journal = new Journal(api);
    }

    /**
     * Suit les topics d'un abonnement (une seule connexion au hub, présence comprise).
     *
     * @param {Abonnement} abonnement - Bloc `mercure` reçu de l'API
     * @param {Object} [options={}]
     * @param {string[]} [options.topics] - Topics à suivre (défaut : tous ceux de l'abonnement)
     * @param {function(Evenement): void} [options.onEvenement] - Chaque événement Navinum reçu
     * @param {boolean} [options.presence=false] - Suivre aussi la présence des topics (liste lue à la connexion et à chaque
     *        reconnexion, puis arrivées et départs en direct)
     * @param {function(Present[]): void} [options.onPresence] - Liste des connectés, à chaque changement
     * @param {function(): void} [options.onOpen] - À chaque (re)connexion : relire l'état
     * @param {function(Error): void} [options.onError] - Erreur de connexion (jamais levée)
     * @param {function(): Promise<Abonnement>} [options.renouveler] - Nouvel abonnement quand le jeton est refusé
     *        (à laisser échouer : une coupure se retente, un refus arrête l'écoute)
     * @param {Function} [options.fetch] - Implémentation de `fetch` (tests)
     * @returns {function(): void} Fonction d'arrêt (idempotente), avec deux méthodes (#428) : `relancer()` (reconnexion
     *          immédiate avec `Last-Event-ID`, pour un flux muet au retour de veille) et `derniereReception()` (heure
     *          `Date.now()` des dernières données reçues du hub, `null` si aucune connexion ouverte encore), et une
     *          troisième (#441) : `suspendre()` (connexion fermée, donc sortie de la présence, jusqu'au prochain
     *          `relancer()`)
     */
    suivre(abonnement, options = {}) {
        const noop = () => {};
        if (!abonnement || !abonnement.hub) return noop;
        const topics = options.topics || Object.values(abonnement.topics || {});
        if (topics.length === 0) return noop;

        const log = (...args) => this.api.config.log(...args);
        const journal = this.journal;
        const presents = new Map();
        let arrete = false;
        let arreter = noop;

        const signalerPresence = () => {
            if (!options.onPresence) return;
            const liste = [...presents.entries()].map(([abonne, payload]) => ({ abonne, payload }));
            try { options.onPresence(liste); } catch (e) { log('Erreur dans onPresence', e); }
        };
        const surAbonnement = (sub) => {
            if (!topics.includes(sub.topic)) return;
            if (sub.active) presents.set(sub.subscriber, sub.payload || {});
            else presents.delete(sub.subscriber);
            signalerPresence();
        };

        let jeton = abonnement.jeton || null;
        /** Liste des connectés lue sur le hub ; elle REMPLACE la liste connue (anciens abonnés oubliés). */
        const lirePresence = () => Promise.all(topics.map(t => lireAbonnements(abonnement.hub, t, jeton, { fetch: options.fetch })))
            .then((reponses) => {
                presents.clear();
                reponses.forEach(r => r.subscriptions.forEach(s => { if (s.active) presents.set(s.subscriber, s.payload || {}); }));
                journal.noter('presence.lue', { presents: presents.size, depuis: idCourt(reponses[0] && reponses[0].lastEventID) });
                signalerPresence();
                return reponses;
            }, (e) => {
                journal.noter('presence.echec', { statut: e && e.status ? e.status : null });
                throw e;
            });
        let connexions = 0;
        const surOuverture = () => {
            connexions += 1;
            // Reconnexion : la présence est relue. Un hub redémarré ne publie jamais le départ des abonnés d'avant la
            // coupure ; sans relecture, un joueur parti ensuite resterait « présent » sous son ancien identifiant.
            if (options.presence && connexions > 1) lirePresence().catch(e => log('Présence non relue', e));
            if (options.onOpen) options.onOpen();
        };
        const demarrer = (lastEventId) => {
            if (arrete) return;
            const selecteurs = options.presence ? [...topics, ...topics.map(selecteurPresence)] : [...topics];
            // Topic marqueur de la connexion (#425) : relie cet abonné du hub au journal (il ne reçoit rien)
            const marqueur = journal.topicMarqueur();
            if (marqueur) selecteurs.push(marqueur);
            arreter = subscribe(abonnement.hub, selecteurs, (message) => {
                // Événement de présence du hub : « Subscription » (protocole Mercure historique) ou « subscription »
                // (hub de FrankenPHP 1.14) ; les deux sont acceptés
                if (message && typeof message.type === 'string' && message.type.toLowerCase() === 'subscription') {
                    if (options.presence) surAbonnement(message);
                    return;
                }
                const ev = enveloppe(message);
                // Événements reçus notés (sauf les signaux éphémères, trop nombreux) : reçu ou non, et quand
                if (ev && ev.type !== 'partie.signal') journal.noter('evenement.recu', { type: ev.type, id: idCourt(ev.id) });
                if (ev && options.onEvenement) options.onEvenement(ev);
            }, {
                jeton,
                lastEventId,
                onOpen: surOuverture,
                onError: (e) => {
                    // Remontée des incidents (#546) : la connexion au hub a échoué ou a été refusée
                    if (this.api.incidents) this.api.incidents.depuisTempsReel(e);
                    if (options.onError) options.onError(e);
                },
                renouveler: options.renouveler ? async () => {
                    const nouvel = await options.renouveler();
                    jeton = (nouvel && nouvel.jeton) || null;
                    return jeton;
                } : undefined,
                fetch: options.fetch,
                log,
                journal: (evenement, donnees) => journal.noter(evenement, donnees),
            });
        };

        if (options.presence) {
            // Présence initiale, puis connexion à partir du même point de l'historique : rien n'est manqué entre les deux
            lirePresence()
                .then((reponses) => demarrer(reponses[0].lastEventID))
                .catch((e) => {
                    log('Présence initiale indisponible', e);
                    demarrer(null);
                });
        } else {
            demarrer(null);
        }

        const stop = () => {
            arrete = true;
            arreter();
        };
        stop.relancer = () => { if (!arrete && arreter.relancer) arreter.relancer(); };
        stop.derniereReception = () => (arreter.derniereReception ? arreter.derniereReception() : null);
        stop.suspendre = () => { if (!arrete && arreter.suspendre) arreter.suspendre(); };
        return stop;
    }
}

export { Horloge, Journal };
export default TempsReel;
