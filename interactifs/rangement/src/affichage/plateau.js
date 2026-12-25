/*
 * Plateau d'un entrepôt en DOM (pas de moteur de jeu) : une grille de cases fixes (blocs, échelles, zones), et par-dessus
 * les caisses et les dockers, placés par des variables CSS (--x, --y) pour que poussées et chutes glissent (sans
 * animation avec prefers-reduced-motion). Chaque case a un nom accessible (« caisse : Thé », « zone B : Inde »).
 * Le nom d'une marchandise s'affiche quelques secondes près de sa caisse (`montrerNom()`, #360) : quand le docker du
 * joueur la touche, ou quand le joueur tape ou clique sa case (`onCase`).
 * Couleurs : uniquement les variables du thème (styles.css) ; les dessins embarqués (`dessins.js`, #361) ont les leurs.
 * Dockers animés (#361) : à chaque mise à jour, un docker qui a bougé marche, grimpe (échelle) ou pousse (une caisse a
 * avancé devant lui), tourné du côté où il va ; immobiles avec prefers-reduced-motion (styles.css).
 */
import { el, svg } from './dom.js';
import { dessinDocker, dessinMarchandise, dessinZone } from './dessins.js';
import { HAUTEUR, LARGEUR, tuile } from '../logique/monde.js';
import { etiquetteEn } from '../logique/entrepot.js';

/** Durée d'un mouvement animé du docker (ms), un peu plus qu'un pas. */
const DUREE_ANIMATION = 320;

const TYPES = { '#': 'plancher', B: 'brique', X: 'sol', H: 'echelle', z: 'zone', '.': 'vide' };
const NOMS = { plancher: 'plancher', brique: 'brique', sol: 'sol', echelle: 'échelle', vide: 'vide' };

/** Lettre d'une zone d'après son rang (A, B, C…) : affichée sur la zone et dans la légende. */
export const lettre = (rang) => String.fromCharCode(65 + rang);

export class Plateau {
    /**
     * @param {Object} options
     * @param {Object} options.textes - textes du thème (caisse, caisse lourde, docker…)
     * @param {(etiquette: string) => string} options.nomZone - nom affiché d'une étiquette de zone
     * @param {(element: *) => {nom: string, icone?: string, image?: string}} options.objet - objet d'une caisse
     * @param {Array<{nom: string, initiale: string, bot?: boolean}>} options.dockers - qui joue chaque docker
     * @param {(x: number, y: number) => void} [options.onCase] - case tapée ou cliquée
     */
    constructor({ textes, nomZone, objet, dockers, onCase = null }) {
        Object.assign(this, { textes, nomZone, objet, dockers });
        this.cases = [];
        this.caisses = new Map();
        this.pions = new Map();
        this.grille = el('div', { class: 'en-grille', role: 'group', 'aria-label': `Plan de l'${textes.entrepot}` });
        this.calque = el('div', { class: 'en-calque', 'aria-hidden': 'true' });
        // Nom d'une marchandise près de sa caisse : décoratif (le jeu l'annonce aux lecteurs d'écran)
        this.nom = el('div', { class: 'en-nom', hidden: true });
        this.racine = el('div', { class: 'en-plateau' }, el('div', { class: 'en-cadre' }, this.grille, this.calque, this.nom));
        if (onCase) {
            this.grille.addEventListener('click', (ev) => {
                const c = this.cases.find(k => k.noeud === ev.target.closest('.en-case'));
                if (c) onCase(c.x, c.y);
            });
        }
    }

    /**
     * Nom de la marchandise de la caisse `id` près d'elle (au-dessus, ou dessous sur la première rangée), pendant
     * `duree` ms.
     */
    montrerNom(entrepot, id, duree = 2500) {
        const caisse = entrepot.monde.caisses.find(c => c.id === id);
        if (!caisse) return;
        clearTimeout(this.minuteurNom);
        this.nom.textContent = this.objet(caisse.element).nom;
        this.nom.style.setProperty('--x', caisse.x);
        this.nom.style.setProperty('--y', caisse.y);
        this.nom.classList.toggle('en-nom--dessous', caisse.y === 0);
        this.nom.classList.toggle('en-nom--gauche', caisse.x === 0);
        this.nom.classList.toggle('en-nom--droite', caisse.x === LARGEUR - 1);
        this.nom.hidden = false;
        this.minuteurNom = setTimeout(() => { this.nom.hidden = true; }, duree);
    }

