import { UnauthorizedError } from '../../core/Errors.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { GESTES, REPONSES } from '../poste/Inactivite.js';
import { ModeInvite } from './ModeInvite.js';
import { VueSession } from './VueSession.js';

/** Quelqu'un s'est servi de la page il y a moins de ce temps (ms) : sa session expirée peut être reprise. */
export const PRESENCE = 5 * 60 * 1000;
/** Relevé de l'heure (ms) : un saut de plus de {@link SAUT} entre deux relevés veut dire que l'appareil dormait. */
const RELEVE = 30 * 1000;
const SAUT = 2 * 60 * 1000;

/**
 * Session expirée pendant un jeu (#671) : reprise en silence sur cet appareil, pour le même joueur, puis l'appel refusé est
 * rejoué **une seule fois**. Tous les appels qui portent le jeton du joueur en profitent, sans rien faire dans le jeu.
 *
 * - **Avant un appel** si l'expiration est connue, **sur un refus** `NON_IDENTIFIE` sinon ; aussi quand l'onglet redevient
 *   visible et quand l'appareil sort de veille. Une seule reprise à la fois : les appels simultanés l'attendent.
 * - **Seulement si quelqu'un est là** ({@link PRESENCE}) : les appels de fond d'une page oubliée ne prolongent rien.
 * - **Jamais** sur un écran du musée, en mode borne ou avec `memoriser: false` ; ni après une déconnexion ou « Ce n'est pas
 *   moi », même faits dans un autre onglet.
 * - **Reprise refusée** (appareil révoqué…) : il n'y a plus de joueur, et « Ta session a expiré » propose de se reconnecter ou
 *   de continuer sans joueur ({@link Auth#surSessionPerdue}).
 *
 * @class
 * @private
 */
export class Session {
    /**
     * @param {NavinumAPI} api
     * @param {Auth} auth
     * @param {Object} [options]
     * @param {Window} [options.fenetre]
     * @param {boolean} [options.jeu=true] - Faux sur les pages du portail, qui ont leurs propres écrans : pas de panneau
     */
    constructor(api, auth, { fenetre = globalThis.window, jeu = true } = {}) {
        this.api = api;
        this.auth = auth;
        this.fenetre = fenetre;
        this.jeu = jeu;
        /** Anciens jetons de `titulaire` : un appel préparé avant la reprise part avec le jeton courant. */
        this.anciens = new Set();
        this.titulaire = null;
        this.enCours = null;
        this.attentes = [];
        this.ecouteurs = [];
        this.vue = null;
        this.horlogeFausse = false;
        this.dernierGeste = Date.now();
        this.ecouter();
    }

    /**
     * Jeton à envoyer à la place de `jeton` : le même, ou celui de la session reprise.
     * @param {string} jeton
     * @param {boolean} depart - Page quittée : pas le temps de reprendre
     * @returns {Promise<string>|string}
     */
    avantAppel(jeton, depart) {
        const joueur = this.auth.joueur();
        const actuel = this.actuel(jeton, joueur);
        if (!actuel || depart || !this.expiree(joueur)) return actuel ?? jeton;
        return this.reprendre().then((neuf) => neuf ?? actuel);
    }

    /**
     * Le serveur a refusé `jeton` : celui avec lequel rejouer l'appel, ou null (l'erreur reste à l'appelant).
     * @param {string} jeton
     * @returns {Promise<string|null>}
     */
    async apresRefus(jeton) {
        const actuel = this.actuel(jeton, this.auth.joueur());
        if (!actuel) return null;
        return actuel === jeton ? this.reprendre(jeton) : actuel; // reprise faite pendant que l'appel était en route
    }

    /** Le joueur a un nouveau jeton (reprise, prolongation) : les appels déjà préparés avec l'ancien suivront. */
    remplacer(avant, apres) {
        if (!avant?.token || !apres?.token || avant.id !== apres.id || avant.token === apres.token) return;
        if (this.titulaire !== apres.id) this.anciens.clear();
        this.titulaire = apres.id;
        this.anciens.add(avant.token);
        this.anciens.delete(apres.token);
    }

    /** Retour sur la page : session expirée reprise tout de suite. Jamais rejetée (réseau pas encore revenu : au prochain appel). */
    async verifier() {
        if (!this.expiree(this.auth.joueur())) return;
        await this.reprendre().catch((error) => this.api.config.log('Session non reprise', error));
    }

    /**
     * Appel d'un abonnement resté ouvert : refusé parce que personne n'est devant la page, il reprend avec la session, au
     * premier geste, au lieu d'abandonner.
     * @template T
     * @param {function(): Promise<T>} appel
     * @returns {Promise<T>}
     */
    async auRetourDuJoueur(appel) {
        try {
            return await appel();
        } catch (error) {
            if (!erreurs.est(error, 'NON_IDENTIFIE') || this.present() || !this.reprenable(this.auth.joueur())) throw error;
            await new Promise((resolve) => { this.attentes.push(resolve); });
            return appel();
        }
    }

    /** @private */
    actuel(jeton, joueur) {
        if (!joueur?.token) return null;
        return jeton === joueur.token || (this.titulaire === joueur.id && this.anciens.has(jeton)) ? joueur.token : null;
    }

    /** Expiration connue et passée. Horloge de l'appareil fausse : seul le serveur le dit. @private */
    expiree(joueur) {
        return Boolean(joueur?.expiresAt) && !this.horlogeFausse && ModeInvite.expire(joueur);
    }

