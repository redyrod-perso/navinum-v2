/*
 * Carte d'une grande scène (#492) : mini-carte du HUD et carte agrandie avec la liste « Voyage rapide ».
 *
 * Le plan (image dessinée par outils/ign/carte.py, ressource hors Git) est posé dans un SVG dont les coordonnées sont
 * celles du jeu (x vers l'est, z vers le sud, en mètres) : le cadre montré est le `viewBox`, la position du joueur et
 * des lieux s'y écrit telle quelle (src/logique/carte.js). Repères à taille constante à l'écran : leur échelle suit la
 * largeur du cadre. Couleurs : variables --nv-* du thème (styles.css), l'image garde les siennes (graphisme du jeu).
 *
 * - Mini-carte : nord en haut, centrée sur le joueur (flèche tournée selon sa direction) ; lieux découverts, but de
 *   la mission, quartiers fermés hachurés avec un cadenas. Ronde en bas à gauche sur un écran tactile, en haut à
 *   droite à la souris avec « Carte (touche M) » et « Voyage rapide ». Un bouton : elle ouvre la carte agrandie.
 * - Carte agrandie (<dialog>, M ou le bouton) : on la glisse (doigt, souris, flèches), on zoome (pincer, molette,
 *   boutons + et −) ; liste « Voyage rapide » : tu es ici, lieux découverts avec leur distance (un bouton chacun),
 *   lieux à découvrir à pied d'abord, quartiers fermés et la mission qui les ouvre. Le plan est purement visuel
 *   (caché aux lecteurs d'écran) : la liste en tient lieu.
 */
import { el } from '../affichage/dom.js';
import { chargerImage } from '../affichage/images.js';
import { etatLocal } from '../etat.js';
import {
    TAILLE_NOM_LIEU, VUE_MINI, cadre as cadreDe, centreDe, glisser, lieuxANommer, nomsLisibles, pastilleDansCadre, placeEtiquette,
    rotationSurCarte, voyageRapidePermis, zoomer,
} from '../logique/carte.js';
import { texteDistance } from '../logique/proximite.js';
import { ouvrirPanneau } from './panneau.js';

const SVG = 'http://www.w3.org/2000/svg';
let compteur = 0;

/** Élément SVG (attributs posés tels quels). */
function svg(balise, attributs = {}, ...enfants) {
    const noeud = document.createElementNS(SVG, balise);
    for (const [nom, valeur] of Object.entries(attributs)) if (valeur != null) noeud.setAttribute(nom, valeur);
    noeud.append(...enfants.flat().filter(Boolean));
    return noeud;
}

const points = (polygone) => polygone.map((p) => `${p[0]},${p[1]}`).join(' ');

/** Cadenas dessiné (unité : 1 = hauteur du corps), centré sur l'origine. */
const cadenas = () => svg('g', { class: 'wt-carte__cadenas' },
    svg('path', { d: 'M -0.35 -0.1 V -0.45 A 0.35 0.35 0 0 1 0.35 -0.45 V -0.1', class: 'wt-carte__anse' }),
    svg('rect', { x: -0.55, y: -0.1, width: 1.1, height: 0.85, rx: 0.12 }));

/** Repère d'un lieu de la carte (#529), centré sur l'origine, à l'échelle `k` (m par pixel). */
function repereLieu(l, k) {
    const classe = `wt-carte__lieu wt-carte__lieu--${l.type}${l.decouvert ? '' : ' wt-carte__lieu--a-decouvrir'}`;
    if (l.type === 'ferry' || l.type === 'arret') return svg('circle', { class: classe, cx: l.x, cy: l.z, r: (l.type === 'arret' ? 5 : 6) * k });
    if (l.type === 'repere') return svg('rect', { class: classe, x: l.x - 4.5 * k, y: l.z - 4.5 * k, width: 9 * k, height: 9 * k, transform: `rotate(45 ${l.x} ${l.z})` });
    return svg('rect', { class: classe, x: l.x - 6 * k, y: l.z - 6 * k, width: 12 * k, height: 12 * k, rx: 3 * k });
}

