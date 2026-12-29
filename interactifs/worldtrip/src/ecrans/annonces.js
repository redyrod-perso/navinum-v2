/*
 * Mission proposée à l'équipe et nouvelle mission (#769), par-dessus la scène, sans arrêter le jeu. Textes : src/logique/annonces.js.
 * - Carte de la proposition : le leader a ses deux boutons ; chez les autres, elle est sous « À faire », sans rien à faire.
 * - Bandeau « Nouvelle mission » : quelques secondes, ou jusqu'à ce qu'on le touche.
 */
import { el } from '../affichage/dom.js';
import { GARDE } from './panneau.js';
import { couleurDuJoueur, pastilleJoueur } from './pastille.js';

/**
 * `quitter()` : rend le focus à la scène. Rend { noeud (carte du leader), attente (celle des autres), montrer(p) } ; `p` = { titre, resume, qui, suite,
 * par (membre), lancer(), refuser() } (promesses ; `lancer` null : ce n'est pas à moi de décider), ou null : cachées.
 */
export function carteProposition({ quitter }) {
    const noeud = el('section', { class: 'wt-proposition', 'aria-label': 'Mission proposée', hidden: true });
    const attente = el('section', { class: 'wt-proposition wt-proposition--attente', 'aria-label': 'Mission proposée', hidden: true });
    let affichee = '';
    let depuis = 0;
    // Elle arrive sous le doigt qui tient le joystick : un toucher aussitôt ne répond pas
    noeud.addEventListener('click', (e) => {
        if (performance.now() - depuis < GARDE) e.stopPropagation();
    }, true);
    const bouton = (texte, classe, action) => el('button', {
        type: 'button', class: `nv-bouton${classe}`, onpointerdown: (e) => e.preventDefault(),
        onclick: async () => {
            if (noeud.getAttribute('aria-busy') === 'true') return;
            noeud.setAttribute('aria-busy', 'true');
            await action();
            noeud.removeAttribute('aria-busy');
        },
    }, texte);
    return {
        noeud,
        attente,
        montrer(p) {
            const cle = p ? JSON.stringify([p.titre, p.resume, p.qui, p.suite, p.par, Boolean(p.lancer)]) : '';
            if (cle === affichee) return;
            affichee = cle;
            const focus = noeud.contains(document.activeElement);
            noeud.hidden = !p?.lancer;
            attente.hidden = !p || Boolean(p.lancer);
            if (p) {
                const carte = p.lancer ? noeud : attente;
                if (p.lancer) depuis = performance.now();
                carte.setAttribute('style', couleurDuJoueur(p.par));
                carte.replaceChildren(
                    el('div', { class: 'wt-proposition__textes' },
                        el('p', { class: 'wt-proposition__qui' }, pastilleJoueur(p.par), el('span', {}, p.qui)),
                        el('p', { class: 'wt-proposition__titre' }, p.titre),
                        el('p', { class: 'wt-proposition__resume nv-doux' }, p.resume),
                        el('p', { class: 'wt-proposition__suite' }, p.suite)),
                    ...(p.lancer ? [el('div', { class: 'wt-proposition__actions' },
                        bouton('Lancer pour l’équipe', ' nv-bouton--principal', p.lancer), bouton('Plus tard', '', p.refuser))] : []));
            }
            if (focus) quitter();
        },
    };
}

/** `surFermer()` : bandeau touché. Rend { noeud, montrer(n) } ; `n` = { cle, etiquette, titre, resume, objectif ('' : aucun) }, ou null : caché. */
export function bandeauMission({ surFermer }) {
    const textes = ['etiquette', 'titre', 'resume', 'objectif'].map((nom) => [nom, el('p', { class: `wt-nouvelle__${nom}` })]);
    // Visuel : la nouvelle mission est annoncée à part aux lecteurs d'écran, et la ligne « À faire » la garde
    const noeud = el('div', { class: 'wt-nouvelle', hidden: true, 'aria-hidden': 'true', onclick: () => surFermer() }, textes.map(([, n]) => n));
    let affiche = null;
    return {
        noeud,
        montrer(n) {
            if ((n?.cle ?? null) === affiche) return;
            affiche = n?.cle ?? null;
            noeud.hidden = !n;
            if (n) for (const [nom, p] of textes) p.textContent = n[nom];
        },
    };
}
