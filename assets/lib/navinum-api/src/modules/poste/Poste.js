import { erreurs } from '../erreurs/Erreurs.js';
import { ModeInvite } from '../auth/ModeInvite.js';
import { PARTIE_STORAGE_KEY, VISITEUR_STORAGE_KEY } from '../auth/Stockage.js';
import { Inactivite } from './Inactivite.js';
import { VuePresence } from './VuePresence.js';

/** Sans canal temps réel, l'écran redemande qui joue à ce rythme (ms). */
export const RELECTURE = 20000;
/** Réseau coupé au moment de fermer la session : nouvel essai à ce rythme (ms). */
export const ESSAI_FIN = 5000;
/** Durées de « Toujours là ? » tant que le serveur ne les a pas données (s). */
const DELAIS = { delaiPresence: 45, delaiFermeture: 15 };

/**
 * Événements d'un écran du musée, pour {@link Poste#sur}.
 * - `lecture` : un badge est lu, **avant** la réponse du serveur ;
 * - `connecte` `{ joueur, nouveau }` : `nouveau` faux si c'est le badge du joueur déjà en place ;
 * - `pseudo` `{ precedent }` : badge sans joueur, un pseudo est attendu ({@link Poste#choisirPseudo}) ; `precedent` : un joueur
 *   était en place, il vient de laisser l'écran ;
 * - `refuse` : erreur décrite (`{ code, titre, message… }`), rien n'a changé ;
 * - `hors-ligne` : le serveur n'a pas répondu, le badge est à repasser ;
 * - `presence` `{ reste }` : « Toujours là ? », secondes restantes, puis null si quelqu'un a répondu ;
 * - `ferme` `{ motif, pret }` : le joueur n'est plus là, plus rien de lui ne doit rester à l'écran. `motif` : `terminee`,
 *   `autre_ecran`, `inactivite`. `pret` : promesse tenue une fois la session fermée au serveur ; ne quitter la page qu'après.
 * @typedef {('lecture'|'connecte'|'pseudo'|'refuse'|'hors-ligne'|'presence'|'ferme')} EvenementPoste
 */

/** Le serveur n'a pas répondu, ou pas pu : réessayer a un sens. @private */
export const injoignable = (code) => code === 'RESEAU' || code === 'SERVEUR';

/**
 * Écran enregistré du musée (#5) : un joueur à la fois, dont la session est tenue **par le serveur**. Rien du joueur n'est écrit
 * dans le navigateur, quel que soit son mode de connexion.
 *
 * - Sur le portail, le serveur dit à la page qu'elle est sur un tel écran (`new NavinumAPI({ poste: true })`) ; elle appelle
 *   {@link Poste#demarrer}, qui lit la session, écoute les badges, le canal de l'écran et l'inactivité.
 * - Dans un jeu, `actif` suit le lancement (`ctx.poste`) : voir {@link PosteDeJeu}.
 *
 * Après un changement de joueur ou une fin, la page est à quitter (`location.replace`) : aucun état ne survit en mémoire.
 *
 * @class
 */
export class Poste {
    /** Rythme de relecture de la session (ms). @private */
    static RELECTURE = RELECTURE;

    /**
     * @param {NavinumAPI} api
     * @param {Object} [options]
     * @param {boolean} [options.poste] - Dit par le serveur, sur le portail ; absent dans un jeu
     * @param {Window} [options.fenetre] - Fenêtre (tests)
     * @param {function(): number} [options.horloge] - Heure en ms (tests)
     */
    constructor(api, options = {}) {
        this.api = api;
        this.declare = options.poste;
        this.fenetre = options.fenetre ?? (typeof window !== 'undefined' ? window : null);
        this.ecouteurs = new Map();
        this.arrets = null;
        this.reglages = { ...DELAIS };
        /** Dernier état lu : `libre`, `connecte` ou `pseudo` ; null tant que le serveur n'a pas répondu. */
        this.etat = null;
        this.enCours = false;
        this.fermeture = null;
        this.vue = null;
        this.inactivite = new Inactivite(this.fenetre, {
            surReste: (reste) => { this.montrerPresence(reste); this.emettre('presence', { reste }); },
            surFin: () => this.terminer('inactivite'),
        }, options.horloge);
        if (this.declare !== true) return;
        this.viderNavigateur();
        api.auth.ajouterMode('rfid', {
            connecter: () => this.attendreBadge(),
            entretenir: (joueur) => api.auth.modeInvite.entretenir(joueur, { memoriser: false }),
        });
        // Connexion par pseudo ou par compte : le serveur a donné l'écran à ce joueur
        api.auth.onChange((joueur) => {
            if (!joueur || !this.arrets || this.etat === 'connecte') return;
            this.etat = 'connecte';
            this.suivre();
        });
    }

