/**
 * Lecteur de badges USB en émulation clavier (#5) : il « tape » le numéro du badge puis Entrée, comme un clavier, mais
 * bien plus vite qu'une personne. C'est ce qui le distingue.
 *
 * - Une saisie dans un champ n'est jamais lue ni retenue : elle revient au champ.
 * - Une fois le badge reconnu, sa touche Entrée est retenue : elle n'active ni le bouton qui a le focus, ni la touche
 *   d'action d'un jeu. Les caractères du numéro, eux, passent : rien ne les distingue encore d'une vraie touche.
 *
 * @module rfid/LecteurUsb
 * @private
 */

/** Temps au plus entre deux touches d'un lecteur (ms) : 1 à 20 en général ; une personne met 80 ms et plus. */
export const ECART_MAX = 50;
/** Longueur d'un numéro de badge, séparateurs retirés : mêmes bornes que `App\Service\Badges`. */
export const NUMERO_MIN = 6;
export const NUMERO_MAX = 32;

/** Types d'`<input>` qui ne reçoivent pas de texte. */
const SANS_TEXTE = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'];
/** Touches qui accompagnent un caractère sans en être un. */
const MODIFICATEURS = ['Shift', 'CapsLock', 'NumLock'];

/**
 * Forme unique d'un numéro de badge (la même que côté serveur) : sans espaces, `:` ni `-`, en majuscules.
 * @param {*} numero
 * @returns {string|null} null si ce n'est pas un numéro de badge
 */
export function normaliser(numero) {
    const net = String(numero ?? '').replace(/[\s:-]+/g, '').toUpperCase();
    return /^[0-9A-F]+$/.test(net) && net.length >= NUMERO_MIN && net.length <= NUMERO_MAX ? net : null;
}

/**
 * Caractère d'un numéro pour une touche : '' pour un séparateur, null si la touche n'en fait pas partie.
 *
 * Un lecteur réglé en clavier américain sur un poste en AZERTY donne « &é" » pour « 123 » et « q » pour « a » : la place
 * de la touche (`code`) rend alors le bon caractère, et le même badge garde le même numéro.
 * @param {KeyboardEvent} e
 * @returns {string|null}
 */
export function caractere(e) {
    const touche = String(e.key ?? '');
    const code = String(e.code ?? '');
    if (/^[0-9a-f]$/i.test(touche)) return touche.toUpperCase();
    // « - » en AZERTY est aussi la touche du 6
    if (touche === ' ' || touche === ':' || (touche === '-' && code !== 'Digit6')) return '';
    const place = /^(?:Digit|Numpad)([0-9])$|^Key([A-F])$/.exec(code);
    return place ? place[1] ?? place[2] : null;
}

/** L'élément reçoit-il du texte ? */
function estUnChamp(cible) {
    const champ = cible && typeof cible.closest === 'function'
        ? cible.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') : null;
    return Boolean(champ) && !(champ.localName === 'input' && SANS_TEXTE.includes(champ.type));
}

/** Écoute du clavier à la recherche d'un badge. */
export class LecteurUsb {
    /**
     * @param {Window|null} fenetre
     * @param {function(string): void} surNumero - Reçoit le numéro lu, sous sa forme unique
     */
    constructor(fenetre, surNumero) {
        this.fenetre = fenetre;
        this.surNumero = surNumero;
        this.auClavier = (e) => this.surTouche(e);
        this.vider();
    }

    demarrer() {
        this.vider();
        // En capture sur la fenêtre : avant les boutons de la page et les commandes d'un jeu
        this.fenetre?.addEventListener?.('keydown', this.auClavier, true);
    }

    arreter() {
        this.vider();
        this.fenetre?.removeEventListener?.('keydown', this.auClavier, true);
    }

    /** @private */
    vider() {
        this.numero = '';
        this.derniere = -Infinity;
        this.lu = false;
    }

    /** @private */
    surTouche(e) {
        if (MODIFICATEURS.includes(e.key)) return;
        // Heure de la touche, et non celle où la page la traite : une page occupée ne fausse pas l'écart
        const maintenant = e.timeStamp;
        const enchaine = maintenant - this.derniere <= ECART_MAX;
        const cible = typeof e.composedPath === 'function' ? e.composedPath()[0] ?? e.target : e.target;
        // Une touche gardée enfoncée se répète aussi vite qu'un lecteur
        if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || estUnChamp(cible)) {
            this.vider();
            return;
        }
        if (e.key === 'Enter') {
            const numero = enchaine ? normaliser(this.numero) : null;
            // Certains lecteurs envoient deux fins de ligne : la seconde est retenue aussi
            const fin = numero !== null || (enchaine && this.lu);
            this.vider();
            if (!fin) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            this.derniere = maintenant;
            this.lu = true;
            if (numero) this.surNumero(numero);
            return;
        }
        const c = caractere(e);
        if (c === null) {
            this.vider();
            return;
        }
        this.numero = (enchaine && !this.lu ? this.numero : '') + c;
        this.lu = false;
        this.derniere = maintenant;
    }
}

export default LecteurUsb;
