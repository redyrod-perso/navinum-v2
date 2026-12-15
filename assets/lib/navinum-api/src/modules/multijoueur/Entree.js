/**
 * Entrée en partie à plusieurs (#426) : écrans communs à tous les jeux multijoueurs, pour créer une partie, la
 * rejoindre avec son code à 4 caractères ou par le lien partagé, attendre les autres et lancer.
 *
 * - logique sans affichage : {@link Entree} (et les fonctions de ce module, utilisables seules) ;
 * - rendu DOM : {@link VueEntree}, thème `nv-entree` (`/theme/navinum.css`).
 *
 * Écrans (`Entree#modele().ecran`) :
 * - `choix` : « Créer une partie », « Rejoindre une partie » et, si le jeu le déclare (`x-navinum.joueurs.seul`),
 *   « Jouer seul » ;
 * - `rejoindre` : saisie du code (4 cases) ;
 * - `salle` du créateur (`createur: true`) : code, « Partager » (Web Share API, masqué si l'appareil ne l'a pas),
 *   « Copier le lien », joueurs arrivés, places, « Lancer la partie » actif à partir du minimum de joueurs ;
 * - `salle` d'un invité : joueurs, code (sans partage : seul le créateur partage), « Quitter la partie » ;
 * - `null` : la partie est commencée ou finie, le jeu affiche ses propres écrans.
 * Ouvrir le lien partagé (`?nvgroupe=<code>`) fait entrer directement dans la partie ({@link Entree#demarrer}).
 *
 * Dans la salle d'attente, le départ est attendu avec relecture ({@link Partie#attendre}, nom `depart`, #428) : un
 * téléphone dont le flux temps réel est muet ne reste pas dans la salle quand la partie a été lancée.
 * @module multijoueur/Entree
 */
import { erreurs } from '../erreurs/Erreurs.js';
import { VueEntree } from './VueEntree.js';

/** Caractères d'un code de partie : ni 0, O, 1 ni I (#426, comme le serveur). */
export const ALPHABET_CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Longueur d'un code de partie (#426). */
export const LONGUEUR_CODE = 4;

/**
 * Code saisi, remis en forme : majuscules, sans caractère hors de l'alphabet (espaces, tirets, 0, O, 1, I),
 * {@link LONGUEUR_CODE} caractères au plus.
 * @param {*} saisi
 * @returns {string}
 * @example
 * nettoyerCode(' k7-qm ');   // 'K7QM'
 */
export function nettoyerCode(saisi) {
    if (typeof saisi !== 'string') return '';
    return [...saisi.toUpperCase()].filter(c => ALPHABET_CODE.includes(c)).join('').slice(0, LONGUEUR_CODE);
}

/**
 * L'appareil propose-t-il ses applications de partage (Web Share API) ? Sinon, « Partager » est masqué et
 * « Copier le lien » reste seul.
 * @param {Navigator} [nav] - Par défaut, celui de la page
 * @returns {boolean}
 */
export function partageDisponible(nav = typeof navigator !== 'undefined' ? navigator : undefined) {
    return Boolean(nav && typeof nav.share === 'function');
}

/**
 * Copie le lien dans le presse-papiers.
 * @param {string} lien
 * @param {Navigator} [nav]
 * @returns {Promise<boolean>} false si l'appareil refuse ou ne sait pas copier
 */
