/*
 * Bloc « À faire » (#690, #766) : l'objectif courant (src/logique/objectif.js), toujours visible en jeu : une boussole dont l'aiguille
 * montre la cible (sans direction à donner : « 2/3 », « ! »… au milieu du cadran), quoi faire, où, et la distance en grand. Déplié : la
 * mission en liste et ses boutons (« Lou, montre-moi »). Il s'ouvre au début d'une mission (#828) et se replie quand le joueur marche
 * (src/logique/repli.js) ; un toucher de la ligne ou du chevron l'ouvre ou le replie.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { repliEnMarche } from '../logique/repli.js';

const LUS = { faite: 'Fait : ', 'en-cours': 'Maintenant : ', suivante: 'Ensuite : ' };

/** `quitter()` : rend le focus à la scène. Rend { noeud, ligne, annonce, ouvert, montrer(objectif), distance(texte, angle), annoncer(texte, { ouvrir }), marcher(position) }. */
export function ligneAFaire({ quitter }) {
    const signe = el('span', { class: 'wt-mission__signe', 'aria-hidden': 'true' });
    const etape = el('span', { class: 'sr-only' });
    const texte = el('span', { class: 'wt-mission__texte' });
    const metres = el('span', { class: 'wt-mission__metres', hidden: true });
    const fleche = el('span', { class: 'wt-mission__fleche', 'aria-hidden': 'true', hidden: true }, icone('aiguille'));
    const repli = repliEnMarche();
    const deplier = (oui) => {
        noeud.classList.toggle('wt-mission--ouvert', oui);
        for (const b of [ligne, chevron]) b.setAttribute('aria-expanded', String(oui));
    };
    const basculer = () => {
        repli.ouvrir(performance.now(), { seul: false });
        deplier(!ouvert());
    };
    // Le doigt sur le chevron n'atteint pas la scène : c'est un vrai bouton (#779)
    const commande = { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'wt-mission-detail', onpointerdown: (e) => e.preventDefault(), onclick: basculer };
    const ligne = el('button', { ...commande, class: 'wt-mission__pastille' }, el('span', { class: 'wt-mission__boussole' }, fleche, signe), el('span', { class: 'wt-mission__ligne' }, el('span', { class: 'wt-mission__etiquette' }, 'À faire : '), etape, texte), metres);
    const chevron = el('button', { ...commande, class: 'wt-mission__bascule', 'aria-label': 'Détail de « À faire »' }, icone('chevron', 'wt-mission__chevron'));
    const detail = el('div', { class: 'wt-mission__detail', id: 'wt-mission-detail' });
    const noeud = el('section', { class: 'wt-mission', 'aria-label': 'À faire' }, ligne, detail, chevron);
    const ouvert = () => noeud.classList.contains('wt-mission--ouvert');
    // Zone polie à part : ne coupe pas les annonces du jeu (#annonce)
    const annonce = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    let tourne = null;
    return {
        noeud,
        ligne,
        annonce,
        /** Le bloc est déplié. */
        get ouvert() { return ouvert(); },
        /**
         * `o` = { texte, etape ([2, 3] ou null), icone (sans étape ; « ! » par défaut), detail (detailDeLObjectif()), actions : [{ texte, faire(),
         * principal }] }.
         */
        montrer(o) {
            signe.replaceChildren(o.etape ? o.etape.join('/') : o.icone ? icone(o.icone) : '!');
            etape.textContent = o.etape ? `étape ${o.etape[0]} sur ${o.etape[1]}, ` : '';
            // « Quoi · où » : le lieu passe dessous, le texte lu reste le même
            const [action, ...lieu] = o.texte.split(' · ');
            texte.replaceChildren(action, ...(lieu.length
                ? [el('span', { class: 'wt-mission__point' }, ' · '), el('span', { class: 'wt-mission__lieu' }, lieu.join(' · '))] : []));
            const actions = o.actions.map((a) => el('button', {
                type: 'button', class: `nv-bouton${a.principal ? ' nv-bouton--principal' : ''}`, onpointerdown: (e) => e.preventDefault(),
                onclick: () => {
                    deplier(false);
                    quitter();
                    a.faire();
                },
            }, a.texte));
            const focus = detail.contains(document.activeElement);
            detail.replaceChildren(
                el('p', { class: 'wt-mission__titre' }, o.detail.titre),
                ...(o.detail.note ? [el('p', { class: 'wt-mission__consigne nv-petit' }, o.detail.note)] : []),
                ...(o.detail.liste.length ? [el('ol', { class: 'wt-mission__liste nv-petit' }, o.detail.liste.map((l) => el('li', {
                    class: `wt-mission__pas wt-mission__pas--${l.etat}`, ...(l.etat === 'en-cours' ? { 'aria-current': 'step' } : {}),
                }, el('span', { class: 'wt-mission__etat', 'aria-hidden': 'true' }, l.etat === 'faite' ? icone('coche') : null),
                el('span', {}, el('span', { class: 'sr-only' }, LUS[l.etat]), l.texte))))] : []),
                ...(actions.length ? [el('div', { class: 'wt-mission__actions' }, actions)] : []));
            if (focus) quitter();
        },
        /** À chaque image : « 80 m » ('' : cachée) et l'angle de la flèche (radians, 0 : tout droit, positif : à gauche ; null : sans aiguille). */
        distance(m, angle = null) {
            if (metres.textContent !== m) metres.textContent = m;
            metres.hidden = !m;
            fleche.hidden = angle === null;
            const degres = angle === null ? null : Math.round((-angle * 180) / Math.PI / 5) * 5;
            if (degres === tourne) return;
            tourne = degres;
            if (degres !== null) fleche.style.rotate = `${degres}deg`;
        },
        /** À chaque image : le joueur est en { x, z } ; il se met en marche, le bloc se replie. */
        marcher(position) {
            if (!repli.pas(position, performance.now()) || !ouvert()) return;
            const focus = detail.contains(document.activeElement);
            deplier(false);
            if (focus) quitter();
        },
        /** Autre objectif : courte animation de la ligne (sauf mouvements réduits, styles.css) et une annonce, une seule fois ; `ouvrir` : le bloc se déplie. */
        annoncer(phrase, { ouvrir = false } = {}) {
            if (ouvrir) {
                repli.ouvrir(performance.now(), { seul: true });
                deplier(true);
            }
            annonce.textContent = phrase;
            noeud.classList.remove('wt-mission--nouveau');
            void noeud.offsetWidth; // relance l'animation
            noeud.classList.add('wt-mission--nouveau');
        },
    };
}
