/*
 * Sons de la chambre en bois (#655), fabriqués par calcul (aucun enregistrement, aucune source extérieure) : le bouchon de
 * l'objectif et la tirette du châssis. Toujours les mêmes à chaque lancement. Il faut ffmpeg.
 *
 *   node outils/sons/photographe.mjs      → src/sons/bouchon.mp3 et tirette.mp3
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TAUX = 44100;
let graine = 1880;
const bruit = () => {
    graine = (graine * 1664525 + 1013904223) >>> 0;
    return graine / 2 ** 31 - 1;
};
/** Filtre passe-bande (résonance à `f` Hz) : rend une fonction échantillon → échantillon. */
function bande(f, q) {
    const w = (2 * Math.PI * f) / TAUX;
    const a = Math.sin(w) / (2 * q);
    const [b0, a1, a2] = [a / (1 + a), (-2 * Math.cos(w)) / (1 + a), (1 - a) / (1 + a)];
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    return (x) => {
        const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
        [x2, x1, y2, y1] = [x1, x, y1, y];
        return y;
    };
}
/** Coup sourd à `debut` s : des résonances [fréquence, amortissement (s), force] qui s'éteignent. */
const coup = (t, debut, resonances) => (t < debut ? 0
    : resonances.reduce((s, [f, d, k]) => s + k * Math.sin(2 * Math.PI * f * (t - debut)) * Math.exp(-(t - debut) / d), 0) * Math.min(1, (t - debut) / 0.0015));
/** Enveloppe : monte en `a` s depuis `debut`, descend en `d` s jusqu'à `fin`. */
const enveloppe = (t, debut, fin, a, d) => Math.max(0, Math.min(1, (t - debut) / a, (fin - t) / d));

const SONS = {
    // Frottement du feutre dans le parasoleil, puis le bouchon qui bute
    bouchon: { duree: 0.4, son: () => {
        const feutre = bande(900, 0.8);
        return (t) => 1.6 * feutre(bruit()) * enveloppe(t, 0, 0.13, 0.05, 0.05)
            + coup(t, 0.12, [[210, 0.035, 0.6], [470, 0.022, 0.35], [1150, 0.01, 0.15]]);
    } },
    // Le volet de bois coulisse dans sa rainure (le grain du bois hache le frottement), puis bute
    tirette: { duree: 1.5, son: () => {
        const [bois, aigu] = [bande(1300, 1.1), bande(3100, 1.6)];
        return (t) => {
            const b = bruit();
            const grain = 0.65 + 0.35 * Math.sin(2 * Math.PI * (38 * t + 9 * t * t)) * Math.sin(2 * Math.PI * 7.3 * t);
            return (1.3 * bois(b) + 0.5 * aigu(b)) * grain * enveloppe(t, 0, 1.3, 0.12, 0.1)
                + coup(t, 1.29, [[260, 0.04, 0.5], [640, 0.025, 0.3], [1500, 0.012, 0.12]]);
        };
    } },
};

for (const [nom, { duree, son }] of Object.entries(SONS)) {
    const f = son();
    const valeurs = Float32Array.from({ length: Math.round(duree * TAUX) }, (_, i) => f(i / TAUX));
    const fort = valeurs.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const fichier = fileURLToPath(new URL(`../../src/sons/${nom}.mp3`, import.meta.url));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(TAUX), '-ac', '1', '-i', '-', '-b:a', '64k', '-map_metadata', '-1', fichier],
        { input: Buffer.from(valeurs.map((v) => (0.8 * v) / fort).buffer) });
    console.log(`${nom}.mp3`);
}
