/*
 * Appel d'attention (#322) : un bouton qui devient utile se signale (contour net, quelques pulsations), puis se tait.
 *
 * Une « occasion » est identifiée par une clé (objet à portée, porte ouverte, premier message reçu…). L'appel part à
 * chaque nouvelle occasion, s'éteint dès que le joueur a agi, et ne repart pas pour la même occasion ; il repart à la
 * suivante (autre objet, retour devant l'objet après s'en être éloigné). L'animation elle-même ne tourne que quelques
 * cycles (CSS) : jamais en boucle.
 */

/** Suivi des occasions d'un bouton. */
export function suiviAttention() {
    let cle = null;
    let eteinte = false;
    return {
        /**
         * L'occasion du moment (`null` : plus rien à faire). Rend `{ appel, nouvelle }` : le bouton doit-il appeler, et
         * l'occasion vient-elle de changer (l'animation repart du début).
         */
        occasion(nouvelle) {
            if (nouvelle == null) {
                const avait = cle !== null;
                cle = null;
                eteinte = false;
                return { appel: false, nouvelle: avait };
            }
            if (nouvelle !== cle) {
                cle = nouvelle;
                eteinte = false;
                return { appel: true, nouvelle: true };
            }
            return { appel: !eteinte, nouvelle: false };
        },
        /** Le joueur a agi : l'appel s'éteint pour cette occasion. */
        agi() {
            eteinte = true;
        },
        get cle() {
            return cle;
        },
    };
}

/** Classe CSS de l'appel (contour d'accent ; pulsations seulement sans `prefers-reduced-motion`). */
export const CLASSE_ATTENTION = 'ao-attention';

/** Applique l'état d'un suivi à un bouton : la classe, relancée du début à chaque nouvelle occasion. */
export function appliquerAttention(bouton, { appel, nouvelle }) {
    if (!bouton) return;
    if (nouvelle || !appel) bouton.classList.remove(CLASSE_ATTENTION);
    if (appel) {
        if (nouvelle) void bouton.offsetWidth; // relance l'animation CSS
        bouton.classList.add(CLASSE_ATTENTION);
    }
}
