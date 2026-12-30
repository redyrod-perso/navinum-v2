/*
 * Commandes du joueur → intentions, sans DOM (testé par `npm test`) : Maj, raccourcis, pincement, molette. Le
 * déplacement (clavier et joystick) vient des commandes communes de Navinum (`api.commandes`, #427). L'écoute des
 * événements est dans src/interface/commandes.js.
 */

/** Maj gauche ou droite : courir. Suivie par keydown et keyup (pas par `shiftKey`, vu seulement à la touche suivante). */
export function estToucheMaj(code) {
    return code === 'ShiftLeft' || code === 'ShiftRight';
}

/**
 * Raccourci d'une touche (KeyboardEvent), ou null : E (interagir), J (carnet), C (compagnon, #484), M (carte, #492), Échap (menu), + et − (zoomAvant, zoomArriere, #517), et, seulement quand le focus
 * n'est sur aucun bouton (`focusLibre`), Entrée (interagir) et Tab (les lieux proches, dans la bulle de Lou, #709) ; Maj+Tab reste la navigation.
 * E, J, C et M sont lus par `key` (la lettre écrite, quelle que soit la disposition du clavier).
 */
export function raccourciDe(e, focusLibre) {
    if (e.code === 'Escape') return 'menu';
    const zoom = zoomDeTouche(e);
    if (zoom) return zoom;
    if (e.code === 'Tab') return focusLibre && !e.shiftKey ? 'lieux' : null;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') return focusLibre ? 'interagir' : null;
    const lettre = (e.key ?? '').toLowerCase();
    if (lettre === 'e') return 'interagir';
    if (lettre === 'j') return 'carnet';
    if (lettre === 'c') return 'compagnon';
    if (lettre === 'm') return 'carte';
    return null;
}

/**
 * Zoom au clavier (#517) : + (ou =, la même touche sans Maj en QWERTY ; + du pavé numérique) avance, − (ou _, − du
 * pavé) recule. Rend 'zoomAvant', 'zoomArriere' ou null. Ctrl/Cmd + et − restent le zoom du navigateur (filtrés avant).
 */
export function zoomDeTouche(e) {
    if (e.code === 'NumpadAdd' || e.key === '+' || e.key === '=') return 'zoomAvant';
    if (e.code === 'NumpadSubtract' || e.key === '-' || e.key === '_' || e.key === '−') return 'zoomArriere';
    return null;
}

/**
 * Joystick poussé au-delà de ce seuil (intensité de la librairie, de 0 à 1) : le personnage court (pas de touche Maj
 * au doigt). Le bouton du joystick s'arrête à 0,6 du rayon (intensité 0,69) : à 0,95, il fallait sortir le doigt du
 * joystick pour courir, et le bouton bloqué au bord faisait croire au joueur qu'il était à fond (#515).
 */
export const SEUIL_COURSE_JOYSTICK = 0.6;

/**
 * Réglage « Joystick » du menu (#809), en intensité de la librairie : en deçà de `tourner`, le personnage se tourne sans avancer ; à
 * partir de `course`, il court. Moyen : dès que le bouton dessiné est au bout (0,69), comme le joueur s'y attend (#515). Doux demande un peu
 * plus loin, mais toujours dans le joystick (1 à 0,8 du rayon), dont le bord s'allume quand on court.
 */
export const JOYSTICKS = Object.freeze({
    doux: { tourner: 0.35, course: 0.9 },
    moyen: { tourner: 0.25, course: 0.68 },
    vif: { tourner: 0, course: SEUIL_COURSE_JOYSTICK },
});
/** Au-dessus de `tourner`, on marche au moins à cette part de la vitesse : on voit tout de suite qu'on avance. */
const MARCHE_MIN = 0.4;

/**
 * Déplacement et allure demandés : `direction` = { x, y, intensite } des commandes communes ; `maj` : Maj enfoncée ;
 * `joystick` : la direction vient du joystick tenu (sinon du clavier). Rend { direction, course }.
 * - Clavier : l'intensité vaut toujours 1, on court seulement avec Maj (avant #515, l'intensité 1 dépassait le seuil
 *   du joystick : le personnage courait toujours et Maj ne changeait rien).
 * - Joystick : au-delà du seuil, course à pleine vitesse (intensité 1) ; en deçà, marche dont l'intensité est ramenée
 *   sur 0 à 1 (pleine marche juste avant de courir). `reglage` : nom d'un des JOYSTICKS ; tout petit appui, sauf en « vif » :
 *   `direction.tourner`, le personnage se tourne sur place.
 */
