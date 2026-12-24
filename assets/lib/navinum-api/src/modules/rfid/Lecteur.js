import { LecteurUsb } from './LecteurUsb.js';
import { LecteurNfc } from './LecteurNfc.js';

/**
 * Passage d'un badge devant un lecteur. **Interne à la librairie** : le numéro ne sort pas du module `rfid`, un jeu ne le
 * reçoit jamais.
 * @typedef {Object} PassageBadge
 * @property {('usb'|'nfc')} source
 * @property {string} numero - Numéro du badge, sous sa forme unique
 * @property {(string|null)} identifiant - Identifiant Navinum écrit sur le badge (Web NFC), ou null
 * @private
 */

/**
 * Le seul lecteur de badges de la page (#5) : il écoute le matériel tant que quelqu'un écoute, et remet chaque passage.
 * Une écoute **réservée** (activation d'un badge) reçoit seule les passages tant qu'elle dure.
 * @private
 */
export class Lecteur {
    /** @param {Window|null} fenetre */
    constructor(fenetre) {
        this.ecoutes = new Set();
        this.usb = new LecteurUsb(fenetre, (numero) => this.remettre('surBadge', { source: 'usb', numero, identifiant: null }));
        this.nfc = new LecteurNfc(fenetre,
            (passage) => this.remettre('surBadge', { source: 'nfc', ...passage }),
            () => this.remettre('surIllisible'));
    }

    /**
     * Écoute les passages. Le lecteur USB est écouté aussitôt ; le NFC l'est après `lecteur.nfc.demarrer()`.
     * @param {Object} ecoute
     * @param {function(PassageBadge): void} ecoute.surBadge
     * @param {function(): void} [ecoute.surIllisible]
     * @param {boolean} [ecoute.reservee=false]
     * @returns {function(): void} Arrêt de l'écoute
     */
    ecouter(ecoute) {
        if (!this.ecoutes.size) this.usb.demarrer();
        this.ecoutes.add(ecoute);
        return () => {
            if (!this.ecoutes.delete(ecoute) || this.ecoutes.size) return;
            this.usb.arreter();
            this.nfc.arreter();
        };
    }

    /** @private */
    remettre(methode, passage) {
        const ecoutes = [...this.ecoutes];
        const reservees = ecoutes.filter((e) => e.reservee);
        for (const ecoute of reservees.length ? reservees : ecoutes) {
            try { ecoute[methode]?.(passage); } catch (e) { /* une écoute en erreur ne bloque pas les autres */ }
        }
    }
}

export default Lecteur;
