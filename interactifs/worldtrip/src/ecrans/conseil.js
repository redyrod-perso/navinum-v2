/*
 * Bulle de conseil (#582, maquette de #531), par-dessus la scène : un texte court de la configuration (`api.texte`, jamais de
 * HTML inséré), une flèche et un halo vers l'élément dont elle parle, « Compris » et « Plus de conseils ». Elle ne prend ni le
 * focus ni les commandes ; au clavier, Maj + Tab y mène depuis la scène. Quand et où : src/logique/conseils.js.
 */
import { el } from '../affichage/dom.js';
import { placerConseil } from '../logique/conseils.js';
import { teteCompagnon } from './compagnon.js';

/** Temps entre deux placements (ms) : l'élément visé peut changer de taille ou de place (nom plus long, écran tourné). */
const PLACEMENT = 250;
const HALO = 'wt-halo';

/**
 * `cibles` : moment → { halos: [éléments], ancre, cotes } ; `obstacles()` : éléments à ne pas recouvrir ; `actions` :
 * { compris(moment), couper(moment), quitter() } (quitter : le focus était dans la bulle qui part). Rend
 * { noeud, annonce, montrer(conseil) } ; `conseil` : { cle, moment, contenu(), tete (dit par le compagnon : sa tête, son trait), suite
 * (phrase ajoutée au texte réglé, ou '') } ou null.
 */
export function bulleConseil({ cibles, obstacles, actions }) {
    const texte = el('div', { class: 'wt-conseil__texte' });
    const fleche = el('span', { class: 'wt-conseil__fleche', 'aria-hidden': 'true' });
    // Pas de focus au clic : les raccourcis de la scène restent actifs
    const bouton = (classe, libelle, action) => el('button', {
        type: 'button', class: classe, onpointerdown: (e) => e.preventDefault(), onclick: () => affiche && action(affiche.moment),
    }, libelle);
    const noeud = el('section', { class: 'wt-conseil', 'aria-label': 'Conseil', hidden: true }, texte,
        el('div', { class: 'wt-conseil__actions' },
            bouton('wt-conseil__couper', 'Plus de conseils', (m) => actions.couper(m)),
            bouton('nv-bouton nv-bouton--principal wt-conseil__compris', 'Compris', (m) => actions.compris(m))),
        fleche);
    // Zone polie à part : ne coupe pas les annonces du jeu (#annonce)
    const annonce = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    let affiche = null;
    let place = 0;

    const rectangle = (element) => {
        const r = element.getBoundingClientRect();
        return { gauche: r.left, haut: r.top, droite: r.right, bas: r.bottom };
    };
    function placer() {
        const { ancre, cotes } = cibles[affiche.moment];
        const visibles = obstacles().filter((o) => o && o !== ancre && !o.contains(ancre) && o.getClientRects().length > 0);
        const p = placerConseil({
            cible: rectangle(ancre),
            bulle: { largeur: noeud.offsetWidth, hauteur: noeud.offsetHeight },
            ecran: { largeur: noeud.offsetParent?.clientWidth ?? window.innerWidth, hauteur: noeud.offsetParent?.clientHeight ?? window.innerHeight },
            obstacles: visibles.map(rectangle),
            cotes,
        });
        noeud.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
        noeud.dataset.cote = p.cote ?? '';
        fleche.hidden = p.fleche === null;
        if (p.fleche !== null) fleche.style.setProperty('--wt-fleche', `${Math.round(p.fleche)}px`);
    }

    return {
        noeud,
        annonce,
        montrer(conseil) {
            if (conseil?.cle !== affiche?.cle) {
                for (const halo of affiche ? cibles[affiche.moment].halos : []) halo.classList.remove(HALO);
                const focus = noeud.contains(document.activeElement);
                affiche = conseil;
                noeud.hidden = !conseil;
                if (focus) actions.quitter();
                if (!conseil) return;
                noeud.classList.toggle('wt-conseil--compagnon', Boolean(conseil.tete));
                noeud.dataset.moment = conseil.moment;
                texte.replaceChildren(...(conseil.tete ? [teteCompagnon()] : []), conseil.contenu(), ...(conseil.suite ? [el('p', {}, conseil.suite)] : []));
                annonce.textContent = `Conseil : ${[...texte.childNodes].map((n) => n.textContent).join(' ')}`;
                for (const halo of cibles[conseil.moment].halos) halo.classList.add(HALO);
                place = 0;
            }
            const maintenant = performance.now();
            if (!conseil || (place && maintenant - place < PLACEMENT)) return;
            place = maintenant;
            placer();
        },
    };
}
