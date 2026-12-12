/*
 * Commandes du joueur dans la page : clavier, souris et tactile. Les calculs sont dans src/logique/ (testés) ; ici,
 * seulement l'écoute des événements du DOM.
 *
 * - Déplacement : les commandes communes de Navinum (`api.commandes`, #427) : ZQSD, WASD ou flèches au clavier,
 *   joystick translucide fixe en bas à droite sur un écran tactile (joystick poussé à fond : courir).
 * - Clavier, en plus : Maj (gauche ou droite) pour courir ; raccourcis E ou Entrée (interagir), J (carnet), Tab
 *   (« Autour de moi »), Échap (menu), seulement quand aucun panneau n'est ouvert et qu'aucun bouton n'a le focus : Tab
 *   et Entrée gardent leur rôle dans les panneaux et sur les boutons.
 * - Souris : bouton enfoncé et glisser sur la scène pour tourner la caméra, molette pour le zoom.
 * - Tactile : glisser sur la scène tourne la caméra ; deux doigts qui pincent zooment.
 */
import { estToucheMaj, facteurMolette, facteurPincement, raccourciDe, SEUIL_COURSE_JOYSTICK } from '../logique/commandes.js';
import { orbiter, zoomer } from '../logique/camera.js';

/** Une saisie, une liste ou un panneau a le focus : ses touches lui reviennent. */
function focusSurUneSaisie(cible) {
    return cible instanceof Element && Boolean(cible.closest('input, textarea, select, dialog, [contenteditable]'));
}

/**
 * Écoute les commandes sur la zone de jeu `zone` (le canvas et ce qui le recouvre). `deplacement` : les commandes
 * communes (`api.commandes.ecouter(...)`, joystick compris) ; `camera` : réglage de départ ; `options()` rend
 * { sensibilite, inverser } (réglages du menu) ; `actif()` dit si le jeu accepte les commandes (aucun panneau ouvert) ;
 * `raccourcis` : { interagir, carnet, autour, menu }, fonctions appelées par E ou Entrée, J, Tab et Échap.
 * Rend { direction(), course(), camera: { etat() }, relacher(), arreter() }.
 */
export function ecouterCommandes({ zone, deplacement, camera, options = () => ({}), actif = () => true, raccourcis = {} }) {
    /** Touches Maj enfoncées (ShiftLeft, ShiftRight), suivies par keydown et keyup. */
    const maj = new Set();
    let cam = { ...camera };
    /** Doigts ou souris posés sur la scène (caméra) : id → { x, y } */
    const pointeurs = new Map();
    let ecartPincement = null;

    function surTouche(e) {
        if (estToucheMaj(e.code)) maj.add(e.code);
        if (e.altKey || e.ctrlKey || e.metaKey || focusSurUneSaisie(e.target) || !actif()) return;
        const raccourci = raccourcis[raccourciDe(e, focusLibre())];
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
        for (const id of [...pointeurs.keys()]) finPointeur({ pointerId: id });
    }

    function surAppui(e) {
        if (!actif()) return;
        pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        zone.setPointerCapture?.(e.pointerId);
        ecartPincement = ecartDesDoigts();
        e.preventDefault();
    }

    function surGlisse(e) {
        const p = pointeurs.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        p.x = e.clientX;
        p.y = e.clientY;
        const ecart = ecartDesDoigts();
        if (ecart !== null && ecartPincement !== null) {
            // Deux doigts : pincement → zoom (pas de rotation pendant ce temps)
            cam = zoomer(cam, facteurPincement(ecartPincement, ecart));
            ecartPincement = ecart;
            return;
        }
        cam = orbiter(cam, dx, dy, options());
    }

    function finPointeur(e) {
        if (!pointeurs.delete(e.pointerId)) return;
        ecartPincement = ecartDesDoigts();
    }

    function ecartDesDoigts() {
        const doigts = [...pointeurs.values()];
        if (doigts.length < 2) return null;
        return Math.hypot(doigts[0].x - doigts[1].x, doigts[0].y - doigts[1].y);
    }

    function surMolette(e) {
        if (!actif()) return;
        cam = zoomer(cam, facteurMolette(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
        e.preventDefault();
    }

    window.addEventListener('keydown', surTouche);
    window.addEventListener('keyup', surRelache);
    window.addEventListener('blur', toutRelacher);
    zone.addEventListener('pointerdown', surAppui);
    zone.addEventListener('pointermove', surGlisse);
    zone.addEventListener('pointerup', finPointeur);
    zone.addEventListener('pointercancel', finPointeur);
    zone.addEventListener('wheel', surMolette, { passive: false });
    zone.addEventListener('contextmenu', (e) => e.preventDefault()); // clic droit : caméra, pas de menu

    return {
        /** { x, y, intensite } à l'écran (y vers le bas) : joystick tenu, sinon clavier ; immobile panneau ouvert. */
        direction() {
            return deplacement.direction();
        },
        course() {
            return maj.size > 0 || deplacement.direction().intensite >= SEUIL_COURSE_JOYSTICK;
        },
        camera: { etat: () => cam },
        /** Un panneau s'ouvre : Maj et doigts sur la caméra relâchés (le déplacement s'arrête seul, `actif()` étant faux). */
        relacher: toutRelacher,
        arreter() {
            deplacement.arreter();
            window.removeEventListener('keydown', surTouche);
            window.removeEventListener('keyup', surRelache);
            window.removeEventListener('blur', toutRelacher);
        },
    };
}
