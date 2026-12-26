/* Page d'accueil de l'essai « musée » (#672) : vidéos, images comparées (curseur) et mesures. `node accueil.mjs <dossier>`. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { VUES } from './vues.js';

const dossier = process.argv[2];
const la = (f) => existsSync(path.join(dossier, f));
const mesures = la('mesures.jsonl') ? readFileSync(path.join(dossier, 'mesures.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
const bilan = readFileSync(new URL('./bilan.html', import.meta.url), 'utf8');
const SERIES = { actuel: 'Actuel', musee: 'Musée, même lumière', rasant: 'Musée, matin rasant' };
const CAS = {
    defaut: 'réglage de l’essai', base: 'affichage au loin seul', ombres: '+ ombres', occlusion: '+ occlusion fine', nettete: '+ textures nettes',
    reflet: '+ reflet de l’eau', taa: '+ TAA', ssr: '+ reflets à l’écran', champ: '+ profondeur de champ',
    densite2: 'calculé en 4K puis réduit', integree: 'carte intégrée du processeur',
};
const n = (v, d = 0) => (v == null ? '–' : v.toFixed(d).replace('.', ','));

const videos = Object.entries(VUES).map(([vue, { titre }]) => `<section><h2>${titre}</h2><div class="videos">${Object.entries(SERIES)
    .filter(([s]) => la(`videos/${vue}-${s}.mp4`))
    .map(([s, t]) => `<figure><video src="videos/${vue}-${s}.mp4" controls loop muted playsinline preload="metadata"></video><figcaption>${t}</figcaption></figure>`).join('')}</div>
${[...VUES[vue].angles, 'homme'].filter((a) => la(`images/${vue}-${a}-actuel.jpg`)).map((a) => `<div class="compare" data-base="images/${vue}-${a}-">
<p><strong>${a === 'homme' ? 'À hauteur d’homme' : `Drone, ${a}°`}</strong> : à gauche « Actuel », à droite
<select aria-label="Image de droite"><option value="rasant">Musée, matin rasant</option><option value="musee">Musée, même lumière</option></select></p>
<div class="cadre"><img src="images/${vue}-${a}-rasant.jpg" alt="Rendu musée" loading="lazy"><img class="dessus" src="images/${vue}-${a}-actuel.jpg" alt="Rendu actuel" loading="lazy"></div>
<input type="range" min="0" max="100" value="50" aria-label="Part de l’image actuelle"></div>`).join('\n')}</section>`).join('\n');

const tableau = mesures.length ? `<div class="large"><table><thead><tr><th>Vue</th><th>Rendu</th><th>Images par seconde</th><th>1 % le plus lent (ms)</th><th>Carte graphique (ms)</th><th>Processeur (ms)</th>
<th>Appels de dessin</th><th>Triangles (milliers)</th><th>Mémoire de la carte (Mo)</th><th>Chargé (Mo)</th></tr></thead><tbody>${mesures.map((m) => `<tr><td>${VUES[m.vue].titre}</td>
<td>${SERIES[m.serie]}${m.cas === 'defaut' ? '' : ` : ${CAS[m.cas] ?? m.cas}`}</td><td>${n(m.ips)}</td><td>${n(m.lent1, 1)}</td><td>${n(m.gpu, 1)}</td><td>${n(m.cpu, 1)}</td><td>${m.appels}</td>
<td>${n(m.triangles / 1000)}</td><td>${m.cas === 'integree' ? '–' : n(m.vram)}</td><td>${n(m.poids / 1e6)}</td></tr>`).join('')}</tbody></table></div>` : '';

writeFileSync(path.join(dossier, 'index.html'), `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>WorldTrip : essai de rendu « musée »</title><link rel="stylesheet" href="page/theme/navinum.css"><style>
main { max-width: 90rem; margin: auto; padding: 1rem; } .videos { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr)); }
figure { margin: 0; } video, .cadre img { width: 100%; display: block; } .cadre { position: relative; aspect-ratio: 16 / 9; }
.cadre img { position: absolute; inset: 0; } .dessus { clip-path: inset(0 calc(100% - var(--part, 50%)) 0 0); }
.compare { margin: 1.5rem 0; } .compare input { width: 100%; min-height: 44px; } select { min-height: 44px; } .large { overflow-x: auto; }
table { border-collapse: collapse; } td, th { padding: 0.3rem 0.6rem; border-bottom: 1px solid var(--nv-bordure); text-align: left; }
</style></head><body class="nv"><main><h1>WorldTrip : essai de rendu « musée », partie 1</h1>
<p>Bordeaux vers 1880, avec les modèles et les textures actuels du jeu : seul le rendu change. Rien n’est modifié dans le jeu.</p>
<p>Page interactive (lancer d’abord <code>./ouvrir.sh</code>) : <a href="page/index.html?vue=bourse&lumiere=rasante">place de la Bourse</a> ·
<a href="page/index.html?vue=quinconces&lumiere=rasante">esplanade des Quinconces</a>. Glisser pour tourner, molette pour s’éloigner, boutons « Actuel » et « Musée » en bas.</p>
${bilan}
${videos}
<section><h2>Mesures</h2><p>Page en direct, 1920 × 1080, pendant le tour de drone, NVIDIA GeForce RTX 2050 (portable, 4 Go), Chrome. Rendu fait par la carte graphique, pas par logiciel.
Mémoire de la carte : tous programmes compris.</p>${tableau}</section></main>
<script>for (const c of document.querySelectorAll('.compare')) {
c.querySelector('input').oninput = (e) => c.style.setProperty('--part', e.target.value + '%');
c.querySelector('select').onchange = (e) => { c.querySelector('img').src = c.dataset.base + e.target.value + '.jpg'; };
}</script></body></html>
`);
