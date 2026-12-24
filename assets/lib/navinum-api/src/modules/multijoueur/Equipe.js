/**
 * Briques d'équipe (#369) : ce que chaque jeu à plusieurs recodait (écran selon l'étape, arbitre, vote d'équipe,
 * envoi des positions). Aucune règle de jeu : les réglages sont des options, les données sont celles du jeu.
 *
 * - fonctions pures, utilisables hors ligne et dans `partie.etatPartage.modifier()` : `NavinumAPI.equipe` (et
 *   `api.multijoueur.equipe`) ;
 * - branchées sur une partie : {@link Partie#arbitre}, {@link Partie#positions} ({@link Positions}).
 * @module multijoueur/Equipe
 */

/** Écran à montrer pour chaque étape de la partie ({@link ecranDe}). */
export const ECRANS = Object.freeze({ hors: 'accueil', lobby: 'salon', en_cours: 'jeu', terminee: 'fin' });

/** Durée d'un vote d'équipe sans réponse de tous avant qu'il soit annulé (ms, {@link issueVote}). */
export const DUREE_VOTE_DEFAUT = 20000;

/** Battement des positions à l'arrêt (ms, {@link Positions}). */
export const BATTEMENT_DEFAUT = 5000;

/** Type de signal des positions par défaut ({@link Positions}). */
export const TYPE_POSITION_DEFAUT = 'position';

/**
 * Écran à montrer selon l'étape de la partie : `accueil` (hors d'un groupe), `salon` (lobby), `jeu`, `fin`.
 * @param {{etape: string}|null} etat - `partie.etat()` (null ou étape inconnue : l'accueil)
 * @param {Object<string, string>} [ecrans] - Autres noms d'écran, par étape (ex. `{ lobby: 'attente' }`)
 * @returns {string}
 * @example
 * partie.onChange(etat => montrer(NavinumAPI.equipe.ecranDe(etat)));
 */
export function ecranDe(etat, ecrans = {}) {
    const noms = { ...ECRANS, ...ecrans };
    return Object.prototype.hasOwnProperty.call(noms, etat?.etape) ? noms[etat.etape] : noms.hors;
}

/**
 * Joueurs humains présents, dans l'ordre de la partie : ceux de `presents` (`partie.etat().presents`, qui n'a jamais
 * un joueur parti). `presents` vide (présence pas encore connue) : les joueurs pas partis. Le joueur de la page
 * (`moi`) compte toujours comme présent. Les bots ne comptent jamais.
 * @param {Array<{nom: string, bot?: boolean, parti?: boolean}>} joueurs - Dans l'ordre de la partie (`etat().joueurs`)
 * @param {string[]} [presents=[]]
 * @param {string|null} [moi=null]
 * @returns {string[]}
 */
export function presentsDe(joueurs, presents = [], moi = null) {
    return (joueurs || []).filter(j => !j.bot && (j.nom === moi || (presents.length ? presents.includes(j.nom) : !j.parti)))
        .map(j => j.nom);
}

/**
 * Partie jouée seul (#503), avec ou sans bot : à la fin, le jeu propose alors de rejouer avec d'autres
 * ({@link Multijoueur#rejouerAvecDautres}). Un joueur dont la page s'est fermée compte encore ; un joueur qui a quitté la
 * partie n'y est plus : à lire une seule fois, quand la partie finit. Faux hors d'une partie.
 * @param {{joueurs: Array<{bot?: boolean}>}|null} etat - `partie.etat()`
 * @returns {boolean}
 * @example
 * if (NavinumAPI.equipe.joueeSeul(partie.etat())) montrerPanneau();
 */
export function joueeSeul(etat) {
    return ((etat && etat.joueurs) || []).filter(j => !j.bot).length === 1;
}

/**
 * Arbitre : le joueur qui décide des tâches communes (départ, fin du temps, clôture d'un vote…), pour qu'un seul
 * appareil les fasse. C'est le premier joueur humain présent dans l'ordre de la partie ({@link presentsDe}) : le même
 * sur tous les appareils, recalculé quand la présence change (un hôte qui ferme sa page passe la main). Null sans
 * joueur.
 * @param {Array<{nom: string, bot?: boolean, parti?: boolean}>} joueurs
 * @param {string[]} [presents=[]]
 * @param {string|null} [moi=null]
 * @returns {string|null}
 */
export function arbitre(joueurs, presents = [], moi = null) {
    return presentsDe(joueurs, presents, moi)[0] ?? null;
}

/**
 * @typedef {Object} VoteEquipe
 * @property {string} par - Joueur qui l'a ouvert (il vote oui)
 * @property {number} a - Ouverture (ms, horloge commune : `api.horloge.maintenant()`) ; sert aussi à le reconnaître
 * @property {string[]} oui - Joueurs qui ont dit oui
 * @property {('accepte'|'refuse'|'annule')} [issue] - Absente tant que le vote est ouvert
 * @property {string} [non] - Joueur qui l'a refusé
 * @property {number} [fin] - Clôture (ms)
 */

