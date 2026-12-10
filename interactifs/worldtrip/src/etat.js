/*
 * État de la page : le seul endroit où il vit. La librairie @navinum/api (`api`, SEUL accès à Navinum) est créée ici
 * une fois pour toute la page.
 */
const { NavinumAPI } = window;
export const api = new NavinumAPI({ debug: /[?&]debug\b/.test(window.location.search) });
export const { erreurs } = NavinumAPI;
/** Racine de la page : chaque écran la remplace. */
export const app = document.getElementById('app');

const parametres = new URLSearchParams(window.location.search);
const preference = (requete) => window.matchMedia?.(requete).matches ?? false;

export const etatLocal = {
    nom: document.title.split(' — ')[0],
    config: null,
    /** Appareil tactile (téléphone, tablette, borne) : qualité « basse » au départ, 30 i/s au plus, joystick. */
    mobile: preference('(pointer: coarse)'),
    /** Mouvements réduits demandés par l'appareil (réglage du menu, coché d'office : partie 2). */
    reduit: preference('(prefers-reduced-motion: reduce)'),
    /** Réglage de qualité du joueur : 'auto', 'basse' ou 'haute' (menu : partie 2 ; `?qualite=` pour les essais). */
    qualite: ['basse', 'haute'].includes(parametres.get('qualite')) ? parametres.get('qualite') : 'auto',
    /** `?ips` : affiche les images par seconde et le cran de qualité (mesures du lot 1). */
    afficherIps: parametres.has('ips'),
};
