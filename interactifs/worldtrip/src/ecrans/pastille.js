/* Pastille d'un joueur : son avatar, sinon son initiale, cerclé de sa couleur (HUD, mission réussie, proposition, notifications). */
import { el } from '../affichage/dom.js';

/** `m` : membre de l'équipe (src/logique/equipe.js). Son nom est à dire à côté. */
export function pastilleJoueur(m, taille = 28) {
    const { avatar } = window.NavinumAPI ?? {};
    return el('span', { class: 'wt-equipe__pastille', style: `${couleurDuJoueur(m)}; --wt-pastille-taille: ${taille}px`, 'aria-hidden': 'true' },
        m.avatar && avatar ? avatar.element(m.avatar, { taille }) : el('span', { class: 'wt-equipe__initiale' }, m.initiale));
}

/** Style qui donne la couleur du joueur à un bloc (`--wt-couleur`). */
export const couleurDuJoueur = (m) => `--wt-couleur: var(--nv-joueur-${m.couleur})`;