/** Vote encore ouvert (sans issue), ou null. @param {VoteEquipe|null} vote @returns {VoteEquipe|null} */
export function voteOuvert(vote) {
    return vote && !vote.issue ? vote : null;
}

/**
 * Ouvre un vote d'équipe (« Recommencer ? »…) : son auteur vote oui. Null si un vote est déjà ouvert (rien à écrire).
 * Fonctions de vote : pures, sur le vote rangé où le jeu veut dans son état partagé, à appeler dans
 * `partie.etatPartage.modifier()` (elles s'appliquent à l'état relu : deux votes simultanés ne s'écrasent pas).
 * @param {VoteEquipe|null} vote - Vote actuel de l'état partagé
 * @param {{joueur: string, maintenant: number}} options
 * @returns {VoteEquipe|null}
 * @example
 * await partie.etatPartage.modifier((etat) => {
 *     const vote = NavinumAPI.equipe.ouvrirVote(etat.vote, { joueur: moi, maintenant: api.horloge.maintenant() });
 *     if (!vote) throw new Abandon();   // un vote est déjà ouvert : le jeu n'écrit rien
 *     return { ...etat, vote };
 * });
 */
export function ouvrirVote(vote, { joueur, maintenant }) {
    if (voteOuvert(vote)) return null;
    return { par: joueur, a: maintenant, oui: [joueur] };
}

/**
 * Vote d'un joueur sur le vote ouvert à `a` (celui qu'il a vu) : un non le refuse tout de suite. Null si ce vote n'est
 * plus ouvert (clos, ou remplacé par un autre).
 * @param {VoteEquipe|null} vote
 * @param {{joueur: string, oui: boolean, a: number, maintenant: number}} options
 * @returns {VoteEquipe|null}
 */
export function voter(vote, { joueur, oui, a, maintenant }) {
    const ouvert = voteOuvert(vote);
    if (!ouvert || ouvert.a !== a) return null;
    if (!oui) return { ...ouvert, issue: 'refuse', non: joueur, fin: maintenant };
    return { ...ouvert, oui: [...new Set([...ouvert.oui, joueur])] };
}

/**
 * Issue d'un vote : `accepte` quand tous les présents ont dit oui (unanimité ; les `bots` disent toujours oui),
 * `annule` après `duree` ms, sinon `en_cours`. Un vote clos garde son issue ; `aucun` sans vote.
 * @param {VoteEquipe|null} vote
 * @param {Object} options
 * @param {string[]} options.presents - Joueurs dont on attend la réponse (ex. {@link presentsDe})
 * @param {string[]} [options.bots=[]] - Noms à ne pas attendre
 * @param {number} options.maintenant
 * @param {number} [options.duree=DUREE_VOTE_DEFAUT]
 * @returns {('aucun'|'en_cours'|'accepte'|'refuse'|'annule')}
 */
export function issueVote(vote, { presents, bots = [], maintenant, duree = DUREE_VOTE_DEFAUT }) {
    if (!vote) return 'aucun';
    if (vote.issue) return vote.issue;
    if ((presents || []).filter(j => !bots.includes(j)).every(j => vote.oui.includes(j))) return 'accepte';
    if (maintenant - vote.a >= duree) return 'annule';
    return 'en_cours';
}

/**
 * Clôt le vote ouvert quand son issue est connue (`accepte` ou `annule`, {@link issueVote}) : à faire par l'arbitre.
 * Null s'il n'y a pas de vote ouvert, ou s'il est encore en cours.
 * @param {VoteEquipe|null} vote
 * @param {Object} options - Celles de {@link issueVote}
 * @returns {{vote: VoteEquipe, issue: ('accepte'|'annule')}|null}
 */
export function cloreVote(vote, options) {
    const ouvert = voteOuvert(vote);
    if (!ouvert) return null;
    const issue = issueVote(ouvert, options);
    if (issue === 'en_cours') return null;
    return { vote: { ...ouvert, issue, fin: options.maintenant }, issue };
}

/**
 * Positions envoyées aux autres joueurs (signal éphémère, #255) : créé par {@link Partie#positions}.
 *
 * Le jeu appelle `envoyer(donnees)` aussi souvent qu'il veut (à chaque image) : rien ne part si les données n'ont pas
 * changé depuis le dernier envoi (le jeu choisit leur précision : arrondir, discrétiser la direction…). Ce qui change
 * part au rythme des signaux (un par intervalle donné par le serveur, seul le dernier compte). À l'arrêt, un battement
 * renvoie la dernière position toutes les `battement` ms, et tout est renvoyé dès qu'un joueur arrive (`presents`
 * gagne un nom) : un joueur qui se reconnecte retrouve tout le monde. Un bot animé par la page a ses propres envois
 * (`{ bot }`). Aucun format imposé : les données sont celles du jeu (512 octets au plus en JSON).
 * @class
 * @example
 * const positions = partie.positions({ type: 'pos', battement: 3000 });
 * positions.onPosition(({ joueur, donnees }) => autres.get(joueur)?.allerVers(donnees.x, donnees.y));
 * // à chaque image
 * positions.envoyer({ x: Math.round(perso.x), y: Math.round(perso.y) });
 */
