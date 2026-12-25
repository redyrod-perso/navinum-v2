import { erreurs } from '../erreurs/Erreurs.js';
import { Lecteur } from './Lecteur.js';
import { ANTI_REBOND, creerPassages } from './Passages.js';
import { Simulateur } from './Simulateur.js';

/** Attente d'un badge, par défaut (ms). */
export const DELAI_BADGE = 30000;
/** Attente au plus pour écrire l'identifiant sur le badge (ms). */
export const DELAI_ECRITURE = 10000;

/**
 * Étape d'une activation, pour l'affichage.
 * - `attente` : « Passe ton badge… » ;
 * - `illisible` : un badge est passé mais n'a pas pu être lu, l'attente continue ;
 * - `envoi` : badge lu, enregistrement en cours ;
 * - `ecriture` : badge enregistré, à garder contre le téléphone pendant l'écriture (Web NFC).
 * @typedef {('attente'|'illisible'|'envoi'|'ecriture')} EtapeActivation
 */

/**
 * Badge passé devant le lecteur, tel que le reçoit un jeu ({@link Rfid#surBadge}).
 * @typedef {Object} BadgeLu
 * @property {string} badge - Identifiant opaque, tiré au hasard : le même à chaque passage du même badge tant que la page
 *           est ouverte, un autre à la page suivante. Ce n'est pas le numéro du badge
 * @property {('usb'|'nfc'|'simule')} source - `simule` : bouton de « Aperçu », dans l'admin
 * @property {boolean} premier - Premier passage de ce badge remis à un jeu depuis l'ouverture de la page
 */

/** Erreur du catalogue pour une lecture NFC refusée par le navigateur. */
function erreurNfc(e) {
    return erreurs.creer('LECTEUR_INDISPONIBLE', e?.name === 'NotAllowedError'
        ? 'Autorise la lecture NFC dans le navigateur, puis réessaie.'
        : 'Active le NFC dans les réglages de ton téléphone, puis réessaie.');
}

/**
 * Badges (#5, #619) : lecteur USB en émulation clavier d'abord, Web NFC sur Android en complément.
 *
 * - **Pour un jeu** : {@link Rfid#surBadge} réagit au passage d'un badge. Ce n'est pas une connexion : le joueur ne change pas.
 * - **Pour le portail** : le badge est **prêté** pour la visite et rattaché au compte du joueur depuis son profil
 *   ({@link Rfid#activer}). Pendant ce temps, les jeux ne reçoivent rien.
 *
 * **Le numéro d'un badge ne sort jamais de ce module** : ni rendu à la page, ni écrit dans la console, ni gardé sur
 * l'appareil. La page n'écoute les lecteurs que pendant une activation, ou tant qu'un jeu écoute.
 *
 * @class
 */
