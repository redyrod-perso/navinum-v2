/*
 * Cadre commun des mini-jeux : la toile, la ligne d'état, le son, la pause, les cartes de début et de fin. Il occupe tout
 * l'élément qu'on lui donne (une page, ou le panneau d'un autre jeu), et ne connaît ni Navinum ni ce jeu : il rend compte
 * par des rappels. Exemple et options : README.md.
 */
import { demarrerBoucle, creerCadence, PAS } from './boucle.js';
import { creerEclats } from './dessin.js';
import { el, icone } from './elements.js';
import { desLAppui, ecouterEntrees } from './entrees.js';
import { compterEssais } from './essais.js';
import { creerSons } from './sons.js';

/** Plus petite scène lisible, en pixels du jeu : fixe la taille d'un gros pixel. */
const SCENE = { largeur: 188, hauteur: 180 };

/** Pixels de l'écran par pixel du jeu : un nombre entier de points réels, pour des pixels tous de la même taille. */
export function echelleDe(largeur, hauteur, densite = 1) {
    const d = Math.max(1, densite);
    const plancher = d >= 2 ? 1.5 : 2;
    return Math.max(plancher, Math.floor(Math.min(largeur / SCENE.largeur, hauteur / SCENE.hauteur) * d) / d);
}

/**
 * @param {HTMLElement} racine élément à remplir (position et taille fixées par la page)
 * @param {object} jeu un mini-jeu du paquet, ex. `leverDeRideau`
 * @param {object} [options]
 * @param {object} [options.reglages] configuration du mini-jeu
 * @param {boolean} [options.douce] vitesse douce cochée au départ
 * @param {boolean} [options.reduit] mouvements réduits (défaut : réglage de l'appareil)
 * @param {number} [options.passerApres] essais perdus avant de proposer « Passer et continuer » (0 : jamais)
 * @param {number} [options.perdus] essais déjà perdus avant cette page (rechargée)
 * @param {boolean} [options.direct] la partie commence tout de suite, sans carte de départ
 * @param {boolean} [options.anecdote] faux : pas de « Le savais-tu ? » sur la carte de fin (la page autour le montre)
 * @param {{ texte: string }} [options.sortie] bouton pour quitter sans finir : carte de pause, et de fin tant que « Passer » n'y est pas
 * @param {() => void} [options.surSortie] bouton `sortie` touché
 * @param {{ texte: string, toujours?: boolean }} [options.suite] bouton de la carte de fin (`toujours` : aussi après un échec)
 * @param {() => void} [options.surSuite] bouton `suite` touché
 * @param {() => void} [options.surPasser] « Passer et continuer » touché (« Passer », en pleine partie, pour un jeu `sansEchec`)
 * @param {(essai: { perdus: number }) => void} [options.surRate] jeu `sansEchec` : un essai raté, la partie continue
 * @param {(fin: { gagne: boolean, perdus: number }) => void} [options.surFin] une partie vient de finir
 * @param {(etat: 'debut'|'jeu'|'pause'|'fin') => void} [options.surEtat]
 * @returns {Promise<{ pause: Function, accueil: Function, ouvrirSuite: Function, detruire: Function, etat: string }>}
 */
