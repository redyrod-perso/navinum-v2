/*
 * Compagnon de voyage (#484), côté page : sa tête (dessin vectoriel aux couleurs du thème), le bouton « Lou » du HUD,
 * sa bulle au-dessus de lui (HTML projeté comme les noms des joueurs, collée au bord de l'écran quand il est hors champ). Ce
 * que son bouton ouvre : bulle-lou.js (#709). Décisions : src/logique/compagnon.js.
 */
import { el, insecable } from '../affichage/dom.js';
import { autourDuPoint, ecarterBulle, placerBulle } from '../logique/compagnon.js';

const SVG = 'http://www.w3.org/2000/svg';
const svg = (balise, attributs = {}, ...enfants) => {
    const noeud = document.createElementNS(SVG, balise);
    for (const [nom, valeur] of Object.entries(attributs)) noeud.setAttribute(nom, valeur);
    noeud.append(...enfants);
    return noeud;
};

/**
 * Tête du compagnon (chapeau de voyage, visage), purement décorative (`aria-hidden`) : couleurs par les classes de
 * styles.css (variables du thème, jamais en dur).
 */
export function teteCompagnon(classe = '') {
    return svg('svg', { class: `wt-tete ${classe}`.trim(), viewBox: '0 0 40 40', 'aria-hidden': 'true', focusable: 'false' },
        svg('rect', { class: 'wt-tete__visage', x: '9', y: '14', width: '22', height: '20', rx: '5' }),
        svg('rect', { class: 'wt-tete__cheveux', x: '9', y: '14', width: '22', height: '4', rx: '2' }),
        svg('ellipse', { class: 'wt-tete__bord', cx: '20', cy: '14', rx: '17', ry: '3.5' }),
        svg('rect', { class: 'wt-tete__calotte', x: '12', y: '4', width: '16', height: '10', rx: '4' }),
        svg('rect', { class: 'wt-tete__ruban', x: '12', y: '10', width: '16', height: '3' }),
        svg('circle', { class: 'wt-tete__oeil', cx: '16', cy: '23', r: '1.8' }),
        svg('circle', { class: 'wt-tete__oeil', cx: '24', cy: '23', r: '1.8' }),
        svg('path', { class: 'wt-tete__bouche', d: 'M16 28 q4 3 8 0' }));
}

/** Bouton « Lou » du HUD (sa tête et son nom), raccourci C. */
export function boutonCompagnon(nom, onclick) {
    return el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton wt-compagnon__bouton', onclick, 'aria-keyshortcuts': 'C Tab',
        'aria-label': `Demander à ${nom}`, onpointerdown: (e) => e.preventDefault(), // pas de focus au clic : les raccourcis de la scène restent actifs
    }, teteCompagnon(), el('span', { class: 'wt-compagnon__nom' }, nom));
}

/**
 * Bulle du compagnon, dans le calque des repères (visuelle : chaque parole est aussi annoncée, main.js).
 * `obstacles()` : éléments qu'elle ne couvre pas et qui ne la couvrent pas (boutons, ligne « À faire », #690). Rend
 * { noeud, visible, montrer(texte, duree), placer(projection, ecran, montre), cacher() } ; une seule bulle à la fois (la nouvelle
 * remplace l'ancienne).
 */
export function bulleCompagnon({ obstacles = () => [] } = {}) {
    const texte = el('span', { class: 'wt-bulle__texte' });
    const fleche = el('span', { class: 'wt-bulle__fleche' });
    const noeud = el('div', { class: 'wt-bulle', hidden: true }, texte, fleche);
    let minuterie = null;
    return {
        noeud,
        get visible() { return !noeud.hidden; },
        montrer(phrase, duree) {
            clearTimeout(minuterie);
            texte.textContent = insecable(phrase);
            noeud.hidden = false;
            // L'animation d'entrée repart à chaque bulle (aucune avec les mouvements réduits : styles.css)
            noeud.classList.remove('wt-bulle--entree');
            void noeud.offsetWidth;
            noeud.classList.add('wt-bulle--entree');
            minuterie = setTimeout(() => { noeud.hidden = true; }, duree);
        },
        /** `projection` : { x, y, derriere } de sa tête ; `ecran` : { largeur, hauteur } du calque ; `montre` : le point de l'écran dont il parle, à laisser visible (#811). */
        placer(projection, ecran, montre = null) {
            if (noeud.hidden || !projection) return;
            const p = placerBulle(projection, { ...ecran, marge: 24 });
            // Au-dessus de lui : la bulle entière reste dans l'écran (compagnon près d'un bord)
            if (!p.bord) {
                const demi = noeud.offsetWidth / 2 + 8;
                p.x = Math.min(Math.max(p.x, demi), Math.max(demi, ecran.largeur - demi));
                p.y = Math.max(p.y, noeud.offsetHeight + 8);
            }
            // Hors champ : collée au bord, la flèche du côté du compagnon (styles.css, `data-bord`)
            noeud.dataset.bord = p.bord ?? '';
            const l = noeud.offsetWidth;
            const h = noeud.offsetHeight;
            // Coin haut gauche, selon l'ancrage de styles.css (`translate` de .wt-bulle)
            const gauche = p.x - ({ gauche: 0, droite: l }[p.bord] ?? l / 2);
            const haut = p.y - ({ haut: 0, gauche: h / 2, droite: h / 2 }[p.bord] ?? h);
            const cadre = noeud.offsetParent.getBoundingClientRect();
            const genes = obstacles().filter((o) => o && o.getClientRects().length).map((o) => o.getBoundingClientRect())
                .map((r) => ({ gauche: r.left - cadre.left, haut: r.top - cadre.top, droite: r.right - cadre.left, bas: r.bottom - cadre.top }));
            const objet = autourDuPoint(montre);
            if (objet) genes.push(objet);
            const { dx, dy } = ecarterBulle({ gauche, haut, droite: gauche + l, bas: haut + h }, genes, ecran);
            noeud.style.transform = `translate(${(p.x + dx).toFixed(1)}px, ${(p.y + dy).toFixed(1)}px)`;
            // Écartée, la flèche ne montrerait plus le compagnon
            fleche.hidden = Math.abs(dy) > 1 || Math.abs(dx) > 1;
        },
        cacher() {
            clearTimeout(minuterie);
            noeud.hidden = true;
        },
    };
}