export class Rfid {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options]
     * @param {Window} [options.fenetre] - Fenêtre (tests)
     * @param {boolean} [options.lecteurBadge] - Voir {@link Rfid#disponible}
     */
    constructor(api, options = {}) {
        this.api = api;
        this.fenetre = options.fenetre ?? (typeof window !== 'undefined' ? window : null);
        this.lecteurBadge = options.lecteurBadge;
        this.lecteur = new Lecteur(this.fenetre);
        this.activation = null;
        // Écoutes des jeux (surBadge)
        this.ecoutesJeu = new Set();
        this.noter = creerPassages(() => globalThis.performance.now());
        this.arreterLecteur = null;
        this.simulateur = null;
    }

    /**
     * Appelle `rappel` à chaque badge passé devant le lecteur (#619) : valider une réponse, désigner un joueur, ouvrir une
     * étape… **Ce n'est pas une connexion** : le joueur connecté ne change pas.
     *
     * - Un badge laissé sur le lecteur ne compte qu'une fois : il compte de nouveau après `antiRebond` ms sans être lu.
     * - Une saisie dans un champ n'est jamais prise pour un badge : ne pas laisser le focus dans un champ en attendant un badge.
     * - Pendant l'activation d'un badge sur le portail, le jeu ne reçoit rien.
     * - Téléphone Android : la lecture commence après {@link Rfid#ouvrirNfc}, sur un geste du joueur.
     * - Rien ne prouve au serveur qu'un badge est passé : un jeu ne donne pas de gain sur cette seule foi.
     *
     * Plusieurs écoutes sont possibles ; l'erreur de l'une n'arrête pas les autres.
     *
     * @param {function(BadgeLu): void} rappel
     * @param {Object} [options]
     * @param {number} [options.antiRebond=2000] - Temps sans lecture après lequel le même badge compte de nouveau (ms)
     * @returns {function(): void} Arrêt de l'écoute
     *
     * @example
     * const arreter = api.rfid.surBadge(({ badge, premier }) => {
     *     if (premier) accueillir(badge); else ouvrirLaPorte(badge);
     * });
     * // en quittant l'écran
     * arreter();
     */
    surBadge(rappel, { antiRebond = ANTI_REBOND } = {}) {
        if (typeof rappel !== 'function' || this.lecteurBadge === false) return () => {};
        const ecoute = { rappel, antiRebond: antiRebond >= 0 ? Number(antiRebond) : ANTI_REBOND };
        this.ecoutesJeu.add(ecoute);
        this.arreterLecteur ??= this.lecteur.ecouter({
            surBadge: (passage) => this.distribuer(passage),
            // Badge resté sur le lecteur après une activation : pas un nouveau passage pour le jeu
            surReserve: ({ numero }) => { this.noter(numero); },
        });
        this.actualiserSimulateur();
        return () => {
            if (!this.ecoutesJeu.delete(ecoute) || this.ecoutesJeu.size) return;
            this.arreterLecteur?.();
            this.arreterLecteur = null;
            this.actualiserSimulateur();
        };
    }

    /**
     * Ouvre la lecture NFC du téléphone (Chrome sur Android) pour les écoutes de {@link Rfid#surBadge}. **À appeler sur un
     * geste du joueur** (clic) : le navigateur l'exige, et demande son accord la première fois. La lecture se ferme avec la
     * dernière écoute. Inutile avec un lecteur USB.
     *
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `LECTEUR_INDISPONIBLE` : pas de Web NFC sur cet appareil, NFC éteint ou refusé. Le jeu
     *         continue : afficher le message et garder l'autre action (bouton)
     *
     * @example
     * if (api.rfid.sources().includes('nfc')) bouton.hidden = false;
     * bouton.addEventListener('click', () => api.rfid.ouvrirNfc().catch((e) => afficher(api.erreurs.decrire(e).message)));
     */
    async ouvrirNfc() {
        if (!this.sources().includes('nfc')) throw erreurs.creer('LECTEUR_INDISPONIBLE');
        try {
            await this.lecteur.nfc.demarrer();
        } catch (e) {
            if (e?.name !== 'AbortError') throw erreurNfc(e); // écoute arrêtée pendant la demande d'accord : pas une erreur
        }
    }

    /**
     * Passages d'un écran du musée (#5) : chacun est remis **sans son numéro**, avec de quoi l'envoyer au serveur. Cède la place à
     * une activation et à un jeu qui écoute ({@link Rfid#surBadge}) ; un badge laissé sur le lecteur ne compte qu'une fois.
     * NFC : ouvert aussitôt si le visiteur l'a déjà permis ici, sinon par {@link Rfid#ouvrirNfc}.
     *
     * @param {function({envoyer: function({remplacer: boolean}): Promise<EtatPoste>}): void} rappel
     * @param {function({numero: string, remplacer: boolean}): Promise<EtatPoste>} [envoi] - Appel au serveur ; dans un jeu, celui du lancement
     * @returns {function(): void} Arrêt de l'écoute
     * @interne Réservé à {@link Poste}.
     */
    surPassage(rappel, envoi = (corps) => this.api.postes.badge(corps)) {
        const noter = creerPassages(() => globalThis.performance.now());
        const arreter = this.lecteur.ecouter({
            surBadge: ({ numero, source }) => {
                const { ecart } = noter(numero);
                if (this.ecoutesJeu.size || source === 'simule' || ecart < ANTI_REBOND) return;
                rappel({ envoyer: ({ remplacer }) => envoi({ numero, remplacer }) });
            },
            surReserve: ({ numero }) => { noter(numero); },
        });
        let arrete = false;
        if (this.sources().includes('nfc')) {
            Promise.resolve(this.fenetre.navigator.permissions?.query({ name: 'nfc' }))
                .then((permission) => (permission?.state === 'granted' && !arrete ? this.lecteur.nfc.demarrer() : null))
                .catch(() => { /* NFC éteint, ou permission inconnue de ce navigateur */ });
        }
        return () => { arrete = true; arreter(); };
    }

    /**
     * Remet un passage aux jeux, sans son numéro.
     * @param {PassageBadge} passage
     * @private
     */
    distribuer({ numero, source }) {
        const fiche = this.noter(numero);
        const { badge, ecart } = fiche;
        const premier = !fiche.livre;
        if (ecart >= ANTI_REBOND) this.api.poste?.signalerActivite(); // écran du musée : un badge passé compte comme une action
        for (const ecoute of [...this.ecoutesJeu]) {
            // Arrêtée par une écoute précédente, ou badge resté sur le lecteur
            if (!this.ecoutesJeu.has(ecoute) || ecart < ecoute.antiRebond) continue;
            fiche.livre = true;
            try { ecoute.rappel({ badge, source, premier }); } catch (e) { console.error('[navinum] rappel en erreur :', e); }
        }
    }

    /**
     * Lancé par « Aperçu », dans l'admin (jamais par un visiteur) ?
     * @private
     */
    enApercu() {
        return this.lecteurBadge !== false && this.api.contexte?.apercu === true;
    }

    /**
     * Montre les badges simulés dans « Aperçu » tant qu'un jeu écoute, sinon les retire.
     * @private
     */
    actualiserSimulateur() {
        const montrer = this.ecoutesJeu.size > 0 && this.enApercu() && Boolean(this.fenetre?.document?.body);
        if (montrer) {
            this.simulateur ??= new Simulateur(this.fenetre.document, (numero) => this.lecteur.simuler(numero));
        } else {
            this.simulateur?.retirer();
            this.simulateur = null;
        }
    }

    /**
     * L'appareil sait-il lire un badge ?
     *
     * Le navigateur ne distingue pas un lecteur USB d'un clavier : la réponse est « oui » sur tout appareil à souris
     * (ordinateur, borne), même sans lecteur branché. Téléphone ou tablette : seulement avec Web NFC (Chrome sur Android).
     * `new NavinumAPI({ lecteurBadge: true })` (ou `false`) le dit à la place, par exemple pour une borne tactile.
     * « Oui » aussi dans « Aperçu » de l'admin, où les badges se simulent. Un jeu garde toujours une autre action (bouton).
     *
     * @returns {boolean}
     *
     * @example
     * if (api.rfid.disponible()) afficherInvitationAuBadge();
     */
    disponible() {
        return this.sources().length > 0 || this.enApercu();
    }

    /**
     * Façons de lire un badge sur cet appareil : `usb` (supposé, voir {@link Rfid#disponible}), `nfc` (sûr).
     * @returns {Array<('usb'|'nfc')>}
     */
    sources() {
        if (this.lecteurBadge === false) return [];
        const souris = this.fenetre?.matchMedia?.('(any-hover: hover) and (any-pointer: fine)')?.matches === true;
        return [
            ...(this.lecteurBadge === true || souris ? ['usb'] : []),
            ...(this.lecteur.nfc.possible() ? ['nfc'] : []),
        ];
    }

    /**
     * Badge du joueur connecté.
     * @returns {Promise<{depuis: string}|null>} date du prêt (ISO 8601), ou null sans badge
     * @throws {NavinumAPIError} `NON_IDENTIFIE`, `NON_AUTORISE` (invité)
     * @interne
     */
    async etat() {
        return (await this.api.visiteurs.badge(this.compte().token)).badge;
    }

    /**
     * Attend un badge et le rattache au compte du joueur connecté. **À appeler sur un geste du visiteur** (clic) : le
     * navigateur l'exige pour le NFC. Une seule activation à la fois : un second appel rend celle en cours.
     *
     * @param {Object} [options]
     * @param {number} [options.delai=30000] - Attente du badge (ms)
     * @param {function(): (boolean|Promise<boolean>)} [options.confirmer] - Un autre badge est déjà actif : le remplacer ?
     *        Le badge lu n'est pas à repasser. Sans cette fonction : erreur `BADGE_DEJA_ENREGISTRE`
     * @param {function(EtapeActivation): void} [options.surEtape]
     * @returns {Promise<{badge: {depuis: string}, ecrit: (boolean|null)}|null>} null si rien n'a changé (annulé, ancien
     *          badge gardé). `ecrit` : identifiant écrit sur le badge par Web NFC ; false si l'écriture a échoué (le badge est
     *          quand même enregistré), null s'il n'y avait rien à écrire
     * @throws {NavinumAPIError} `BADGE_NON_LU` (délai passé), `LECTEUR_INDISPONIBLE`, `BADGE_DEJA_UTILISE`,
     *         `BADGE_INCONNU`, `BADGE_DESACTIVE`, `BADGE_RESERVE`, `NON_IDENTIFIE`, `NON_AUTORISE` (invité), `TROP_DE_TENTATIVES`, `RESEAU`…
     * @interne
     *
     * @example
     * bouton.addEventListener('click', async () => {
     *     try {
     *         const resultat = await api.rfid.activer({ surEtape: afficherEtape, confirmer: demanderRemplacement });
     *         if (resultat) afficherBadge(resultat.badge);
     *     } catch (e) { afficherErreur(api.erreurs.decrire(e)); }
     * });
     */
    activer(options = {}) {
        if (this.activation) return this.activation.promesse;
        const activation = { controleur: new AbortController(), promesse: null };
        this.activation = activation;
        activation.promesse = this.derouler(options, activation.controleur.signal).finally(() => {
            if (this.activation === activation) this.activation = null;
        });
        return activation.promesse;
    }

    /**
     * Annule l'activation en cours, qui rend alors null. Un badge déjà envoyé au serveur reste enregistré.
     * @interne
     */
    annuler() {
        const { activation } = this;
        this.activation = null;
        activation?.controleur.abort();
    }

    /**
     * Détache le badge du joueur connecté, qui garde son compte et ses gains. Sans badge : sans effet.
     * @returns {Promise<void>}
     * @throws {NavinumAPIError} `NON_IDENTIFIE`, `NON_AUTORISE` (invité)
     * @interne
     */
    async retirer() {
        await this.api.visiteurs.retirerBadge(this.compte().token);
    }

    /**
     * Compte connecté ; `id` : le même qu'au début de l'activation (une borne peut changer de joueur entre-temps).
     * @private
     */
    compte(id = null) {
        const joueur = this.api.auth.joueur();
        if (!joueur?.token || (id && joueur.id !== id)) throw erreurs.creer('NON_IDENTIFIE', 'Connecte-toi pour gérer ton badge.');
        if (joueur.anonyme) throw erreurs.creer('NON_AUTORISE', 'Crée un compte pour activer un badge.');
        return joueur;
    }

    /** @private */
    async derouler({ delai = DELAI_BADGE, confirmer, surEtape } = {}, annulation) {
        const { id } = this.compte();
        const etape = (nom) => {
            if (annulation.aborted) return;
            try { surEtape?.(nom); } catch (e) { /* un affichage en erreur n'arrête pas l'activation */ }
        };
        // Réservée jusqu'au bout : un second passage pendant l’envoi ou la confirmation ne va à personne
        const ecoute = { reservee: true, surBadge: () => {}, surIllisible: () => {} };
        const arreter = this.lecteur.ecouter(ecoute);
        try {
            const passage = await this.attendre(ecoute, { delai, etape, annulation });
            if (!passage) return null;
            etape('envoi');
            const reponse = await this.envoyer(passage.numero, { id, confirmer, etape, annulation });
            if (!reponse) return null;
            const { badge, identifiant } = reponse;
            if (!identifiant || passage.source !== 'nfc') return { badge, ecrit: null };
            etape('ecriture');
            return { badge, ecrit: await this.ecrire(ecoute, passage.numero, identifiant, annulation) };
        } finally {
            arreter();
        }
    }

    /**
     * Premier badge lu, ou null si l'attente est annulée.
     * @returns {Promise<PassageBadge|null>}
     * @private
     */
    attendre(ecoute, { delai, etape, annulation }) {
        let minuteur;
        return new Promise((resolve, reject) => {
            const sources = this.sources();
            if (!sources.length) throw erreurs.creer('LECTEUR_INDISPONIBLE');
            annulation.addEventListener('abort', () => resolve(null), { once: true });
            ecoute.surBadge = resolve;
            ecoute.surIllisible = () => etape('illisible');
            minuteur = setTimeout(() => reject(erreurs.creer('BADGE_NON_LU')), delai > 0 ? delai : DELAI_BADGE);
            if (sources.includes('nfc')) {
                this.lecteur.nfc.demarrer().catch((e) => {
                    // Le lecteur USB peut encore servir : le NFC n'est qu'un complément
                    if (!sources.includes('usb')) reject(erreurNfc(e));
                });
            }
            etape('attente');
        }).finally(() => {
            clearTimeout(minuteur);
            ecoute.surBadge = () => {};
            ecoute.surIllisible = () => {};
        });
    }

    /**
     * Enregistre le badge ; un autre est déjà actif : demande avant de le remplacer.
     * @returns {Promise<{badge: {depuis: string}, identifiant: (string|null)}|null>} null : ancien badge gardé
     * @private
     */
    async envoyer(numero, { id, confirmer, etape, annulation }) {
        try {
            return await this.api.visiteurs.activerBadge(this.compte(id).token, { numero });
        } catch (e) {
            if (!erreurs.est(e, 'BADGE_DEJA_ENREGISTRE') || typeof confirmer !== 'function') throw e;
        }
        if (annulation.aborted) return null;
        const annule = new Promise((resolve) => { annulation.addEventListener('abort', () => resolve(false), { once: true }); });
        if (await Promise.race([confirmer(), annule]) !== true || annulation.aborted) return null;
        etape('envoi');
        return this.api.visiteurs.activerBadge(this.compte(id).token, { numero, remplacer: true });
    }

    /**
     * Écrit l'identifiant sur le badge qui vient d'être lu, sans jamais faire échouer l'activation.
     * @returns {Promise<boolean>}
     * @private
     */
    async ecrire(ecoute, numero, identifiant, annulation) {
        if (annulation.aborted) return false;
        const controleur = new AbortController();
        const arreter = () => controleur.abort();
        annulation.addEventListener('abort', arreter, { once: true });
        // Un autre badge est présenté : surtout ne pas écrire dessus
        ecoute.surBadge = (passage) => { if (passage.numero !== numero) arreter(); };
        const minuteur = setTimeout(arreter, DELAI_ECRITURE);
        try {
            await this.lecteur.nfc.ecrire(identifiant, controleur.signal);
            return true;
        } catch (e) {
            return false;
        } finally {
            clearTimeout(minuteur);
            annulation.removeEventListener('abort', arreter);
        }
    }
}

export default Rfid;