/**
 * Dessin du plan : { svg, poser(etat, cadre, largeur) } ; `etat` = { joueur: { x, z, angle }, lieux (lieuxDeLaCarte()
 * avec `decouvert`), but ({ x, z } ou null), fermes: [{ nom, polygone }], coequipiers (pastillesCoequipiers()),
 * moi: { couleur, initiale } à plusieurs, sinon null } ;
 * `noms` : les noms des lieux sont écrits (carte agrandie : ceux qui ne se chevauchent pas, nomsLisibles()) ; `ligne` : trait de la
 * ligne (traitDeLigne(), #556), sous les repères ; `rond` :
 * mini-carte ronde, les coéquipiers hors du cadre sont ramenés sur le cercle ; `largeur` : celle du plan à l'écran (px), donnée par l'appelant
 * (pas de lecture de la mise en page à chaque image). `poser` ne reconstruit que ce qui a changé.
 */
function dessinCarte(carte, url, { noms = false, rond = false, ligne = [] } = {}) {
    const id = `wt-hachures-${++compteur}`;
    const motif = svg('pattern', { id, patternUnits: 'userSpaceOnUse', width: 10, height: 10, patternTransform: 'rotate(45)' },
        svg('rect', { width: 10, height: 10, class: 'wt-carte__hachure-fond' }),
        svg('rect', { width: 4, height: 10, class: 'wt-carte__hachure' }));
    const fermes = svg('g');
    const lieux = svg('g');
    const coequipiers = svg('g');
    const but = svg('circle', { class: 'wt-carte__but', r: 1 });
    const fleche = svg('path', { class: 'wt-carte__joueur', d: 'M 0 -1 L 0.75 0.85 L 0 0.45 L -0.75 0.85 Z' });
    // À plusieurs (#766) : ma pastille, comme celles des coéquipiers, avec un bec du côté où je regarde
    const rayon = noms ? 17 : 12;
    const police = noms ? 16 : 13;
    const bec = svg('path', { d: `M -6 ${-rayon} L 0 ${-rayon - 9} L 6 ${-rayon} Z` });
    const moi = svg('g', { class: 'wt-carte__coequipier wt-carte__coequipier--moi' }, bec);
    const contenuPastille = (initiale, nom) => [
        svg('circle', { r: rayon }),
        svg('text', { y: police * 0.36, 'font-size': police, 'text-anchor': 'middle', class: 'wt-carte__initiale' }, initiale),
        // Largeur estimée (0,65 em par lettre) : fond clair, lisible par-dessus le nom d'un lieu
        ...(noms ? [
            svg('rect', { class: 'wt-carte__fond-nom', x: -(nom.length * 9.1 + 10) / 2, y: rayon + 3, width: nom.length * 9.1 + 10, height: 19, rx: 5 }),
            svg('text', { y: rayon + 17, 'font-size': 14, 'text-anchor': 'middle', class: 'wt-carte__nom-joueur' }, nom),
        ] : []),
    ];
    const racine = svg('svg', { class: 'wt-carte__plan', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid meet' },
        svg('defs', {}, motif),
        svg('rect', { class: 'wt-carte__fond', x: carte.minX - 5000, y: carte.minZ - 5000, width: carte.largeur + 10000, height: carte.hauteur + 10000 }),
        url ? svg('image', { href: url, x: carte.minX, y: carte.minZ, width: carte.largeur, height: carte.hauteur, preserveAspectRatio: 'none' }) : null,
        ...(ligne.length > 1 ? ['bord', 'trait'].map((c) => svg('polyline', {
            class: `wt-carte__ligne wt-carte__ligne--${c}`, points: ligne.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' '),
        })) : []),
        fermes, lieux, but, coequipiers, fleche, moi);
    const cles = {};
    let etiquettes = [];
    return {
        svg: racine,
        poser(etat, c, largeur) {
            // Mètres par pixel à l'écran : repères, traits et textes gardent leur taille quand on zoome
            const k = c.largeur / Math.max(1, largeur || 200);
            racine.setAttribute('viewBox', `${c.x.toFixed(1)} ${c.z.toFixed(1)} ${c.largeur.toFixed(1)} ${c.hauteur.toFixed(1)}`);
            const { joueur } = etat;
            fleche.setAttribute('transform', `translate(${joueur.x.toFixed(1)} ${joueur.z.toFixed(1)}) rotate(${rotationSurCarte(joueur.angle).toFixed(0)}) scale(${(9 * k).toFixed(2)})`);
            fleche.style.display = etat.moi ? 'none' : '';
            moi.style.display = etat.moi ? '' : 'none';
            if (etat.moi) {
                moi.setAttribute('transform', `translate(${joueur.x.toFixed(1)} ${joueur.z.toFixed(1)}) scale(${k.toFixed(3)})`);
                bec.setAttribute('transform', `rotate(${rotationSurCarte(joueur.angle).toFixed(0)})`);
                const cleMoi = `${etat.moi.couleur}|${etat.moi.initiale}`;
                if (cleMoi !== cles.moi) {
                    cles.moi = cleMoi;
                    moi.setAttribute('style', `--wt-couleur: var(--nv-joueur-${etat.moi.couleur})`);
                    moi.replaceChildren(bec, ...contenuPastille(etat.moi.initiale, 'Toi'));
                }
            }
            but.style.display = etat.but ? '' : 'none';
            if (etat.but) {
                but.setAttribute('cx', etat.but.x);
                but.setAttribute('cy', etat.but.z);
                but.setAttribute('r', (8 * k).toFixed(2));
            }
            const kArrondi = k.toPrecision(2);
            const cleLieux = `${kArrondi}|${etat.fermes.length}|${etat.lieux.map((l) => `${l.id}${l.decouvert ? '+' : ''}`).join(',')}`;
            if (cleLieux !== cles.lieux) {
                cles.lieux = cleLieux;
                // Noms : lieux découverts d'abord, puis embarcadères et repères, lieux à découvrir en dernier
                const rang = (l) => (l.decouvert ? 0 : 2) + (l.type === 'lieu' ? 0 : 1);
                const ecrits = noms ? new Set(nomsLisibles(lieuxANommer(etat.lieux, etat.fermes).sort((a, b) => rang(a) - rang(b)), k)) : new Set();
                lieux.replaceChildren(...etat.lieux.map((l) => svg('g', {},
                    svg('title', {}, l.nom),
                    repereLieu(l, k),
                    ecrits.has(l.id) ? svg('text', {
                        x: l.x, y: l.z + (8 + TAILLE_NOM_LIEU) * k, 'font-size': (TAILLE_NOM_LIEU * k).toFixed(2), 'text-anchor': 'middle',
                        class: `wt-carte__nom wt-carte__nom--lieu${l.decouvert ? '' : ' wt-carte__nom--a-decouvrir'}`,
                    }, l.nom) : null)));
            }
            // Coéquipiers (#529) : une pastille à sa couleur avec son initiale, ramenée au bord s'il est hors du cadre
            const pastilles = etat.coequipiers ?? [];
            const cleEquipe = `${kArrondi}|${c.x.toFixed(0)},${c.z.toFixed(0)}|${pastilles.map((p) => `${p.nom}:${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(';')}`;
            if (cleEquipe !== cles.equipe) {
                cles.equipe = cleEquipe;
                coequipiers.replaceChildren(...pastilles.map((p) => {
                    const { x, z, dehors } = pastilleDansCadre(c, p, (rayon + 1) * k, { rond });
                    return svg('g', {
                        class: `wt-carte__coequipier${dehors ? ' wt-carte__coequipier--loin' : ''}`,
                        style: `--wt-couleur: var(--nv-joueur-${p.couleur})`,
                        transform: `translate(${x.toFixed(1)} ${z.toFixed(1)}) scale(${k.toFixed(3)})`,
                    },
                    svg('title', {}, p.nom),
                    ...contenuPastille(p.initiale, p.nom));
                }));
            }
            const cleFermes = `${kArrondi}|${etat.fermes.map((f) => f.nom).join(',')}`;
            if (cleFermes !== cles.fermes) {
                cles.fermes = cleFermes;
                motif.setAttribute('width', (14 * k).toFixed(2));
                motif.setAttribute('height', (14 * k).toFixed(2));
                motif.firstChild.setAttribute('width', (14 * k).toFixed(2));
                motif.firstChild.setAttribute('height', (14 * k).toFixed(2));
                motif.lastChild.setAttribute('width', (5 * k).toFixed(2));
                motif.lastChild.setAttribute('height', (14 * k).toFixed(2));
                etiquettes = etat.fermes.map((f) => {
                    const nom = noms ? svg('text', { y: 16 * k, 'font-size': (14 * k).toFixed(2), 'text-anchor': 'middle', class: 'wt-carte__nom' }, f.nom) : null;
                    const etiquette = svg('g', {},
                        svg('g', { transform: `translate(0 ${noms ? -10 * k : 0}) scale(${(14 * k).toFixed(2)})` }, cadenas()), nom);
                    // Largeur du nom estimée (0,6 em par lettre) : il n'est écrit que s'il tient dans la partie visible
                    return { contour: f.polygone, etiquette, nom, largeurNom: f.nom.length * 0.6 * 14 * k, polygone: svg('polygon', { points: points(f.polygone), fill: `url(#${id})` }) };
                });
                fermes.replaceChildren(...etiquettes.map((e) => svg('g', { class: 'wt-carte__ferme' }, e.polygone, e.etiquette)));
            }
            // Cadenas (et nom sur la carte agrandie) dans la partie visible du quartier (cadre ∩ plan ∩ polygone, #663)
            const cleCadre = `${cleFermes}|${c.x.toFixed(0)},${c.z.toFixed(0)},${c.hauteur.toFixed(0)}`;
            if (cleCadre !== cles.cadre) {
                cles.cadre = cleCadre;
                const boite = { x0: Math.max(carte.minX, c.x), x1: Math.min(carte.maxX, c.x + c.largeur),
                    z0: Math.max(carte.minZ, c.z), z1: Math.min(carte.maxZ, c.z + c.hauteur) };
                for (const { contour, etiquette, nom, largeurNom } of etiquettes) {
                    const place = placeEtiquette(contour, boite, { voulue: nom ? largeurNom + 8 * k : 30 * k, haut: (nom ? 42 : 24) * k, minimum: 30 * k });
                    etiquette.style.display = place ? '' : 'none';
                    if (place) etiquette.setAttribute('transform', `translate(${place.x.toFixed(1)} ${place.z.toFixed(1)})`);
                    if (nom) nom.style.display = place && place.largeur >= largeurNom + 8 * k ? '' : 'none';
                }
            }
        },
    };
}

