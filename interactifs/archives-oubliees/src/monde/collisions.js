/*
 * Collisions et déplacement dans le monde (unités de tuile). Le personnage est un disque de rayon `rayon` posé au sol ;
 * les tuiles infranchissables sont des carrés pleins. Rien ne dépend de l'image : on ne se cogne pas à un dessin.
 */
import { estSolide } from './carte.js';

/** Le disque (x, y, rayon) touche-t-il le carré de la tuile (tx, ty) ? */
function toucheTuile(x, y, rayon, tx, ty) {
    const px = Math.max(tx, Math.min(x, tx + 1));
    const py = Math.max(ty, Math.min(y, ty + 1));
    return (x - px) ** 2 + (y - py) ** 2 < rayon * rayon;
}

/** Le disque est-il entièrement sur des tuiles franchissables ? */
export function estLibre(monde, x, y, rayon) {
    for (let ty = Math.floor(y - rayon); ty <= Math.floor(y + rayon); ty += 1) {
        for (let tx = Math.floor(x - rayon); tx <= Math.floor(x + rayon); tx += 1) {
            if (estSolide(monde, tx, ty) && toucheTuile(x, y, rayon, tx, ty)) return false;
        }
    }
    return true;
}

/** Plus grand pas sans risque de traverser un mur (le quart d'une tuile). */
const PAS_MAX = 0.25;

/** Avance sur un seul axe : jusqu'au contact si le pas entier est bloqué (recherche par dichotomie). */
function avancerAxe(monde, pos, d, axe, rayon) {
    const essai = (t) => (axe === 'x' ? estLibre(monde, pos.x + d * t, pos.y, rayon) : estLibre(monde, pos.x, pos.y + d * t, rayon));
    if (essai(1)) return d;
    let bas = 0;
    let haut = 1;
    for (let i = 0; i < 12; i += 1) {
        const milieu = (bas + haut) / 2;
        if (essai(milieu)) bas = milieu;
        else haut = milieu;
    }
    return d * bas;
}

/**
 * Déplace le disque de (dx, dy) en glissant le long des murs : chaque axe est résolu séparément, par petits pas.
 * Rend la nouvelle position et `bloque` (vrai si une partie du déplacement a été empêchée).
 */
export function deplacer(monde, pos, dx, dy, rayon) {
    const pas = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / PAS_MAX));
    let { x, y } = pos;
    let bloque = false;
    for (let i = 0; i < pas; i += 1) {
        const ax = avancerAxe(monde, { x, y }, dx / pas, 'x', rayon);
        x += ax;
        const ay = avancerAxe(monde, { x, y }, dy / pas, 'y', rayon);
        y += ay;
        if (ax !== dx / pas || ay !== dy / pas) bloque = true;
    }
    return { x, y, bloque };
}
