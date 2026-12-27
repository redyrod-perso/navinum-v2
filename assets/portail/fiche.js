/*
 * Chemin en pointillés de la fiche d'un jeu (#705, templates/portail/_fiche_chemin.html.twig) : chaque étape s'allume quand elle
 * arrive aux trois quarts de l'écran, et s'éteint si l'on remonte. Ses images se chargent un écran à l'avance, et pas toutes à
 * l'ouverture. Sans ce script, ou avec les mouvements réduits, tout est allumé.
 */
/** Part basse de l'écran où une étape n'est pas encore allumée, en %. */
const BAS = 28;

/**
 * @param {HTMLElement} defile - Bloc qui défile
 * @param {HTMLElement} chemin - Ses étapes sont ses enfants
 * @returns {() => void} arrête le suivi
 */
export function suivreChemin(defile, chemin) {
    if (chemin.hidden || !window.IntersectionObserver) return () => {};
    const images = new IntersectionObserver((entrees) => {
        for (const { target, isIntersecting } of entrees) {
            if (!isIntersecting) continue;
            target.loading = 'eager';
            images.unobserve(target);
        }
    }, { root: defile, rootMargin: '100% 0px' });
    chemin.querySelectorAll('img').forEach((image) => images.observe(image));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => images.disconnect();

    const etapes = new IntersectionObserver((entrees) => {
        for (const { target, isIntersecting, boundingClientRect, rootBounds } of entrees) {
            target.classList.toggle('portail-fiche-pas--allume', isIntersecting || boundingClientRect.top < (rootBounds?.top ?? 0));
        }
    }, { root: defile, rootMargin: `0px 0px -${BAS}% 0px` });
    chemin.classList.add('portail-fiche-chemin--suivi');
    [...chemin.children].forEach((etape) => etapes.observe(etape));
    return () => {
        images.disconnect();
        etapes.disconnect();
        chemin.classList.remove('portail-fiche-chemin--suivi');
    };
}
