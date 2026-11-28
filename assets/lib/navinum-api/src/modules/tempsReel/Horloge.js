/**
 * Horloge commune (#95) : l'heure du serveur, vue depuis l'appareil.
 *
 * Les échéances d'une partie sont publiées par le serveur en **absolu** (millisecondes depuis l'époque Unix ou
 * date ISO 8601). L'horloge d'un appareil peut avancer ou retarder de plusieurs secondes : `synchroniser()` mesure
 * ce décalage (heure du serveur corrigée de la moitié du temps d'aller-retour, meilleure de plusieurs mesures) ;
 * `maintenant()` et `restant()` en tiennent compte. Tous les joueurs voient ainsi le même temps restant.
 *
 * Jamais bloquant : sans synchronisation (serveur injoignable), le décalage reste 0 (horloge de l'appareil).
 *
 * @class
 * @example
 * await api.horloge.synchroniser();
 * const ms = api.horloge.restant(etat.echeance);   // temps restant, jamais négatif
 */
export class Horloge {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options={}]
     * @param {function(): number} [options.maintenantLocal] - Horloge de l'appareil (tests), défaut `Date.now`
     */
    constructor(api, options = {}) {
        this.api = api;
        this.local = options.maintenantLocal || (() => Date.now());
        /** Décalage mesuré (ms) : heure du serveur − heure de l'appareil. */
        this.decalage = 0;
        /** Une mesure a réussi. */
        this.synchronisee = false;
    }

    /**
     * Mesure le décalage avec l'horloge du serveur (`GET /api/horloge`). Ne lève jamais d'exception.
     *
     * @param {Object} [options={}]
     * @param {number} [options.mesures=3] - Nombre de mesures ; la plus rapide (aller-retour le plus court) est gardée
     * @returns {Promise<number>} Le décalage retenu (ms) ; 0 si aucune mesure n'a réussi
     */
    async synchroniser(options = {}) {
        const mesures = Math.max(1, options.mesures || 3);
        let meilleure = null;
        for (let i = 0; i < mesures; i++) {
            const depart = this.local();
            let reponse;
            try {
                reponse = await this.api.horlogeServeur.lire();
            } catch (e) {
                this.api.config.log('Horloge du serveur injoignable', e);
                continue;
            }
            const arrivee = this.local();
            if (!reponse || !Number.isFinite(reponse.maintenant)) continue;
            const allerRetour = arrivee - depart;
            if (meilleure === null || allerRetour < meilleure.allerRetour) {
                meilleure = { allerRetour, decalage: Math.round(reponse.maintenant + allerRetour / 2 - arrivee) };
            }
        }
        if (meilleure) {
            this.decalage = meilleure.decalage;
            this.synchronisee = true;
        }
        return this.decalage;
    }

    /** Heure du serveur estimée (ms depuis l'époque Unix). @returns {number} */
    maintenant() {
        return this.local() + this.decalage;
    }

    /**
     * Temps restant avant une échéance absolue.
     * @param {number|string|Date} echeance - Millisecondes depuis l'époque Unix, date ISO 8601 ou `Date`
     * @returns {number} Millisecondes restantes (0 si l'échéance est passée ou illisible)
     */
    restant(echeance) {
        const ms = echeance instanceof Date ? echeance.getTime() : (typeof echeance === 'number' ? echeance : Date.parse(echeance));
        return Number.isFinite(ms) ? Math.max(0, ms - this.maintenant()) : 0;
    }

    /**
     * Temps écoulé depuis un instant absolu (ex. le début d'une partie).
     * @param {number|string|Date} instant
     * @returns {number} Millisecondes écoulées (0 si l'instant est futur ou illisible)
     */
    ecoule(instant) {
        const ms = instant instanceof Date ? instant.getTime() : (typeof instant === 'number' ? instant : Date.parse(instant));
        return Number.isFinite(ms) ? Math.max(0, this.maintenant() - ms) : 0;
    }
}

export default Horloge;
