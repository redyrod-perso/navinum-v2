import { ValidationError } from '../../core/Errors.js';
import { NotFoundError } from '../../core/Errors.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { Groupes } from './Groupes.js';

/**
 * Joueur d'une partie.
 * @typedef {Object} JoueurPartie
 * @property {string} nom - Nom du joueur (libellé, unique dans le groupe ; le joueur est reconnu par son jeton visiteur)
 * @property {number} score - Score
 * @property {boolean} leader - Leader du groupe (choisit la variante, démarre)
 * @property {boolean} moi - C'est le joueur de cette page
 * @property {number} erreurs - Réponses fausses (épreuve)
 * @property {number} indices - Indices demandés (épreuve)
 */

/**
 * Élément trouvé par le groupe (épreuve partagée).
 * @typedef {Object} ElementTrouve
 * @property {number} index - Rang de l'élément dans l'épreuve
 * @property {string} joueur - Qui l'a trouvé
 * @property {number} a - Quand (heure du serveur, ms)
 * @property {Object} revele - Champs publics de l'élément (`x-navinum.revele`, ex. `{ x, y, r, anecdote }`)
 */

/**
 * Épreuve de la partie : des éléments secrets de la configuration, que seul le serveur connaît et vérifie (même
 * mécanique pour tous les jeux, réglée par `x-navinum.epreuve` dans le `configSchema` de l'interactif).
 * @typedef {Object} EpreuvePartie
 * @property {string} cle - Éléments à trouver (pointeur dans la configuration, ex. `/scenes/0/zones`)
 * @property {number} total - Nombre d'éléments
 * @property {('course'|'cooperatif')} mode
 * @property {boolean} partage - Un élément trouvé l'est pour tout le groupe ; sinon chaque joueur joue chaque élément
 * @property {number|null} essais - Réponses permises par joueur et par élément visé (null : illimité)
 * @property {number|null} echeance - Fin du chrono, heure absolue du serveur (ms) : `api.horloge.restant(epreuve.echeance)`
 * @property {ElementTrouve[]} resolus - Éléments trouvés par le groupe, dans l'ordre (épreuve partagée)
 * @property {number|null} fin - Fin de l'épreuve (ms), null pendant la partie
 * @property {('gagne'|'perdu'|'termine'|null)} resultat
 */

/**
 * État d'une partie multijoueur, transmis à chaque changement.
 * @typedef {Object} EtatPartie
 * @property {('hors'|'lobby'|'en_cours'|'terminee')} etape
 * @property {string|null} groupe - Nom du groupe (identifiant de session)
 * @property {string|null} moi - Nom du joueur de cette page
 * @property {JoueurPartie[]} joueurs - Joueurs (après la fin : figés, y compris ceux partis)
 * @property {boolean} leader - Le joueur de cette page est le leader
 * @property {number|null} joueursMax - Joueurs maximum imposés par le serveur
 * @property {string|null} variante - Variante choisie par le leader au démarrage (thème, scène, niveau…)
 * @property {number|null} objectif - Score qui fait gagner (partie sans épreuve, option `objectif`)
 * @property {number} score - Score du joueur de cette page
 * @property {string|null} gagnant - Nom du gagnant, ou null
 * @property {boolean} victoire - Le joueur de cette page a gagné
 * @property {number|null} debut - Démarrage, heure absolue du serveur (ms) : `api.horloge.ecoule(etat.debut)`
 * @property {string[]} presents - Joueurs connectés en ce moment (présence temps réel), sans doublon
 * @property {EpreuvePartie|null} epreuve - Épreuve vérifiée par le serveur (null : partie « premier à l'objectif »)
 */

const ETAT_INITIAL = Object.freeze({
    etape: 'hors', groupe: null, moi: null, joueurs: [], leader: false, joueursMax: null,
    variante: null, objectif: null, score: 0, gagnant: null, victoire: false, debut: null, presents: [], epreuve: null,
});

