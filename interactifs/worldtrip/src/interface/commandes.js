/*
 * Commandes du joueur dans la page : clavier, souris et tactile. Les calculs sont dans src/logique/ (testés) ; ici,
 * seulement l'écoute des événements du DOM.
 *
 * - Clavier : ZQSD/WASD ou flèches (KeyboardEvent.code), Maj pour courir. Les autres touches (Tab, Échap, E, J…)
 *   restent libres pour la page et les boutons.
 * - Souris : bouton enfoncé et glisser sur la scène pour tourner la caméra, molette pour le zoom.
 * - Tactile : un pouce posé dans la moitié gauche fait apparaître le joystick sous lui ; glisser dans la moitié droite
 *   tourne la caméra ; deux doigts qui pincent zooment.
 */
import { borneJoystick, directionClavier, directionJoystick, estToucheDeplacement, facteurMolette, facteurPincement, SEUIL_COURSE_JOYSTICK } from '../logique/commandes.js';
import { orbiter, zoomer } from '../logique/camera.js';

/** Une saisie, une liste ou un panneau a le focus : ses touches lui reviennent. */
function focusSurUneSaisie(cible) {
    return cible instanceof Element && Boolean(cible.closest('input, textarea, select, dialog, [contenteditable]'));
}

/**
 * Écoute les commandes sur la zone de jeu `zone` (le canvas et ce qui le recouvre). `joystick` : l'élément du joystick
 * (caché hors d'un appui) ; `camera` : réglage de départ ; `options()` rend { sensibilite, inverser } (menu, partie 2) ;
 * `actif()` dit si le jeu accepte les commandes.
 * Rend { direction(), course(), camera: { etat() }, arreter() }.
 */
export function ecouterCommandes({ zone, joystick, camera, options = () => ({}), actif = () => true }) {
    const enfoncees = new Set();
    let maj = false;
    let cam = { ...camera };
    let doigt = { x: 0, y: 0, intensite: 0 };
    const bouton = joystick.querySelector('.wt-joystick__bouton');
    /** Pointeurs en cours : id → { role: 'joystick' | 'camera', x, y, origine } */
    const pointeurs = new Map();
    let ecartPincement = null;

    function surTouche(e) {
        maj = e.shiftKey;
        if (e.altKey || e.ctrlKey || e.metaKey || focusSurUneSaisie(e.target)) return;
        if (!estToucheDeplacement(e.code) || !actif()) return;
        enfoncees.add(e.code);
        e.preventDefault(); // pas de défilement de la page aux flèches
    }
    function surRelache(e) {
        maj = e.shiftKey;
        enfoncees.delete(e.code);
    }
    function toutRelacher() {
        enfoncees.clear();
        maj = false;
        for (const id of [...pointeurs.keys()]) finPointeur({ pointerId: id });
    }

    const rayonJoystick = () => joystick.getBoundingClientRect().width / 2 || 56;

    function surAppui(e) {
        if (!actif()) return;
        const tactile = e.pointerType === 'touch' || e.pointerType === 'pen';
        const rect = zone.getBoundingClientRect();
        const aGauche = e.clientX < rect.left + rect.width / 2;
        let role = 'camera';
        if (tactile && aGauche && ![...pointeurs.values()].some((p) => p.role === 'joystick')) role = 'joystick';
        pointeurs.set(e.pointerId, { role, x: e.clientX, y: e.clientY, origine: { x: e.clientX, y: e.clientY } });
        zone.setPointerCapture?.(e.pointerId);
        if (role === 'joystick') {
            // Le joystick apparaît sous le pouce
            joystick.style.left = `${e.clientX - rect.left}px`;
            joystick.style.top = `${e.clientY - rect.top}px`;
            joystick.hidden = false;
            bouton.style.transform = '';
        }
        ecartPincement = ecartDesDoigtsCamera();
        e.preventDefault();
    }

    function surGlisse(e) {
        const p = pointeurs.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        p.x = e.clientX;
        p.y = e.clientY;
        if (p.role === 'joystick') {
            const ox = e.clientX - p.origine.x;
            const oy = e.clientY - p.origine.y;
            const rayon = rayonJoystick();
            doigt = directionJoystick(ox, oy, rayon * 0.8);
            const b = borneJoystick(ox, oy, rayon * 0.6);
            bouton.style.transform = `translate(${b.x}px, ${b.y}px)`;
            return;
        }
        const ecart = ecartDesDoigtsCamera();
        if (ecart !== null && ecartPincement !== null) {
            // Deux doigts : pincement → zoom (pas de rotation pendant ce temps)
            cam = zoomer(cam, facteurPincement(ecartPincement, ecart));
            ecartPincement = ecart;
            return;
        }
        cam = orbiter(cam, dx, dy, options());
    }

    function finPointeur(e) {
        const p = pointeurs.get(e.pointerId);
        if (!p) return;
        pointeurs.delete(e.pointerId);
        if (p.role === 'joystick') {
            doigt = { x: 0, y: 0, intensite: 0 };
            joystick.hidden = true;
        }
        ecartPincement = ecartDesDoigtsCamera();
    }

    function ecartDesDoigtsCamera() {
        const doigts = [...pointeurs.values()].filter((p) => p.role === 'camera');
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
        direction() {
            if (!actif()) return { x: 0, y: 0, intensite: 0 };
            if (doigt.intensite > 0) return doigt;
            return directionClavier(enfoncees);
        },
        course() {
            return maj || doigt.intensite >= SEUIL_COURSE_JOYSTICK;
        },
        camera: { etat: () => cam },
        arreter() {
            window.removeEventListener('keydown', surTouche);
            window.removeEventListener('keyup', surRelache);
            window.removeEventListener('blur', toutRelacher);
        },
    };
}
