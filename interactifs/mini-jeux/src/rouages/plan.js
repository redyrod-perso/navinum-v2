/*
 * Les trois mécanismes de « Rouages », en unités du plateau (1 : un bras de roue), sans écran. Axe des x vers la droite, des y vers le bas.
 * Une roue de 3, 4 ou 5 bras a pour rayon 3, 4 ou 5. Les axes sont placés pour que les bonnes roues se touchent, et elles seules ;
 * `resoudre()` (regles.js) prouve dans les tests que chaque mécanisme a une solution, et que le troisième n'en a qu'une.
 */
const suivre = (depuis, distance, angle) => ({
    x: depuis.x + distance * Math.cos((angle * Math.PI) / 180), y: depuis.y + distance * Math.sin((angle * Math.PI) / 180),
});
const moteur = { x: 0, y: 0, rayon: 4 };

/** Une roue à poser, parmi deux : trop petite, elle ne touche rien. */
function premier() {
    const a = suivre(moteur, 9, -30);
    return { moteur, but: { ...suivre(a, 9, 20), rayon: 4, sens: 1 }, axes: [a], roues: [3, 5] };
}

/** Deux roues, parmi trois : la grande puis la petite. */
function deuxieme() {
    const a = suivre(moteur, 9, -40);
    const b = suivre(a, 8, 30);
    return { moteur, but: { ...suivre(b, 7, -35), rayon: 4, sens: -1 }, axes: [a, b], roues: [3, 4, 5] };
}

/**
 * Trois roues, parmi cinq : en haut 5, 3, 4 ; en bas 5, 4, qui arrive aussi mais tourne à l'envers. Les deux chemins sont trop proches pour
 * être remplis ensemble : aucune roue inutile ne peut traîner à côté de la solution.
 */
function troisieme() {
    const but = { x: 22, y: -3, rayon: 4, sens: 1 };
    return {
        moteur, but,
        axes: [{ x: 4.5, y: -7.7942 }, { x: 12.2497, y: -9.7782 }, { x: 14, y: -3 }, { x: 8.6933, y: 2.3294 }, { x: 17.5917, y: 3.676 }],
        roues: [4, 5, 3, 5, 4],
    };
}

export const MECANISMES = [premier(), deuxieme(), troisieme()];
