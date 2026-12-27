import { NetworkError } from '../../core/Errors.js';

/** Clé de session (onglet) : état d'un visiteur sans joueur, en attendant qu'il choisisse un pseudo ou se connecte (#677). */
const ATTENTE = 'navinum.memoireEnAttente';

/**
 * Mémoire du joueur pour cet interactif (#176) : un petit état JSON (dernier niveau atteint, record personnel,
 * options…) gardé par Navinum, propre au joueur connecté et à l'interactif. Il suit le joueur d'un appareil à
 * l'autre et fonctionne en mode borne, où rien n'est conservé sur l'appareil.
 *
 * - L'état est un **objet JSON de 32 Ko au plus** (32 768 octets) ; `ecrire()` le **remplace** en entier. Il reste un petit
 *   état, relu et réécrit d'un bloc : pas un stockage de contenu.
 * - Navinum n'en lit pas le contenu : chaque interactif y met ce qu'il veut. Seule exception, facultative : `niveauxFinis`
 *   (#706, `{ contenu: [id des niveaux finis] }`), pour que la fiche du portail sache quelle étape est ouverte.
 * - Il est exporté et effacé avec les données du joueur (RGPD).
 * - Sans joueur connecté (ou sans interactif connu), rien n'est lu ni écrit : `lire()` rend `null`.
 * - Un jeu qui s'ouvre sans joueur garde ce qui a déjà été fait avec `mettreEnAttente()`, le temps de l'onglet.
 * - Un **invité** qui se connecte à un compte (#688) : sa mémoire est gardée de même. Compte sans mémoire pour ce jeu : `lire()` la lui
 *   donne. Compte qui en a une : le jeu peut réunir les deux avec `attente()`, sinon celle du compte l'emporte.
 * - Les appels passent **l'un après l'autre**, dans l'ordre : deux écritures rapprochées ne se croisent pas.
 * - Les écrans déjà vus ({@link DejaVu}) sont rangés à part dans cet état, sous la clé réservée `_dejaVu` : `lire()` ne
 *   la rend pas, `ecrire()` la garde.
 *
 * L'interactif est celui du lancement (`?nv=`) ou, en mode autonome, celui du manifeste lu par
 * `api.configuration.charger()` ; l'option `interactif` (UUID) le précise sinon.
 *
 * @example
 * await api.configuration.charger();
 * const joueur = await api.auth.exigerJoueur();
 * const memoire = (await api.memoire.lire()) ?? { niveau: 1, record: 0 };
 * // … fin de partie
 * await api.memoire.ecrire({ niveau: niveauPerdu, record: Math.max(memoire.record, score) });
 */
