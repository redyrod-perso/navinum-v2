import { subscribe, enveloppe } from '../../core/Realtime.js';
import { erreurs } from '../erreurs/Erreurs.js';

/**
 * @typedef {Object} InvitationRecue
 * @property {string} id - Identifiant, pour répondre ({@link Partie#accepterInvitation}, {@link Invitations#refuser})
 * @property {string|null} de - Pseudo du joueur qui invite (créateur de la partie)
 * @property {string|null} interactif - Interactif de la partie
 * @property {string|null} etape - Étape où se joue la partie (#591), ex. « Bordeaux vers 1880 » ; le nom du jeu hors d'une étape
 * @property {string[]} joueurs - Joueurs déjà dans la partie
 * @property {number} joueursMax - Joueurs au plus
 * @property {number} expire - Fin de validité (horloge de l'appareil, en ms) : 10 minutes après l'envoi
 */

/** Invitation reçue du serveur, mise en forme (`expireDans` en secondes → `expire` en ms locales). @private */
export function normaliserInvitation(brute, maintenant = Date.now()) {
    if (!brute || typeof brute.id !== 'string' || !Number.isFinite(brute.expireDans)) return null;
    return {
        id: brute.id,
        de: typeof brute.de === 'string' ? brute.de : null,
        interactif: typeof brute.interactif === 'string' ? brute.interactif : null,
        etape: typeof brute.etape === 'string' && brute.etape ? brute.etape : null,
        joueurs: Array.isArray(brute.joueurs) ? brute.joueurs.filter(j => typeof j === 'string') : [],
        joueursMax: Number.isInteger(brute.joueursMax) ? brute.joueursMax : 0,
        expire: maintenant + brute.expireDans * 1000,
    };
}

/**
 * Invitations nominatives reçues (#426) : un créateur de partie a choisi ce joueur parmi les joueurs présents qui se
 * montrent aux autres. Une invitation vaut 10 minutes ; elle est annulée si la partie est lancée sans réponse.
 * Accepter : {@link Partie#accepterInvitation} (le joueur entre dans la partie) ; refuser : {@link Invitations#refuser}.
 *
 * Réservé à un compte connecté qui a coché « Me montrer aux autres visiteurs » (lui seul peut être invité).
 *
 * @example
 * const arret = api.multijoueur.invitations.suivre({ interactif: manifeste.id }, (invitations) => afficher(invitations));
 * // « Accepter » : await partie.accepterInvitation(invitation.id, pseudo)
 */