export async function copierLien(lien, nav = typeof navigator !== 'undefined' ? navigator : undefined) {
    if (!lien || !nav || !nav.clipboard || typeof nav.clipboard.writeText !== 'function') return false;
    try {
        await nav.clipboard.writeText(lien);
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * Partage le lien par les applications du téléphone (Web Share API), sinon le copie.
 * @param {{lien: string, titre?: string, texte?: string}} contenu
 * @param {Navigator} [nav]
 * @returns {Promise<'partage'|'annule'|'copie'|'echec'>} `annule` : le joueur a fermé la liste des applications
 */
export async function partagerLien({ lien, titre, texte }, nav = typeof navigator !== 'undefined' ? navigator : undefined) {
    if (partageDisponible(nav)) {
        try {
            await nav.share({ title: titre, text: texte, url: lien });
            return 'partage';
        } catch (e) {
            if (e && e.name === 'AbortError') return 'annule';
        }
    }
    return (await copierLien(lien, nav)) ? 'copie' : 'echec';
}

/**
 * La partie peut-elle être lancée ? À partir de `joueursMin` joueurs (humains), ou seul si le jeu le permet ; comme
 * le serveur, qui refuse sinon (`JOUEURS_INSUFFISANTS`).
 * @param {{joueurs: Array<{bot?: boolean}>, joueursMin?: number, seul?: boolean}} etat - `partie.etat()`
 * @returns {boolean}
 */
export function lancable(etat) {
    const n = (etat.joueurs || []).filter(j => !j.bot).length;
    const min = Number.isInteger(etat.joueursMin) ? etat.joueursMin : 1;
    return n >= min || (n === 1 && etat.seul === true);
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/**
 * Logique des écrans d'entrée en partie (sans affichage) : état local (écran choisi, code saisi, message), actions
 * et modèle de vue ({@link Entree#modele}) que {@link VueEntree} affiche.
 *
 * @example
 * const partie = api.multijoueur.partie();
 * const entree = api.multijoueur.entree(partie, { lancer: (p) => p.demarrer('niveau-1') });
 * entree.afficher(document.querySelector('#entree'));   // écrans communs, masqués pendant la partie
 * await entree.demarrer();                               // lien partagé : entre directement dans la partie
 */
export class Entree {
    /**
     * @param {NavinumAPI} api
     * @param {Partie} partie - `api.multijoueur.partie()`
     * @param {Object} [options={}]
     * @param {string|function(): string} [options.nom] - Nom du joueur (par défaut, le pseudo du joueur connecté)
     * @param {string} [options.jeu] - Nom du jeu affiché (par défaut, le `libelle` du manifeste)
     * @param {boolean} [options.seul] - Proposer « Jouer seul » (par défaut, `x-navinum.joueurs.seul` du manifeste)
     * @param {Object} [options.creer] - Options de {@link Partie#creer} (ex. `{ options: { niveau: 2 } }`)
     * @param {function(Partie): Promise<*>} [options.lancer] - Appelé par « Lancer la partie » (défaut :
     *        `partie.demarrer()`) : le jeu y choisit sa variante ou son épreuve
     * @param {function(): void} [options.seulChoisi] - Appelé par « Jouer seul » : le jeu crée sa partie et la lance, ou
     *        joue sans partie
     * @param {string} [options.adresse] - Adresse de la page (lien partagé ; par défaut, celle de la page)
     */
    constructor(api, partie, options = {}) {
        this.api = api;
        this.partie = partie;
        this.options = options;
        /** Écran choisi hors d'une partie : `choix` ou `rejoindre`. @private */
        this.ecranLocal = 'choix';
        this.code = '';
        /** Message d'erreur affiché (texte du catalogue d'erreurs). @private */
        this.erreur = null;
        /** Message de partage (« Lien copié… »). @private */
        this.message = '';
        this.copie = false;
        this.occupe = false;
        this.ecouteurs = [];
        /** Attente garantie du départ en cours (salle d'attente, #428) : son `AbortController`. @private */
        this.attenteDepart = null;
        this.arret = partie.onChange((etat, avant) => {
            if (etat.etape !== avant.etape) this.erreur = null;
            if (etat.etape === 'hors' && avant.etape !== 'hors') Object.assign(this, { ecranLocal: 'choix', code: '', copie: false, message: '' });
            this.attendreDepart(etat);
            this.notifier();
        });
        this.attendreDepart(partie.etat());
    }

    /**
     * Salle d'attente : attente garantie du départ (#428). Le flux temps réel peut manquer la publication du départ
     * (téléphone en veille, flux muet) : {@link Partie#attendre} relit l'état à intervalle croissant jusqu'à ce que la
     * partie quitte la salle (commencée, ou joueur sorti). Une seule attente à la fois ; abandonnée par
     * {@link Entree#detruire}, ou par la librairie quand le joueur quitte la partie.
     * @private
     */
    attendreDepart(etat) {
        if (etat.etape !== 'lobby' || this.attenteDepart || typeof this.partie.attendre !== 'function') return;
        const controle = new AbortController();
        this.attenteDepart = controle;
        this.partie.attendre(e => e.etape !== 'lobby', { nom: 'depart', signal: controle.signal })
            .catch(() => null)
            .then(() => { if (this.attenteDepart === controle) this.attenteDepart = null; });
    }

    /** Nom du jeu affiché. @returns {string} */
    jeu() {
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        return this.options.jeu || (manifeste && manifeste.libelle) || '';
    }

    /** « Jouer seul » proposé ? @returns {boolean} */
    seulPropose() {
        if (typeof this.options.seul === 'boolean') return this.options.seul;
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        const joueurs = manifeste && manifeste.configSchema && manifeste.configSchema['x-navinum'] && manifeste.configSchema['x-navinum'].joueurs;
        return Boolean(joueurs && joueurs.seul === true && typeof this.options.seulChoisi === 'function');
    }

    /** Nom du joueur. @private */
    nom() {
        const n = typeof this.options.nom === 'function' ? this.options.nom() : this.options.nom;
        if (n) return n;
        const joueur = this.api.auth && this.api.auth.joueur ? this.api.auth.joueur() : null;
        return (joueur && joueur.pseudo) || '';
    }

    /**
     * Suit les changements du modèle de vue.
     * @param {function(Object): void} callback - Reçoit {@link Entree#modele}
     * @returns {function(): void} Désabonnement
     */
    onChange(callback) {
        this.ecouteurs.push(callback);
        return () => { this.ecouteurs = this.ecouteurs.filter(c => c !== callback); };
    }

    /** @private */
    notifier() {
        const modele = this.modele();
        this.ecouteurs.forEach(c => c(modele));
    }

    /**
     * Modèle de l'écran à afficher, tiré de l'état de la partie et de ce que le joueur a choisi ou saisi.
     * @returns {Object} `{ ecran: 'choix'|'rejoindre'|'salle'|null, ... }` (voir le module)
     */
    modele() {
        const etat = this.partie.etat();
        const base = { jeu: this.jeu(), erreur: this.erreur, occupe: this.occupe };
        if (etat.etape === 'hors') {
            if (this.ecranLocal === 'rejoindre') {
                const reste = LONGUEUR_CODE - this.code.length;
                return {
                    ...base, ecran: 'rejoindre', code: this.code, cases: Array.from({ length: LONGUEUR_CODE }, (_, i) => this.code[i] || ''),
                    complet: reste === 0, reste: reste ? `Encore ${pluriel(reste, 'caractère')}.` : '', peutRejoindre: reste === 0 && !this.occupe,
                };
            }
            return { ...base, ecran: 'choix', seul: this.seulPropose() };
        }
        if (etat.etape !== 'lobby') return { ...base, ecran: null };

        const humains = etat.joueurs.filter(j => !j.bot);
        const presence = etat.presents.length > 0;
        const joueurs = humains.map((j, rang) => ({
            nom: j.moi ? `${j.nom} (toi)` : j.nom,
            initiale: (j.nom || '?').charAt(0).toUpperCase(),
            rang,
            moi: j.moi,
            etat: j.leader ? 'Crée la partie' : (presence && !j.moi && !etat.presents.includes(j.nom) ? 'Connexion…' : 'Dans la partie'),
        }));
        const hote = humains.find(j => j.leader);
        const salle = {
            ...base, ecran: 'salle', createur: etat.leader, code: etat.code, joueurs,
            compte: Number.isInteger(etat.joueursMax) ? `${humains.length} / ${etat.joueursMax}` : String(humains.length),
            placesLibres: Number.isInteger(etat.places) ? etat.places : null,
            hote: hote ? hote.nom : '',
        };
        if (!etat.leader) return salle;
        const ok = lancable(etat);
        const manque = Math.max(0, (etat.joueursMin || 1) - humains.length);
        return {
            ...salle, partage: partageDisponible(), copie: this.copie, message: this.message,
            peutLancer: ok && !this.occupe,
            aideLancer: ok ? (humains.length === 1 ? 'Tu joueras seul.' : `${pluriel(humains.length, 'joueur')} dans la partie.`) : `Encore ${pluriel(manque, 'joueur')} pour lancer.`,
        };
    }

    /** Action en cours : bouton occupé, erreur du catalogue affichée en cas d'échec. @private */
    async agir(action) {
        if (this.occupe) return undefined;
        this.occupe = true;
        this.erreur = null;
        this.notifier();
        try {
            return await action();
        } catch (e) {
            this.erreur = erreurs.decrire(e).message;
            return undefined;
        } finally {
            this.occupe = false;
            this.notifier();
        }
    }

    /** « Créer une partie » : le joueur en est le créateur, il reçoit un code. @returns {Promise<void>} */
    creer() {
        return this.agir(() => this.partie.creer(this.nom(), this.options.creer || {}));
    }

    /** « Rejoindre une partie » : écran de saisie du code. */
    choisirRejoindre() {
        this.ecranLocal = 'rejoindre';
        this.erreur = null;
        this.notifier();
    }

    /** « Jouer seul » (si le jeu le propose). */
    jouerSeul() {
        if (typeof this.options.seulChoisi === 'function') this.options.seulChoisi();
    }

    /** Retour de la saisie du code au choix. */
    retour() {
        this.ecranLocal = 'choix';
        this.erreur = null;
        this.notifier();
    }

    /**
     * Code saisi (remis en forme par {@link nettoyerCode}).
     * @param {string} saisi
     */
    saisir(saisi) {
        const code = nettoyerCode(saisi);
        if (code === this.code) return;
        this.code = code;
        this.erreur = null;
        this.notifier();
    }

    /** « Rejoindre » : entre dans la partie du code saisi. @returns {Promise<void>} */
    rejoindre() {
        if (this.code.length !== LONGUEUR_CODE) return Promise.resolve();
        return this.agir(async () => {
            try {
                await this.partie.rejoindreParCode(this.code, this.nom());
            } catch (e) {
                if (erreurs.decrire(e).code === 'SESSION_INTROUVABLE') throw erreurs.creer('SESSION_INTROUVABLE', 'Aucune partie en attente avec ce code. Vérifie-le auprès de son créateur.');
                throw e;
            }
        });
    }

    /**
     * Entrée directe par le lien partagé (`?nvgroupe=<code>`) : à appeler au démarrage, une fois le joueur connecté.
     * Sans code dans l'adresse, rien. Code inconnu : écran de saisie, avec le code et l'erreur.
     * @returns {Promise<boolean>} vrai si le joueur est entré dans une partie
     */
    async demarrer() {
        const code = nettoyerCode(this.api.multijoueur.codeInvitation(this.options.adresse) || '');
        if (!code || this.partie.etat().etape !== 'hors') return false;
        this.code = code;
        this.ecranLocal = 'rejoindre';
        await this.rejoindre();
        return this.partie.etat().etape !== 'hors';
    }

    /** Lien à partager (sans le jeton de lancement). @returns {string|null} */
    lien() {
        return this.partie.lienInvitation(this.options.adresse);
    }

    /** « Partager » : applications du téléphone, sinon copie du lien. @returns {Promise<void>} */
    async partager() {
        const code = this.partie.etat().code;
        const jeu = this.jeu();
        const resultat = await partagerLien({ lien: this.lien(), titre: jeu, texte: `Rejoins ma partie${jeu ? ` de ${jeu}` : ''} (code ${code})` });
        this.afficherPartage(resultat);
    }

    /** « Copier le lien ». @returns {Promise<void>} */
    async copier() {
        this.afficherPartage((await copierLien(this.lien())) ? 'copie' : 'echec');
    }

    /** @private */
    afficherPartage(resultat) {
        const code = this.partie.etat().code;
        this.copie = resultat === 'copie';
        this.message = {
            partage: 'Lien envoyé.',
            annule: '',
            copie: 'Lien copié : colle-le dans un message.',
            echec: `Copie impossible : donne le code ${code} à voix haute.`,
        }[resultat];
        this.notifier();
    }

    /** « Lancer la partie » (créateur, à partir du minimum de joueurs). @returns {Promise<void>} */
    lancer() {
        if (!lancable(this.partie.etat())) return Promise.resolve();
        return this.agir(() => (this.options.lancer ? this.options.lancer(this.partie) : this.partie.demarrer()));
    }

    /** « Quitter la partie » : retour au choix. @returns {Promise<void>} */
    quitter() {
        return this.agir(() => this.partie.quitter());
    }

    /**
     * Affiche les écrans dans `element` ({@link VueEntree}) ; ils se masquent pendant la partie.
     * @param {HTMLElement} element
     * @returns {function(): void} Retire l'affichage
     */
    afficher(element) {
        const vue = new VueEntree(element, this);
        return () => vue.detruire();
    }

    /** Cesse de suivre la partie. */
    detruire() {
        if (this.arret) this.arret();
        if (this.attenteDepart) this.attenteDepart.abort();
        this.attenteDepart = null;
        this.ecouteurs = [];
    }
}

/**
 * Fonctions du module, sans instance (`NavinumAPI.Entree.outils`) : remise en forme du code, partage et copie du lien,
 * partie lançable.
 */
Entree.outils = Object.freeze({ nettoyerCode, partagerLien, partageDisponible, copierLien, lancable, ALPHABET_CODE, LONGUEUR_CODE });

export default Entree;
