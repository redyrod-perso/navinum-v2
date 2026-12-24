/*
 * Repères d'un écran « zoom » réglés dans l'aperçu de l'admin (#580) : cliquer sur l'image en pose un, le faire glisser
 * ou les flèches le déplacent, Suppr le retire. Positions en % de l'image (src/logique/apercu.js).
 */
import { ajouterRepere, deplacerAuClavier, placerRepere, positionDansLImage, retirerRepere } from '../logique/apercu.js';

/**
 * Rend réglables les repères de `cadre` (`.wt-tutoriel__image`). `reperes` : leurs positions ; `surChoix(n)` : repère
 * choisi, ou null ; `surGlisse(vrai|faux)` ; `surChange(reperes, n)` : nouvelle liste, et repère choisi. Rend { choisir(n) } (focus).
 */
export function reglerReperes(cadre, reperes, { surChoix, surGlisse, surChange }) {
    const boutons = [...cadre.querySelectorAll('.wt-tutoriel__repere')];
    const position = (e) => positionDansLImage({ x: e.clientX, y: e.clientY }, cadre.getBoundingClientRect());
    cadre.classList.add('wt-apercu__image');
    cadre.addEventListener('click', (e) => {
        if (e.target.closest('.wt-tutoriel__repere')) return;
        const suite = ajouterRepere(reperes, position(e));
        if (suite !== reperes) surChange(suite, suite.length - 1);
    });
    boutons.forEach((bouton, n) => {
        let ici = null; // position pendant le glissement
        bouton.removeAttribute('aria-hidden');
        bouton.setAttribute('role', 'button');
        bouton.setAttribute('aria-label', `Repère ${n + 1} : ${reperes[n].x} % depuis la gauche, ${reperes[n].y} % depuis le haut`);
        bouton.tabIndex = 0;
        bouton.addEventListener('focus', () => surChoix(n));
        bouton.addEventListener('blur', () => surChoix(null));
        bouton.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            bouton.setPointerCapture(e.pointerId);
            ici = reperes[n];
            surGlisse(true);
        });
        const montrer = ({ x, y }) => {
            bouton.style.left = `${x}%`;
            bouton.style.top = `${y}%`;
        };
        bouton.addEventListener('pointermove', (e) => {
            if (!ici) return;
            ici = position(e);
            montrer(ici);
        });
        const lacher = (garder) => () => {
            if (!ici) return;
            const fin = ici;
            ici = null;
            const change = garder && (fin.x !== reperes[n].x || fin.y !== reperes[n].y);
            if (change) surChange(placerRepere(reperes, n, fin), n);
            else montrer(reperes[n]);
            surGlisse(false);
        };
        bouton.addEventListener('pointerup', lacher(true));
        bouton.addEventListener('pointercancel', lacher(false));
        bouton.addEventListener('keydown', (e) => {
            const suppression = e.key === 'Delete' || e.key === 'Backspace';
            const cible = deplacerAuClavier(reperes[n], e);
            if (!suppression && !cible) return;
            e.preventDefault();
            e.stopPropagation(); // sinon les flèches changeraient d'écran
            if (suppression) surChange(retirerRepere(reperes, n), null);
            else surChange(placerRepere(reperes, n, cible), n);
        });
    });
    return { choisir: (n) => boutons[n]?.focus() };
}
