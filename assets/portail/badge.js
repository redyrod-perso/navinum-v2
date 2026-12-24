/* « Mon badge » dans le profil (#5), en mots. Calcul seulement. */

/**
 * Peut-on proposer d'activer un badge sur cet appareil ? Un lecteur USB ressemble à un clavier : la librairie le suppose présent
 * sur tout appareil à souris. On ne le croit que sur les écrans du musée (portail « sur place », #504) ; le NFC, lui, est sûr.
 * @param {Array<('usb'|'nfc')>} sources - `api.rfid.sources()`
 * @param {string} mode - mode du portail, `sur_place` ou `en_ligne`
 * @returns {boolean}
 */
export const lectureProposee = (sources, mode) => sources.includes('nfc') || (mode === 'sur_place' && sources.includes('usb'));

/** @param {?string} iso - date du prêt */
export function texteBadge(iso) {
    const date = iso ? new Date(iso) : null;
    if (!date || Number.isNaN(date.getTime())) return 'Badge actif.';
    const jour = date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const heure = date.toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', '\u00a0h\u00a0');
    return `Badge actif depuis le ${jour} à\u00a0${heure}.`;
}

/**
 * Consigne d'une étape de l'activation.
 * @param {('attente'|'illisible'|'envoi'|'ecriture')} etape - voir `api.rfid.activer()`
 * @param {Array<('usb'|'nfc')>} sources
 */
export function texteEtape(etape, sources) {
    const ou = sources.includes('usb') ? 'devant le lecteur' : 'contre le dos de ton téléphone';
    return {
        attente: `Passe ton badge ${ou}…`,
        illisible: `Badge mal lu : garde-le un peu plus longtemps ${ou}.`,
        envoi: 'Badge lu, enregistrement…',
        ecriture: 'Garde ton badge contre le téléphone, encore un instant…',
    }[etape];
}
