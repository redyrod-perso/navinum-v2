/**
 * Temps réel Navinum : transport vers le hub Mercure (intégré à FrankenPHP).
 *
 * Les interactifs n'ouvrent jamais de connexion eux-mêmes : ils passent par la librairie
 * (`api.tempsReel.suivre()`, `api.multijoueur.partie()`, `ctx.onConfigChange()`),
 * qui s'appuie sur ce module.
 *
 * Lecteur SSE sur `fetch` (et non `EventSource`) pour envoyer le jeton d'abonnement dans l'en-tête
 * `Authorization` (canaux privés, #95) et maîtriser la reprise : l'identifiant du dernier événement reçu est
 * renvoyé dans `Last-Event-ID` à chaque reconnexion, le hub rejoue alors ce qui a été manqué (historique).
 *
 * @module core/Realtime
 */

/** Chemin du hub Mercure intégré à Navinum (même domaine que l'API). */
export const DEFAULT_MERCURE_HUB = '/.well-known/mercure';

/** Délai de reconnexion initial (ms), doublé à chaque échec jusqu'à {@link DELAI_MAX}. */
export const DELAI_INITIAL = 1000;
/** Délai de reconnexion maximal (ms). */
export const DELAI_MAX = 30000;

/**
 * URL absolue du hub Mercure.
 *
 * @param {string|null|undefined} hub - Hub configuré (absolu, ou relatif à `baseURL`)
 * @param {string} baseURL - URL de base de l'API Navinum
 * @returns {string}
 */
export function resolveHubUrl(hub, baseURL) {
    return new URL(hub || DEFAULT_MERCURE_HUB, baseURL).toString();
}

/**
 * Sélecteur Mercure des abonnements d'un topic (présence) : `/.well-known/mercure/subscriptions/{topic}{/subscriber}`.
 *
 * @param {string} topic
 * @returns {string}
 */
export function selecteurPresence(topic) {
    return `/.well-known/mercure/subscriptions/${encodeURIComponent(topic)}{/subscriber}`;
}

/**
 * Enveloppe d'un événement Navinum.
 * @typedef {Object} Evenement
 * @property {string} id - Identifiant unique (aussi `Last-Event-ID`)
 * @property {string} type - Type (`partie.etat`, `config`, `groupe.cree`…)
 * @property {number} version - Version de l'enveloppe
 * @property {string} date - Heure du serveur (ISO 8601, millisecondes)
 * @property {Object} donnees - Contenu propre au type
 */

/**
 * Reconnaît une enveloppe Navinum `{ id, type, version, date, donnees }`.
 *
 * @param {*} message - Message décodé
 * @returns {Evenement|null} L'enveloppe, ou null si le message n'en est pas une
 */
export function enveloppe(message) {
    if (!message || typeof message !== 'object' || typeof message.type !== 'string'
        || typeof message.id !== 'string' || !message.donnees || typeof message.donnees !== 'object') {
        return null;
    }
    return message;
}

/**
 * Identifiant d'événement raccourci (12 derniers caractères), comme dans la chronologie du serveur (#425).
 * @param {string|null|undefined} id
 * @returns {string|null}
 */
export function idCourt(id) {
    if (typeof id !== 'string' || id === '') return null;
    const sans = id.replace(/^urn:uuid:/, '');
    return sans.length > 12 ? `…${sans.slice(-12)}` : sans;
}

function fetchDisponible(options) {
    if (options.fetch) return options.fetch;
    if (typeof globalThis.fetch !== 'function') return null;
    return (...args) => globalThis.fetch(...args);
}

function enTetes(jeton) {
    return jeton ? { Authorization: `Bearer ${jeton}` } : {};
}

/**
 * Échec passager d'un appel à Navinum (#628) : réseau coupé, délai dépassé, débit limité ou panne du serveur. Tout le
 * reste (401, 403, 404…) est un refus : recommencer ne changerait rien.
 *
 * @param {*} erreur
 * @returns {boolean}
 */
export function echecPassager(erreur) {
    if (!erreur) return false;
    const { name, status } = erreur;
    return name === 'NetworkError' || status === 408 || status === 429 || status >= 500;
}

