/**
 * Panneau « Rejouer avec d'autres » (#499), commun à tous les jeux : après une partie jouée seul, le joueur rejoint une
 * partie ouverte du même jeu ou en crée une. Logique sans affichage ({@link Rejouer}) ; rendu : {@link VueRejouer},
 * composant `nv-rejouer` du thème.
 * @module multijoueur/Rejouer
 */
import { erreurs } from '../erreurs/Erreurs.js';
import { CODE_INCONNU, LONGUEUR_CODE, modeleCode, nettoyerCode } from './Entree.js';
import { VueRejouer } from './VueRejouer.js';

/** Parties affichées au plus (les plus récentes) ; au-delà, le panneau dit combien il en reste. */
export const PARTIES_AFFICHEES = 4;

const pluriel = (n, un, plusieurs) => (n > 1 ? `${n} ${plusieurs}` : `${n} ${un}`);

/** Rendez-vous (#501) où personne n'est encore arrivé : pas de créateur à nommer. */
const sansHote = (p) => Boolean(p.rendezVous) && p.joueurs === 0;

/**
 * Logique du panneau : parties ouvertes du même interactif, suivies en direct, et modèle de vue
 * ({@link Rejouer#modele}).
 *
 * - Compte qui se montre aux autres : la liste (« Partie de Malo · 2 places libres · Rejoindre ») et « Créer une partie
 *   ouverte ».
 * - Compte qui ne se montre pas : le nombre de parties, « Me montrer aux autres » et « Créer une partie » (avec un code).
 * - Invité, ou borne partagée : le nombre, et « Créer une partie ».
 * - Tous : « Rejoindre avec un code » (0.88.0), qui remplace la liste par la saisie du code, sans quitter l'écran de fin.
 *
 * Dès que le joueur est dans la salle d'attente, le panneau se retire : le jeu y affiche les écrans communs
 * ({@link Entree}).
 * Entrée refusée (partie complète, réseau…) : l'état de la partie ne change pas (`terminee`), le panneau reste et dit
 * pourquoi (#503). `NavinumAPI.equipe.joueeSeul(partie.etat())` dit si la partie qui finit a été jouée seul.
 *
 * @example
 * const panneau = api.multijoueur.rejouerAvecDautres({
 *     partie,
 *     element: document.querySelector('#suite'),
 *     seul: () => recommencer(),              // « Rejouer seul »
 *     rejointe: () => afficherSalle(),        // le joueur est dans la salle d'attente
 * });
 * // en quittant l'écran de fin : panneau.detruire()
 */
export class Rejouer {
    /**
     * @param {NavinumAPI} api
     * @param {Object} options
     * @param {Partie} options.partie - Partie de la page (`api.multijoueur.partie()`), celle qui entrera au lobby
     * @param {string|function(): string} [options.nom] - Nom du joueur (par défaut, le pseudo du joueur connecté)
     * @param {string} [options.interactif] - Identifiant de l'interactif (par défaut, l'`id` du manifeste)
     * @param {string} [options.titre] - Titre (par défaut, « Rejouer avec d'autres »)
     * @param {string} [options.texte] - Phrase sous le titre (ex. ce que l'on gagne à plusieurs)
     * @param {Object} [options.creer] - Options de {@link Partie#creer} (ex. `{ options: { niveau: 2 } }`)
     * @param {function(EtatPartie): void} [options.rejointe] - Le joueur vient d'entrer dans une salle d'attente
     * @param {function(): void} [options.seul] - Bouton « Rejouer seul » ; masqué sans cette option
     * @param {(boolean|function(): void)} [options.retour] - Bouton « Autres jeux » : par défaut, la page de
     *        l'exposition sur le portail (masqué sur une borne partagée) ; `false` : masqué ; fonction : à la place
     */
    constructor(api, options = {}) {
        if (!options.partie) throw erreurs.creer('VALIDATION', 'rejouerAvecDautres() : l\'option « partie » est obligatoire.');
        this.api = api;
        this.partie = options.partie;
        this.options = options;
        /** Dernière liste reçue ({@link ListeOuvertes}), null avant la première. @private */
        this.liste = null;
        this.erreur = null;
        /** Code en cours de saisie (« Rejoindre avec un code »), ou null : la liste est affichée. @private */
        this.code = null;
        /** Bouton en cours : `creer`, `montrer`, `code`, identifiant d'une partie, ou null. @private */
        this.occupe = null;
        this.ecouteurs = [];
        this.vues = [];
        this.arretPartie = this.partie.onChange((etat, avant) => { if (etat.etape !== avant.etape) this.notifier(); });
        this.suivi = api.multijoueur.ouvertes.suivre({ interactif: this.interactif() || undefined }, (liste) => {
            this.liste = liste;
            this.notifier();
        });
    }