    /** Construit les cases fixes d'un nouvel entrepôt. */
    creer(entrepot) {
        const { monde } = entrepot;
        this.cases = [];
        this.caisses.clear();
        this.pions.clear();
        const cases = [];
        for (let y = 0; y < HAUTEUR; y++) {
            for (let x = 0; x < LARGEUR; x++) {
                const type = TYPES[tuile(monde, x, y)] || 'vide';
                const rang = entrepot.zones.findIndex(z => z.x === x && z.y === y);
                // Zone : drapeau ou emblème de son pays (#361), et sa lettre (légende)
                const dessin = type === 'zone' ? dessinZone(entrepot.zones[rang]?.etiquette) : null;
                const contenu = type === 'zone'
                    ? [dessin ? el('span', { class: 'en-zone__drapeau' }, svg(dessin)) : null, el('span', { class: 'en-zone__lettre' }, lettre(rang))]
                    : null;
                const noeud = el('div', { class: `en-case en-case--${type}`, role: 'img' }, contenu);
                this.cases.push({ x, y, type, rang, noeud });
                cases.push(noeud);
            }
        }
        this.grille.replaceChildren(...cases);
        this.calque.replaceChildren();
        this.nom.hidden = true;
        this.avant = new Map();
        for (const caisse of monde.caisses) {
            const objet = this.objet(caisse.element);
            const dessin = objet.image ? null : dessinMarchandise(objet.icone);
            const noeud = el('div', { class: `en-caisse${caisse.lourde ? ' en-caisse--lourde' : ''}` },
                // Image de l'objet (configuration), sinon son dessin embarqué (#361), sinon son icône ; décoratifs : le
                // nom de la caisse est dans la grille
                objet.image ? el('img', { class: 'en-caisse__image', src: objet.image, alt: '' })
                    : dessin ? el('span', { class: 'en-caisse__dessin' }, svg(dessin))
                        : el('span', { class: 'en-caisse__icone' }, objet.icone || objet.nom.slice(0, 1)),
                caisse.lourde ? el('span', { class: 'en-caisse__poids' }, '×2') : null,
                el('span', { class: 'en-caisse__cadenas' }, '🔒'));
            this.caisses.set(caisse.id, noeud);
            this.calque.append(noeud);
        }
        monde.dockers.forEach((docker) => {
            const qui = this.dockers[docker.id] || { nom: this.textes.docker, initiale: '?' };
            const noeud = el('div', { class: `en-docker en-docker--${docker.id + 1}${qui.bot ? ' en-docker--bot' : ''}` },
                el('span', { class: 'en-docker__perso' }, svg(dessinDocker(qui.bot)), el('span', { class: 'en-docker__initiale' }, qui.initiale)),
                qui.bot ? el('span', { class: 'en-docker__bot' }, 'robot') : null);
            this.pions.set(docker.id, noeud);
            this.calque.append(noeud);
        });
    }

