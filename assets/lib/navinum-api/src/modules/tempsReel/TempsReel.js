import { subscribe, lireAbonnements, selecteurPresence, enveloppe } from '../../core/Realtime.js';
import { Horloge } from './Horloge.js';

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
 *   `renouveler()` puis la connexion reprend.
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
    }

    /**
     * Suit les topics d'un abonnement (une seule connexion au hub, présence comprise).
     *
     * @param {Abonnement} abonnement - Bloc `mercure` reçu de l'API
     * @param {Object} [options={}]
     * @param {string[]} [options.topics] - Topics à suivre (défaut : tous ceux de l'abonnement)
     * @param {function(Evenement): void} [options.onEvenement] - Chaque événement Navinum reçu
     * @param {boolean} [options.presence=false] - Suivre aussi la présence des topics
     * @param {function(Present[]): void} [options.onPresence] - Liste des connectés, à chaque changement
     * @param {function(): void} [options.onOpen] - À chaque (re)connexion : relire l'état
     * @param {function(Error): void} [options.onError] - Erreur de connexion (jamais levée)
     * @param {function(): Promise<Abonnement>} [options.renouveler] - Nouvel abonnement quand le jeton est refusé
     * @param {Function} [options.fetch] - Implémentation de `fetch` (tests)
     * @returns {function(): void} Fonction d'arrêt (idempotente)
     */
    suivre(abonnement, options = {}) {
        const noop = () => {};
        if (!abonnement || !abonnement.hub) return noop;
        const topics = options.topics || Object.values(abonnement.topics || {});
        if (topics.length === 0) return noop;

        const log = (...args) => this.api.config.log(...args);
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
        const demarrer = (lastEventId) => {
            if (arrete) return;
            const selecteurs = options.presence ? [...topics, ...topics.map(selecteurPresence)] : topics;
            arreter = subscribe(abonnement.hub, selecteurs, (message) => {
                if (message && message.type === 'Subscription') {
                    if (options.presence) surAbonnement(message);
                    return;
                }
                const ev = enveloppe(message);
                if (ev && options.onEvenement) options.onEvenement(ev);
            }, {
                jeton,
                lastEventId,
                onOpen: options.onOpen,
                onError: options.onError,
                renouveler: options.renouveler ? async () => {
                    const nouvel = await options.renouveler();
                    jeton = (nouvel && nouvel.jeton) || null;
                    return jeton;
                } : undefined,
                fetch: options.fetch,
                log,
            });
        };

        if (options.presence) {
            // Présence initiale, puis connexion à partir du même point de l'historique : rien n'est manqué entre les deux
            Promise.all(topics.map(t => lireAbonnements(abonnement.hub, t, jeton, { fetch: options.fetch })))
                .then((reponses) => {
                    reponses.forEach(r => r.subscriptions.forEach(s => { if (s.active) presents.set(s.subscriber, s.payload || {}); }));
                    signalerPresence();
                    demarrer(reponses[0].lastEventID);
                })
                .catch((e) => {
                    log('Présence initiale indisponible', e);
                    demarrer(null);
                });
        } else {
            demarrer(null);
        }

        return () => {
            arrete = true;
            arreter();
        };
    }
}

export { Horloge };
export default TempsReel;
