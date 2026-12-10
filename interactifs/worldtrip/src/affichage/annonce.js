/** Annonce aux lecteurs d'écran (zone `aria-live` de la page, hors du canvas). */
export function annoncer(texte) {
    const zone = document.getElementById('annonce');
    if (!zone) return;
    zone.textContent = '';
    // Un nouveau nœud, après un tour : le même texte répété est annoncé de nouveau
    setTimeout(() => { zone.textContent = texte; }, 50);
}