    /**
     * La page est-elle sur un écran enregistré du musée ? Sur le portail, le serveur l'a dit ; dans un jeu, le lancement.
     * @returns {boolean}
     */
    get actif() {
        return this.declare ?? Boolean(this.api.contexte?.poste);
    }

    /** Page de Navinum sur un écran du musée (et non un jeu). @private */
    get surPortail() {
        return this.declare === true;
    }

    /**
     * Rien du joueur dans le navigateur. Écran enregistré après avoir servi : ce qu'un visiteur y avait laissé est effacé.
     * @private
     */
    viderNavigateur() {
        const { config } = this.api;
        for (const cle of [VISITEUR_STORAGE_KEY, PARTIE_STORAGE_KEY]) {
            try { config.storage?.removeItem(cle); } catch (e) { /* stockage indisponible */ }
        }
        config.storage = null;
    }

    /** Un jeu connaît son lancement ({@link PosteDeJeu}) ; sans objet sur une page de Navinum. @private */
    surLancement() {}

    /**
     * Lit la session de l'écran, puis écoute les badges, son canal et l'inactivité. Le serveur ne répond pas : l'écran est
     * montré libre, et la session est redemandée toutes les {@link RELECTURE} ms.
     *
     * @param {Object} [options]
     * @param {function({etat: ?string, joueur: ?Joueur}): void} [options.surEtat] - À chaque état reçu du serveur
     * @returns {Promise<Joueur|null>} Joueur en place
     * @interne Réservé au portail.
     */
    async demarrer({ surEtat } = {}) {
        if (!this.surPortail) return null;
        this.arreter();
        this.fermeture = null;
        this.surEtat = surEtat;
        const arrets = [];
        this.arrets = arrets;
        const joueur = await this.lire().catch(() => null);
        if (this.arrets !== arrets) return joueur; // arrêté entre-temps
        const releve = setInterval(() => this.relever(), RELECTURE);
        releve.unref?.(); // Node (tests)
        arrets.push(() => clearInterval(releve));
        this.api.rfid.lecteurBadge = this.reglages.lecteurBadge !== false;
        if (this.api.rfid.lecteurBadge) arrets.push(this.api.rfid.surPassage((passage) => this.passer(passage)));
        this.suivre();
        return joueur;
    }

    /** Arrête toutes les écoutes ; la session, elle, continue au serveur. @interne */
    arreter() {
        this.arrets?.splice(0).forEach((arret) => arret());
        this.arrets = null;
        this.canal = null;
        this.inactivite.arreter();
        this.montrerPresence(null);
    }

    /**
     * Suit un événement ({@link EvenementPoste}).
     * @param {EvenementPoste} evenement
     * @param {function(Object): void} rappel
     * @returns {function(): void} Arrêt
     * @interne
     */
    sur(evenement, rappel) {
        const rappels = this.ecouteurs.get(evenement) ?? new Set();
        this.ecouteurs.set(evenement, rappels.add(rappel));
        return () => { rappels.delete(rappel); };
    }

    /**
     * Termine un premier passage : le badge reçoit son joueur, qui prend l'écran (`connecte`).
     * @param {string} pseudo - 2 à 20 caractères
     * @returns {Promise<Joueur>}
     * @throws {NavinumAPIError} `BADGE_A_REPASSER` (trop tard, ou badge attribué entre-temps), `VALIDATION`, `RESEAU`…
     * @interne
     */
    async choisirPseudo(pseudo) {
        try {
            this.recevoir(await this.api.postes.pseudo(pseudo));
        } catch (e) {
            if (erreurs.est(e, 'BADGE_A_REPASSER')) this.recevoir({ etat: 'libre' });
            throw e;
        }
        const joueur = this.api.auth.joueur();
        this.emettre('connecte', { joueur, nouveau: true });
        return joueur;
    }