/**
 * S'abonne à un ou plusieurs topics Mercure (lecteur SSE sur `fetch`).
 *
 * - Les messages sont décodés en JSON ; les messages illisibles sont ignorés.
 * - Reconnexion automatique (1 s, puis doublée jusqu'à 30 s ; `retry:` du hub respecté), avec `Last-Event-ID`.
 * - `onOpen` est appelé à chaque (re)connexion : l'appelant y relit l'état complet.
 * - Jeton refusé (401/403) : `renouveler()` est appelé pour obtenir un nouveau jeton. Un échec passager de cette
 *   demande ({@link echecPassager} : coupure, panne ou débit du serveur) se retente au rythme des reconnexions (#628).
 *   Un vrai refus (de la demande, ou du nouveau jeton par le hub) arrête l'abonnement (`onError`).
 *
 * @param {string} hubUrl - URL absolue du hub
 * @param {string|string[]} topics - Topic(s) ou sélecteur(s) à écouter
 * @param {function(Object, {id: (string|null)}): void} onMessage - Reçoit chaque message décodé
 * @param {Object} [options={}]
 * @param {string|null} [options.jeton] - Jeton d'abonnement (canaux privés), envoyé dans `Authorization`
 * @param {function(): Promise<string|null>} [options.renouveler] - Nouveau jeton quand le hub refuse le courant ; elle
 *        laisse passer ses erreurs, qui disent si l'échec est passager
 * @param {string|null} [options.lastEventId] - Reprendre après cet événement (première connexion)
 * @param {function(): void} [options.onOpen] - Appelé à chaque (re)connexion
 * @param {function(Error): void} [options.onError] - Erreur de connexion (la reconnexion suit, sauf vrai refus du jeton)
 * @param {function(...*): void} [options.log] - Journalisation (mode debug)
 * @param {function(string, Object=): void} [options.journal] - Journal temps réel (#425) : `connexion.ouverte`
 *        (`reprise`, `depuis` : Last-Event-ID envoyé, `tentative`, `coupure` en ms), `connexion.coupee` (`duree`),
 *        `connexion.erreur` (`statut` ou `erreur` ; `renouvellement: 'echec'` : jeton pas encore redonné), `jeton.renouvele`, `jeton.refuse` (`statut`)
 * @param {Function} [options.fetch] - Implémentation de `fetch` (tests)
 * @returns {function(): void} Fonction de désabonnement (idempotente). Fonction vide si `fetch` ou les flux
 *          (`ReadableStream`) n'existent pas dans l'environnement. Elle porte deux méthodes (#428) :
 *          `relancer()` ferme la connexion ouverte et se reconnecte tout de suite avec `Last-Event-ID` (flux muet
 *          après une veille), et `derniereReception()` donne l'heure (`Date.now()`) des dernières données reçues du hub
 *          (événements, présence ou commentaires de maintien), `null` avant la première. Et `suspendre()` (#441) :
 *          ferme la connexion sans se reconnecter (le hub sort l'abonné de la présence) jusqu'au prochain `relancer()`.
 */