    /**
     * Met à jour caisses, dockers et noms accessibles.
     * @param {Object} entrepot
     * @param {{controle: number, coincees: number[]}} options - docker du joueur, caisses coincées (contour pointillé)
     */
    maj(entrepot, { controle = 0, coincees = [] } = {}) {
        const { monde } = entrepot;
        // Une case qui porte une caisse se tape pour lire son nom
        for (const c of this.cases) c.noeud.classList.remove('en-case--touchable');
        for (const caisse of monde.caisses) {
            this.cases[caisse.y * LARGEUR + caisse.x]?.noeud.classList.add('en-case--touchable');
            const noeud = this.caisses.get(caisse.id);
            noeud.style.setProperty('--x', caisse.x);
            noeud.style.setProperty('--y', caisse.y);
            noeud.classList.toggle('en-caisse--fixee', caisse.fixee);
            noeud.classList.toggle('en-caisse--coincee', coincees.includes(caisse.id));
        }
        for (const docker of monde.dockers) {
            const noeud = this.pions.get(docker.id);
            this.animer(monde, docker, noeud);
            noeud.style.setProperty('--x', docker.x);
            noeud.style.setProperty('--y', docker.y);
            noeud.classList.toggle('en-docker--controle', docker.id === controle);
            // Deux dockers sur la même case : décalés pour rester visibles tous les deux
            const ici = monde.dockers.filter(d => d.x === docker.x && d.y === docker.y);
            noeud.classList.toggle('en-docker--partage', ici.length > 1);
            noeud.classList.toggle('en-docker--decale', ici[0].id !== docker.id);
        }
        for (const c of this.cases) c.noeud.setAttribute('aria-label', this.nomDeCase(entrepot, c, coincees));
        this.avant = new Map([
            ...monde.dockers.map(d => [`d${d.id}`, { x: d.x, y: d.y }]),
            ...monde.caisses.map(c => [`c${c.id}`, { x: c.x, y: c.y }]),
        ]);
    }

    /**
     * Mouvement du docker depuis la mise à jour précédente : poussée (une caisse a avancé d'autant, depuis sa nouvelle
     * case), montée ou descente d'échelle, marche ; il se tourne du côté où il va.
     */
    animer(monde, docker, noeud) {
        const avant = this.avant?.get(`d${docker.id}`);
        if (!avant || (avant.x === docker.x && avant.y === docker.y)) return;
        const dx = docker.x - avant.x;
        const dy = docker.y - avant.y;
        if (dx) noeud.classList.toggle('en-docker--gauche', dx < 0);
        const poussee = dx !== 0 && monde.caisses.some((c) => {
            const a = this.avant.get(`c${c.id}`);
            return a && a.x === docker.x && a.y === docker.y && c.x === a.x + dx;
        });
        const echelle = dy !== 0 && [tuile(monde, docker.x, docker.y), tuile(monde, avant.x, avant.y)].includes('H');
        const mouvement = poussee ? 'pousse' : echelle ? 'grimpe' : dx ? 'marche' : null;
        if (!mouvement) return;
        noeud.classList.remove('en-docker--pousse', 'en-docker--grimpe', 'en-docker--marche');
        void noeud.offsetWidth; // relance l'animation si le même mouvement se répète
        noeud.classList.add(`en-docker--${mouvement}`);
        clearTimeout(noeud.minuteur);
        noeud.minuteur = setTimeout(() => noeud.classList.remove(`en-docker--${mouvement}`), DUREE_ANIMATION);
    }

    /** Nom accessible d'une case : son contenu (caisse, dockers), puis la case elle-même. */
    nomDeCase(entrepot, c, coincees) {
        const { monde } = entrepot;
        const parties = [];
        const caisse = monde.caisses.find(k => k.x === c.x && k.y === c.y);
        if (caisse) {
            const type = caisse.lourde ? this.textes.caisseLourde : this.textes.caisse;
            let nom = `${type} : ${this.objet(caisse.element).nom}`;
            if (caisse.fixee) nom += ', rangée';
            else if (coincees.includes(caisse.id)) nom += ', coincée';
            parties.push(nom);
        }
        for (const d of monde.dockers.filter(k => k.x === c.x && k.y === c.y)) {
            const qui = this.dockers[d.id];
            parties.push(qui ? `${this.textes.docker} ${qui.nom}` : this.textes.docker);
        }
        if (c.type === 'zone') parties.push(`zone ${lettre(c.rang)} : ${this.nomZone(etiquetteEn(entrepot, c.x, c.y))}`);
        else if (c.type !== 'vide' || !parties.length) parties.push(NOMS[c.type]);
        return parties.join(', ');
    }
}