    /** @private */
    interactif() {
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        return this.options.interactif || (manifeste && manifeste.id) || null;
    }

    /** @private */
    nom() {
        const n = typeof this.options.nom === 'function' ? this.options.nom() : this.options.nom;
        const joueur = this.api.auth.joueur();
        return n || (joueur && joueur.pseudo) || '';
    }

    /**
     * Suit les changements du modèle de vue.
     * @param {function(Object): void} callback - Reçoit {@link Rejouer#modele}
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
     * Ce que le panneau affiche.
     * @returns {{visible: boolean, titre: string, texte: string, chargement: boolean, acces: (string|null),
     *          parties: Array<{id: string, hote: string, rendezVous: string, initiale: string, titre: string, places: string}>, reste: string,
     *          info: string, montrer: boolean, creer: string, seul: boolean, retour: boolean, libelleRetour: string, occupe: (string|null),
     *          erreur: (string|null), saisie: (Object|null)}} `visible` faux dans une salle d'attente ou pendant une partie ;
     *          `rendezVous` : titre du rendez-vous où personne n'est encore arrivé, à montrer à la place de `hote` ; vide sinon ;
     *          `saisie` : `{ code, cases, complet, reste, peutRejoindre }` pendant la saisie d'un code, à la place de la liste
     */
    modele() {
        const { etape } = this.partie.etat();
        const l = this.liste;
        const acces = l ? l.acces : null;
        const parties = l ? l.parties.filter(p => p.places > 0) : [];
        const reste = Math.max(0, parties.length - PARTIES_AFFICHEES);
        const info = {
            ouvert: () => (parties.length ? '' : 'Aucune partie n\'attend de joueur pour l\'instant : crée la tienne, les autres visiteurs la verront.'),
            cache: () => `${l.total > 0 ? `${pluriel(l.total, 'partie attend', 'parties attendent')} des joueurs. ` : ''}`
                + 'Pour voir les parties ouvertes et en créer une, montre-toi aux autres : les visiteurs connectés verront ton pseudo et ton avatar.',
            invite: () => `${l.total > 0 ? `${pluriel(l.total, 'partie ouverte', 'parties ouvertes')} au musée en ce moment. ` : ''}`
                + 'Les parties ouvertes sont réservées aux visiteurs qui ont un compte. Sans compte, crée une partie et partage son code.',
        }[acces];
        return {
            visible: etape === 'hors' || etape === 'terminee',
            titre: this.options.titre || 'Rejouer avec d\'autres',
            texte: this.options.texte || '',
            chargement: !l,
            acces,
            parties: parties.slice(0, PARTIES_AFFICHEES).map(p => ({
                id: p.id,
                hote: p.hote.pseudo,
                rendezVous: sansHote(p) ? p.rendezVous.titre : '',
                initiale: (sansHote(p) ? p.rendezVous.titre : p.hote.pseudo).charAt(0).toUpperCase(),
                titre: p.titre && p.titre !== p.jeu ? p.titre : '', // même jeu dans plusieurs étapes : laquelle (#591)
                places: pluriel(p.places, 'place libre', 'places libres'),
            })),
            reste: reste ? pluriel(reste, 'autre partie ouverte', 'autres parties ouvertes') : '',
            info: info ? info() : '',
            montrer: acces === 'cache',
            creer: acces === 'ouvert' ? 'Créer une partie ouverte' : 'Créer une partie',
            seul: typeof this.options.seul === 'function',
            retour: typeof this.options.retour === 'function' || (this.options.retour !== false && this.api.auth.memoriser !== false),
            libelleRetour: this.api.bandeau.libelleRetour(),
            occupe: this.occupe,
            erreur: this.erreur,
            saisie: this.code === null ? null : modeleCode(this.code, Boolean(this.occupe)),
        };
    }