/**
 * « Chargement… » posé sur le plan de `zone` tant que son image n'est pas là (#622) : sans lui, le joueur voit un plan vide.
 * L'image en erreur : le mot disparaît aussi, repères et quartiers restent utiles sans elle.
 */
function attendrePlan(zone, url) {
    if (!url) return;
    const image = chargerImage(url);
    if (image.etat !== 'attente') return;
    const mot = el('span', { class: 'wt-carte__attente', 'aria-hidden': 'true' }, 'Chargement…');
    zone.append(mot);
    zone.classList.add('wt-carte--attente');
    image.fin.then(() => {
        mot.remove();
        zone.classList.remove('wt-carte--attente');
    });
}

/**
 * Mini-carte du HUD : { noeud, poser(etat) } (`etat` : voir dessinCarte()). `actions` : { carte() } (ouvrir la carte
 * agrandie), { voyage() } (la même, liste « Voyage rapide » en tête, souris seulement) ; `ligne` : traitDeLigne().
 */
export function miniCarte(carte, url, actions, ligne = []) {
    // Ronde sur un écran tactile (styles.css) : les pastilles des coéquipiers lointains restent dans le cercle
    const dessin = dessinCarte(carte, url, { rond: etatLocal.mobile, ligne });
    const vue = el('button', {
        type: 'button', class: 'wt-mini__vue', onclick: actions.carte, 'aria-keyshortcuts': 'M', 'aria-label': 'Carte (touche M)',
    }, dessin.svg, el('span', { class: 'wt-mini__nord', 'aria-hidden': 'true' }, 'N'), el('span', { class: 'wt-mini__legende', 'aria-hidden': 'true' }, 'Carte'));
    attendrePlan(vue, url);
    const noeud = el('section', { class: 'wt-mini', 'aria-label': 'Mini-carte' },
        vue,
        el('div', { class: 'wt-mini__pied' },
            el('span', { class: 'nv-petit', 'aria-hidden': 'true' }, 'Carte (touche M)'),
            el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal wt-mini__voyage', onclick: actions.voyage }, 'Voyage rapide')));
    let derniere = '';
    // Taille à l'écran suivie par un observateur : rien n'est lu dans la mise en page à chaque image
    let taille = { largeur: 0, hauteur: 0 };
    new ResizeObserver(([e]) => { taille = { largeur: e.contentRect.width, hauteur: e.contentRect.height }; }).observe(dessin.svg);
    return {
        noeud,
        poser(etat) {
            const { joueur } = etat;
            if (!taille.largeur) return; // pas encore affichée
            // Rien à redessiner si le joueur n'a ni bougé ni tourné, et que rien d'autre n'a changé
            const cle = `${joueur.x.toFixed(1)}|${joueur.z.toFixed(1)}|${joueur.angle.toFixed(2)}|${etat.lieux.filter((l) => l.decouvert).length}|${(etat.coequipiers ?? []).map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(';')}|${etat.but?.x},${etat.but?.z}|${etat.moi?.couleur}|${etat.fermes.length}|${taille.largeur}x${taille.hauteur}`;
            if (cle === derniere) return;
            derniere = cle;
            dessin.poser(etat, cadreDe(carte, joueur, VUE_MINI, taille.hauteur / taille.largeur), taille.largeur);
        },
    };
}

/** Ligne de la liste « Voyage rapide » (src/logique/carte.js, destinationsRapides()). */
function ligneVoyage(l, surVoyager) {
    if (l.etat === 'ici') {
        return el('li', { class: 'wt-voyage__ligne wt-voyage__ligne--ici' },
            el('span', { class: 'wt-voyage__signe wt-voyage__signe--ici', 'aria-hidden': 'true' }), `${l.nom} · tu es ici`);
    }
    if (voyageRapidePermis(l)) {
        return el('li', {}, el('button', { type: 'button', class: 'nv-bouton wt-voyage__ligne wt-voyage__bouton', onclick: () => surVoyager(l) },
            el('span', { class: 'wt-voyage__signe wt-voyage__signe--lieu', 'aria-hidden': 'true' }),
            el('span', { class: 'wt-voyage__nom' }, l.nom),
            el('span', { class: 'wt-voyage__distance' }, texteDistance(l.distance))));
    }
    return el('li', { class: 'wt-voyage__ligne wt-voyage__ligne--a-decouvrir' },
        el('span', { class: 'wt-voyage__signe wt-voyage__signe--a-decouvrir', 'aria-hidden': 'true' }),
        el('span', {}, el('span', { class: 'wt-voyage__nom' }, l.nom), el('span', { class: 'nv-petit wt-voyage__detail' }, 'À découvrir à pied d’abord')));
}

/**
 * Ouvre la carte agrandie. `etat` : comme la mini-carte ; `destinations` : destinationsRapides() ; `titre` : celui de
 * la destination ; `surVoyager(lieu)` : voyage rapide choisi (le panneau est déjà fermé) ; `surFermer()`.
 * `voyageDabord` : le focus va au premier lieu de la liste plutôt qu'au plan. `centre` ({ x, z }, #493) : le plan
 * s'ouvre centré là plutôt que sur le joueur (page de monument du carnet).
 * À plusieurs (#529) : `equipe` = [{ nom, initiale, couleur, permis, raison }] (coéquipiers de la destination, un
 * bouton « Aller près de <nom> » chacun, désactivé avec sa raison) ; `surRejoindre(nom)` : choisi (panneau fermé) ;
 * `ligne` : trait de la ligne (traitDeLigne(), #556) ; `actualiser()` : état frais de la carte, relu chaque seconde (les pastilles suivent les coéquipiers).
 */
export function ouvrirCarte(carte, url, {
    etat, destinations, titre, tactile, surVoyager, surFermer, voyageDabord = false, centre = null,
    equipe = [], surRejoindre = null, actualiser = null, ligne = [],
}) {
    const dessin = dessinCarte(carte, url, { noms: true, ligne });
    let c = null;
    let choisi = null;
    let rejoint = null;
    const poser = () => dessin.poser(etat, c, dessin.svg.clientWidth);
    const cadreInitial = () => {
        const largeur = dessin.svg.clientWidth || 1;
        const hauteur = dessin.svg.clientHeight || largeur;
        // Le joueur (ou `centre`, la page de monument du carnet, #493) au milieu, environ 700 m de large : le bassin et
        // le quartier autour
        return cadreDe(carte, centre ?? etat.joueur, 700, hauteur / largeur, { borner: true });
    };
    const zoom = (facteur, pivot) => { c = zoomer(carte, c, facteur, pivot); poser(); };
    const plus = el('button', { type: 'button', class: 'nv-bouton wt-carte__zoom', 'aria-label': 'Rapprocher', onclick: () => zoom(1 / 1.5) }, '+');
    const moins = el('button', { type: 'button', class: 'nv-bouton wt-carte__zoom', 'aria-label': 'Éloigner', onclick: () => zoom(1.5) }, '−');
    const zone = el('div', { class: 'wt-carte__zone', tabindex: '0', role: 'group', 'aria-label': 'Plan : flèches pour le déplacer, + et − pour zoomer' },
        dessin.svg,
        el('span', { class: 'wt-mini__nord wt-carte__nord', 'aria-hidden': 'true' }, 'N'),
        el('div', { class: 'wt-carte__zooms' }, plus, moins));
    attendrePlan(zone, url);

    // Glisser (un doigt ou la souris) et pincer (deux doigts) ; molette ; flèches du clavier
    const doigts = new Map();
    const versMonde = (ex, ey) => {
        const r = dessin.svg.getBoundingClientRect();
        return { x: c.x + ((ex - r.left) / r.width) * c.largeur, z: c.z + ((ey - r.top) / r.height) * c.hauteur };
    };
    const metresParPixel = () => c.largeur / Math.max(1, dessin.svg.getBoundingClientRect().width);
    zone.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        zone.setPointerCapture(e.pointerId);
        doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    zone.addEventListener('pointermove', (e) => {
        const avant = doigts.get(e.pointerId);
        if (!avant) return;
        const apres = { x: e.clientX, y: e.clientY };
        if (doigts.size === 1) {
            const k = metresParPixel();
            c = glisser(carte, c, { dx: -(apres.x - avant.x) * k, dz: -(apres.y - avant.y) * k });
        } else if (doigts.size === 2) {
            const autre = [...doigts.entries()].find(([id]) => id !== e.pointerId)[1];
            const ecartAvant = Math.hypot(avant.x - autre.x, avant.y - autre.y);
            const ecartApres = Math.hypot(apres.x - autre.x, apres.y - autre.y);
            if (ecartAvant > 0 && ecartApres > 0) c = zoomer(carte, c, ecartAvant / ecartApres, versMonde((apres.x + autre.x) / 2, (apres.y + autre.y) / 2));
        }
        doigts.set(e.pointerId, apres);
        poser();
    });
    const lacher = (e) => doigts.delete(e.pointerId);
    zone.addEventListener('pointerup', lacher);
    zone.addEventListener('pointercancel', lacher);
    zone.addEventListener('wheel', (e) => {
        e.preventDefault();
        zoom(Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.002), versMonde(e.clientX, e.clientY));
    }, { passive: false });
    zone.addEventListener('keydown', (e) => {
        const pas = c.largeur / 8;
        const fleches = { ArrowLeft: { dx: -pas, dz: 0 }, ArrowRight: { dx: pas, dz: 0 }, ArrowUp: { dx: 0, dz: -pas }, ArrowDown: { dx: 0, dz: pas } };
        if (fleches[e.key]) {
            e.preventDefault();
            c = glisser(carte, c, fleches[e.key]);
            poser();
        } else if (e.key === '+' || e.key === '=') {
            zoom(1 / 1.5);
        } else if (e.key === '-') {
            zoom(1.5);
        }
    });

    // Liste : ici, lieux découverts (boutons), à découvrir, puis un quartier fermé par ligne avec sa mission
    const ouverts = destinations.filter((l) => l.etat !== 'ferme');
    const fermes = [];
    for (const l of destinations.filter((x) => x.etat === 'ferme')) {
        if (!fermes.some((f) => f.quartier === l.quartier)) fermes.push(l);
    }
    const liste = el('ul', { class: 'wt-voyage' },
        ouverts.map((l) => ligneVoyage(l, (lieu) => { choisi = lieu; panneau.fermer(); })),
        fermes.map((f) => el('li', { class: 'wt-voyage__ligne wt-voyage__ligne--ferme' },
            el('span', { class: 'wt-voyage__signe wt-voyage__signe--ferme', 'aria-hidden': 'true' }),
            el('span', {}, el('span', { class: 'wt-voyage__nom' }, `${f.quartier} (fermé)`),
                el('span', { class: 'nv-petit wt-voyage__detail' }, `Après la mission « ${f.mission.titre} »`)))));
    const libres = ouverts.filter(voyageRapidePermis).length;
    const rejoindre = equipe.length && surRejoindre ? el('section', { class: 'wt-carte__equipe', 'aria-label': 'Équipe' },
        el('h3', { class: 'wt-panneau__sous-titre' }, 'Équipe'),
        el('ul', { class: 'wt-voyage' }, equipe.map((m) => el('li', {},
            el('button', {
                type: 'button', class: 'nv-bouton wt-voyage__ligne wt-carte__rejoindre', disabled: !m.permis,
                style: `--wt-couleur: var(--nv-joueur-${m.couleur})`,
                onclick: () => { rejoint = m.nom; panneau.fermer(); },
            },
            el('span', { class: 'wt-carte__pastille', 'aria-hidden': 'true' }, m.initiale),
            el('span', { class: 'wt-voyage__nom' }, `Aller près de ${m.nom}`,
                m.raison ? el('span', { class: 'nv-petit wt-voyage__detail' }, m.raison) : null)))))) : null;
    const aide = el('p', { class: 'nv-petit nv-doux wt-carte__aide' },
        tactile ? 'Glisse pour déplacer, pince pour zoomer.' : 'Glisse pour déplacer, molette pour zoomer.');
    const panneau = ouvrirPanneau({
        titre: `Carte · ${titre}`,
        classe: 'wt-panneau--grand wt-panneau--carte',
        contenu: [
            el('div', { class: 'wt-carte' },
                el('div', { class: 'wt-carte__gauche' }, aide, zone,
                    carte.source ? el('p', { class: 'nv-petit nv-doux wt-carte__source' }, carte.source) : null),
                el('section', { class: 'wt-carte__voyage', 'aria-label': 'Voyage rapide' },
                    rejoindre,
                    el('h3', { class: 'wt-panneau__sous-titre' }, 'Voyage rapide'),
                    libres ? null : el('p', { class: 'nv-petit nv-doux' }, 'Découvre des lieux à pied : tu pourras y revenir d’ici.'),
                    liste)),
        ],
        focus: voyageDabord ? undefined : zone,
        surFermer: () => {
            surFermer?.();
            if (choisi) surVoyager(choisi);
            if (rejoint) surRejoindre(rejoint);
        },
    });
    if (voyageDabord) (liste.querySelector('button') ?? panneau.racine.querySelector('.wt-panneau__croix')).focus();
    // Le cadre dépend de la taille du plan à l'écran, connue une fois le panneau affiché
    c = cadreInitial();
    poser();
    const surTaille = () => { c = cadreDe(carte, centreDe(c), c.largeur, (dessin.svg.clientHeight || 1) / (dessin.svg.clientWidth || 1), { borner: true }); poser(); };
    const observateur = new ResizeObserver(surTaille);
    observateur.observe(dessin.svg);
    // Coéquipiers suivis pendant que la carte est ouverte
    const minuterie = actualiser ? setInterval(() => { etat = actualiser(); poser(); }, 1000) : null;
    panneau.racine.addEventListener('close', () => {
        observateur.disconnect();
        clearInterval(minuterie);
    }, { once: true });
    return panneau;
}