export class Positions {
    /**
     * @param {Partie} partie
     * @param {Object} [options]
     * @param {string} [options.type='position'] - Type du signal (`^[a-z][a-z0-9._-]{0,31}$`)
     * @param {number} [options.battement=5000] - Renvoi à l'arrêt (ms) ; 0 : jamais
     */
    constructor(partie, { type = TYPE_POSITION_DEFAUT, battement = BATTEMENT_DEFAUT } = {}) {
        this.partie = partie;
        this.type = type;
        this.battement = Number.isFinite(battement) && battement > 0 ? battement : 0;
        /** Dernier envoi par émetteur ('' : le joueur ; sinon l'identifiant d'un bot) : `{ donnees, json, minuteur }`. @private */
        this.derniers = new Map();
        this.arrets = [partie.onChange((apres, avant) => {
            if (apres.etape === 'hors') {
                this.oublier();
                return;
            }
            const vus = new Set(avant.presents);
            if (apres.presents.some(n => !vus.has(n) && n !== apres.moi)) this.renvoyer();
        })];
    }

    /**
     * Envoie la position du joueur (ou d'un bot animé par cette page) si elle a changé depuis le dernier envoi.
     * @param {*} donnees - Données du jeu (JSON)
     * @param {Object} [options]
     * @param {string} [options.bot] - Au nom de ce bot ({@link Partie#bots})
     * @param {boolean} [options.forcer=false] - Envoyer même sans changement
     * @returns {boolean} true si un envoi est parti ou attend son tour
     * @throws {NavinumAPIError} Comme {@link Partie#signaler} : `VALIDATION`, `NON_AUTORISE`
     */
    envoyer(donnees, { bot, forcer = false } = {}) {
        const emetteur = bot === undefined || bot === null ? '' : bot;
        const json = JSON.stringify(donnees ?? null);
        const dernier = this.derniers.get(emetteur);
        if (!forcer && dernier && dernier.json === json) return false;
        return this.emettre(emetteur, donnees ?? null, json);
    }

    /** Renvoie tout de suite la dernière position de chaque émetteur (un joueur vient d'arriver). */
    renvoyer() {
        for (const [emetteur, { donnees, json }] of [...this.derniers]) {
            try {
                this.emettre(emetteur, donnees, json);
            } catch (e) {
                this.oublier(emetteur); // bot qui n'est plus animé ici
            }
        }
    }

    /**
     * Reçoit les positions des autres joueurs et des bots animés par d'autres appareils (jamais les siennes). Les
     * données viennent d'un autre navigateur : à vérifier avant usage.
     * @param {function(SignalPartie): void} callback - `{ joueur, donnees, bot, a }`
     * @returns {function(): void} Fonction de désabonnement
     */
    onPosition(callback) {
        const arret = this.partie.onSignal((s) => {
            if (s.type !== this.type || s.moi || s.pilote || s.donnees === null) return;
            callback(s);
        });
        this.arrets.push(arret);
        return arret;
    }

    /**
     * Oublie la dernière position d'un émetteur (un bot qui s'arrête), ou de tous : plus de battement ni de renvoi.
     * @param {string} [emetteur] - Identifiant du bot, '' pour le joueur ; absent : tous
     */
    oublier(emetteur) {
        const cles = emetteur === undefined ? [...this.derniers.keys()] : [emetteur];
        for (const cle of cles) {
            clearTimeout(this.derniers.get(cle)?.minuteur);
            this.derniers.delete(cle);
        }
    }

    /** Arrête tout : battements, renvois et écoutes. */
    arreter() {
        this.oublier();
        this.arrets.forEach(arret => arret());
        this.arrets = [];
    }

    /** @private */
    emettre(emetteur, donnees, json) {
        const parti = this.partie.signaler(this.type, donnees, emetteur === '' ? {} : { bot: emetteur }); // peut lever
        clearTimeout(this.derniers.get(emetteur)?.minuteur);
        if (!parti) {
            // Hors d'un groupe : rien n'est parti, la même position repartira une fois dans la partie
            this.derniers.delete(emetteur);
            return false;
        }
        const minuteur = this.battement ? setTimeout(() => {
            try {
                this.emettre(emetteur, donnees, json);
            } catch (e) {
                this.oublier(emetteur);
            }
        }, this.battement) : null;
        this.derniers.set(emetteur, { donnees, json, minuteur });
        return parti;
    }
}

/** Fonctions pures des briques d'équipe : `NavinumAPI.equipe`, `api.multijoueur.equipe`. */
export const equipe = Object.freeze({
    ECRANS, DUREE_VOTE_DEFAUT, BATTEMENT_DEFAUT, ecranDe, presentsDe, joueeSeul, arbitre, voteOuvert, ouvrirVote, voter, issueVote, cloreVote,
});