    /** Action en cours : bouton occupé, erreur du catalogue affichée en cas d'échec. @private */
    async agir(cle, action, introuvable = 'Cette partie vient de commencer ou de se refermer : choisis-en une autre.') {
        if (this.occupe) return;
        this.occupe = cle;
        this.erreur = null;
        this.notifier();
        try {
            await action();
        } catch (e) {
            const { code, message } = erreurs.decrire(e);
            this.erreur = code === 'SESSION_INTROUVABLE' ? introuvable : message;
            // Partie commencée ou complète, profil caché entre-temps : la liste affichée n'est plus à jour
            if (['SESSION_INTROUVABLE', 'GROUPE_COMPLET', 'PROFIL_CACHE', 'EXCLU'].includes(code)) await this.suivi.relire();
        } finally {
            this.occupe = null;
            this.notifier();
        }
    }

    /** « Rejoindre » : entre dans cette partie ouverte. @param {string} id @returns {Promise<void>} */
    rejoindre(id) {
        return this.agir(id, async () => this.entree(await this.partie.rejoindreOuverte(id, this.nom())));
    }

    /**
     * « Créer une partie ouverte » ; « Créer une partie » (avec un code, non ouverte) pour un joueur qui ne se montre pas ou
     * n'a pas de compte.
     * @returns {Promise<void>}
     */
    creer() {
        const ouverte = Boolean(this.liste && this.liste.acces === 'ouvert');
        return this.agir('creer', async () => this.entree(await this.partie.creer(this.nom(), { ...this.options.creer, ouverte })));
    }

    /** « Rejoindre avec un code » : la saisie du code remplace la liste. */
    demanderCode() {
        Object.assign(this, { code: '', erreur: null });
        this.notifier();
    }

    /** Retour de la saisie du code à la liste. */
    fermerCode() {
        Object.assign(this, { code: null, erreur: null });
        this.notifier();
    }

    /** Code saisi (remis en forme par {@link nettoyerCode}). @param {string} saisi */
    saisirCode(saisi) {
        const code = nettoyerCode(saisi);
        if (code === this.code) return;
        Object.assign(this, { code, erreur: null });
        this.notifier();
    }

    /**
     * « Rejoindre » de la saisie : entre dans la partie de ce code. Refusé (code inconnu, partie complète ou commencée,
     * réseau…) : la saisie reste, avec le message.
     * @returns {Promise<void>}
     */
    rejoindreParCode() {
        if (this.code === null || this.code.length !== LONGUEUR_CODE) return Promise.resolve();
        return this.agir('code', async () => {
            const etat = await this.partie.rejoindreParCode(this.code, this.nom());
            this.code = null;
            this.entree(etat);
        }, CODE_INCONNU);
    }

    /** « Me montrer aux autres » : enregistré dans le profil, puis la liste s'affiche. @returns {Promise<void>} */
    seMontrer() {
        return this.agir('montrer', async () => {
            await this.api.multijoueur.ouvertes.seMontrer();
            await this.suivi.relire();
        });
    }

    /** @private */
    entree(etat) {
        if (typeof this.options.rejointe === 'function') this.options.rejointe(etat);
    }

    /** « Rejouer seul ». */
    rejouerSeul() {
        if (typeof this.options.seul === 'function') this.options.seul();
    }

    /** « Autres jeux ». */
    retour() {
        if (typeof this.options.retour === 'function') this.options.retour();
        else this.api.bandeau.retourPortail();
    }

    /**
     * Affiche le panneau dans `element` ({@link VueRejouer}).
     * @param {HTMLElement} element
     * @returns {function(): void} Retire l'affichage
     */
    afficher(element) {
        const vue = new VueRejouer(element, this);
        this.vues.push(vue);
        return () => {
            this.vues = this.vues.filter(v => v !== vue);
            vue.detruire();
        };
    }

    /** Retire le panneau et cesse de suivre la liste et la partie. */
    detruire() {
        this.suivi();
        this.arretPartie();
        this.vues.forEach(v => v.detruire());
        this.vues = [];
        this.ecouteurs = [];
    }
}

export default Rejouer;
