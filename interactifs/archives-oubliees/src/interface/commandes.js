/*
 * Commandes du joueur dans la page : clavier (flèches, ZQSD, Entrée) et joystick virtuel (tactile). Les calculs sont
 * dans src/monde/commandes.js (testés) ; ici, seulement l'écoute des événements du DOM.
 */
import { borneJoystick, directionClavier, directionJoystick, estToucheDeplacement } from '../monde/commandes.js';

/** Une saisie ou un panneau a le focus : toutes ses touches lui reviennent. */
function focusSurUneSaisie(cible) {
    return cible instanceof Element && Boolean(cible.closest('input, textarea, select, dialog, [contenteditable]'));
}

/** Un bouton ou un lien a le focus : Entrée l'active lui (les flèches restent au jeu). */
function focusSurUneCommande(cible) {
    return focusSurUneSaisie(cible) || (cible instanceof Element && Boolean(cible.closest('button, a')));
}

/**
 * Écoute clavier et joystick. `actif()` dit si le jeu accepte les commandes (pas de panneau ouvert) ; `onExaminer`
 * est appelé par Entrée. Rend { direction(), arreter() }.
 */
export function ecouterCommandes({ joystick, actif, onExaminer }) {
    const enfoncees = new Set();
    let doigt = { x: 0, y: 0, intensite: 0 };

    function surTouche(e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'Enter' && !focusSurUneCommande(e.target)) {
            if (actif() && !e.repeat) onExaminer();
            e.preventDefault();
            return;
        }
        if (!estToucheDeplacement(e.key) || focusSurUneSaisie(e.target) || !actif()) return;
        enfoncees.add(e.key.toLowerCase());
        e.preventDefault(); // pas de défilement de la page aux flèches
    }
    function surRelache(e) {
        if (estToucheDeplacement(e.key)) enfoncees.delete(e.key.toLowerCase());
    }
    const toutRelacher = () => { enfoncees.clear(); relacherJoystick(); };

    // Joystick : le doigt est suivi même hors du cercle (capture du pointeur) ; le bouton reste dans son cercle
    const bouton = joystick?.querySelector('.ao-joystick__bouton');
    let pointeur = null;
    function suivreDoigt(e) {
        const r = joystick.getBoundingClientRect();
        const rayon = r.width / 2;
        const dx = e.clientX - (r.left + rayon);
        const dy = e.clientY - (r.top + rayon);
        doigt = directionJoystick(dx, dy, rayon * 0.8);
        const b = borneJoystick(dx, dy, rayon * 0.6);
        bouton.style.transform = `translate(${b.x}px, ${b.y}px)`;
    }
    function relacherJoystick() {
        pointeur = null;
        doigt = { x: 0, y: 0, intensite: 0 };
        if (bouton) bouton.style.transform = '';
    }
    const surAppui = (e) => {
        pointeur = e.pointerId;
        joystick.setPointerCapture(e.pointerId);
        suivreDoigt(e);
        e.preventDefault();
    };
    const surGlisse = (e) => { if (e.pointerId === pointeur) suivreDoigt(e); };
    const surFin = (e) => { if (e.pointerId === pointeur) relacherJoystick(); };

    window.addEventListener('keydown', surTouche);
    window.addEventListener('keyup', surRelache);
    window.addEventListener('blur', toutRelacher);
    if (joystick) {
        joystick.addEventListener('pointerdown', surAppui);
        joystick.addEventListener('pointermove', surGlisse);
        joystick.addEventListener('pointerup', surFin);
        joystick.addEventListener('pointercancel', surFin);
    }

    return {
        direction() {
            if (!actif()) return { x: 0, y: 0, intensite: 0 };
            if (doigt.intensite > 0) return doigt;
            const c = directionClavier(enfoncees);
            return { ...c, intensite: c.x || c.y ? 1 : 0 };
        },
        arreter() {
            window.removeEventListener('keydown', surTouche);
            window.removeEventListener('keyup', surRelache);
            window.removeEventListener('blur', toutRelacher);
        },
    };
}
