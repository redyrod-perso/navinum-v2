/*
 * Dessins embarqués du pack « voyage » (#361) : marchandises, drapeaux et emblèmes des zones, docker. SVG simples,
 * dessinés pour le jeu (aucune ressource en ligne, aucun dessin d'un tiers : voir « Crédits » dans le README).
 *
 * - Marchandises : choisies d'après l'emoji `icone` de l'objet (configuration) ; une image de la médiathèque passe
 *   avant, un emoji sans dessin reste affiché tel quel. Le dessin ne dit rien de la zone (ni drapeau, ni pays).
 * - Zones : d'après l'identifiant de la zone. Drapeau d'époque (vers 1880) pour un État souverain ; pour une colonie,
 *   un **emblème neutre** dans un cartouche (paysage ou plante, jamais un drapeau colonial ni une marchandise du jeu).
 * - Les dessins ont leurs propres couleurs (lisibles sur les deux thèmes) ; le docker prend la couleur du joueur
 *   (`currentColor`) et la couleur du texte du thème.
 *
 * Ces chaînes sont des constantes du jeu : elles seules passent par `svg()` (jamais un texte de la configuration).
 */

const parchemin = (contenu) => `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="29" height="29" rx="5" fill="#f5edd9" stroke="#7a5a26" stroke-width="1.2"/>${contenu}</svg>`;

