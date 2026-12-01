/*
 * Démarrage de Phaser (chargé à la demande : le moteur, dans assets/vendor-phaser-<hash>.js, n'est téléchargé qu'à
 * l'entrée dans la salle). Le canvas est créé par la page (role="img", aria-label) et passé au jeu (règle du kit).
 */
import * as Phaser from 'phaser';
import { SalleScene } from './salle.js';

/** WebGL si l'appareil le permet, sinon Canvas 2D (une borne sans WebGL). Testé sur un canvas jetable. */
function typeDeRendu() {
    try {
        const essai = document.createElement('canvas');
        return essai.getContext('webgl2') || essai.getContext('webgl') ? Phaser.WEBGL : Phaser.CANVAS;
    } catch {
        return Phaser.CANVAS;
    }
}

/**
 * Lance la salle dans `parent` (qui contient `canvas`). Rend { jeu, scene } ; `jeu.destroy(false)` l'arrête.
 * Options : voir SalleScene.
 */
export function lancerJeu({ parent, canvas, ...options }) {
    const scene = new SalleScene(options);
    const jeu = new Phaser.Game({
        type: typeDeRendu(),
        canvas,
        parent,
        transparent: true, // le fond est celui du thème (CSS), pas une couleur du jeu
        pixelArt: true,
        roundPixels: true,
        banner: false,
        audio: { noAudio: true }, // pas de son en phase 1
        input: { keyboard: false, mouse: false, touch: false, gamepad: false },
        scale: { mode: Phaser.Scale.RESIZE, parent },
        scene,
    });
    return { jeu, scene };
}
