/*
 * Entrées communes : un doigt (ou la souris) qui glisse n'importe où, et les flèches du clavier (Q et D, A et D aussi).
 * État lu par la logique à chaque pas : `gauche`, `droite` (touches tenues) et `glisse` (déplacement du doigt depuis le
 * pas d'avant, en pixels du jeu). Avec des boutons à l'écran (`commandes`), les doigts tiennent les boutons au lieu de glisser, et `saut`
 * est vrai au pas qui suit un appui : un par appui, même tenu.
 */
const GAUCHE = ['ArrowLeft', 'q', 'a'];
const DROITE = ['ArrowRight', 'd'];
const SAUT = ['ArrowUp', ' ', 'z', 'w'];
const touche = (e) => (e.key?.length === 1 ? e.key.toLowerCase() : e.key);

/**
 * Écouteurs d'un bouton touché en pleine partie : il répond dès que le doigt se pose, car le navigateur n'envoie pas de clic tant qu'un autre
 * doigt joue, ou s'il vient de se lever. Souris et clavier : le clic. `action` peut être appelée deux fois pour un même appui.
 */
export const desLAppui = (action) => ({
    onpointerdown: (e) => { if (e.pointerType !== 'mouse') { e.preventDefault(); action(); } },
    onclick: () => action(),
});

/**
 * @param {HTMLElement} zone où l'on pose le doigt (les boutons gardent le leur)
 * @param {{ actif: () => boolean, echelle: () => number, surPause: () => void, commandes?: object }} options `echelle` : pixels de l'écran
 *   par pixel du jeu ; `surPause` : Échap, P, ou page quittée des yeux ; `commandes` : voir commandes.js
 */
export function ecouterEntrees(zone, { actif, echelle, surPause, commandes = null }) {
    const etat = { gauche: false, droite: false, glisse: 0, saut: false };
    const clavier = { gauche: false, droite: false };
    let doigt = null;
    /** Avec des boutons : la commande tenue par chaque doigt. */
    const doigts = new Map();
    const fin = new AbortController();
    const ecouter = (cible, type, rappel) => cible.addEventListener(type, rappel, { signal: fin.signal });
    const tenir = () => {
        const tenues = new Set(doigts.values());
        for (const cote of ['gauche', 'droite']) etat[cote] = clavier[cote] || tenues.has(cote);
        commandes?.allumer(tenues);
    };
    const relacher = () => {
        Object.assign(etat, { glisse: 0, saut: false });
        Object.assign(clavier, { gauche: false, droite: false });
        doigt = null;
        doigts.clear();
        tenir();
    };

    // Un seul doigt compte : le premier posé. Un autre doigt posé pendant ce temps ne fait pas sauter le personnage.
    ecouter(zone, 'pointerdown', (e) => {
        if (!actif() || e.target.closest?.('button')) return;
        if (commandes) {
            const commande = commandes.lire(e);
            if (!commande) return;
            doigts.set(e.pointerId, commande);
            if (commande === 'saut') etat.saut = true;
            tenir();
        } else doigt ??= { id: e.pointerId, x: e.clientX };
    });
    ecouter(window, 'pointermove', (e) => {
        if (doigts.has(e.pointerId)) {
            doigts.set(e.pointerId, commandes.lire(e, doigts.get(e.pointerId)));
            tenir();
        }
        if (doigt?.id !== e.pointerId) return;
        etat.glisse += (e.clientX - doigt.x) / echelle();
        doigt.x = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel']) {
        ecouter(window, type, (e) => {
            if (doigt?.id === e.pointerId) doigt = null;
            if (doigts.delete(e.pointerId)) tenir();
        });
    }
    ecouter(zone, 'contextmenu', (e) => e.preventDefault());

    ecouter(window, 'keydown', (e) => {
        if (!actif() || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = touche(e);
        if (GAUCHE.includes(t)) clavier.gauche = true;
        else if (DROITE.includes(t)) clavier.droite = true;
        else if (commandes && SAUT.includes(t)) etat.saut ||= !e.repeat;
        else if (t === 'Escape' || t === 'p') surPause();
        else return;
        tenir();
        // Échap ne doit pas aussi rouvrir ce qu'il vient de fermer : la même touche reprend la partie depuis la pause
        e.stopImmediatePropagation();
        e.preventDefault();
    });
    ecouter(window, 'keyup', (e) => {
        if (GAUCHE.includes(touche(e))) clavier.gauche = false;
        if (DROITE.includes(touche(e))) clavier.droite = false;
        tenir();
    });
    const quitter = () => { relacher(); if (actif()) surPause(); };
    ecouter(window, 'blur', quitter);
    ecouter(document, 'visibilitychange', () => { if (document.hidden) quitter(); });

    return { etat, relacher, arreter: () => fin.abort() };
}
