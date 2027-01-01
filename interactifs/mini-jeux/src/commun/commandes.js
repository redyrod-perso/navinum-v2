/*
 * Boutons à l'écran d'un mini-jeu qui se joue en marchant et en sautant : gauche et droite d'un côté, saut de l'autre. Toute la moitié de
 * l'écran répond, pas seulement le dessin du bouton. Montrés sur un écran tactile, ou dès qu'un doigt touche l'écran ; au clavier, rien.
 */
import { el, icone } from './elements.js';

/** Place entre les boutons et la scène, téléphone debout (pixels de l'écran). */
const ECART = 14;

/**
 * @param {HTMLElement} zone le cadre du jeu
 * @param {() => void} surChangement les boutons viennent d'apparaître : la scène change de taille
 */
export function creerCommandes(zone, surChangement) {
    const boutons = Object.fromEntries(['gauche', 'droite', 'saut'].map((nom) => [nom, el('div', { class: `mj-commande mj-commande--${nom}` }, icone(nom))]));
    let visible = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const element = el('div', { class: 'mj-commandes', 'aria-hidden': 'true', hidden: !visible }, Object.values(boutons));

    return {
        element,
        /** Hauteur gardée sous la scène : écran debout seulement ; couché, les boutons sont posés dans les coins. */
        reserve(largeur, hauteur) {
            if (!visible || hauteur <= largeur) return 0;
            return zone.getBoundingClientRect().bottom - boutons.gauche.getBoundingClientRect().top + ECART;
        },
        /** Commande sous un doigt. `avant` : la sienne jusque-là ; un pouce qui déborde ne change pas de côté. */
        lire(e, avant = null) {
            if (!visible) {
                if (e.pointerType === 'mouse') return null;
                visible = true;
                element.hidden = false;
                surChangement();
            }
            const [gauche, droite, saut] = ['gauche', 'droite', 'saut'].map((nom) => boutons[nom].getBoundingClientRect());
            if (avant === 'saut' || (!avant && e.clientX > (droite.right + saut.left) / 2)) return 'saut';
            return e.clientX < (gauche.right + droite.left) / 2 ? 'gauche' : 'droite';
        },
        allumer(tenues) {
            for (const [nom, bouton] of Object.entries(boutons)) bouton.classList.toggle('mj-commande--tenue', tenues.has(nom));
        },
    };
}