    /**
     * Le joueur s'en va : l'écran est vidé tout de suite (`ferme`), même sans réseau, puis la session est fermée au serveur, en
     * réessayant tant qu'il ne répond pas. Tant que ce n'est pas fait, `/poste` montrerait encore le joueur.
     * @param {('terminee'|'inactivite')} [motif='terminee']
     * @returns {Promise<void>} Session fermée au serveur
     * @interne Réservé au portail.
     */
    terminer(motif = 'terminee') {
        if (!this.surPortail) return Promise.resolve();
        this.fermeture ??= this.fermer(motif, this.fermerAuServeur());
        return this.fermeture;
    }

    /**
     * Quelqu'un est là, sans toucher à rien : à appeler pendant une séquence qui se joue seule (film, récit). Sans effet
     * ailleurs que sur un écran du musée.
     */
    signalerActivite() {
        this.inactivite.signaler();
    }

    /**
     * Joueur en place, pour `api.auth.reprendre()` : celui de la page ; sur le portail, relu au serveur si l'état de l'écran n'est
     * pas encore connu ou si le jeton a expiré.
     * @returns {Promise<Joueur|null>}
     * @private
     */
    async joueur() {
        const joueur = this.api.auth.joueurCourant;
        if (joueur && !ModeInvite.expire(joueur)) return joueur;
        return this.surPortail && !this.fermeture && (joueur || this.etat === null) ? this.lire() : null;
    }

    /** @private */
    async lire() {
        this.recevoir(await this.api.postes.session());
        return this.api.auth.joueurCourant;
    }

    /** Prend l'état rendu par le serveur. @private */
    recevoir({ etat, visiteur, token, expiresAt, portee, poste }) {
        this.etat = etat;
        if (poste) this.reglages = poste;
        const mode = portee === 'jeu' ? 'rfid' : visiteur?.anonyme === false ? 'compte' : 'invite';
        this.api.auth.placer(etat === 'connecte' ? { ...visiteur, token, expiresAt, portee, mode } : null);
        if (this.arrets) this.suivre();
        try { this.surEtat?.({ etat, joueur: this.api.auth.joueurCourant }); } catch (e) { console.error('[navinum] rappel en erreur :', e); }
    }

    /** Inactivité et canal, selon l'état. Pendant le choix du pseudo, c'est l'écran du pseudo qui compte ses 2 minutes. @private */
    suivre() {
        const enPlace = this.etat === 'connecte';
        const { delaiPresence: presence, delaiFermeture: fermeture, mercure } = this.reglages;
        if (this.etat === 'pseudo') this.inactivite.arreter();
        else if (this.suivi !== enPlace || this.inactivite.minuteur === null) this.inactivite.demarrer({ presence, fermeture, prevenir: enPlace, dejaLa: this.suivi === true });
        this.suivi = enPlace;
        if (!enPlace || !mercure?.hub || this.canal) return;
        const canal = { ouvert: false };
        this.canal = canal;
        this.arrets.push(this.api.tempsReel.suivre({ ...mercure, topics: { poste: mercure.topic } }, {
            onEvenement: ({ type, donnees }) => { if (type === 'session.fermee') this.perdre(donnees.motif); },
            // Une fermeture a pu être manquée avant l'ouverture, ou pendant une coupure
            onOpen: () => { canal.ouvert = true; this.relire(); },
            onError: () => { canal.ouvert = false; },
            renouveler: () => this.renouvelerCanal(),
        }));
    }

    /** @private */
    async renouvelerCanal() {
        return (await this.api.postes.session()).poste.mercure;
    }

    /** Toutes les {@link RELECTURE} ms : prolonge le jeton ; sans canal, ou sans état connu, relit la session. @private */
    relever() {
        if (this.etat === 'connecte') this.api.auth.entretenir();
        if (this.etat === null || (this.etat === 'connecte' && !this.canal?.ouvert)) this.relire();
    }