/** Marchandises : clé → dessin (étiquette de caisse, 32 × 32). */
export const MARCHANDISES = {
    cafe: parchemin(`<g transform="rotate(-28 11 16)"><ellipse cx="11" cy="16" rx="5.6" ry="8.2" fill="#6f3b18"/><path d="M11 8.4c-2.6 3-2.6 12.2 0 15.2" stroke="#2e1606" stroke-width="1.7" fill="none"/></g><g transform="rotate(24 21.5 16)"><ellipse cx="21.5" cy="16" rx="5.6" ry="8.2" fill="#93532a"/><path d="M21.5 8.4c2.6 3 2.6 12.2 0 15.2" stroke="#2e1606" stroke-width="1.7" fill="none"/></g>`),
    cacao: parchemin(`<path d="M16 4.5c6 2.8 8.6 7.4 8.6 11.8S22 25 16 28c-6-3-8.6-7.3-8.6-11.7S10 7.3 16 4.5z" fill="#c0702a" stroke="#6b3410" stroke-width="1.3"/><path d="M16 5.5v21.6M12.2 7.4c-1.7 5.6-1.7 13 0 18.4M19.8 7.4c1.7 5.6 1.7 13 0 18.4" stroke="#6b3410" stroke-width="1.1" fill="none"/><path d="M16 4.6l-1.2-2.4h2.4z" fill="#4d6b1f"/>`),
    the: parchemin(`<path d="M16 28.5V11" stroke="#3d5c1e" stroke-width="1.6"/><path d="M16 11.5c-1.2-4.6.6-7.6 3-8.6 1.1 3-.2 6.6-3 8.6z" fill="#7ab53e"/><path d="M16 17.5c-5 .2-8.2-2.6-9.2-5.6 4.2-1.2 8 .8 9.2 5.6z" fill="#4f8a2b"/><path d="M16 22c5 .2 8.2-2.6 9.2-5.6-4.2-1.2-8 .8-9.2 5.6z" fill="#3f7a23"/><path d="M16 26.2c-4 .8-7-.8-8.2-3.2 3.2-1 6.2 0 8.2 3.2z" fill="#5f9a30"/>`),
    soie: parchemin(`<rect x="9" y="4" width="14" height="3.4" rx="1.2" fill="#8a5a2b"/><rect x="9" y="24.6" width="14" height="3.4" rx="1.2" fill="#8a5a2b"/><rect x="11" y="7.4" width="10" height="17.2" fill="#f3d98a"/><path d="M11 9.6h10M11 12.2h10M11 14.8h10M11 17.4h10M11 20h10M11 22.6h10" stroke="#c99a35" stroke-width=".9"/><path d="M21 19c3 .6 4.6 2.6 4.4 5-.2 2-2 3.4-1 5" stroke="#d9b24a" stroke-width="1.2" fill="none" stroke-linecap="round"/>`),
    poivre: parchemin(`<path d="M8.4 14c-1.6 4-2 8.6-.6 12.4.5 1.4 1.8 2.2 3.2 2.2h10c1.4 0 2.7-.8 3.2-2.2 1.4-3.8 1-8.4-.6-12.4z" fill="#c9a66b" stroke="#7a5a26" stroke-width="1.1"/><path d="M10 18.5h12M9.4 22.5h13.2M10 26h12" stroke="#a8844a" stroke-width=".9" stroke-dasharray="1.4 1.2"/><ellipse cx="16" cy="14" rx="7.8" ry="2.6" fill="#3a2a1c"/><g fill="#1f1a17"><circle cx="12" cy="12.6" r="1.7"/><circle cx="15" cy="11.2" r="1.7"/><circle cx="18.2" cy="11.6" r="1.7"/><circle cx="20.6" cy="13" r="1.6"/><circle cx="13.6" cy="9" r="1.6"/><circle cx="16.8" cy="8.4" r="1.6"/><circle cx="16" cy="13.6" r="1.6"/></g><g fill="#8a8178"><circle cx="14.5" cy="10.6" r=".55"/><circle cx="17.6" cy="11" r=".55"/><circle cx="16.3" cy="7.8" r=".55"/></g>`),
    indigo: parchemin(`<path d="M5 12l11-6 11 6v10.5l-11 6-11-6z" fill="#1f2f7a"/><path d="M5 12l11-6 11 6-11 6z" fill="#4258b8"/><path d="M16 18v10.5" stroke="#0f1a4d" stroke-width="1.2"/><path d="M9 13.5l3-1.6M18 9.5l3 1.6M15 14.6l2.4-1.2" stroke="#8fa2ec" stroke-width="1" stroke-linecap="round"/>`),
    sucre: parchemin(`<path d="M16 3.4c2 0 3.2 2 4 5l4 18c.3 1.2-.6 2.1-1.8 2.1H9.8c-1.2 0-2.1-.9-1.8-2.1l4-18c.8-3 2-5 4-5z" fill="#fdfcf7" stroke="#8d8d86" stroke-width="1.1"/><path d="M10.8 14.5h10.4l2.8 12c.3 1.2-.6 2.1-1.8 2.1H9.8c-1.2 0-2.1-.9-1.8-2.1z" fill="#2c4f9e"/><path d="M10.6 15.2h10.8" stroke="#6b4a2b" stroke-width="1.3"/><path d="M14 6.4c-.6 1.6-1 3.4-1.2 5.2" stroke="#e2e0d6" stroke-width="1" stroke-linecap="round"/>`),
    rhum: parchemin(`<path d="M13.8 6h4.4v4.2c3 1.8 4.2 4 4.2 7v10c0 1.2-.8 2-2 2h-8.8c-1.2 0-2-.8-2-2v-10c0-3 1.2-5.2 4.2-7z" fill="#5a2d0c" stroke="#2a1405" stroke-width="1"/><rect x="10.6" y="18" width="10.8" height="7" rx="1" fill="#f1e3b5"/><path d="M12.5 21.5h7" stroke="#8a5a2b" stroke-width="1.2"/><rect x="13.4" y="2.6" width="5.2" height="3.8" rx=".6" fill="#a0782b"/>`),
    arachide: parchemin(`<g transform="rotate(32 16 16)"><path d="M16 3.6c4.2 0 6.4 3 6.4 6.2 0 2-1.2 3.2-1.2 5.4s2.2 3.2 2.2 6.4c0 4.2-3.2 7.2-7.4 7.2s-7.4-3-7.4-7.2c0-3.2 2.2-4.2 2.2-6.4s-1.2-3.4-1.2-5.4c0-3.2 2.2-6.2 6.4-6.2z" fill="#d9b071" stroke="#8a6631" stroke-width="1.3"/><path d="M11 9h10M10.6 12.4h10.8M10.4 19.6h11.2M10.2 23h11.6" stroke="#b08a4c" stroke-width="1" stroke-dasharray="1.6 1.4"/></g>`),
    gomme: parchemin(`<path d="M11 5.5c3 5 6 8.2 6 12.2a6 6 0 0 1-12 0c0-4 3-7.2 6-12.2z" fill="#d98a1f" stroke="#8a4f0c" stroke-width="1"/><path d="M22.5 11c2 3 4 5.2 4 8.2a4 4 0 0 1-8 0c0-3 2-5.2 4-8.2z" fill="#eaa93a" stroke="#8a4f0c" stroke-width="1"/><path d="M18.5 22.5c1.5 2 3 3.4 3 5.2a3 3 0 0 1-6 0c0-1.8 1.5-3.2 3-5.2z" fill="#c9741a" stroke="#8a4f0c" stroke-width="1"/><ellipse cx="9" cy="16.5" rx="1.2" ry="2" fill="#fbe2b0"/><ellipse cx="21.3" cy="18.2" rx=".9" ry="1.5" fill="#fbe2b0"/>`),
    coton: parchemin(`<path d="M16 29.5v-5" stroke="#6b4a2b" stroke-width="2"/><path d="M7.5 21.5l8.5 4 8.5-4-3 5.4h-11z" fill="#7a5230"/><g fill="#ffffff" stroke="#a7a39a" stroke-width="1"><circle cx="10.5" cy="15" r="5.6"/><circle cx="21.5" cy="15" r="5.6"/><circle cx="16" cy="9.6" r="5.6"/><circle cx="16" cy="18.6" r="6"/></g>`),
    tabac: parchemin(`<path d="M16 29c-8-4-11.2-11-9.2-17.8 1.8-4 5.8-7.2 9.2-8.2 3.4 1 7.4 4.2 9.2 8.2 2 6.8-1.2 13.8-9.2 17.8z" fill="#c4902e" stroke="#7a4f12" stroke-width="1.1"/><path d="M16 29V5.4M16 12l-5-3.2M16 12l5-3.2M16 18l-6-3.2M16 18l6-3.2M16 24l-5-3M16 24l5-3" stroke="#7a4f12" stroke-width="1.1" fill="none"/>`),
    riz: parchemin(`<path d="M4.6 16.6h22.8c0 6.4-5 11.4-11.4 11.4S4.6 23 4.6 16.6z" fill="#3a6db3" stroke="#1d3c6e" stroke-width="1.1"/><path d="M5.6 16.6c1-6 5.2-9.2 10.4-9.2s9.4 3.2 10.4 9.2z" fill="#fdfcf4" stroke="#b9b6a5" stroke-width="1"/><path d="M10 13l1.4-.6M14.5 11l1.4.4M19.5 12.4l1.2.8M12 15l1.4.2M17 14.6l1.4-.4M21.6 15.2l1.2.2" stroke="#c9c5b2" stroke-width="1" stroke-linecap="round"/><path d="M7.6 21.6h16.8" stroke="#9fc0ee" stroke-width="1.1"/>`),
    ble: parchemin(`<path d="M16 29.5V9" stroke="#a8781f" stroke-width="1.7"/><g fill="#e3b247" stroke="#9a6f1c" stroke-width=".8"><ellipse cx="13.4" cy="11" rx="2.1" ry="3.3" transform="rotate(-25 13.4 11)"/><ellipse cx="18.6" cy="11" rx="2.1" ry="3.3" transform="rotate(25 18.6 11)"/><ellipse cx="13.2" cy="15.6" rx="2.1" ry="3.3" transform="rotate(-25 13.2 15.6)"/><ellipse cx="18.8" cy="15.6" rx="2.1" ry="3.3" transform="rotate(25 18.8 15.6)"/><ellipse cx="13.4" cy="20.2" rx="2.1" ry="3.3" transform="rotate(-25 13.4 20.2)"/><ellipse cx="18.6" cy="20.2" rx="2.1" ry="3.3" transform="rotate(25 18.6 20.2)"/><ellipse cx="16" cy="7.2" rx="1.9" ry="3" /></g><path d="M16 4V1.8M12.4 8.6l-2-3.4M19.6 8.6l2-3.4" stroke="#b8862b" stroke-width=".9"/>`),
    lin: parchemin(`<path d="M10 29l2-15M16 29V11M22 29l-2-13" stroke="#4d7a2a" stroke-width="1.4" fill="none"/><g fill="#4f7fd6" stroke="#2c5aa8" stroke-width=".6"><circle cx="12" cy="10.4" r="2.2"/><circle cx="9.4" cy="12.4" r="2.2"/><circle cx="14.6" cy="12.4" r="2.2"/><circle cx="10.4" cy="15.2" r="2.2"/><circle cx="13.6" cy="15.2" r="2.2"/><circle cx="20.4" cy="6.4" r="2.2"/><circle cx="17.8" cy="8.4" r="2.2"/><circle cx="23" cy="8.4" r="2.2"/><circle cx="18.8" cy="11.2" r="2.2"/><circle cx="22" cy="11.2" r="2.2"/></g><circle cx="12" cy="13" r="1.2" fill="#f3d34a"/><circle cx="20.4" cy="9" r="1.2" fill="#f3d34a"/>`),
};

