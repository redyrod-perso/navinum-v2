import { NetworkError } from '../../core/Errors.js';

/**
 * Mémoire du joueur pour cet interactif (#176) : un petit état JSON (dernier niveau atteint, record personnel,
 * options…) gardé par Navinum, propre au joueur connecté et à l'interactif. Il suit le joueur d'un appareil à
 * l'autre et fonctionne en mode borne, où rien n'est conservé sur l'appareil.
 *
 * - L'état est un **objet JSON de 4 Ko au plus** ; `ecrire()` le **remplace** en entier.
 * - Navinum n'en lit pas le contenu : chaque interactif y met ce qu'il veut.
 * - Il est exporté et effacé avec les données du joueur (RGPD).
 * - Sans joueur connecté (ou sans interactif connu), rien n'est lu ni écrit : `lire()` rend `null`.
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
        return this.enfiler(() => this.lireServeur(cible));
    }

    /**
     * Remplace l'état du joueur connecté pour cet interactif.
     *
     * @param {Object} etat - Objet JSON, 4 Ko au plus
     * @param {Object} [options]
     * @param {string} [options.interactif] - UUID de l'interactif
     * @returns {Promise<Object|null>} l'état enregistré, ou `null` sans joueur (rien n'est enregistré)
     * @throws {NavinumAPIError} code `VALIDATION` (pas un objet, ou plus de 4 Ko)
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
            const reponse = await this.api.visiteurs.ecrireMemoire(cible.token, cible.interactif, envoi.etat);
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
        await this.enfiler(() => this.effacerServeur(cible));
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
     * Joueur et interactif visés, ou null si l'un manque.
     * @returns {{token: string, interactif: string, joueur: string}|null}
     * @private
     */
    cible(options = {}) {
        const { token, id } = this.api.auth.joueur() ?? {};
        const interactif = options.interactif ?? this.api.contexte?.interactif?.id ?? this.api.configuration.manifest?.id ?? null;
        return token && interactif ? { token, interactif, joueur: id ?? token } : null;
    }
}

export default Memoire;