    /** Le joueur affiché est-il toujours celui de l'écran ? @private */
    async relire() {
        if (this.enCours || this.fermeture) return;
        const avant = this.api.auth.joueurCourant;
        let reponse;
        try {
            reponse = await this.api.postes.session();
        } catch (e) {
            if (avant && erreurs.est(e, 'POSTE_REQUIS')) this.perdre('terminee');
            return; // réseau coupé : le joueur reste en place
        }
        if (!this.arrets || this.enCours || this.fermeture || avant?.id !== this.api.auth.joueurCourant?.id) return;
        if (avant && (reponse.etat !== 'connecte' || reponse.visiteur.id !== avant.id)) {
            this.perdre('terminee');
            return;
        }
        const inconnu = this.etat === null;
        this.recevoir(reponse);
        if (inconnu) this.annoncer(null);
    }

    /** Un badge passe : prend la place du joueur, s'il y en a un. @private */
    async passer(passage) {
        if (this.enCours || this.fermeture) return;
        this.enCours = true;
        this.inactivite.signaler();
        this.emettre('lecture');
        const avant = this.api.auth.joueurCourant;
        try {
            const reponse = await passage.envoyer({ remplacer: true });
            if (this.fermeture) return; // « Terminer » touché entre-temps
            this.recevoir(reponse);
            this.annoncer(avant);
        } catch (e) {
            if (this.fermeture) return;
            const erreur = erreurs.decrire(e);
            if (erreur.code === 'POSTE_REQUIS') this.perdre('terminee');
            else if (injoignable(erreur.code)) this.emettre('hors-ligne');
            else this.emettre('refuse', erreur);
        } finally {
            this.enCours = false;
        }
    }

    /** @private */
    annoncer(avant) {
        const joueur = this.api.auth.joueurCourant;
        if (this.etat === 'connecte') this.emettre('connecte', { joueur, nouveau: joueur.id !== avant?.id });
        else if (this.etat === 'pseudo') this.emettre('pseudo', { precedent: avant !== null });
    }

    /** Session fermée ailleurs : rien à fermer au serveur. @private */
    perdre(motif) {
        this.fermeture ??= this.fermer(motif, Promise.resolve());
    }

    /** @private */
    fermer(motif, pret) {
        this.fermeture = pret; // avant les rappels : l'un d'eux peut rappeler terminer()
        this.arreter();
        this.etat = 'libre';
        this.api.auth.oublier();
        this.emettre('ferme', { motif, pret });
        return pret;
    }

    /** @private */
    async fermerAuServeur() {
        for (;;) {
            try {
                await this.envoyerFin();
                return;
            } catch (e) {
                if (!injoignable(erreurs.decrire(e).code)) return; // refusé : l'écran n'a plus de session à fermer
            }
            await new Promise((suite) => { setTimeout(suite, ESSAI_FIN); });
        }
    }

    /** @private */
    envoyerFin() {
        return this.api.postes.fin();
    }

    /** Mode `rfid` d'`api.auth` : le joueur du prochain badge (après son pseudo, au premier passage). @private */
    async attendreBadge() {
        if (!this.arrets) await this.demarrer();
        const arrets = [];
        try {
            return await new Promise((resolve, reject) => {
                arrets.push(
                    this.sur('connecte', ({ joueur }) => resolve(joueur)),
                    this.sur('refuse', ({ erreur }) => reject(erreur)),
                    this.sur('hors-ligne', () => reject(erreurs.creer('RESEAU'))),
                    this.sur('ferme', () => reject(erreurs.creer('NON_IDENTIFIE'))),
                );
            });
        } finally {
            arrets.forEach((arret) => arret());
        }
    }

    /** @private */
    montrerPresence(reste) {
        const doc = this.fenetre?.document;
        if (!doc?.body || (reste === null && !this.vue)) return;
        this.vue ??= new VuePresence(doc);
        this.vue.rendre(reste);
        if (reste === null) this.vue = null;
    }

    /** @private */
    emettre(evenement, detail = {}) {
        for (const rappel of [...this.ecouteurs.get(evenement) ?? []]) {
            try { rappel(detail); } catch (e) { console.error('[navinum] rappel en erreur :', e); }
        }
    }
}

export default Poste;