/** Emoji de la configuration (`icone`) → dessin. */
const PAR_ICONE = {
    '☕': 'cafe', '🍫': 'cacao', '🍵': 'the', '🧵': 'soie', '🫙': 'poivre', '🔵': 'indigo', '🍬': 'sucre', '🥃': 'rhum',
    '🥜': 'arachide', '🌳': 'gomme', '☁️': 'coton', '☁': 'coton', '🍂': 'tabac', '🍚': 'riz', '🌾': 'ble', '🪢': 'lin',
};

/** Dessin d'une marchandise d'après son emoji, ou null. */
export function dessinMarchandise(icone) {
    const cle = PAR_ICONE[icone] ?? PAR_ICONE[String(icone ?? '').replace(/️/g, '')];
    return cle ? MARCHANDISES[cle] : null;
}

const drapeau = (contenu) => `<svg viewBox="0 0 30 20" aria-hidden="true" focusable="false">${contenu}<rect x=".5" y=".5" width="29" height="19" fill="none" stroke="#3a3328" stroke-opacity=".55"/></svg>`;
const cartouche = (contenu) => `<svg viewBox="0 0 30 20" aria-hidden="true" focusable="false"><rect x=".7" y=".7" width="28.6" height="18.6" rx="4" fill="#efe5cc" stroke="#7a5a26" stroke-width="1.2"/>${contenu}</svg>`;

