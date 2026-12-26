/*
 * Ligne « À faire » (#690) : l'objectif courant (src/logique/objectif.js), toujours visible en jeu : une pastille (« 2/3 », « ! »…), quoi
 * faire et où, la distance et une flèche vers la cible. La toucher la déplie : la mission en liste et ses boutons (« Lou, montre-moi »).
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';

const LUS = { faite: 'Fait : ', 'en-cours': 'Maintenant : ', suivante: 'Ensuite : ' };

/** `quitter()` : rend le focus à la scène. Rend { noeud, ligne, annonce, montrer(objectif), distance(texte, angle), annoncer(texte) }. */
export function ligneAFaire({ quitter }) {
    const signe = el('span', { class: 'wt-mission__signe', 'aria-hidden': 'true' });
    const etape = el('span', { class: 'sr-only' });
    const texte = el('span', { class: 'wt-mission__texte' });
    const metres = el('span', { class: 'wt-mission__metres' });
    const fleche = el('span', { class: 'wt-mission__fleche', 'aria-hidden': 'true' }, icone('fleche'));
    const vers = el('span', { class: 'wt-mission__vers', hidden: true }, fleche, metres);
    const deplier = (ouvert) => {
        noeud.classList.toggle('wt-mission--ouvert', ouvert);
        ligne.setAttribute('aria-expanded', String(ouvert));
    };
    const ligne = el('button', {
        type: 'button', class: 'wt-mission__pastille', 'aria-expanded': 'false', 'aria-controls': 'wt-mission-detail', onpointerdown: (e) => e.preventDefault(),
        onclick: () => deplier(!noeud.classList.contains('wt-mission--ouvert')),
    }, signe, el('span', { class: 'wt-mission__ligne' }, el('span', { class: 'wt-mission__etiquette' }, 'À faire : '), etape, texte), vers,
    icone('chevron', 'wt-mission__chevron'));
    const detail = el('div', { class: 'wt-mission__detail', id: 'wt-mission-detail' });
    const noeud = el('section', { class: 'wt-mission', 'aria-label': 'À faire' }, ligne, detail);
    // Zone polie à part : ne coupe pas les annonces du jeu (#annonce)
    const annonce = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    let tourne = null;
    return {
        noeud,
        ligne,
        annonce,
        /**
         * `o` = { texte, etape ([2, 3] ou null), icone (sans étape ; « ! » par défaut), detail (detailDeLObjectif()), actions : [{ texte, faire(),
         * principal }] }.
         */
        montrer(o) {
            signe.replaceChildren(o.etape ? o.etape.join('/') : o.icone ? icone(o.icone) : '!');
            etape.textContent = o.etape ? `étape ${o.etape[0]} sur ${o.etape[1]}, ` : '';
            texte.textContent = o.texte;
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
        /** À chaque image : « 80 m » ('' : cachée) et l'angle de la flèche (radians, 0 : tout droit, positif : à gauche ; null : sans flèche). */
        distance(m, angle = null) {
            if (metres.textContent !== m) metres.textContent = m;
            vers.hidden = !m;
            fleche.hidden = angle === null;
            const degres = angle === null ? null : Math.round((-angle * 180) / Math.PI / 5) * 5 - 90; // l'icône pointe à droite
            if (degres === tourne) return;
            tourne = degres;
            if (degres !== null) fleche.style.rotate = `${degres}deg`;
        },
        /** Autre objectif : courte animation (sauf mouvements réduits, styles.css) et annonce, une seule fois. */
        annoncer(phrase) {
            annonce.textContent = phrase;
            noeud.classList.remove('wt-mission--nouveau');
            void noeud.offsetWidth; // relance l'animation
            noeud.classList.add('wt-mission--nouveau');
        },
    };
}