export function allureDemandee(direction, { maj = false, joystick = false, reglage = 'moyen' } = {}) {
    const intensite = direction.intensite ?? 0;
    if (!joystick || intensite <= 0) return { direction, course: maj && intensite > 0 };
    const seuils = JOYSTICKS[reglage] ?? JOYSTICKS.moyen;
    if (intensite >= seuils.course) return { direction: { ...direction, intensite: 1 }, course: true };
    if (intensite < seuils.tourner) return { direction: { ...direction, tourner: true }, course: false };
    const part = (intensite - seuils.tourner) / (seuils.course - seuils.tourner);
    return { direction: { ...direction, intensite: seuils.tourner ? MARCHE_MIN + (1 - MARCHE_MIN) * part : part }, course: false };
}

/** Pincement : écart entre deux doigts avant et après → facteur de recul de la caméra (doigts écartés = on avance). */
export function facteurPincement(ecartAvant, ecartApres) {
    if (ecartAvant <= 0 || ecartApres <= 0) return 1;
    return ecartAvant / ecartApres;
}

/** Un seul événement de molette ne recule ou n'avance pas de plus de 50 % (souris à crans rapides, pages). */
const ECART_MOLETTE = 0.4;

/**
 * Molette ou pavé tactile (WheelEvent) → facteur de recul : vers soi on recule, vers l'écran on avance.
 * - `deltaMode` : pixels (0), lignes (1, Firefox : ×16) ou pages (2 : ×400) ;
 * - pincement au pavé tactile : arrive avec `ctrlKey` (Chrome, Safari, Firefox) et de tout petits `deltaY`, d'où un
 *   gain plus fort (#517) ; le défilement à deux doigts, lui, arrive sans `ctrlKey`, par petits pas.
 * Un cran de molette (100 px) recule d'environ 22 % ; le lissage (camera.js, lisserZoom) adoucit les crans.
 */
export function facteurMolette({ deltaY = 0, deltaMode = 0, ctrlKey = false } = {}) {
    const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
    const gain = ctrlKey ? 0.01 : 0.002;
    return Math.exp(Math.max(-ECART_MOLETTE, Math.min(ECART_MOLETTE, pixels * gain)));
}

/**
 * Gestes sur la scène (#517), sans DOM : un doigt (ou la souris) tourne la caméra, deux doigts pincent pour zoomer.
 * Le joystick commun est hors de la scène : ses doigts n'arrivent jamais ici, si bien qu'on peut pincer la scène
 * pendant qu'on le tient (un doigt sur le joystick, deux sur la scène). Les doigts sont suivis par `pointerId` ;
 * au-delà de deux, seuls les deux premiers posés comptent. Quand un doigt se lève, l'autre reprend la rotation sans
 * saut (sa position est suivie pendant le pincement).
 * Rend { appui(id, x, y), glisse(id, x, y) → { tourner: { dx, dy } } | { zoom: facteur } | null, fin(id), vider(),
 * nombre() }.
 */
export function gestesScene() {
    const doigts = new Map();
    let ecart = null;
    const ecartDesDoigts = () => {
        if (doigts.size < 2) return null;
        const [a, b] = doigts.values();
        return Math.hypot(a.x - b.x, a.y - b.y);
    };
    return {
        appui(id, x, y) {
            doigts.set(id, { x, y });
            ecart = ecartDesDoigts();
        },
        glisse(id, x, y) {
            const p = doigts.get(id);
            if (!p) return null;
            const dx = x - p.x;
            const dy = y - p.y;
            p.x = x;
            p.y = y;
            const maintenant = ecartDesDoigts();
            if (maintenant !== null) {
                const [a, b] = doigts.keys();
                if (id !== a && id !== b) return null; // un troisième doigt ne fait rien
                const facteur = facteurPincement(ecart, maintenant);
                ecart = maintenant;
                return { zoom: facteur };
            }
            return dx || dy ? { tourner: { dx, dy } } : null;
        },
        fin(id) {
            if (!doigts.delete(id)) return false;
            ecart = ecartDesDoigts();
            return true;
        },
        vider() {
            doigts.clear();
            ecart = null;
        },
        nombre: () => doigts.size,
    };
}
