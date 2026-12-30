/*
 * Commandes du joueur dans la page : clavier, souris et tactile. Les calculs sont dans src/logique/ (testés) ; ici,
 * seulement l'écoute des événements du DOM.
 *
 * - Déplacement : les commandes communes de Navinum (`api.commandes`, #427) : ZQSD, WASD ou flèches au clavier,
 *   joystick translucide fixe en bas à droite sur un écran tactile (bouton poussé au bord : courir, #515).
 * - Clavier, en plus : Maj (gauche ou droite) pour courir ; raccourcis E ou Entrée (interagir), J (carnet), Tab
 *   (bulle de Lou, le focus sur ses choix, #709), Échap (menu), seulement quand aucun panneau n'est ouvert et qu'aucun bouton n'a le focus : Tab
 *   et Entrée gardent leur rôle dans les panneaux et sur les boutons.
 * - Souris : bouton enfoncé et glisser sur la scène pour tourner la caméra, molette pour le zoom.
 * - Pavé tactile : pincer zoome (événement `wheel` avec `ctrlKey`), glisser à deux doigts aussi (#517).
 * - Tactile : glisser sur la scène tourne la caméra ; deux doigts qui pincent zooment, même joystick tenu.
 * - Zoom : aussi + et − au clavier, et les boutons + / − de l'écran (`zoomer(sens)`). Le recul voulu est dans
 *   `camera.etat().distance` ; le lissage à l'affichage est dans src/scene/monde.js (logique/camera.js, lisserZoom).
 */
import { allureDemandee, estToucheMaj, facteurMolette, gestesScene, raccourciDe } from '../logique/commandes.js';
import { orbiter, partDuRecul, PAS_TOUCHE, reculDeLaPart, zoomer } from '../logique/camera.js';

/** Une saisie, une liste ou un panneau a le focus : ses touches lui reviennent. */
function focusSurUneSaisie(cible) {
    return cible instanceof Element && Boolean(cible.closest('input, textarea, select, dialog, [contenteditable]'));
}

/**
 * Écoute les commandes sur la zone de jeu `zone` (le canvas et ce qui le recouvre). `deplacement` : les commandes
 * communes (`api.commandes.ecouter(...)`, joystick compris) ; `joystick` : l'élément du joystick donné à la librairie
 * (son toucher dit que la direction vient du doigt et non du clavier, #515) ; `camera` : réglage de départ ; `options()` rend
 * { sensibilite, inverser, reculMax } (réglages du menu, recul maximal du cran, #521) ; `actif()` dit si le jeu accepte les commandes (aucun panneau ouvert) ;
 * `raccourcis` : { interagir, carnet, compagnon, lieux, carte, menu }, fonctions appelées par E ou Entrée, J, C, Tab, M et Échap.
 * `surGeste()` : un appui, une touche ou la molette, n'importe où dans la page (il passe le tour d'arrivée, #670).
 * Rend { direction(), course(), camera: { etat(), orienter(lacet), incliner(tangage), tenue() }, zoomer(sens), recul: { part(), regler(part) }, relacher(), arreter() } ; `zoomer(1)` recule d'un
 * pas, `zoomer(-1)` avance (boutons + / − de l'écran) ; `recul` : le même, de 0 (tout près) à 1 (curseur du menu, #765).
 */