export class Invitations {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
    }

    /**
     * Jeton d'un joueur qui peut être invité : jamais sur un écran du musée, où la session ne sert qu'à jouer (#5).
     * @private
     */
    jeton() {
        if (this.api.poste && this.api.poste.actif) return null;
        const joueur = this.api.auth ? this.api.auth.joueur() : null;
        return joueur && joueur.token ? joueur.token : null;
    }

    /**
     * Invitations encore valables, la plus récente d'abord.
     * @param {Object} [filtre={}]
     * @param {string} [filtre.interactif] - Seulement celles de cet interactif
     * @returns {Promise<InvitationRecue[]>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE`, `TROP_DE_REQUETES`
     */
    async lister(filtre = {}) {
        return (await this.lire(filtre)).invitations;
    }

    /** @private */
    async lire(filtre) {
        const jeton = this.jeton();
        if (!jeton) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour recevoir des invitations.');
        const r = await this.api.sessions.invitations({ interactif: filtre.interactif }, { visiteurToken: jeton });
        const maintenant = Date.now();
        return {
            invitations: (r && Array.isArray(r.invitations) ? r.invitations : []).map(i => normaliserInvitation(i, maintenant)).filter(Boolean),
            mercure: r && r.mercure ? r.mercure : null,
        };
    }

    /**
     * Refuse une invitation : sa place est libérée, le créateur le voit.
     * @param {string} id
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `INVITATION_INTROUVABLE` (déjà expirée ou annulée), `NON_IDENTIFIE`
     */
    async refuser(id) {
        const jeton = this.jeton();
        if (!jeton) throw erreurs.creer('NON_IDENTIFIE');
        await this.api.sessions.refuserInvitation(id, { visiteurToken: jeton });
    }

    /**
     * Suit les invitations reçues : `callback` reçoit la liste à jour à l'ouverture, à chaque invitation reçue ou
     * annulée (temps réel), à chaque expiration, et quand le joueur connecté change. Sans compte connecté : liste vide.
     * Jamais bloquant : une erreur réseau laisse la liste telle quelle.
     * @param {Object} [filtre={}]
     * @param {string} [filtre.interactif] - Seulement celles de cet interactif
     * @param {function(InvitationRecue[]): void} callback
     * @returns {function(): void} Arrête de suivre
     */
    suivre(filtre = {}, callback = () => {}) {
        const log = (...a) => this.api.config.log(...a);
        let fini = false;
        let arret = null;
        let generation = 0;
        let identite;
        let liste = [];
        let minuteur = null;
        const publier = () => {
            if (fini) return;
            const maintenant = Date.now();
            liste = liste.filter(i => i.expire > maintenant);
            clearTimeout(minuteur);
            // Prochaine expiration : la liste est republiée sans elle
            if (liste.length) minuteur = setTimeout(publier, Math.max(0, Math.min(...liste.map(i => i.expire)) - maintenant) + 50);
            callback([...liste]);
        };
        const garder = (invitation) => !filtre.interactif || invitation.interactif === filtre.interactif;
        const ouvrir = async () => {
            const moi = ++generation;
            if (!this.jeton()) {
                liste = [];
                publier();
                return;
            }
            let lu = null;
            try {
                lu = await this.lire(filtre);
            } catch (e) {
                log('Invitations : lecture impossible', e);
            }
            if (fini || moi !== generation || !lu) return;
            liste = lu.invitations;
            publier();
            const mercure = lu.mercure;
            if (!mercure || !mercure.hub || !mercure.topic) return;
            let ouvertures = 0;
            arret = subscribe(mercure.hub, mercure.topic, (message) => {
                const e = enveloppe(message);
                if (!e || !e.donnees) return;
                if (e.type === 'invitation.recue') {
                    const invitation = normaliserInvitation(e.donnees.invitation);
                    if (invitation && garder(invitation)) liste = [invitation, ...liste.filter(i => i.id !== invitation.id)];
                } else if (e.type === 'invitation.annulee') {
                    liste = liste.filter(i => i.id !== e.donnees.id);
                } else {
                    return;
                }
                publier();
            }, {
                jeton: mercure.jeton,
                renouveler: async () => ((await this.api.auth.session.auRetourDuJoueur(() => this.lire(filtre))).mercure || {}).jeton || null, // erreurs laissées passer : un échec passager se retente (#628)
                // Reconnexion : des invitations ont pu arriver pendant la coupure
                onOpen: () => {
                    if (ouvertures++ === 0) return;
                    this.lire(filtre).then((r) => { if (moi === generation) { liste = r.invitations; publier(); } }).catch(() => {});
                },
                log,
            });
        };
        const fermer = () => {
            generation++;
            if (arret) arret();
            arret = null;
        };
        const cleDe = (joueur) => (joueur ? joueur.id || joueur.pseudo || null : null);
        identite = cleDe(this.api.auth ? this.api.auth.joueur() : null);
        const arretAuth = this.api.auth && this.api.auth.onChange ? this.api.auth.onChange((joueur) => {
            if (fini || cleDe(joueur) === identite) return;
            identite = cleDe(joueur);
            fermer();
            ouvrir();
        }) : () => {};
        ouvrir();
        return () => {
            if (fini) return;
            fini = true;
            clearTimeout(minuteur);
            fermer();
            arretAuth();
        };
    }
}

export default Invitations;
