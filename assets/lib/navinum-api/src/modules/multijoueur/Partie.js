import { ValidationError } from '../../core/Errors.js';
import { NotFoundError } from '../../core/Errors.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { Groupes } from './Groupes.js';

/**
 * Joueur d'une partie.
 * @typedef {Object} JoueurPartie
 * @property {string} nom - Nom du joueur (libellé, unique dans le groupe ; le joueur est reconnu par son jeton visiteur)
 * @property {number} score - Score
 * @property {boolean} leader - Leader du groupe (choisit le thème, démarre)
 * @property {boolean} moi - C'est le joueur de cette page
 * @property {number} erreurs - Réponses fausses (jeu à trouvailles)
 * @property {number} indices - Indices demandés (jeu à trouvailles)
 */

/**
 * Élément trouvé dans un jeu à trouvailles.
 * @typedef {Object} Trouvaille
 * @property {number} index - Rang de l'élément dans le secret
 * @property {string} joueur - Qui l'a trouvé
 * @property {number} a - Quand (heure du serveur, ms)
 * @property {Object} revele - Champs publics de l'élément (ex. `{ x, y, r, libelle, anecdote }`)
 */

/**
 * Jeu « à trouvailles » (7 différences…) : le serveur garde le secret et décide.
 * @typedef {Object} JeuPartie
 * @property {string} cle - Secret cherché (pointeur dans la configuration, ex. `/scenes/0/differences`)
 * @property {number} total - Nombre d'éléments à trouver
 * @property {('course'|'cooperatif')} mode
 * @property {number|null} echeance - Fin du chrono, heure absolue du serveur (ms) : `api.horloge.restant(jeu.echeance)`
 * @property {Trouvaille[]} trouvailles - Éléments trouvés, dans l'ordre
 * @property {number|null} fin - Fin de la recherche (ms), null pendant la partie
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
 * @property {string|null} theme - Thème choisi au démarrage
 * @property {number|null} objectif - Score qui fait gagner (ex. nombre de questions)
 * @property {number} score - Score du joueur de cette page
 * @property {string|null} gagnant - Nom du gagnant, ou null
 * @property {boolean} victoire - Le joueur de cette page a gagné
 * @property {number|null} debut - Démarrage, heure absolue du serveur (ms) : `api.horloge.ecoule(etat.debut)`
 * @property {string[]} presents - Joueurs connectés en ce moment (présence temps réel), sans doublon
 * @property {JeuPartie|null} jeu - Jeu à trouvailles (null pour un jeu « premier à l'objectif » comme le quiz)
 */

const ETAT_INITIAL = Object.freeze({
    etape: 'hors', groupe: null, moi: null, joueurs: [], leader: false, joueursMax: null,
    theme: null, objectif: null, score: 0, gagnant: null, victoire: false, debut: null, presents: [], jeu: null,
});

/**
 * Partie multijoueur dans un groupe, sans affichage : rejoindre ou créer le groupe, lobby et leader,
 * démarrage synchronisé, scores en direct, gagnant, départs (y compris à la fermeture de la page).
 *
 * Règles (celles du quiz, réutilisables par tout jeu « le premier qui atteint l'objectif gagne ») :
 * - le premier joueur du groupe est leader ; s'il part, le suivant le devient (serveur) ;
 * - le leader démarre avec un thème ; tous les joueurs passent à `en_cours` en même temps (canal privé Mercure,
 *   voir {@link TempsReel}) ; `debut` est l'heure absolue du démarrage côté serveur ;
 * - `presents` : joueurs connectés en ce moment (présence) ;
 * - chaque bonne réponse : `marquerPoint()` (+1, contrôlé par le serveur) ;
 * - le premier à atteindre `objectif` gagne : la partie se termine pour tout le groupe ;
 * - `terminer()` quand le joueur a fini sans atteindre l'objectif (toutes les questions posées).
 *
 * Joueur (#58) : le joueur est le **visiteur connecté** (`api.auth`), dont le jeton est joint à chaque appel ; le nom
 * n'est qu'un libellé, unique dans le groupe (`NOM_DEJA_PRIS` sinon). Sans visiteur connecté : `NON_IDENTIFIE`.
 * L'état d'une partie n'est lu que par ses joueurs.
 *
 * @class
 * @example
 * const partie = api.multijoueur.partie({ objectif: theme => questionsDuTheme(theme).length });
 * partie.onChange((etat, avant) => {
 *     if (avant.etape === 'lobby' && etat.etape === 'en_cours') afficherQuestions(etat.theme);
 *     if (etat.etape === 'terminee') afficherPodium(etat.joueurs, etat.gagnant);
 * });
 * await partie.rejoindre('Classe 4B', 'Léa');   // lobby
 * if (partie.etat().leader) await partie.demarrer('histoire');
 * await partie.marquerPoint();                  // bonne réponse
 * await partie.quitter();
 */