    /** @private */
    present() {
        return Date.now() - this.dernierGeste < PRESENCE;
    }

    /** Appareil partagé : le joueur suivant ne doit jamais retrouver la session du précédent. @private */
    reprenable(joueur) {
        return Boolean(joueur?.token) && this.auth.memoriser !== false && !this.api.memoire?.partage();
    }

    /**
     * @param {string|null} [refuse] - Jeton que le serveur vient de refuser
     * @returns {Promise<string|null>} Le nouveau jeton ; null : pas de reprise
     * @private
     */
    reprendre(refuse = null) {
        if (!this.enCours) {
            if (!this.present() || !this.reprenable(this.auth.joueur())) return Promise.resolve(null);
            this.enCours = this.demander(this.auth.joueur(), refuse).finally(() => { this.enCours = null; });
        }
        return this.enCours;
    }

    /** @private */
    async demander(joueur, refuse) {
        const { stockage } = this.auth;
        const garde = stockage.lire();
        // Effacé ou remplacé dans un autre onglet : la personne est partie, ou une autre joue
        if (this.api.config.storage && garde?.id !== joueur.id) return this.perdre(joueur, garde);
        if (garde?.token && garde.token !== joueur.token && garde.token !== refuse && !ModeInvite.expire(garde)) {
            return this.installer(joueur, garde); // déjà reprise par un autre onglet
        }
        const appareil = garde?.appareil ?? joueur.appareil;
        if (!appareil) return this.perdre(joueur);
        let reponse;
        try {
            reponse = await this.api.visiteurs.reprendre({ pseudo: garde?.pseudo ?? joueur.pseudo, appareil }, { tentatives: 1 });
        } catch (error) {
            if (!(error instanceof UnauthorizedError)) throw error; // réseau, serveur : la reprise reste possible plus tard
            return this.auth.joueur()?.token === joueur.token ? this.perdre(joueur) : null;
        }
        const courant = this.auth.joueur();
        if (courant?.id !== joueur.id) return null; // parti pendant l'appel : sa session n'est pas rouverte
        if (courant.token !== joueur.token) return courant.token; // reprise faite entre-temps par `auth.reprendre()`
        const neuf = { ...courant, ...reponse.visiteur, token: reponse.token, expiresAt: reponse.expiresAt, appareil };
        this.horlogeFausse = ModeInvite.expire(neuf);
        stockage.ecrire(neuf);
        return this.installer(joueur, neuf);
    }

    /** @private */
    installer(avant, neuf) {
        this.remplacer(avant, neuf);
        // Joueur seulement gardé sur l'appareil : c'est `auth.reprendre()`, dans le jeu, qui le met en place
        if (this.auth.joueurCourant) {
            this.auth.joueurCourant = { ...this.auth.joueurCourant, ...neuf };
            this.auth.notifier(this.auth.joueurCourant);
        }
        this.attentes.splice(0).forEach((reveiller) => reveiller());
        return neuf.token;
    }

    /** Reprise impossible. `autre` : joueur gardé entre-temps par un autre onglet, à ne pas effacer. @private */
    perdre(joueur, autre = null) {
        if (!autre) this.auth.stockage.effacer();
        this.anciens.clear();
        this.attentes = [];
        if (!this.auth.joueurCourant) return null;
        this.auth.joueurCourant = null;
        this.auth.notifier(null);
        this.prevenir('perdue');
        this.montrer(joueur);
        return null;
    }

    /** @private */
    prevenir(moment) {
        for (const ecouteur of this.ecouteurs) {
            try { ecouteur[moment]?.(); } catch (e) { this.api.config.log('Session perdue : rappel en erreur', e); }
        }
    }

    /** @private */
    montrer(joueur) {
        const doc = this.fenetre?.document;
        if (!this.jeu || this.vue || !doc?.body || this.fenetre.top !== this.fenetre.self) return;
        this.api.theme.completer(doc);
        const fermer = () => { this.vue?.retirer(); this.vue = null; };
        this.vue = new VueSession(doc, {
            reconnecter: async () => {
                await this.api.bandeau.prevenirJeu(this.api.bandeau.avantConnexion);
                this.auth.allerSeConnecter({ rubrique: joueur.anonyme === false ? 'compte' : undefined });
            },
            continuer: () => {
                fermer();
                this.prevenir('continuer');
            },
        });
        this.vue.montrer();
    }

    /** @private */
    ecouter() {
        const { fenetre } = this;
        if (!fenetre?.addEventListener) {
            this.present = () => true; // hors navigateur : pas de page oubliée
            return;
        }
        const geste = () => {
            this.dernierGeste = Date.now();
            if (this.attentes.length) this.verifier();
        };
        for (const type of [...GESTES, ...REPONSES]) fenetre.addEventListener(type, geste, { capture: true, passive: true });
        const retour = () => {
            if (fenetre.document?.visibilityState === 'hidden') return;
            geste();
            this.verifier();
        };
        fenetre.document?.addEventListener('visibilitychange', retour);
        let releve = Date.now();
        const minuteur = setInterval(() => {
            const ecart = Date.now() - releve;
            releve = Date.now();
            if (ecart > SAUT) retour();
        }, RELEVE);
        minuteur.unref?.(); // Node (tests)
    }
}

export default Session;