export function subscribe(hubUrl, topics, onMessage, options = {}) {
    const noop = () => {};
    const log = options.log || noop;
    const journal = (evenement, donnees) => {
        if (!options.journal) return;
        try { options.journal(evenement, donnees); } catch (e) { /* le journal ne gêne jamais la connexion */ }
    };
    const fetchImpl = fetchDisponible(options);
    if (!fetchImpl || typeof TextDecoder === 'undefined' || typeof AbortController === 'undefined') {
        log('fetch ou flux indisponibles : pas de temps réel');
        return noop;
    }

    const url = new URL(hubUrl);
    for (const topic of [].concat(topics)) {
        url.searchParams.append('topic', topic);
    }
    log('Abonnement Mercure', url.toString());

    let jeton = options.jeton || null;
    let dernierId = options.lastEventId || null;
    let arrete = false;
    let controleur = null;
    let minuterie = null;
    let delaiBase = DELAI_INITIAL;
    let echecs = 0;
    /** Jeton tout juste renouvelé : refusé encore, c'est un vrai refus. Une coupure entre les deux remet à faux (#628). */
    let renouvele = false;
    let coupeLe = null;
    let ouverte = false;
    let relance = false;
    let recuLe = null;
    /** Connexion fermée par suspendre() (#441) : rien ne se reconnecte avant relancer(). */
    let suspendu = false;
    /** Numéro de la connexion en cours : une connexion d'avant une suspension ne reprend jamais la main. */
    let generation = 0;

    const erreur = (e) => { if (options.onError) options.onError(e); };

    const planifier = () => {
        if (arrete || suspendu) return;
        const delai = Math.min(DELAI_MAX, delaiBase * (2 ** echecs));
        echecs++;
        minuterie = setTimeout(connecter, delai);
    };

    const traiter = (bloc) => {
        let donnees = null;
        for (const ligne of bloc.split(/\r\n|\r|\n/)) {
            if (!ligne || ligne.startsWith(':')) continue;
            const i = ligne.indexOf(':');
            const champ = i === -1 ? ligne : ligne.slice(0, i);
            let valeur = i === -1 ? '' : ligne.slice(i + 1);
            if (valeur.startsWith(' ')) valeur = valeur.slice(1);
            if (champ === 'data') donnees = donnees === null ? valeur : `${donnees}\n${valeur}`;
            else if (champ === 'id') dernierId = valeur || null;
            else if (champ === 'retry' && /^\d+$/.test(valeur)) delaiBase = Number(valeur);
        }
        if (donnees === null) return;
        let message;
        try {
            message = JSON.parse(donnees);
        } catch (e) {
            log('Message Mercure illisible, ignoré', donnees);
            return;
        }
        try {
            onMessage(message, { id: dernierId });
        } catch (e) {
            log('Erreur dans le traitement d’un message Mercure', e);
        }
    };

    const lire = async (corps) => {
        const lecteur = corps.getReader();
        const decodeur = new TextDecoder();
        let tampon = '';
        for (;;) {
            const { value, done } = await lecteur.read();
            if (done || arrete) break;
            recuLe = Date.now();
            tampon += decodeur.decode(value, { stream: true });
            let fin;
            while ((fin = tampon.search(/\r\n\r\n|\n\n|\r\r/)) !== -1) {
                const bloc = tampon.slice(0, fin);
                tampon = tampon.slice(fin).replace(/^(\r\n\r\n|\n\n|\r\r)/, '');
                if (!arrete) traiter(bloc);
            }
        }
    };

    async function connecter() {
        if (arrete || suspendu) return;
        minuterie = null;
        const numero = ++generation;
        const perimee = () => arrete || numero !== generation;
        controleur = new AbortController();
        const headers = { Accept: 'text/event-stream', ...enTetes(jeton) };
        const depuis = dernierId;
        if (depuis) headers['Last-Event-ID'] = depuis;
        let reponse;
        try {
            reponse = await fetchImpl(url.toString(), { headers, signal: controleur.signal, credentials: 'omit', cache: 'no-store' });
        } catch (e) {
            if (perimee()) return;
            journal('connexion.erreur', { erreur: (e && e.name) || 'Error', tentative: echecs });
            erreur(e);
            renouvele = false;
            planifier();
            return;
        }
        if (perimee()) return;

        if (reponse.status === 401 || reponse.status === 403) {
            if (options.renouveler && !renouvele) {
                let nouveau;
                try {
                    nouveau = await options.renouveler();
                } catch (e) {
                    if (perimee()) return; // suspendue ou arrêtée entre-temps
                    if (echecPassager(e)) {
                        // Le hub refusera encore l'ancien jeton : la prochaine tentative redemandera le nouveau
                        journal('connexion.erreur', { erreur: (e && e.name) || 'Error', renouvellement: 'echec', tentative: echecs });
                        erreur(e);
                        planifier();
                        return;
                    }
                    journal('jeton.refuse', { statut: reponse.status, renouvellement: 'echec' });
                    erreur(e);
                    arrete = true;
                    return;
                }
                if (perimee()) return; // une autre connexion a pris la suite : elle redemandera le jeton s'il le faut
                jeton = nouveau;
                renouvele = true;
                journal('jeton.renouvele', { statut: reponse.status });
                connecter();
                return;
            }
            journal('jeton.refuse', { statut: reponse.status });
            erreur(Object.assign(new Error('Abonnement temps réel refusé'), { status: reponse.status }));
            arrete = true;
            return;
        }
        if (!reponse.ok || !reponse.body || typeof reponse.body.getReader !== 'function') {
            journal('connexion.erreur', { statut: reponse.status, tentative: echecs });
            erreur(Object.assign(new Error('Hub Mercure indisponible'), { status: reponse.status }));
            renouvele = false;
            planifier();
            return;
        }

        journal('connexion.ouverte', {
            reprise: Boolean(depuis), depuis: idCourt(depuis), tentative: echecs, coupure: coupeLe === null ? null : Date.now() - coupeLe,
        });
        const ouverteLe = Date.now();
        echecs = 0;
        renouvele = false;
        ouverte = true;
        recuLe = ouverteLe;
        if (options.onOpen) {
            try { options.onOpen(); } catch (e) { log('Erreur dans onOpen', e); }
        }
        try {
            await lire(reponse.body);
        } catch (e) {
            if (perimee()) return;
            if (!relance) erreur(e);
        }
        ouverte = false;
        if (perimee()) return;
        coupeLe = Date.now();
        if (relance) {
            // Fermée par relancer() : reconnexion immédiate, sans attente ni erreur
            relance = false;
            journal('connexion.coupee', { duree: coupeLe - ouverteLe, relance: true });
            connecter();
            return;
        }
        journal('connexion.coupee', { duree: coupeLe - ouverteLe });
        planifier(); // flux terminé ou coupé : reconnexion avec Last-Event-ID
    }

    connecter();

    const arreter = () => {
        arrete = true;
        if (minuterie) clearTimeout(minuterie);
        if (controleur) controleur.abort();
    };
    arreter.relancer = () => {
        if (arrete) return;
        if (suspendu) {
            // Après suspendre() : reconnexion tout de suite, avec Last-Event-ID
            suspendu = false;
            echecs = 0;
            renouvele = false;
            connecter();
            return;
        }
        if (ouverte) {
            relance = true;
            controleur.abort();
        } else if (minuterie) {
            // En attente de reconnexion : tout de suite
            clearTimeout(minuterie);
            echecs = 0;
            connecter();
        }
        // Connexion en cours : rien à faire, elle s'ouvre
    };
    arreter.suspendre = () => {
        if (arrete || suspendu) return;
        suspendu = true;
        generation += 1;
        if (minuterie) clearTimeout(minuterie);
        minuterie = null;
        if (ouverte) journal('connexion.suspendue');
        ouverte = false;
        relance = false;
        coupeLe = Date.now();
        if (controleur) controleur.abort();
    };
    arreter.derniereReception = () => recuLe;
    return arreter;
}

