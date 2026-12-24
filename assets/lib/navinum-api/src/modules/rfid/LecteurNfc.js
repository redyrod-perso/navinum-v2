import { normaliser } from './LecteurUsb.js';

/**
 * Lecture et écriture d'un badge par **Web NFC** (#5) : Chrome sur Android, page en HTTPS, hors `<iframe>`. Complément du
 * lecteur USB : tous les badges ne sont pas lisibles par un téléphone.
 *
 * @module rfid/LecteurNfc
 * @private
 */

/** Type de l'enregistrement qui porte l'identifiant Navinum sur le badge. */
export const TYPE_IDENTIFIANT = 'application/vnd.navinum.badge';
/** Identifiant Navinum donné par le serveur (`App\Service\Badges`). */
const MOTIF_IDENTIFIANT = /^nvb1\.[0-9a-f]{32}$/;

/** Identifiant Navinum écrit sur le badge, ou null. */
function identifiantDe(message) {
    for (const e of message?.records ?? []) {
        if (e.recordType !== 'mime' || e.mediaType !== TYPE_IDENTIFIANT || !e.data) continue;
        const texte = new TextDecoder().decode(e.data);
        if (MOTIF_IDENTIFIANT.test(texte)) return texte;
    }
    return null;
}

/** Une lecture à la fois ; `demarrer()` est à appeler sur un geste du visiteur. */
export class LecteurNfc {
    /**
     * @param {Window|null} fenetre
     * @param {function({numero: string, identifiant: (string|null)}): void} surBadge
     * @param {function(): void} surIllisible - Badge vu mais illisible (autre technologie, sans numéro)
     */
    constructor(fenetre, surBadge, surIllisible) {
        this.fenetre = fenetre;
        this.surBadge = surBadge;
        this.surIllisible = surIllisible;
        this.lecture = null;
    }

    /** @returns {boolean} */
    possible() {
        const f = this.fenetre;
        return typeof f?.NDEFReader === 'function' && (!f.top || f.top === f);
    }

    /**
     * Ouvre la lecture (le navigateur demande l'accord du visiteur la première fois) ; déjà ouverte : la même.
     * @returns {Promise<void>} rejette avec l'erreur du navigateur (refus, NFC éteint)
     */
    demarrer() {
        if (this.lecture) return this.lecture.ouverte;
        const lecteur = new this.fenetre.NDEFReader();
        const controleur = new AbortController();
        const lecture = { lecteur, controleur, ouverte: null };
        this.lecture = lecture;
        const enCours = () => this.lecture === lecture;
        lecteur.onreading = ({ serialNumber, message }) => {
            if (!enCours()) return;
            const numero = normaliser(serialNumber);
            if (numero) this.surBadge({ numero, identifiant: identifiantDe(message) });
            else this.surIllisible();
        };
        lecteur.onreadingerror = () => { if (enCours()) this.surIllisible(); };
        lecture.ouverte = lecteur.scan({ signal: controleur.signal }).catch((e) => {
            if (enCours()) this.lecture = null; // un nouvel essai rouvrira la lecture
            throw e;
        });
        return lecture.ouverte;
    }

    /**
     * Écrit l'identifiant Navinum sur le badge présenté.
     * @param {string} identifiant
     * @param {AbortSignal} signal
     * @returns {Promise<void>}
     */
    async ecrire(identifiant, signal) {
        const lecteur = this.lecture?.lecteur ?? new this.fenetre.NDEFReader();
        await lecteur.write({
            records: [{ recordType: 'mime', mediaType: TYPE_IDENTIFIANT, data: new TextEncoder().encode(identifiant) }],
        }, { signal });
    }

    arreter() {
        const { lecture } = this;
        this.lecture = null;
        lecture?.controleur.abort();
    }
}

export default LecteurNfc;
