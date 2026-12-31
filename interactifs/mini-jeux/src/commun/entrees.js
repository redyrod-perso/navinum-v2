/*
 * Entrées communes : un doigt (ou la souris) qui glisse n'importe où, et les flèches du clavier (Q et D, A et D aussi).
 * État lu par la logique à chaque pas : `gauche`, `droite` (touches tenues) et `glisse` (déplacement du doigt depuis le
 * pas d'avant, en pixels du jeu).
 */
const GAUCHE = ['ArrowLeft', 'q', 'a'];
const DROITE = ['ArrowRight', 'd'];
const touche = (e) => (e.key?.length === 1 ? e.key.toLowerCase() : e.key);

/**
 * @param {HTMLElement} zone où l'on pose le doigt (les boutons gardent le leur)
 * @param {{ actif: () => boolean, echelle: () => number, surPause: () => void }} options `echelle` : pixels de l'écran par
 *   pixel du jeu ; `surPause` : Échap, P, ou page quittée des yeux
 */
export function ecouterEntrees(zone, { actif, echelle, surPause }) {
    const etat = { gauche: false, droite: false, glisse: 0 };
    let doigt = null;
    const fin = new AbortController();
    const ecouter = (cible, type, rappel) => cible.addEventListener(type, rappel, { signal: fin.signal });
    const relacher = () => { etat.gauche = false; etat.droite = false; etat.glisse = 0; doigt = null; };

    // Un seul doigt compte : le premier posé. Un autre doigt posé pendant ce temps ne fait pas sauter le personnage.
    ecouter(zone, 'pointerdown', (e) => {
        if (!actif() || doigt || e.target.closest?.('button')) return;
        doigt = { id: e.pointerId, x: e.clientX };
    });
    ecouter(window, 'pointermove', (e) => {
        if (doigt?.id !== e.pointerId) return;
        etat.glisse += (e.clientX - doigt.x) / echelle();
        doigt.x = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel']) ecouter(window, type, (e) => { if (doigt?.id === e.pointerId) doigt = null; });
    ecouter(zone, 'contextmenu', (e) => e.preventDefault());

    ecouter(window, 'keydown', (e) => {
        if (!actif() || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = touche(e);
        if (GAUCHE.includes(t)) etat.gauche = true;
        else if (DROITE.includes(t)) etat.droite = true;
        else if (t === 'Escape' || t === 'p') surPause();
        else return;
        // Échap ne doit pas aussi rouvrir ce qu'il vient de fermer : la même touche reprend la partie depuis la pause
        e.stopImmediatePropagation();
        e.preventDefault();
    });
    ecouter(window, 'keyup', (e) => {
        if (GAUCHE.includes(touche(e))) etat.gauche = false;
        if (DROITE.includes(touche(e))) etat.droite = false;
    });
    const quitter = () => { relacher(); if (actif()) surPause(); };
    ecouter(window, 'blur', quitter);
    ecouter(document, 'visibilitychange', () => { if (document.hidden) quitter(); });

    return { etat, relacher, arreter: () => fin.abort() };
}
