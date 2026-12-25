import { UnauthorizedError } from '../../core/Errors.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { Poste, injoignable } from './Poste.js';
import { DUREE_PLACE, VuePlace } from './VuePlace.js';
import { VueMessages } from './VueMessages.js';

/** Temps laissé au jeu et à la partie pour s'arrêter proprement, avant de fermer la session (ms). */
export const DELAI_FERMETURE = 2000;
/** Lecture de « Tu joues maintenant sur un autre écran » (ms). */
export const DUREE_AUTRE_ECRAN = 4000;

const HORS_LIGNE = 'Impossible de te reconnaître pour le moment. Repasse ton badge dans un instant.';
const INCONNU = 'Ce badge n’est pas reconnu. Demande à l’accueil.';

/** Le lancement ne vaut plus pour cet écran : seul `/poste` peut rouvrir quelque chose. */
const PERIME = ['POSTE_REQUIS', 'LIEN_EXPIRE', 'LIEN_INVALIDE'];

/**
 * Un jeu ouvert sur un écran enregistré du musée (#5, `ctx.poste`). Tout est fait par la librairie, dès `api.launch()` : badges,
 * « Toujours là ? », « Terminer » du bandeau, session fermée ailleurs. Ailleurs que sur un tel écran, rien ne se passe.
 *
 * Un joueur à la fois : à la fin de sa session ou quand un autre prend la place, le jeu est prévenu ({@link PosteDeJeu#surFermeture}),
 * les parties à plusieurs sont quittées, puis la page est remplacée par `/poste`, qui lit la session de l'écran.
 *
 * @class
 */
