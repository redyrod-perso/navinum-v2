/**
 * Rend la main au navigateur entre deux morceaux de travail (#689) : un appui se voit, une image passe. Page cachée : aucune attente (les
 * minuteries y sont ralenties, et personne ne regarde).
 */
export const souffler = () => (document.hidden ? Promise.resolve() : new Promise((suite) => { setTimeout(suite); }));

/** Attend que l'image suivante soit affichée (idem). */
export const imageVue = () => (document.hidden ? Promise.resolve() : new Promise((suite) => { requestAnimationFrame(() => setTimeout(suite)); }));
