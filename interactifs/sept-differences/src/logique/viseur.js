/**
 * Désigner un point de l'image, à la souris, au toucher ou au clavier (#233). Les coordonnées sont toujours celles de
 * l'image de référence (`scene.largeur` × `scene.hauteur`), quelle que soit la taille affichée ou le zoom.
 */

/** Pas d'un déplacement au clavier, en fraction de la dimension de l'image (Maj : pas fin). */
export const PAS = 0.05;
export const PAS_FIN = 0.01;

const DIRECTIONS = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
};

const borner = (v, max) => Math.min(max, Math.max(0, Math.round(v)));

/** Point de l'image sous un clic ou un toucher (`rect` : `getBoundingClientRect()` de l'image affichée). */
export function pointDuClic(clientX, clientY, rect, scene) {
    return {
        x: borner(((clientX - rect.left) / rect.width) * scene.largeur, scene.largeur),
        y: borner(((clientY - rect.top) / rect.height) * scene.hauteur, scene.hauteur),
    };
}

/** Viseur au centre de l'image (première prise du focus). */
export function viseurInitial(scene) {
    return { x: Math.round(scene.largeur / 2), y: Math.round(scene.hauteur / 2) };
}

/**
 * Action d'une touche sur le viseur : `{ type: 'deplacer', viseur }`, `{ type: 'designer', point }`, ou null si la
 * touche ne concerne pas le jeu (Tab, etc. : laissées au navigateur).
 * Flèches : déplacement de {@link PAS} (Maj : {@link PAS_FIN}) ; Origine : centre ; Entrée ou Espace : désigner.
 */
export function actionTouche(touche, { maj = false } = {}, viseur, scene) {
    if (touche === 'Enter' || touche === ' ') return { type: 'designer', point: { ...viseur } };
    if (touche === 'Home') return { type: 'deplacer', viseur: viseurInitial(scene) };
    const direction = DIRECTIONS[touche];
    if (!direction) return null;
    const pas = maj ? PAS_FIN : PAS;
    return {
        type: 'deplacer',
        viseur: {
            x: borner(viseur.x + direction[0] * pas * scene.largeur, scene.largeur),
            y: borner(viseur.y + direction[1] * pas * scene.hauteur, scene.hauteur),
        },
    };
}

const zone = (fraction, mots) => mots[fraction < 1 / 3 ? 0 : fraction > 2 / 3 ? 2 : 1];

/** Position du viseur lue aux lecteurs d'écran : zone de l'image et pourcentages (ex. « en haut à gauche, 10 %, 20 % »). */
export function decrirePosition(viseur, scene) {
    const fx = viseur.x / scene.largeur;
    const fy = viseur.y / scene.hauteur;
    const vertical = zone(fy, ['en haut', 'au milieu', 'en bas']);
    const horizontal = zone(fx, ['à gauche', 'au centre', 'à droite']);
    const lieu = vertical === 'au milieu' && horizontal === 'au centre' ? 'au centre' : `${vertical} ${horizontal}`;
    return `Viseur ${lieu} : ${Math.round(fx * 100)} % de la largeur, ${Math.round(fy * 100)} % de la hauteur.`;
}
