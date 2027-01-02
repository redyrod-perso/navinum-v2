/*
 * Son d'un funiculaire vu de l'intérieur (#866), fabriqué par calcul (aucun enregistrement, aucune source extérieure) : roulement sourd,
 * câble qui grince, galets qui claquent ; il ralentit au milieu (en haut) puis repart. Toujours le même à chaque lancement. Il faut ffmpeg.
 *
 *   node outils/sons/cable.mjs      → src/sons/cable.mp3
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TAUX = 22050;
const DUREE = 14;
let graine = 1862;
const bruit = () => {
    graine = (graine * 1664525 + 1013904223) >>> 0;
    return graine / 2 ** 31 - 1;
};
const tau = 2 * Math.PI;
/** Allure (0 à 1) : départ, arrêt en haut à mi-parcours, retour. */
const allure = (t) => {
    const u = (t % (DUREE / 2)) / (DUREE / 2);
    return Math.max(0, Math.min(1, u / 0.15, (1 - u) / 0.15));
};
let [grave, lent, chemin, phase] = [0, 0, 0, 0];
let claque = 0;
const valeurs = Float32Array.from({ length: DUREE * TAUX }, (_, i) => {
    const t = i / TAUX;
    const v = allure(t);
    grave += 0.035 * (bruit() - grave); // roulement : bruit passé deux fois dans un passe-bas
    lent += 0.08 * (grave - lent);
    const avant = Math.floor(chemin);
    chemin += (3.2 * v) / TAUX; // un galet tous les 1/3,2 s
    claque = Math.floor(chemin) > avant ? 1 : claque * Math.exp(-1 / (0.03 * TAUX));
    phase += (tau * (310 + 45 * Math.sin(tau * 0.7 * t) + 90 * v)) / TAUX; // grincement du câble, qui vient et s'en va
    const grince = Math.max(0, Math.sin(tau * 0.43 * t + 1)) ** 3 * (Math.sin(phase) + 0.5 * Math.sin(2.02 * phase));
    return v * (9 * lent + 0.07 * grince) + 0.35 * claque * (Math.sin(tau * 140 * t) + 0.4 * Math.sin(tau * 415 * t));
});
const fort = valeurs.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const fichier = fileURLToPath(new URL('../../src/sons/cable.mp3', import.meta.url));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(TAUX), '-ac', '1', '-i', '-', '-b:a', '32k', '-map_metadata', '-1', fichier],
    { input: Buffer.from(valeurs.map((v) => (0.8 * v) / fort).buffer) });
console.log('cable.mp3');