/**
 * Liste des abonnements actifs d'un topic (présence), lue sur le hub (`GET <hub>/subscriptions/{topic}`), et
 * identifiant du dernier événement du hub (en-tête `Link`, ou champ `lastEventID` du corps pour un hub plus ancien) :
 * point de départ de la connexion qui suit, pour ne manquer aucun événement entre lecture et connexion.
 *
 * @param {string} hubUrl - URL absolue du hub
 * @param {string} topic - Topic dont on veut les abonnés
 * @param {string|null} jeton - Jeton d'abonnement autorisant la présence de ce topic
 * @param {Object} [options={}]
 * @param {Function} [options.fetch] - Implémentation de `fetch` (tests)
 * @returns {Promise<{subscriptions: Array<{subscriber: string, active: boolean, payload: *}>, lastEventID: (string|null)}>}
 * @throws {Error} Si le hub est injoignable ou refuse (`status`)
 */
export async function lireAbonnements(hubUrl, topic, jeton, options = {}) {
    const fetchImpl = fetchDisponible(options);
    if (!fetchImpl) throw new Error('fetch indisponible');
    const url = `${hubUrl.replace(/\/$/, '')}/subscriptions/${encodeURIComponent(topic)}`;
    const reponse = await fetchImpl(url, { headers: { Accept: 'application/ld+json', ...enTetes(jeton) }, credentials: 'omit', cache: 'no-store' });
    if (!reponse.ok) throw Object.assign(new Error('Présence indisponible'), { status: reponse.status });
    const corps = await reponse.json();
    return {
        subscriptions: Array.isArray(corps && corps.subscriptions) ? corps.subscriptions : [],
        lastEventID: dernierEvenement(reponse.headers) || (corps && corps.lastEventID) || null,
    };
}

/**
 * Identifiant du dernier événement du hub, lu dans l'en-tête `Link` d'une réponse
 * (`<…/.well-known/mercure>; rel="mercure"; last-event-id="urn:uuid:…"`). Le hub de FrankenPHP 1.14 ne le met plus
 * dans le corps de la liste des abonnements (#425) : sans lui, la connexion partait sans Last-Event-ID.
 *
 * @param {{get: Function}|undefined} enTetes - En-têtes de la réponse
 * @returns {string|null}
 * @private
 */
function dernierEvenement(enTetes) {
    const link = enTetes && typeof enTetes.get === 'function' ? enTetes.get('Link') : null;
    const trouve = typeof link === 'string' ? /last-event-id="?([^";,\s]+)"?/i.exec(link) : null;
    return trouve ? trouve[1] : null;
}