export class Partie {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options={}]
     * @param {number|function(string): number} [options.objectif] - Score gagnant, ou fonction du thème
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
        const jeu = this.courant.jeu ? { ...this.courant.jeu, trouvailles: this.courant.jeu.trouvailles.map(t => ({ ...t })) } : null;
        return { ...this.courant, joueurs: this.courant.joueurs.map(j => ({ ...j })), presents: [...this.courant.presents], jeu };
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
     *
     * @param {string} theme - Thème choisi (7 différences : la scène)
     * @param {Object} [options={}]
     * @param {string} [options.cle] - Jeu à trouvailles : secret à chercher (ex. `/scenes/0/differences`) ; le serveur
     *        fixe le total, le mode et l'échéance d'après la configuration
     * @param {string} [options.questions] - Jeu à questions (#149) : liste des questions (ex. `/themes/0/questions`) dont
     *        chaque élément porte un champ secret ; le serveur vérifie les réponses ({@link Partie#repondre}) et tient le
     *        score (premières `nbQuestions` questions de la liste)
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `VALIDATION`…
     */
    async demarrer(theme, options = {}) {
        if (this.courant.etape !== 'lobby') throw erreurs.creer('PARTIE_DEMARREE');
        if (!theme) throw new ValidationError('Veuillez sélectionner un thème.', { theme: 'requis' });
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        this.lancer(theme);
        try {
            const res = await this.api.sessions.start(this.courant.groupe, { theme, ...(options.cle ? { cle: options.cle } : {}), ...(options.questions ? { questions: options.questions } : {}) }, this.joueur());
            if (res && res.session) this.recevoir(res.session);
        } catch (error) {
            if (!erreurs.est(error, 'PARTIE_DEMARREE')) {
                this.changer({ ...this.courant, etape: 'lobby', theme: null, objectif: null, debut: null });
                throw error;
            }
        }
        return this.etat();
    }

    /**
     * Bonne réponse : +1 point (envoyé au serveur). Atteindre l'objectif fait gagner la partie. Pour un jeu à
     * questions, utiliser {@link Partie#repondre} (le serveur refuse les points déclarés, `SCORE_REFUSE`).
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
     * Jeu à questions (#149) : répond à une question, vérifiée par le serveur (le navigateur ne connaît pas la bonne
     * réponse). Juste : +1 au score tenu par le serveur ; atteindre l'objectif fait gagner la partie. Chaque question ne
     * compte qu'une fois. `attendu` (la bonne réponse) n'est renvoyé qu'une fois la question répondue.
     *
     * @param {number} question - Rang de la question dans la liste (`demarrer(theme, { questions })`)
     * @param {*} reponse - Réponse du joueur (ex. rang de la réponse choisie), null si le temps est écoulé
     * @returns {Promise<{juste: boolean, deja: boolean, attendu: *}>}
     * @throws {NavinumAPIError} `PARTIE_TERMINEE`, `VALIDATION` (question hors partie), `RESEAU`…
     */
    async repondre(question, reponse) {
        if (this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_TERMINEE');
        const res = await this.api.sessions.verifier(this.courant.groupe, { question, reponse: reponse ?? null }, this.joueur());
        if (res && res.session) {
            const moi = (res.session.players || []).find(p => p.name === this.courant.moi);
            const score = moi ? (moi.score || 0) : this.courant.score;
            this.changer({ ...this.courant, score, joueurs: this.courant.joueurs.map(j => (j.moi ? { ...j, score } : j)) });
            this.recevoir(res.session);
            const c = this.courant;
            if (c.etape === 'en_cours' && c.objectif !== null && c.score >= c.objectif) {
                this.changer({ ...c, etape: 'terminee', gagnant: c.moi, victoire: true });
            }
        }
        return { juste: Boolean(res && res.juste), deja: Boolean(res && res.deja), attendu: res ? res.attendu ?? null : null };
    }

    /**
     * Jeu à trouvailles : propose une réponse (ex. `{ x, y }` dans l'image de référence). Le serveur la compare au
     * secret ; un élément trouvé est révélé à tout le groupe. Les erreurs sont comptées par le serveur.
     *
     * @param {*} reponse
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null)}>}
     * @throws {NavinumAPIError} `PARTIE_TERMINEE` (temps écoulé), `CONFLIT`…
     */
    async verifier(reponse) {
        const res = await this.api.sessions.verifier(this.courant.groupe, { reponse }, this.joueur());
        if (res && res.session) this.recevoir(res.session);
        return { juste: Boolean(res && res.juste), deja: Boolean(res && res.deja), index: res ? res.index ?? null : null, revele: res ? res.revele ?? null : null };
    }

    /**
     * Jeu à trouvailles : demande un indice (zone élargie autour d'un élément non trouvé), compté par le serveur.
     * @returns {Promise<{x: number, y: number, r: number, index: number}>}
     */
    async indice() {
        const res = await this.api.sessions.indice(this.courant.groupe, {}, this.joueur());
        if (res && res.session) this.recevoir(res.session);
        return res.indice;
    }

    /** Le joueur a fini (toutes les questions posées) sans atteindre l'objectif. */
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
    lancer(theme, debut) {
        const objectif = typeof this.options.objectif === 'function' ? this.options.objectif(theme) : (this.options.objectif ?? null);
        this.changer({
            ...this.courant, etape: 'en_cours', theme, objectif: Number.isFinite(objectif) ? objectif : null,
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
        if (session && session.jeu) {
            this.recevoirJeu(session);
            return;
        }
        if (c.etape === 'lobby') {
            this.changer({ ...c, ...this.depuisSession(session, c.moi) });
            if (session.status === 'playing' && session.theme) this.lancer(session.theme, session.debut);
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
     * Jeu à trouvailles : le serveur décide de tout (trouvailles, scores, fin, gagnant) ; l'état reçu fait foi.
     * @private
     */
    recevoirJeu(session) {
        const c = this.courant;
        const j = session.jeu;
        const trouvailles = Object.entries(j.trouvailles || {})
            .map(([index, t]) => ({ index: Number(index), joueur: t.joueur, a: t.a, revele: t.revele || {} }))
            .sort((a, b) => a.a - b.a);
        const jeu = { cle: j.cle, total: j.total, mode: j.mode, echeance: j.echeance ?? null, trouvailles, fin: j.fin ?? null, resultat: j.resultat ?? null };
        const base = this.depuisSession(session, c.moi);
        const termine = jeu.fin !== null;
        const moi = base.joueurs.find(p => p.moi);
        const victoire = termine && (jeu.mode === 'cooperatif' ? jeu.resultat === 'gagne' : j.gagnant === c.moi);
        const enCours = session.status === 'playing' || termine;
        this.changer({
            ...c, ...base,
            etape: termine ? 'terminee' : (enCours ? 'en_cours' : c.etape),
            theme: session.theme ?? c.theme,
            debut: Number.isFinite(session.debut) ? session.debut : c.debut,
            objectif: null,
            score: moi ? moi.score : c.score,
            gagnant: j.gagnant ?? null,
            victoire,
            jeu,
        });
        this.programmerEcheance(termine ? null : jeu.echeance);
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
        return new Partie(this.api, options);
    }
}

export default Multijoueur;
