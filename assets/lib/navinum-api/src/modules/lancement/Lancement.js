import { suivreEnveloppes } from '../tempsReel/Enveloppes.js';

/**
 * Lancement d'un interactif par Navinum (jeton `?nv=`) : la logique du contexte de lancement (#217).
 *
 * La ressource `api.launches` ({@link LaunchAPI}) ne fait que les appels HTTP ; elle délègue ici la construction du
 * contexte (`resolve`), l'abonnement à la configuration (`subscribeConfig`) et la lecture du catalogue des médailles.
 * L'API publique ne change pas : `api.launch()`, `api.launches.resolve()`, `LaunchAPI.subscribeConfig()`,
 * `ctx.medailles()`…
 *
 * @class
 */
export class Lancement {
    /** Entre deux signes de vie d'un poste (ms). */
    static ECART_POSTE = 5 * 60 * 1000;

    /**
     * Résout un jeton (explicite, sinon `?nv=` de la page) et construit le contexte de lancement.
     *
     * @param {LaunchAPI} launches - Ressource des lancements (appels HTTP)
     * @param {string|null} [token] - Jeton explicite
     * @param {Object} [options={}]
     * @param {function(): (string|null)} [options.jetonJoueur] - Jeton du joueur qui joue (module auth), joint aux
     *        événements et aux médailles demandées
     * @param {string|null} [options.reglages] - Clé des réglages de la partie où le joueur revient (#821)
     * @param {Function} [options.suivre] - Voir {@link Lancement.contexte}
     * @returns {Promise<LaunchContext|null>} null sans jeton (mode autonome)
     */
    static async resoudre(launches, token, options = {}) {
        const jeton = token || launches.constructor.getTokenFromUrl();
        if (!jeton) {
            return null;
        }
        const data = await launches.get(jeton, { reglages: options.reglages || null });
        return Lancement.contexte(launches, jeton, data, {
            jetonJoueur: options.jetonJoueur,
            log: (...args) => launches.client.config.log(...args),
            suivre: options.suivre,
        });
    }

    /**
     * Contexte de lancement à partir de la réponse de `GET /api/launch/{token}` : données du lancement et fonctions
     * liées au jeton (`track`, `onConfigChange`, `identify`, `medailles`, `demanderMedaille`, `recupererJoueur`).
     * `identify()` met à jour `ctx.visiteur`.
     *
     * @param {LaunchAPI} launches - Ressource des lancements (appels HTTP)
     * @param {string} token - Jeton de lancement
     * @param {Object|null} data - Réponse du serveur
     * @param {Object} [options={}]
     * @param {function(): (string|null)} [options.jetonJoueur] - Jeton du joueur qui joue
     * @param {function(...*): void} [options.log] - Journal (mode debug) de l'abonnement à la configuration
     * @param {function(function(Object, Object): void): {recevoir: Function, arreter: Function}} [options.suivre] - Remet les
     *        configurations reçues au bon moment ({@link Configuration#suivre}, #821) ; par défaut, tout de suite
     * @returns {LaunchContext}
     */
    static contexte(launches, token, data, options = {}) {
        const jetonJoueur = typeof options.jetonJoueur === 'function' ? options.jetonJoueur : () => null;
        const mercure = data?.mercure ?? null;
        const suivre = typeof options.suivre === 'function' ? options.suivre : (remettre) => ({ recevoir: remettre, arreter: () => {} });
        const ctx = {
            token,
            interactif: data?.interactif ?? null,
            parcours: data?.parcours ?? null,
            etape: data?.etape ?? null,
            exposition: data?.exposition ?? null,
            config: data?.config ?? {},
            medias: data?.medias ?? {},
            reglages: data?.reglages ?? null,
            niveaux: data?.niveaux ?? {},
            visiteur: data?.visiteur ?? null,
            expiresAt: data?.expiresAt ?? null,
            apercu: data?.apercu === true,
            poste: data?.poste ?? null,
            ressources: data?.ressources ?? {},
            mercure,
            track: (type, payload = {}) => launches.sendEvent(token, type, payload, { visiteurToken: jetonJoueur() }),
            onConfigChange: (callback) => {
                if (typeof callback !== 'function') return () => {};
                const { recevoir, arreter } = suivre((config, donnees) => {
                    ctx.medias = donnees?.medias ?? ctx.medias; // images des textes mis en forme (#578), avant le jeu
                    callback(config);
                });
                const desabonner = Lancement.suivreConfiguration(mercure, recevoir, { log: options.log });
                return () => { arreter(); desabonner(); };
            },
            demanderMedaille: (medaille) => launches.demanderMedaille(token, medaille, { visiteurToken: jetonJoueur() }),
            medailles: () => launches.medailles(token, { visiteurToken: jetonJoueur() }),
            recupererJoueur: () => launches.recupererJoueur(token),
            identify: async (visiteurToken) => {
                const misAJour = await launches.identify(token, visiteurToken);
                ctx.visiteur = misAJour?.visiteur ?? null;
                return ctx.visiteur;
            },
        };
        if (ctx.poste) Lancement.signalerPoste(launches, token);
        return ctx;
    }

    /**
     * Sur un poste du musée (#128), signale toutes les 5 minutes que l'écran est toujours là : un jeu laissé sur son accueil
     * ne fait plus de requête. S'arrête quand le lancement ne vaut plus (expiré ou inconnu).
     *
     * @param {LaunchAPI} launches - Ressource des lancements (appels HTTP)
     * @param {string} token - Jeton de lancement
     * @returns {function(): void} Arrête de signaler
     * @interne
     */
    static signalerPoste(launches, token) {
        const minuterie = setInterval(() => {
            launches.contactDuPoste(token).catch((erreur) => {
                if (erreur?.status === 404 || erreur?.status === 410) clearInterval(minuterie);
            });
        }, Lancement.ECART_POSTE);
        minuterie.unref?.(); // Node (tests) : ne retient pas le processus
        return () => clearInterval(minuterie);
    }

    /**
     * S'abonne aux mises à jour de configuration publiées par Navinum (canal privé `mercure.topics.config`, jeton
     * `mercure.jeton`) : `callback(config)` à chaque enveloppe `config` (configuration effective complète).
     *
     * @param {LaunchMercure|null} mercure - Bloc `mercure` du contexte de lancement
     * @param {function(Object, Object): void} callback - Reçoit la nouvelle configuration, puis les données complètes de
     *        l'enveloppe (`{ config, medias }`)
     * @param {Object} [options={}]
     * @param {function(...*): void} [options.log] - Journal (mode debug)
     * @param {Function} [options.fetch] - fetch de remplacement (tests)
     * @returns {function(): void} Fonction de désabonnement ; fonction vide sans hub, sans topic ou sans callback
     */
    static suivreConfiguration(mercure, callback, options = {}) {
        const topic = mercure && mercure.topics && mercure.topics.config;
        if (!mercure || !mercure.hub || !topic || typeof callback !== 'function') {
            return () => {};
        }
        return suivreEnveloppes(mercure.hub, topic, { type: 'config', champ: 'config' }, callback, {
            jeton: mercure.jeton || null, log: options.log, fetch: options.fetch,
        });
    }

    /**
     * Catalogue des médailles à partir de la réponse de `GET /api/launch/{token}/medailles` : toujours une liste.
     *
     * @param {Object|null} reponse
     * @returns {Array<Object>}
     */
    static medailles(reponse) {
        return Array.isArray(reponse?.medailles) ? reponse.medailles : [];
    }
}

export default Lancement;