/**
 * Zones (identifiant de la configuration) → drapeau ou emblème (30 × 20). Vers 1880 :
 * - États : Brésil (Empire, losange et armes simplifiées), Chine (Qing : fanion triangulaire jaune au dragon), Russie
 *   (pavillon marchand blanc, bleu, rouge, celui des navires de commerce), États-Unis (étoiles simplifiées), Égypte
 *   (khédivat : trois croissants et étoiles), Argentine ;
 * - colonies, emblème neutre dans un cartouche : Antilles (palmier sur la mer), Sénégal (baobab), Inde (lotus),
 *   Indochine (pitons calcaires sur une baie), La Réunion (volcan) ; Dahomey, royaume indépendant : le lion, emblème
 *   du roi Glèlè.
 */
export const ZONES = {
    bresil: drapeau(`<rect width="30" height="20" fill="#2a8a3e"/><path d="M15 2.2l12 7.8-12 7.8L3 10z" fill="#f5c400"/><path d="M12.6 6.6h4.8v4c0 1.8-1.2 2.8-2.4 3.4-1.2-.6-2.4-1.6-2.4-3.4z" fill="#2a8a3e" stroke="#ffffff" stroke-width=".8"/><path d="M12.8 6.2l.9-1.6 1.3.9 1.3-.9.9 1.6z" fill="#b8921f"/>`),
    chine: `<svg viewBox="0 0 30 20" aria-hidden="true" focusable="false"><path d="M1 1L29 10 1 19z" fill="#f4c62a" stroke="#9a7710" stroke-width="1"/><path d="M3.5 13.5c2.6-3.6 5 .8 7.6-2.6s4.4.6 6.4-.6" stroke="#2556a8" stroke-width="1.9" fill="none" stroke-linecap="round"/><circle cx="5" cy="6" r="1.9" fill="#d23a2a"/></svg>`,
    russie: drapeau(`<rect width="30" height="6.7" fill="#ffffff"/><rect y="6.7" width="30" height="6.6" fill="#2556a8"/><rect y="13.3" width="30" height="6.7" fill="#d23a2a"/>`),
    'etats-unis': drapeau(`<rect width="30" height="20" fill="#ffffff"/><path d="M0 0h30v1.54H0zM0 3.08h30v1.54H0zM0 6.15h30v1.54H0zM0 9.23h30v1.54H0zM0 12.31h30v1.54H0zM0 15.38h30v1.54H0zM0 18.46h30V20H0z" fill="#c4283a"/><rect width="13" height="10.8" fill="#2a3e7a"/><g fill="#ffffff"><circle cx="2.4" cy="2.4" r=".8"/><circle cx="5.2" cy="2.4" r=".8"/><circle cx="8" cy="2.4" r=".8"/><circle cx="10.8" cy="2.4" r=".8"/><circle cx="3.8" cy="5.4" r=".8"/><circle cx="6.6" cy="5.4" r=".8"/><circle cx="9.4" cy="5.4" r=".8"/><circle cx="2.4" cy="8.4" r=".8"/><circle cx="5.2" cy="8.4" r=".8"/><circle cx="8" cy="8.4" r=".8"/><circle cx="10.8" cy="8.4" r=".8"/></g>`),
    egypte: drapeau(`<rect width="30" height="20" fill="#c4283a"/><g fill="#ffffff"><path d="M7.4 3.4a3.4 3.4 0 1 0 0 6.4 2.8 2.8 0 1 1 0-6.4z"/><path d="M15.4 9.4a3.4 3.4 0 1 0 0 6.4 2.8 2.8 0 1 1 0-6.4z"/><path d="M23.4 3.4a3.4 3.4 0 1 0 0 6.4 2.8 2.8 0 1 1 0-6.4z"/><circle cx="9.4" cy="6.6" r="1"/><circle cx="17.4" cy="12.6" r="1"/><circle cx="25.4" cy="6.6" r="1"/></g>`),
    argentine: drapeau(`<rect width="30" height="20" fill="#74acdf"/><rect y="6.7" width="30" height="6.6" fill="#ffffff"/><circle cx="15" cy="10" r="2.4" fill="#f6b40e" stroke="#85340a" stroke-width=".5"/>`),
    antilles: cartouche(`<path d="M3 15.5c2-1.4 4-1.4 6 0s4 1.4 6 0 4-1.4 6 0 4 1.4 6 0" stroke="#2c6fb3" stroke-width="1.4" fill="none"/><path d="M14 14.6c.4-3 1.6-6 3.8-8.4" stroke="#7a4f1e" stroke-width="1.5" fill="none"/><path d="M17.8 6.2c-2.6-1.4-5-1-6.4.4M17.8 6.2c2.4-1.8 5-1.6 6.6-.2M17.8 6.2c-.8-2.2-.2-3.6 1-4.4M17.8 6.2c-1.6 1-2.6 2.8-2.8 4.6M17.8 6.2c2 .6 3.4 2 4 3.8" stroke="#3f8a2b" stroke-width="1.6" fill="none" stroke-linecap="round"/>`),
    senegal: cartouche(`<path d="M3 16.4h24" stroke="#a8823e" stroke-width="1.2"/><path d="M12.6 16.4c.6-3 .6-6-.2-8h4.2c-.8 2-.8 5-.2 8z" fill="#7a5230"/><path d="M14.5 8.6c-4.6.6-8.2-.6-8.6-2.4.6-2 5-3.4 8.6-3.2 3.6-.2 8 1.2 8.6 3.2-.4 1.8-4 3-8.6 2.4z" fill="#4f7d2a"/><path d="M12.6 8.4l-3-2.2M16.4 8.4l3-2.2" stroke="#7a5230" stroke-width="1.1"/>`),
    inde: cartouche(`<g fill="#e88aa8" stroke="#a8466a" stroke-width=".7"><path d="M15 15.4c-1.6-2.6-1.6-6.6 0-10 1.6 3.4 1.6 7.4 0 10z"/><path d="M15 15.4c-3-1-4.8-3.8-5-7.2 3 1 5 3.8 5 7.2z"/><path d="M15 15.4c3-1 4.8-3.8 5-7.2-3 1-5 3.8-5 7.2z"/><path d="M15 15.6c-3.6.2-6.4-1.4-7.6-3.6 3-.8 6 .6 7.6 3.6z"/><path d="M15 15.6c3.6.2 6.4-1.4 7.6-3.6-3-.8-6 .6-7.6 3.6z"/></g><path d="M7 16.8h16" stroke="#3f8a2b" stroke-width="1.3" stroke-linecap="round"/>`),
    indochine: cartouche(`<path d="M3.4 14.6c0-4 1.4-8.6 3.2-8.6s2.4 4 2.6 8.6zM9.2 14.6c.2-3 1.6-6.4 3.2-6.4s2.2 3.4 2.4 6.4zM15.8 14.6c.4-5 2-10 4-10s3 5 3.4 10zM22.8 14.6c.2-2.4 1.4-4.6 2.6-4.6s1.4 2.2 1.4 4.6z" fill="#3f6b3a"/><path d="M3 16.4c2-1 4-1 6 0s4 1 6 0 4-1 6 0 4 1 6 0" stroke="#2c6fb3" stroke-width="1.3" fill="none"/>`),
    reunion: cartouche(`<path d="M3.4 16.6l7.4-9.4h8.4l7.4 9.4z" fill="#7a5a3a"/><path d="M10.8 7.2h8.4l-1.4 1.8h-5.6z" fill="#e2622a"/><path d="M14.4 6c-1-1.6.6-2.6-.4-4.2M16.4 6c1-1.4-.4-2.4.6-3.8" stroke="#8d8d86" stroke-width="1.1" fill="none" stroke-linecap="round"/>`),
    dahomey: cartouche(`<circle cx="15" cy="10" r="6.6" fill="#d08a2a"/><g fill="#d08a2a"><circle cx="15" cy="3" r="1.6"/><circle cx="20" cy="5" r="1.6"/><circle cx="22" cy="10" r="1.6"/><circle cx="20" cy="15" r="1.6"/><circle cx="15" cy="17" r="1.6"/><circle cx="10" cy="15" r="1.6"/><circle cx="8" cy="10" r="1.6"/><circle cx="10" cy="5" r="1.6"/></g><circle cx="12.2" cy="7.2" r="1.4" fill="#f0c766" stroke="#8a5a1a" stroke-width=".5"/><circle cx="17.8" cy="7.2" r="1.4" fill="#f0c766" stroke="#8a5a1a" stroke-width=".5"/><circle cx="15" cy="10.4" r="4" fill="#f0c766"/><ellipse cx="15" cy="12" rx="1.8" ry="1.3" fill="#fbe2b0"/><path d="M14.3 11.2h1.4l-.7.8z" fill="#3a2a14"/><circle cx="13.5" cy="9.4" r=".7" fill="#3a2a14"/><circle cx="16.5" cy="9.4" r=".7" fill="#3a2a14"/><path d="M14 12.2l1 .8 1-.8" stroke="#3a2a14" stroke-width=".8" fill="none"/>`),
};