export class Memoire {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /**
         * Dernier appel en cours : le suivant l'attend.
         * @private
         */
        this.file = Promise.resolve();
    }

    /**
     * Lit l'état du joueur connecté pour cet interactif.
     *
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif (défaut : lancement, puis manifeste)
     * @returns {Promise<Object|null>} l'état, ou `null` s'il n'y en a pas encore ou sans joueur
     * @throws {NavinumAPIError} code `INTROUVABLE` (interactif inconnu de Navinum), `RESEAU`…
     */
    async lire(options = {}) {
        const cible = this.cible(options);
        if (!cible) return null;
        return this.enfiler(async () => (await this.lireServeur(cible)) ?? this.donnerAuCompte(cible));
    }

    /**
     * Remplace l'état du joueur connecté pour cet interactif.
     *
     * @param {Object} etat - Objet JSON, 32 Ko au plus
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif
     * @param {boolean} [options.keepalive=false] - Page cachée ou quittée (`visibilitychange`, `pagehide`) : l'écriture aboutit même si
     *        la page disparaît. À réserver à ce moment : une session expirée n'est alors pas reprise
     * @returns {Promise<Object|null>} l'état enregistré, ou `null` sans joueur (rien n'est enregistré)
     * @throws {NavinumAPIError} code `VALIDATION` (pas un objet, ou plus de 32 Ko)
     */
    async ecrire(etat, options = {}) {
        if (etat === null || typeof etat !== 'object' || Array.isArray(etat)) {
            throw this.api.erreurs.creer('VALIDATION', 'L’état doit être un objet.');
        }
        const cible = this.cible(options);
        if (!cible) return null;
        const copie = JSON.parse(JSON.stringify(etat)); // le jeu peut modifier son objet pendant l'attente
        return this.enfiler(async () => {
            if (!this.api.dejaVu.connu(cible)) await this.lirePourGarderLesVus(cible);
            const envoi = this.api.dejaVu.joindre(cible, copie);
            const reponse = await this.api.visiteurs.ecrireMemoire(cible.token, cible.interactif, envoi.etat, { keepalive: options.keepalive === true });
            envoi.valider();
            return this.api.dejaVu.separer(cible, reponse.etat);
        });
    }

    /**
     * Efface l'état du joueur connecté pour cet interactif (recommencer de zéro), écrans déjà vus compris.
     *
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif
     * @returns {Promise<void>}
     */
    async effacer(options = {}) {
        const cible = this.cible(options);
        if (!cible) return;
        this.api.dejaVu.vider(cible);
        if (this.gardeDUnInvite(cible.interactif)) this.oublierAttente(); // recommencer de zéro, pour de bon
        await this.enfiler(() => this.effacerServeur(cible));
    }

    /**
     * Garde l'état d'un visiteur **sans joueur**, dans cet onglet seulement (#677) : il survit à un rechargement et à
     * l'aller-retour vers la connexion du portail. Une fois le joueur là, le jeu le lit ({@link Memoire#attente}), le réunit à la
     * mémoire du joueur, l'écrit par `ecrire()`, puis l'oublie. « Ce n'est pas moi » et la déconnexion l'effacent.
     *
     * Jamais sur un écran du musée ni en mode borne (appareil partagé), ni quand un joueur est connecté.
     *
     * @param {Object} etat - Objet JSON, comme pour `ecrire()`
     * @returns {boolean} `true` si l'état est gardé
     *
     * @example
     * if (api.auth.joueur()) await api.memoire.ecrire(etat);
     * else api.memoire.mettreEnAttente(etat);
     */
    mettreEnAttente(etat) {
        const interactif = this.interactif();
        if (etat === null || typeof etat !== 'object' || Array.isArray(etat)) return false;
        if (!interactif || this.partage() || this.api.auth.joueur()) return false;
        try {
            globalThis.sessionStorage.setItem(ATTENTE, JSON.stringify({ interactif, etat }));
            return true;
        } catch (e) { return false; } // stockage indisponible ou plein
    }

    /**
     * Garde la mémoire de l'invité qui part se connecter (#688), pour le compte avec lequel il reviendra. Jamais bloquant.
     * @returns {Promise<void>}
     * @interne Réservé à {@link Auth}.
     */
    async garderPourLeCompte() {
        const joueur = this.api.auth.joueur();
        const interactif = this.interactif();
        if (joueur?.anonyme !== true || !interactif || this.partage()) return;
        try {
            const etat = await this.lire();
            if (etat) globalThis.sessionStorage.setItem(ATTENTE, JSON.stringify({ interactif, etat, invite: joueur.id }));
            else this.oublierAttente();
        } catch (e) { this.api.config.log('Mémoire de l’invité non gardée pour son compte', e); }
    }

    /**
     * Ce qui attend dans l'onglet pour cet interactif. La mémoire d'un invité n'est rendue qu'à un autre joueur, qui a un compte.
     * @returns {{etat: Object, invite: (string|undefined)}|null}
     * @private
     */
    garde(interactif) {
        if (this.partage()) return null;
        try {
            const garde = JSON.parse(globalThis.sessionStorage.getItem(ATTENTE) || 'null');
            if (!garde || garde.interactif !== interactif || !garde.etat || typeof garde.etat !== 'object') return null;
            if (!garde.invite) return garde;
            const joueur = this.api.auth.joueur();
            return joueur?.anonyme === false && joueur.id !== garde.invite ? garde : null;
        } catch (e) { return null; }
    }

    /** @private */
    gardeDUnInvite(interactif) {
        const garde = this.garde(interactif);
        return garde?.invite ? garde : null;
    }

    /**
     * Compte sans mémoire pour cet interactif : celle de l'invité qu'il était devient la sienne, ou null.
     * @private
     */
    async donnerAuCompte(cible) {
        const garde = this.gardeDUnInvite(cible.interactif);
        if (!garde) return null;
        try {
            const envoi = this.api.dejaVu.joindre(cible, garde.etat);
            await this.api.visiteurs.ecrireMemoire(cible.token, cible.interactif, envoi.etat);
            envoi.valider();
            this.oublierAttente();
        } catch (e) { this.api.config.log('Mémoire de l’invité non enregistrée pour son compte', e); } // au prochain passage
        return garde.etat;
    }

    /**
     * État gardé par {@link Memoire#mettreEnAttente} pour cet interactif, ou `null`. Il reste gardé : l'oublier une fois repris.
     * Pour un compte, aussi la mémoire de l'invité qu'il était avant de se connecter (#688) : même façon de les réunir.
     * @returns {Object|null}
     *
     * @example
     * const joueur = await api.auth.reprendre();
     * const attente = api.memoire.attente();
     * let etat = joueur ? await api.memoire.lire() : null;
     * if (attente) etat = reunir(etat, attente);          // au jeu de décider ce qui l'emporte
     * if (joueur && attente) {
     *     await api.memoire.ecrire(etat);
     *     api.memoire.oublierAttente();
     * }
     */
    attente() {
        return this.garde(this.interactif())?.etat ?? null;
    }

    /** Oublie l'état en attente (repris par le joueur). Sans effet s'il n'y en a pas. */
    oublierAttente() {
        try { globalThis.sessionStorage?.removeItem(ATTENTE); } catch (e) { /* stockage indisponible */ }
    }

    /**
     * Appareil partagé : rien n'y reste d'un visiteur à l'autre.
     * @private
     */
    partage() {
        return Boolean(this.api.poste?.actif) || this.api.contexte?.config?.modeBorne === true;
    }

    /**
     * Écrit les clés vues qui attendent, sans toucher à l'état du jeu, relu juste avant (voir {@link DejaVu}).
     * @private
     */
    async enregistrerVus(cible) {
        await this.enfiler(async () => {
            const { dejaVu } = this.api;
            if (!dejaVu.enAttente(cible)) return; // déjà parties avec l'écriture précédente
            const etat = await this.lireServeur(cible);
            const envoi = dejaVu.joindre(cible, etat ?? {});
            const remise = dejaVu.page(cible).remise > 0;
            if (!envoi.cles.length && !remise) return; // plus de place : l'état du jeu passe avant
            if (envoi.change) {
                // Rien d'autre à garder : pas de mémoire vide, `lire()` doit rendre null comme au premier passage
                if (!envoi.cles.length && etat === null) return this.effacerServeur(cible);
                await this.api.visiteurs.ecrireMemoire(cible.token, cible.interactif, envoi.etat);
            }
            envoi.valider();
        });
    }

    /**
     * Exécute les appels l'un après l'autre ; l'échec de l'un n'arrête pas les suivants.
     * @private
     */
    enfiler(appel) {
        const resultat = this.file.then(appel);
        this.file = resultat.catch(() => {});
        return resultat;
    }

    /** @private */
    async lireServeur(cible) {
        const { etat } = await this.api.visiteurs.memoire(cible.token, cible.interactif);
        const jeu = this.api.dejaVu.separer(cible, etat ?? null);
        // Seulement des clés vues : le jeu n'a encore rien écrit
        return jeu && jeu !== etat && Object.keys(jeu).length === 0 ? null : jeu;
    }

    /** @private */
    async effacerServeur(cible) {
        const envoi = this.api.dejaVu.joindre(cible, {});
        await this.api.visiteurs.effacerMemoire(cible.token, cible.interactif);
        envoi.cles.length = 0; // rien n'est gardé, même une clé marquée depuis : elle attend l'écriture suivante
        envoi.valider();
    }

    /**
     * Avant une première écriture sans lecture : `ecrire()` remplace tout, il faut savoir ce qui a déjà été vu. Une
     * réponse en erreur n'empêche pas le jeu d'écrire ; un réseau coupé, si (l'écriture échouerait de même).
     * @private
     */
    async lirePourGarderLesVus(cible) {
        try { await this.lireServeur(cible); } catch (e) { if (e instanceof NetworkError) throw e; }
    }

    /**
     * Interactif visé : celui demandé, celui du lancement, puis celui du manifeste.
     * @private
     */
    interactif(options = {}) {
        return options.interactif ?? this.api.contexte?.interactif?.id ?? this.api.configuration.manifest?.id ?? null;
    }

    /**
     * Joueur et interactif visés, ou null si l'un manque.
     * @returns {{token: string, interactif: string, joueur: string}|null}
     * @private
     */
    cible(options = {}) {
        const { token, id } = this.api.auth.joueur() ?? {};
        const interactif = this.interactif(options);
        return token && interactif ? { token, interactif, joueur: id ?? token } : null;
    }
}

export default Memoire;