export function ecouterCommandes({ zone, deplacement, joystick = null, camera, options = () => ({}), actif = () => true, raccourcis = {}, surGeste = () => {} }) {
    /** Touches Maj enfoncées (ShiftLeft, ShiftRight), suivies par keydown et keyup. */
    const maj = new Set();
    /** Doigt posé sur le joystick (pointerId), ou null : la direction vient alors du clavier. */
    let doigtJoystick = null;
    let cam = { ...camera };
    /** Doigts ou souris posés sur la scène (caméra) : rotation à un doigt, pincement à deux. */
    const gestes = gestesScene();
    const pas = (sens) => { cam = zoomer(cam, sens > 0 ? PAS_TOUCHE : 1 / PAS_TOUCHE, options().reculMax); };

    function surTouche(e) {
        if (estToucheMaj(e.code)) maj.add(e.code);
        if (e.altKey || e.ctrlKey || e.metaKey || focusSurUneSaisie(e.target) || !actif()) return;
        const nom = raccourciDe(e, focusLibre());
        if (nom === 'zoomAvant' || nom === 'zoomArriere') {
            e.preventDefault(); // touche tenue : le zoom continue (répétition du clavier)
            pas(nom === 'zoomAvant' ? -1 : 1);
            return;
        }
        const raccourci = raccourcis[nom];
        if (raccourci) {
            if (e.repeat) return;
            e.preventDefault();
            raccourci();
        }
    }
    function surRelache(e) {
        maj.delete(e.code);
    }
    /** Le focus n'est sur aucun bouton : sur la page ou sur la scène. */
    function focusLibre() {
        const actifDom = document.activeElement;
        return !actifDom || actifDom === document.body || zone.contains(actifDom);
    }
    function toutRelacher() {
        maj.clear();
        doigtJoystick = null;
        gestes.vider();
    }

    function surAppui(e) {
        if (!actif()) return;
        gestes.appui(e.pointerId, e.clientX, e.clientY);
        try { zone.setPointerCapture?.(e.pointerId); } catch { /* pointeur déjà relâché */ }
        e.preventDefault();
    }

    function surGlisse(e) {
        const geste = gestes.glisse(e.pointerId, e.clientX, e.clientY);
        if (geste?.zoom) cam = zoomer(cam, geste.zoom, options().reculMax); // deux doigts : pas de rotation pendant ce temps
        // Au doigt, la sensibilité du menu est adoucie (camera.js FACTEUR_TOUCHER, #521) ; la souris la garde telle quelle
        else if (geste?.tourner) cam = orbiter(cam, geste.tourner.dx, geste.tourner.dy, { ...options(), toucher: e.pointerType === 'touch' });
    }

    function finPointeur(e) {
        gestes.fin(e.pointerId);
    }

    /** Molette, ou pavé tactile (pincement : `ctrlKey`, empêché pour ne pas zoomer la page). */
    function surMolette(e) {
        e.preventDefault();
        if (!actif()) return;
        cam = zoomer(cam, facteurMolette(e), options().reculMax);
    }

    const surJoystick = (e) => { doigtJoystick = e.pointerId; };
    const finJoystick = (e) => { if (e.pointerId === doigtJoystick) doigtJoystick = null; };
    joystick?.addEventListener('pointerdown', surJoystick);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) joystick?.addEventListener(type, finJoystick);
    /** Direction et allure de l'image : Maj au clavier, seuil au joystick (src/logique/commandes.js). */
    const demande = () => {
        const d = allureDemandee(deplacement.direction(), { maj: maj.size > 0, joystick: doigtJoystick !== null, reglage: options().joystick });
        joystick?.classList.toggle('wt-joystick--course', d.course && doigtJoystick !== null); // le bouton est déjà au bout : on voit quand on court
        return d;
    };

    /** Une touche encore tenue depuis l'écran d'avant (Entrée sur « Entrer ») n'est pas un geste. */
    const geste = (e) => { if (!e.repeat) surGeste(); };
    for (const type of ['keydown', 'pointerdown', 'wheel']) window.addEventListener(type, geste, { capture: true, passive: true });
    window.addEventListener('keydown', surTouche);
    window.addEventListener('keyup', surRelache);
    window.addEventListener('blur', toutRelacher);
    zone.addEventListener('pointerdown', surAppui);
    zone.addEventListener('pointermove', surGlisse);
    zone.addEventListener('pointerup', finPointeur);
    zone.addEventListener('pointercancel', finPointeur);
    zone.addEventListener('lostpointercapture', finPointeur);
    zone.addEventListener('wheel', surMolette, { passive: false });
    zone.addEventListener('contextmenu', (e) => e.preventDefault()); // clic droit : caméra, pas de menu

    return {
        /** { x, y, intensite } à l'écran (y vers le bas) : joystick tenu, sinon clavier ; immobile panneau ouvert. */
        direction() {
            return demande().direction;
        },
        /** Courir : Maj au clavier, joystick poussé au-delà du seuil au doigt. */
        course() {
            return demande().course;
        },
        /**
         * `orienter(lacet)` : le jeu tourne la caméra (course, plan de drone, src/logique/drone.js) ; `incliner(tangage)` : il baisse les yeux
         * d'un joueur qui repart (src/logique/cadre.js) ; `tenue()` : un doigt ou la souris est posé sur la scène.
         */
        camera: {
            etat: () => cam,
            orienter: (lacet) => { cam = { ...cam, lacet }; },
            incliner: (tangage) => { cam = { ...cam, tangage }; },
            tenue: () => gestes.nombre() > 0,
        },
        zoomer: pas,
        recul: {
            part: () => partDuRecul(cam.distance, options().reculMax),
            regler: (part) => { cam = { ...cam, distance: reculDeLaPart(part, options().reculMax) }; },
        },
        /** Un panneau s'ouvre : Maj et doigts sur la caméra relâchés (le déplacement s'arrête seul, `actif()` étant faux). */
        relacher: toutRelacher,
        arreter() {
            for (const type of ['keydown', 'pointerdown', 'wheel']) window.removeEventListener(type, geste, { capture: true });
            deplacement.arreter();
            window.removeEventListener('keydown', surTouche);
            window.removeEventListener('keyup', surRelache);
            window.removeEventListener('blur', toutRelacher);
            joystick?.removeEventListener('pointerdown', surJoystick);
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) joystick?.removeEventListener(type, finJoystick);
        },
    };
}