/** Drapeau ou emblème d'une zone, ou null (zone ajoutée par le musée sans dessin : sa lettre suffit). */
export function dessinZone(id) {
    return ZONES[id] ?? null;
}

/**
 * Docker (24 × 32) : casquette et maillot à la couleur du joueur (`currentColor`), tête, bras et jambes à la couleur du
 * texte du thème. `bot` : maillot rayé (marinière). Membres animés par CSS (marche, échelle, poussée).
 */
export function dessinDocker(bot = false) {
    const rayures = bot ? '<path class="en-perso__rayures" d="M6.2 14.6h11.6M6.2 17.8h11.6M6.2 21h11.6"/>' : '';
    return `<svg class="en-perso" viewBox="0 0 24 32" aria-hidden="true" focusable="false">`
        + '<path class="en-perso__membre en-perso__jambe en-perso__jambe--g" d="M10.4 22.5l-1.6 8"/>'
        + '<path class="en-perso__membre en-perso__jambe en-perso__jambe--d" d="M13.6 22.5l1.6 8"/>'
        + '<path class="en-perso__membre en-perso__bras en-perso__bras--g" d="M6.6 13.4l-2.6 7"/>'
        + '<path class="en-perso__membre en-perso__bras en-perso__bras--d" d="M17.4 13.4l2.6 7"/>'
        + `<rect class="en-perso__maillot" x="5.2" y="11.2" width="13.6" height="12.4" rx="3.4"/>${rayures}`
        + '<circle class="en-perso__tete" cx="12" cy="7.2" r="3.9"/>'
        + '<path class="en-perso__casquette" d="M7.8 6.4a4.2 3.8 0 0 1 8.4 0h2.6v1.5H7.8z"/>'
        + '</svg>';
}