/**
 * Partie multijoueur dans un groupe, sans affichage : rejoindre ou créer le groupe, lobby et leader,
 * démarrage synchronisé, scores en direct, gagnant, départs (y compris à la fermeture de la page).
 *
 * Règles communes à tous les jeux :
 * - le premier joueur du groupe est leader ; s'il part, le suivant le devient (serveur) ;
 * - le leader démarre, avec une variante libre (thème, scène…) ; tous les joueurs passent à `en_cours` en même temps
 *   (canal privé Mercure, voir {@link TempsReel}) ; `debut` est l'heure absolue du démarrage côté serveur ;
 * - `presents` : joueurs connectés en ce moment (présence) ;
 * - **avec une épreuve** (`demarrer(variante, { epreuve })`) : le serveur vérifie chaque réponse
 *   ({@link Partie#verifier}), tient les scores et décide de la fin et du gagnant ; l'état reçu fait foi ;
 * - **sans épreuve** : chaque bonne réponse est `marquerPoint()` (+1, contrôlé par le serveur) ; le premier à atteindre
 *   `objectif` gagne, la partie se termine pour tout le groupe ;
 * - `terminer()` quand le joueur a fini sa part (le reste du groupe peut continuer).
 *
 * Joueur (#58) : le joueur est le **visiteur connecté** (`api.auth`), dont le jeton est joint à chaque appel ; le nom
 * n'est qu'un libellé, unique dans le groupe (`NOM_DEJA_PRIS` sinon). Sans visiteur connecté : `NON_IDENTIFIE`.
 * L'état d'une partie n'est lu que par ses joueurs.
 *
 * @class
 * @example
 * const partie = api.multijoueur.partie();
 * partie.onChange((etat, avant) => {
 *     if (avant.etape === 'lobby' && etat.etape === 'en_cours') afficher(etat.variante);
 *     if (etat.etape === 'terminee') afficherPodium(etat.joueurs, etat.gagnant);
 * });
 * await partie.rejoindre('Classe 4B', 'Léa');   // lobby
 * if (partie.etat().leader) await partie.demarrer('niveau-1', { epreuve: '/niveaux/0/elements' });
 * const { juste, revele } = await partie.verifier(reponse);   // vérifiée par le serveur
 * await partie.quitter();
 */
