/*
 * Écran d'exploration : la scène 3D en plein écran (place laissée par le bandeau), avec par-dessus, en HTML, le titre
 * de la destination, le rappel des touches (ordinateur) et le joystick (tactile). Le canvas est une image décrite.
 */
import { el } from '../affichage/dom.js';
import { etatLocal } from '../etat.js';

export const DESCRIPTION_SCENE = 'Place du marché au bord de la mer : façades blanches et arcade au nord, fontaine au '
    + 'centre, quatre étals sous des parasols rayés (poissons, citrons, olives, épices), la mer au sud. '
    + 'Votre personnage est au premier plan, face à la fontaine.';

/** Construit l'écran ; rend { racine, canvas, zone, joystick, ips }. */
export function ecranExploration() {
    const titre = etatLocal.config.titre || etatLocal.nom;
    const canvas = el('canvas', { class: 'wt-canvas', role: 'img', 'aria-label': DESCRIPTION_SCENE });
    const joystick = el('div', { class: 'wt-joystick', 'aria-hidden': 'true', hidden: true },
        el('div', { class: 'wt-joystick__bouton' }));
    const ips = etatLocal.afficherIps ? el('p', { class: 'wt-ips', 'aria-hidden': 'true' }, '…') : null;
    const touches = el('p', { class: 'wt-touches nv-petit' },
        'ZQSD ou flèches : se déplacer · Maj : courir · souris (bouton enfoncé) : caméra · molette : zoom');
    const zone = el('div', { class: 'wt-scene' }, canvas, joystick);
    const racine = el('section', { class: 'wt-jeu', 'aria-label': titre },
        zone,
        el('header', { class: 'wt-hud' }, el('h1', { class: 'wt-hud__titre' }, titre), ips),
        touches);
    return { racine, canvas, zone, joystick, ips };
}