export class PosteDeJeu extends Poste {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options] - Voir {@link Poste}
     * @param {function(string): void} [options.quitterPour] - Remplace la page (tests)
     */
    constructor(api, options = {}) {
        super(api, options);
        this.quitterPour = options.quitterPour ?? ((url) => this.fenetre?.location.replace(url));
        this.rappelsFermeture = new Set();
        this.place = null;
        this.messages = null;
        this.pageSuivie = false;
    }

    /**
     * Prévient le jeu que le joueur s'en va (« Terminer », inactivité, autre badge, autre écran), pour qu'il s'arrête proprement :
     * enregistrer une progression, envoyer un dernier événement. La page est déjà couverte, et elle est quittée ensuite. Une
     * promesse rendue est attendue 2 s au plus. Sans effet ailleurs que sur un écran du musée.
     *
     * @param {function({motif: ('terminee'|'inactivite'|'autre_badge'|'autre_ecran')}): (void|Promise<void>)} rappel - `autre_ecran` : la
     *        session est déjà fermée, les appels au nom du joueur sont refusés
     * @returns {function(): void} Arrêt
     *
     * @example
     * api.poste.surFermeture(() => api.memoire.ecrire(etat));
     */
    surFermeture(rappel) {
        this.rappelsFermeture.add(rappel);
        return () => { this.rappelsFermeture.delete(rappel); };
    }

    /**
     * Le joueur a fini : ferme sa session et rend l'écran au musée (« Terminer » de l'écran de fin d'un jeu). La page est quittée.
     * Sans effet ailleurs que sur un écran du musée.
     * @param {('terminee'|'inactivite')} [motif='terminee'] - Réservé à la librairie
     * @returns {Promise<void>}
     *
     * @example
     * if (joueurDuPoste) ajouterBouton('Terminer', () => api.poste.terminer());
     */
    terminer(motif = 'terminee') {
        return this.actif ? this.fermer(motif) : Promise.resolve();
    }

    /**
     * Le lancement est connu : sur un écran du musée, plus rien du joueur dans le navigateur, et l'écran est suivi.
     * @private
     */
    surLancement() {
        if (!this.actif || this.fermeture) return;
        const { api } = this;
        this.viderNavigateur();
        this.arreter();
        this.reglages = { ...this.reglages, ...api.contexte.poste };
        const arrets = [];
        this.arrets = arrets;
        const doc = this.fenetre?.document;
        if (doc?.body) {
            api.theme.completer(doc);
            this.messages ??= new VueMessages(doc);
        }
        const releve = setInterval(() => this.relever(), this.constructor.RELECTURE);
        releve.unref?.(); // Node (tests)
        arrets.push(() => clearInterval(releve), api.auth.onChange((joueur) => this.surJoueur(joueur)));
        api.rfid.lecteurBadge = this.reglages.lecteurBadge !== false;
        if (api.rfid.lecteurBadge) {
            arrets.push(api.rfid.surPassage((passage) => this.passer(passage), (corps) => api.launches.badge(api.contexte.token, corps)));
        }
        if (!this.pageSuivie) {
            this.pageSuivie = true;
            // « Retour » du navigateur : la page ressort avec le joueur d'avant en mémoire
            this.fenetre?.addEventListener?.('pageshow', ({ persisted }) => { if (persisted) this.quitterPour(this.adresse()); });
        }
        this.surJoueur(api.auth.joueurCourant ?? null);
    }

    /** Le jeu a un joueur (remis par l'écran, ou nommé sur place), ou n'en a plus. @private */
    surJoueur(joueur) {
        this.etat = joueur ? 'connecte' : 'libre';
        this.suivre();
    }

    /** Page qui lit la session de l'écran. @private */
    adresse() {
        return `${String(this.api.config.baseURL).replace(/\/+$/, '')}/poste`;
    }

    /** @private */
    async renouvelerCanal() {
        const { poste } = await this.api.launches.get(this.api.contexte.token);
        if (!poste) throw erreurs.creer('POSTE_REQUIS');
        return poste.mercure;
    }

    /** Un jeu ne lit pas la session de l'écran : son jeton dit si elle est toujours ouverte. @private */
    async relire() {
        const joueur = this.api.auth.joueurCourant;
        if (!joueur?.token || this.enCours || this.fermeture) return;
        if (!(await this.enPlace(joueur)) && this.api.auth.joueurCourant?.id === joueur.id) this.perdre('terminee');
    }

    /** Faux seulement si le serveur a refusé le jeton : réseau coupé, le joueur reste en place. @private */
    async enPlace(joueur) {
        try {
            await this.api.visiteurs.moi(joueur.token);
            return true;
        } catch (e) {
            return !(e instanceof UnauthorizedError);
        }
    }

    /** @private */
    perdre(motif) {
        if (this.api.auth.joueurCourant) this.fermer(motif, () => Promise.resolve());
    }

    /** Un badge passe : le joueur en place choisit s'il laisse l'écran. @private */
    async passer(passage) {
        if (this.enCours || this.fermeture) return;
        this.enCours = true;
        this.inactivite.signaler();
        this.messages?.avis('Badge lu…');
        const joueur = this.api.auth.joueurCourant;
        try {
            const { etat } = await passage.envoyer({ remplacer: !joueur });
            if (this.fermeture) return;
            if (etat === 'occupe') {
                this.messages?.cacher();
                if (await this.demanderPlace()) return;
                this.fermer('autre_badge', () => passage.envoyer({ remplacer: true }).then(() => {}, () => this.fermerAuServeur()));
            } else if (etat === 'connecte' && joueur && await this.enPlace(joueur)) {
                this.messages?.avis(`Tu joues déjà, ${joueur.pseudo}\u00a0!`);
            } else {
                this.fermer('autre_badge', () => Promise.resolve()); // le badge a déjà pris l'écran
            }
        } catch (e) {
            if (this.fermeture) return;
            const { code, message } = erreurs.decrire(e);
            if (PERIME.includes(code)) this.fermer('terminee', () => Promise.resolve());
            else this.messages?.avis(injoignable(code) ? HORS_LIGNE : code === 'BADGE_INCONNU' ? INCONNU : message);
        } finally {
            this.enCours = false;
        }
    }

    /**
     * « Un autre badge vient de passer. Laisser la place ? » Sans réponse, la place est laissée.
     * @returns {Promise<boolean>} true : le joueur continue
     * @private
     */
    demanderPlace() {
        const doc = this.fenetre?.document;
        if (!doc?.body) return Promise.resolve(false);
        return new Promise((resoudre) => {
            let reste = DUREE_PLACE;
            const repondre = (continuer) => {
                if (!this.place) return;
                clearInterval(minuteur);
                this.place = null;
                vue.retirer();
                resoudre(continuer);
            };
            const vue = new VuePlace(doc, repondre);
            const minuteur = setInterval(() => {
                reste -= 1;
                if (reste > 0) vue.rendre(reste); else repondre(false);
            }, 1000);
            this.place = repondre;
            vue.rendre(reste);
        });
    }

    /**
     * Fin pour ce joueur : l'écran est couvert tout de suite, puis le jeu et la partie s'arrêtent, `action` ferme ou change la
     * session au serveur, et la page est remplacée. Une seule fois, quel que soit le nombre d'appels.
     * @private
     */
    fermer(motif, action = () => this.fermerAuServeur()) {
        if (this.fermeture) return this.fermeture;
        const lecture = motif === 'autre_ecran' ? new Promise((suite) => { setTimeout(suite, DUREE_AUTRE_ECRAN); }) : null;
        // Promesse posée avant les rappels du jeu : l'un d'eux peut appeler terminer()
        this.fermeture = Promise.resolve().then(async () => {
            await this.prevenir(motif);
            this.api.auth.oublier();
            await Promise.all([action(), lecture]);
            this.quitterPour(this.adresse());
        });
        this.arreter();
        this.etat = 'libre';
        this.place?.(true);
        this.messages?.fin(motif === 'autre_ecran' ? 'Tu joues maintenant sur un autre écran.' : 'À bientôt\u00a0!');
        return this.fermeture;
    }

    /**
     * Le jeu, ses derniers gains, puis la partie à plusieurs : {@link DELAI_FERMETURE} au plus en tout.
     * @private
     */
    async prevenir(motif) {
        const arreter = async () => {
            await Promise.all([...this.rappelsFermeture].map(async (rappel) => {
                try { await rappel({ motif }); } catch (e) { console.error('[navinum] rappel en erreur :', e); }
            }));
            await this.api.gamification.envoisFinis(); // un résultat tout juste envoyé compte encore pour ce joueur
            await this.api.bandeau.quitterParties();
        };
        await Promise.race([arreter(), new Promise((suite) => { setTimeout(suite, DELAI_FERMETURE); })]);
    }

    /** @private */
    envoyerFin() {
        return this.api.launches.fin(this.api.contexte.token);
    }
}

export default PosteDeJeu;