export async function monter(racine, jeu, options = {}) {
    const {
        passerApres = 0, perdus = 0, direct = false, anecdote = true, suite = null, sortie = null,
        surSuite = () => {}, surPasser = () => {}, surSortie = () => {}, surFin = () => {}, surRate = () => {}, surEtat = () => {},
    } = options;
    const reglages = jeu.normaliser(options.reglages);
    const textes = jeu.textes(reglages);
    const reduit = options.reduit ?? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const charge = await jeu.charger?.(reglages);

    let etat = null;
    let scene = null;
    let k = 2;
    /** Place libre en haut, entre le bloc d'état et les boutons (pixels du jeu). */
    const libre = { debut: 0, fin: 0 };
    let douce = Boolean(options.douce);
    let cleMessage;
    /** Scène en pixels du jeu ; `haut` : place prise par la ligne d'état ; `doigt` : plus petite zone à toucher (44 px de l'écran). */
    const taille = { largeur: 0, hauteur: 0, haut: 0, doigt: 0 };
    const sons = creerSons();
    const eclats = creerEclats(reduit);
    const essais = compterEssais(passerApres, perdus);
    let suiteToujours = Boolean(suite?.toujours);
    let suiteOuverte = false;
    const cadence = creerCadence();

    const toile = el('canvas', { class: 'mj-toile', role: 'img', 'aria-label': textes.scene });
    const ctx = toile.getContext('2d', { alpha: false });
    const texteInfo = el('b');
    const barre = el('i');
    const blocInfo = el('div', { class: 'mj-info' }, texteInfo, el('div', { class: 'mj-barre' }, barre));
    const boutonSon = el('button', { type: 'button', class: 'mj-rond', 'aria-label': 'Son', onclick: () => { basculerSon(); boutonSon.blur(); } });
    const boutonPause = el('button', { type: 'button', class: 'mj-rond', 'aria-label': 'Pause', ...desLAppui(() => mettreEnPause()) }, icone('pause'));
    // Jeu où l'on ne perd jamais (`jeu.sansEchec`) : sans carte de fin ratée, « Passer » est dans la partie, comme la suite ouverte par un coéquipier
    const boutonPasser = el('button', { type: 'button', class: 'mj-option mj-passer', hidden: true, onclick: () => (suiteOuverte ? surSuite() : surPasser()) });
    const haut = el('div', { class: 'mj-haut' }, blocInfo, boutonPasser, boutonSon, boutonPause);
    const message = el('p', { class: 'mj-message', role: 'status' });
    const carte = el('div', { class: 'mj-carte', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `mj-titre-${jeu.id}` });
    const voile = el('div', { class: 'mj-voile', hidden: true }, carte);
    const cadre = el('div', { class: `mj mj--${jeu.id}` }, toile, haut, message, voile);
    // Boutons à l'écran d'un jeu qui en a besoin (`jeu.commandes`, voir commandes.js), sous les cartes
    const commandes = jeu.commandes?.(cadre, () => ajuster()) ?? null;
    if (commandes) { haut.before(commandes.element); cadre.classList.add('mj--commandes'); }
    racine.replaceChildren(cadre);

    const entrees = ecouterEntrees(cadre, { actif: () => etat === 'jeu', echelle: () => k, surPause: () => mettreEnPause(), commandes, appuis: jeu.clavier ? (e) => scene.touche(e) : Boolean(jeu.appuis), glisser: Boolean(jeu.glisser) });

    function dire(texte, duree = 1800) {
        message.textContent = texte;
        message.classList.add('mj-message--visible');
        clearTimeout(cleMessage);
        cleMessage = setTimeout(() => message.classList.remove('mj-message--visible'), duree);
    }

    function dessinerSon() {
        boutonSon.setAttribute('aria-pressed', String(sons.actif));
        boutonSon.replaceChildren(icone(sons.actif ? 'son' : 'muet'));
    }

    function basculerSon() {
        sons.activer(!sons.actif);
        dessinerSon();
    }

    // --- Cartes -------------------------------------------------------------------------------------------------------
    const bouton = (texte, action, principal = false) => el('button', { type: 'button', class: principal ? 'nv-bouton nv-bouton--principal' : 'nv-bouton', onclick: action }, texte);
    const bascule = (texte, valeur, changer) => {
        const b = el('button', { type: 'button', class: 'mj-option', 'aria-pressed': String(valeur()) }, texte);
        b.addEventListener('click', () => { changer(); b.setAttribute('aria-pressed', String(valeur())); });
        return b;
    };
    const preferences = () => el('div', { class: 'mj-options' },
        bascule('Vitesse douce', () => douce, () => { douce = !douce; scene.adoucir(douce); }),
        bascule('Son', () => sons.actif, basculerSon));

    function montrer(titre, ...contenu) {
        carte.replaceChildren(el('h2', { id: `mj-titre-${jeu.id}` }, titre), ...contenu.flat().filter(Boolean));
        voile.hidden = false;
        voile.classList.toggle('mj-voile--opaque', etat === 'pause');
        haut.inert = true;
        carte.scrollTop = 0;
        carte.querySelector('.nv-bouton--principal')?.focus({ preventScroll: true });
    }

    function changerEtat(nouveau) {
        etat = nouveau;
        entrees.relacher();
        scene?.relacher?.();
        surEtat(nouveau);
    }

    function preparer() {
        eclats.vider();
        mesurer();
        scene = jeu.creer({ ctx, taille, reglages, charge, douce, reduit, sons, eclats, dire, finir, rater });
        message.classList.remove('mj-message--visible');
    }

    function accueil() {
        changerEtat('debut');
        preparer();
        montrer(textes.titre,
            el('p', {}, textes.consigne),
            el('p', { class: 'mj-geste' }, icone('doigt'), el('span', {}, textes.geste)),
            preferences(),
            el('div', { class: 'mj-actions' }, bouton('Jouer', lancer, true)));
    }

    function commencer() {
        voile.hidden = true;
        haut.inert = false;
        document.activeElement?.blur?.();
        changerEtat('jeu');
    }

    function lancer() {
        preparer();
        commencer();
    }

    function mettreEnPause() {
        if (etat !== 'jeu') return;
        changerEtat('pause');
        montrer('Pause', preferences(), el('div', { class: 'mj-actions' }, bouton('Reprendre', commencer, true), bouton('Recommencer', lancer), boutonSortie()));
    }

    const boutonSortie = () => (sortie ? bouton(sortie.texte, () => surSortie()) : null);

    /** Jeu `sansEchec` : « Passer » après assez d'essais ratés, ou la suite qu'un coéquipier a ouverte. */
    function proposerDePasser() {
        boutonPasser.textContent = suiteOuverte ? 'Continuer' : 'Passer';
        boutonPasser.setAttribute('aria-label', suiteOuverte ? suite.texte : 'Passer et continuer');
        boutonPasser.hidden = !jeu.sansEchec || !(suiteOuverte || essais.peutPasser());
        cadre.classList.toggle('mj--passer', !boutonPasser.hidden);
    }

    function rater() {
        essais.noter(false);
        proposerDePasser();
        surRate({ perdus: essais.perdus });
    }

    function finir({ gagne, titre, texte }) {
        if (etat !== 'jeu') return;
        changerEtat('fin');
        essais.noter(gagne);
        proposerDePasser(); // réussi : « Passer » ne revient pas en rejouant
        suiteToujours ||= gagne; // réussi une fois : rejouer et perdre n'y change rien
        const continuer = (principal) => suite && bouton(suite.texte, () => surSuite(), principal);
        const actions = gagne
            ? [continuer(true), bouton('Rejouer', lancer, !suite)]
            : [
                bouton('Réessayer', lancer, true),
                douce ? null : bouton('Réessayer en douceur', () => { douce = true; lancer(); }),
                suiteToujours ? continuer(false) : essais.peutPasser() ? bouton('Passer et continuer', () => surPasser()) : boutonSortie(),
            ];
        montrer(titre, el('p', {}, texte),
            gagne && anecdote ? el('p', { class: 'mj-anecdote' }, el('b', {}, 'Le savais-tu ?'), ' ', textes.anecdote) : null,
            el('div', { class: 'mj-actions' }, actions));
        surFin({ gagne, perdus: essais.perdus });
    }

    // Échap reprend, si l'on est bien dans la carte de pause (pas dans un panneau ouvert par la page autour)
    carte.addEventListener('keydown', (e) => {
        // Touche encore tenue depuis la partie : elle ne choisit pas un bouton qui vient d'apparaître
        if (e.repeat && [' ', 'Enter'].includes(e.key)) e.preventDefault();
        if (e.key !== 'Escape' || etat !== 'pause') return;
        e.stopPropagation();
        e.preventDefault(); // dans un <dialog>, la même touche le ferme (« cancel »), donc remettrait en pause
        commencer();
    });

    // --- Taille et boucle -----------------------------------------------------------------------------------------------
    /** Rend vrai si la scène a changé de taille. */
    function mesurer() {
        const { width, height } = cadre.getBoundingClientRect();
        if (!width || !height) return false;
        k = echelleDe(width, height, window.devicePixelRatio);
        const { left, top } = cadre.getBoundingClientRect();
        libre.debut = Math.ceil((blocInfo.getBoundingClientRect().right - left) / k) + 2;
        libre.fin = Math.floor((boutonSon.getBoundingClientRect().left - left) / k) - 2;
        taille.haut = Math.ceil((boutonSon.getBoundingClientRect().bottom - top) / k) + 2;
        taille.doigt = 44 / k;
        const largeur = Math.ceil(width / k);
        const hauteur = Math.ceil((height - (commandes?.reserve(width, height) ?? 0)) / k);
        if (largeur === taille.largeur && hauteur === taille.hauteur) return false;
        Object.assign(taille, { largeur, hauteur });
        toile.width = largeur;
        toile.height = hauteur;
        toile.style.width = `${largeur * k}px`;
        toile.style.height = `${hauteur * k}px`;
        ctx.imageSmoothingEnabled = false;
        return true;
    }
    function ajuster() {
        if (!scene || !mesurer()) return;
        scene.redimensionner(taille);
        scene.dessiner(libre);
    }
    const observateur = new ResizeObserver(ajuster);
    observateur.observe(cadre);

    function informer({ texte, part }) {
        if (texteInfo.textContent !== texte) texteInfo.textContent = texte;
        barre.style.transform = `scaleX(${Math.max(0, Math.min(1, part)).toFixed(3)})`;
    }

    const boucle = demarrerBoucle((secondes) => {
        if (!scene || !taille.largeur) return;
        if (etat === 'jeu') {
            const faits = cadence(secondes, () => {
                const pas = PAS * scene.allure();
                scene.avancer(pas, entrees.etat);
                entrees.etat.saut = false;
                entrees.etat.appuis.length = 0;
                eclats.avancer(pas);
                return etat === 'jeu';
            });
            if (faits) entrees.etat.glisse = 0;
        } else if (etat === 'debut' && !reduit) scene.attendre?.(secondes);
        scene.dessiner(libre);
        informer(scene.info());
    });

    dessinerSon();
    proposerDePasser();
    if (direct) lancer();
    else accueil();

    return {
        get etat() { return etat; },
        /** La partie montée (essais automatiques). */
        get scene() { return scene; },
        pause: mettreEnPause,
        accueil,
        /** La suite est ouverte sans réussir (un coéquipier a réussi) : `texte` le dit, le joueur finit sa partie s'il veut. */
        ouvrirSuite(texte) {
            if (suiteToujours) return;
            suiteToujours = true;
            suiteOuverte = true;
            proposerDePasser();
            dire(texte, 3000);
            if (etat === 'fin') carte.querySelector('.mj-actions').append(bouton(suite.texte, () => surSuite()));
        },
        detruire() {
            boucle.arreter();
            observateur.disconnect();
            entrees.arreter();
            sons.arreter();
            clearTimeout(cleMessage);
            cadre.remove();
        },
    };
}