export class Partie {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options={}]
     * @param {number|function(string): number} [options.objectif] - Partie sans épreuve : score gagnant, ou fonction de
     *        la variante
     * @param {(string|function(): (string|undefined))} [options.interactif] - Identifiant de l'interactif, ou fonction
     *        qui le renvoie à l'entrée dans le groupe (mode autonome : le serveur y lit la configuration secrète et en fait
     *        la clé de la partie ; lancé par Navinum, le jeton de lancement suffit)
     */
    constructor(api, options = {}) {
        this.api = api;
        this.options = options;
        this.ecouteurs = [];
        this.courant = { ...ETAT_INITIAL };
        this.arrets = [];
    }

    /** État courant (copie). @returns {EtatPartie} */
    etat() {
        const epreuve = this.courant.epreuve ? { ...this.courant.epreuve, resolus: this.courant.epreuve.resolus.map(t => ({ ...t })) } : null;
        return { ...this.courant, joueurs: this.courant.joueurs.map(j => ({ ...j })), presents: [...this.courant.presents], epreuve };
    }

    /**
     * Suit les changements d'état.
     * @param {function(EtatPartie, EtatPartie): void} callback - Reçoit le nouvel état et le précédent
     * @returns {function(): void} Fonction de désabonnement
     */
    onChange(callback) {
        this.ecouteurs.push(callback);
        return () => { this.ecouteurs = this.ecouteurs.filter(c => c !== callback); };
    }

    /**
     * Rejoint le groupe (créé s'il n'existe pas) et entre dans le lobby. Le jeton de lancement éventuel
     * (`api.launch()`) est transmis : le serveur impose le nombre maximum de joueurs du parcours. Le joueur doit être
     * connecté (`api.auth.connecter()`, `exigerJoueur()`…) : c'est son visiteur qui entre dans le groupe.
     *
     * @param {string} groupe - Nom du groupe
     * @param {string} nom - Nom du joueur
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `VALIDATION`, `NON_IDENTIFIE`, `NOM_DEJA_PRIS`, `GROUPE_COMPLET`, `PARTIE_EN_COURS`,
     *         `RESEAU`… (module d'erreurs)
     */
    async rejoindre(groupe, nom) {
        const g = typeof groupe === 'string' ? groupe.trim() : '';
        const n = typeof nom === 'string' ? nom.trim() : '';
        if (!n) throw erreurs.creer('VALIDATION', 'Veuillez entrer votre nom.');
        if (!g) throw erreurs.creer('VALIDATION', 'Veuillez choisir ou créer un groupe.');
        if (!this.jeton()) throw erreurs.creer('NON_IDENTIFIE', 'Identifiez-vous pour jouer en groupe.');
        if (this.courant.etape !== 'hors') await this.quitter();

        await this.api.multijoueur.groupes.trouverOuCreer(g);
        const launchToken = this.api.contexte ? this.api.contexte.token : undefined;
        // Mode autonome : l'interactif est désigné pour que le serveur retrouve sa configuration (secrets compris)
        const interactif = (typeof this.options.interactif === 'function' ? this.options.interactif() : this.options.interactif) || undefined;
        let data;
        try {
            data = await this.api.sessions.join(g, { playerName: n, launchToken, interactif }, this.joueur());
        } catch (error) {
            if (!(error instanceof NotFoundError)) throw error;
            data = await this.api.sessions.create({ playerName: n, sessionId: g, rfidGroupeName: g, launchToken, interactif }, this.joueur());
        }
        if (!data || !data.session || !Array.isArray(data.session.players)) {
            throw erreurs.creer('SERVEUR', 'Réponse inattendue du serveur.');
        }

        // Partie = interactif + groupe (#146) : l'interactif retenu par le serveur est repassé aux appels suivants
        this.interactifPartie = data.session.interactif || null;
        this.changer({ ...ETAT_INITIAL, etape: 'lobby', groupe: g, moi: n, ...this.depuisSession(data.session, n) });
        this.arrets.push(this.suivre(g, n, data.mercure));
        this.arrets.push(this.api.sessions.quitterEnPartant(g, { playerName: n }, { visiteurToken: () => this.jeton(), interactif: this.interactifPartie }));
        return this.etat();
    }

    /**
     * Démarre la partie (leader seulement). Le leader passe tout de suite à `en_cours` ; si le serveur
     * refuse, il revient au lobby et l'erreur est levée.
     * @param {string} [variante] - Variante choisie (thème, scène, niveau…), reprise par tous les joueurs
     * @param {Object} [options={}]
     * @param {string} [options.epreuve] - Éléments secrets à trouver (pointeur dans la configuration, ex.
     *        `/scenes/0/zones` ou `/niveaux/2/elements`) ; le serveur fixe le total, le mode, les essais et l'échéance
     *        d'après la configuration et vérifie les réponses ({@link Partie#verifier})
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `VALIDATION`…
     */
    async demarrer(variante, options = {}) {
        if (this.courant.etape !== 'lobby') throw erreurs.creer('PARTIE_DEMARREE');
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const v = variante ?? null;
        this.lancer(v);
        try {
            const res = await this.api.sessions.start(this.courant.groupe, { variante: v, ...(options.epreuve ? { epreuve: options.epreuve } : {}) }, this.joueur());
            if (res && res.session) this.recevoir(res.session);
        } catch (error) {
            if (!erreurs.est(error, 'PARTIE_DEMARREE')) {
                this.changer({ ...this.courant, etape: 'lobby', variante: null, objectif: null, debut: null });
                throw error;
            }
        }
        return this.etat();
    }

    /**
     * Partie sans épreuve : bonne réponse, +1 point (envoyé au serveur). Atteindre l'objectif fait gagner la partie.
     * Avec une épreuve, utiliser {@link Partie#verifier} (le serveur refuse les points déclarés, `SCORE_REFUSE`).
     * @returns {Promise<EtatPartie>}
     */
    async marquerPoint() {
        if (this.courant.etape !== 'en_cours') return this.etat();
        const score = this.courant.score + 1;
        const joueurs = this.courant.joueurs.map(j => (j.moi ? { ...j, score } : j));
        const gagne = this.courant.objectif !== null && score >= this.courant.objectif;
        this.changer({
            ...this.courant, score, joueurs,
            ...(gagne ? { etape: 'terminee', gagnant: this.courant.moi, victoire: true } : {}),
        });
        this.api.sessions.updateScore(this.courant.groupe, { score }, this.joueur())
            .catch(error => this.api.config.log('Score non enregistré', error));
        return this.etat();
    }

    /**
     * Épreuve : propose une réponse, vérifiée par le serveur (le navigateur ne connaît jamais le secret). Juste : +1 au
     * score tenu par le serveur. Les réponses fausses sont comptées (`erreurs`).
     *
     * - sans `element` : la réponse vaut pour n'importe quel élément (ex. un point `{ x, y }` dans une image) ;
     * - avec `element` : elle vise cet élément (ex. la réponse à l'élément de rang 2) ; une fois les essais épuisés,
     *   l'élément est réglé pour le joueur.
     *
     * `revele` : champs publics de l'élément (`x-navinum.revele`), donnés une fois l'élément réglé pour le joueur
     * (trouvé, ou essais épuisés) ; dans une épreuve partagée, ils sont aussi révélés à tout le groupe (`epreuve.resolus`).
     *
     * @param {*} reponse - Réponse du joueur (null : pas de réponse, ex. temps écoulé)
     * @param {Object} [options={}]
     * @param {number} [options.element] - Rang de l'élément visé
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null)}>}
     * @throws {NavinumAPIError} `PARTIE_TERMINEE` (temps écoulé), `VALIDATION` (élément hors partie), `CONFLIT`…
     */
    async verifier(reponse, options = {}) {
        if (this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_TERMINEE');
        const data = { reponse: reponse ?? null, ...(Number.isInteger(options.element) ? { element: options.element } : {}) };
        const res = await this.api.sessions.verifier(this.courant.groupe, data, this.joueur());
        if (res && res.session) this.recevoir(res.session);
        return { juste: Boolean(res && res.juste), deja: Boolean(res && res.deja), index: res ? res.index ?? null : null, revele: res ? res.revele ?? null : null };
    }

    /**
     * Épreuve : demande un indice (zone élargie autour d'un élément pas encore trouvé, comparateur `zone`), compté par
     * le serveur.
     * @returns {Promise<{x: number, y: number, r: number, index: number}>}
     */
    async indice() {
        const res = await this.api.sessions.indice(this.courant.groupe, {}, this.joueur());
        if (res && res.session) this.recevoir(res.session);
        return res.indice;
    }

    /** Le joueur a fini sa part (ex. tous les éléments joués) ; le reste du groupe peut continuer. */
    terminer() {
        if (this.courant.etape === 'en_cours') this.changer({ ...this.courant, etape: 'terminee' });
        return this.etat();
    }

    /**
     * Quitte le groupe (abonnements arrêtés, départ envoyé au serveur). Jamais bloquant.
     * @returns {Promise<void>}
     */
    async quitter() {
        const { groupe, moi, etape } = this.courant;
        this.programmerEcheance(null);
        this.arrets.splice(0).forEach(arret => { try { arret(); } catch (e) { /* déjà arrêté */ } });
        this.changer({ ...ETAT_INITIAL });
        if (etape !== 'hors' && groupe && moi) {
            try {
                await this.api.sessions.leave(groupe, { playerName: moi }, this.joueur());
            } catch (error) {
                this.api.config.log('Départ non enregistré', error);
            }
        }
    }

    /**
     * Canal privé de la partie (#95) : état publié par le serveur, relu à chaque (re)connexion, présence des
     * joueurs ; jeton renouvelé s'il a expiré.
     * @private
     */
    suivre(groupe, nom, abonnement) {
        const log = (...args) => this.api.config.log(...args);
        const relire = () => {
            this.api.sessions.get(groupe, this.joueur())
                .then(res => { if (res && res.session && this.courant.groupe === groupe) this.recevoir(res.session); })
                .catch(error => log('Relecture de la session impossible', error));
        };
        if (!abonnement) {
            log('Pas d’autorisation temps réel : état relu une fois');
            relire();
            return () => {};
        }
        return this.api.tempsReel.suivre(abonnement, {
            presence: true,
            onOpen: relire,
            onEvenement: (ev) => {
                if (ev.type === 'partie.etat' && ev.donnees.session && this.courant.groupe === groupe) this.recevoir(ev.donnees.session);
            },
            onPresence: (liste) => {
                if (this.courant.etape === 'hors') return;
                const presents = [...new Set(liste.map(p => p.payload && p.payload.joueur).filter(Boolean))];
                this.changer({ ...this.courant, presents });
            },
            onError: error => log('Temps réel de la partie', error),
            renouveler: async () => (await this.api.sessions.abonnement(groupe, {}, this.joueur())).mercure,
        });
    }

    /**
     * Jeton visiteur du joueur connecté (relu à chaque appel : il est prolongé par l'activité).
     * @returns {string|undefined}
     * @private
     */
    jeton() {
        const joueur = this.api.auth ? this.api.auth.joueur() : null;
        return joueur && joueur.token ? joueur.token : undefined;
    }

    /** Options d'un appel de session : le joueur connecté et l'interactif de la partie (#146). @private */
    joueur() {
        return { visiteurToken: this.jeton(), interactif: this.interactifPartie || undefined };
    }

    /** @private */
    lancer(variante, debut) {
        const objectif = typeof this.options.objectif === 'function' ? this.options.objectif(variante) : (this.options.objectif ?? null);
        this.changer({
            ...this.courant, etape: 'en_cours', variante, objectif: Number.isFinite(objectif) ? objectif : null,
            score: 0, joueurs: this.courant.joueurs.map(j => ({ ...j, score: 0 })), gagnant: null, victoire: false,
            debut: Number.isFinite(debut) ? debut : this.api.horloge.maintenant(),
        });
    }

    /**
     * État reçu du serveur (Mercure, ou relecture à la connexion).
     * @private
     */
    recevoir(session) {
        const c = this.courant;
        if (c.etape === 'hors') return;
        if (session && session.epreuve) {
            this.recevoirEpreuve(session);
            return;
        }
        if (c.etape === 'lobby') {
            this.changer({ ...c, ...this.depuisSession(session, c.moi) });
            if (session.status === 'playing') this.lancer(session.variante ?? null, session.debut);
            return;
        }

        // En cours ou terminée : scores fusionnés ; notre score ne descend jamais sous le score local
        // (l'état relu peut précéder l'enregistrement de notre dernier point) ; après la fin, les joueurs
        // partis restent affichés.
        const recus = new Map((session.players || []).map(p => [p.name, p]));
        const joueurs = c.joueurs.map(j => {
            const p = recus.get(j.nom);
            if (!p) return j;
            return { ...j, score: j.moi ? Math.max(c.score, p.score || 0) : (p.score || 0), leader: Boolean(p.isLeader) };
        });
        if (c.etape === 'en_cours') {
            (session.players || []).filter(p => !c.joueurs.some(j => j.nom === p.name))
                .forEach(p => joueurs.push({ nom: p.name, score: p.score || 0, leader: Boolean(p.isLeader), moi: false }));
        }
        const premier = c.objectif !== null ? joueurs.find(j => j.score >= c.objectif) : null;
        if (c.etape === 'en_cours' && premier && !premier.moi) {
            // Un autre joueur a atteint l'objectif : la partie se termine pour tout le groupe
            this.changer({ ...c, joueurs, etape: 'terminee', gagnant: premier.nom, victoire: false });
        } else if (c.etape === 'terminee' && !c.gagnant && premier) {
            this.changer({ ...c, joueurs, gagnant: premier.nom, victoire: premier.moi });
        } else {
            this.changer({ ...c, joueurs });
        }
    }

    /**
     * Épreuve : le serveur décide de tout (éléments trouvés, scores, fin, gagnant) ; l'état reçu fait foi. Un joueur qui
     * a fini sa part (`terminer()`) reste `terminee` en attendant la fin du groupe.
     * @private
     */
    recevoirEpreuve(session) {
        const c = this.courant;
        const e = session.epreuve;
        const resolus = Object.entries(e.resolus || {})
            .map(([index, t]) => ({ index: Number(index), joueur: t.joueur, a: t.a, revele: t.revele || {} }))
            .sort((a, b) => a.a - b.a);
        const epreuve = {
            cle: e.cle, total: e.total, mode: e.mode, partage: e.partage !== false, essais: e.essais ?? null,
            echeance: e.echeance ?? null, resolus, fin: e.fin ?? null, resultat: e.resultat ?? null,
        };
        const base = this.depuisSession(session, c.moi);
        const termine = epreuve.fin !== null;
        const moi = base.joueurs.find(p => p.moi);
        const victoire = termine && (epreuve.mode === 'cooperatif' ? epreuve.resultat === 'gagne' : e.gagnant === c.moi);
        const enCours = session.status === 'playing' || termine;
        const etape = termine || c.etape === 'terminee' ? 'terminee' : (enCours ? 'en_cours' : c.etape);
        this.changer({
            ...c, ...base,
            etape,
            variante: session.variante ?? c.variante,
            debut: Number.isFinite(session.debut) ? session.debut : c.debut,
            objectif: null,
            score: moi ? moi.score : c.score,
            gagnant: e.gagnant ?? null,
            victoire,
            epreuve,
        });
        this.programmerEcheance(termine ? null : epreuve.echeance);
    }

    /**
     * À l'échéance, demande la fin au serveur (qui décide du résultat). Un seul minuteur à la fois.
     * @private
     */
    programmerEcheance(echeance) {
        if (this.minuteur) clearTimeout(this.minuteur);
        this.minuteur = null;
        if (!Number.isFinite(echeance)) return;
        const groupe = this.courant.groupe;
        this.minuteur = setTimeout(() => {
            this.minuteur = null;
            this.api.sessions.fin(groupe, this.joueur())
                .then(res => { if (res && res.session && this.courant.groupe === groupe) this.recevoir(res.session); })
                .catch(error => this.api.config.log('Fin de partie non obtenue', error));
        }, this.api.horloge.restant(echeance) + 300);
    }

    /** @private */
    depuisSession(session, moi) {
        const joueurs = (session.players || []).map(p => ({ nom: p.name, score: p.score || 0, leader: Boolean(p.isLeader), moi: p.name === moi, erreurs: p.erreurs || 0, indices: p.indices || 0 }));
        return {
            joueurs,
            leader: joueurs.some(j => j.moi && j.leader),
            joueursMax: Number.isInteger(session.maxPlayers) ? session.maxPlayers : this.courant.joueursMax,
        };
    }

    /** @private */
    changer(suivant) {
        const avant = this.etat();
        this.courant = suivant;
        const apres = this.etat();
        for (const ecouteur of this.ecouteurs) {
            try { ecouteur(apres, avant); } catch (e) { /* un écouteur ne bloque pas la partie */ }
        }
    }
}

/**
 * Module multijoueur : crée des parties et donne accès aux groupes.
 * @class
 */
export class Multijoueur {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Groupes : lister, suivre en direct, retrouver ou créer par nom (voir {@link Groupes}). */
        this.groupes = new Groupes(api.rfidGroupes);
    }

    /**
     * Nouvelle partie (une par joueur et par page).
     * @param {Object} [options] - Voir {@link Partie}
     * @returns {Partie}
     */
    partie(options = {}) {
        const partie = new Partie(this.api, options);
        // Bandeau Navinum (#150) : score et notifications des autres joueurs, sans code dans l'interactif
        if (this.api.bandeau) this.api.bandeau.suivrePartie(partie);
        return partie;
    }
}

export default Multijoueur;
