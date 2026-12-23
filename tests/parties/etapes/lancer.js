/**
 * Lance les parties sur les vraies étapes (#449) et surveille le serveur et ce PC pendant qu'elles se jouent : arrêt si le
 * serveur ne répond plus (lib/garde.js), charge du PC ajoutée au rapport. Réglé par bin/parties-test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { adresses } from '../lib/adresses.js';
import { Garde } from '../lib/garde.js';
import { serie, texteSerie } from '../lib/mesures.js';
import { surveillerPc, textePc } from '../lib/pc.js';

const { navinum, reel } = adresses();
const racine = fileURLToPath(new URL('..', import.meta.url));
const d = new Date();
const date = new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace('T', '-').replace(/:/g, 'h');
const rapport = path.join(racine, 'resultats', `etapes-${date}.md`);
const suivi = path.join(racine, 'resultats', `.suivi-${process.pid}`);
fs.mkdirSync(path.dirname(suivi), { recursive: true });
fs.writeFileSync(suivi, '');
const ensemble = Number(process.env.NAVINUM_ENSEMBLE || 1);

const garde = new Garde();
const pc = surveillerPc();
garde.surveiller(`${navinum}/`);
const enfant = spawn('npx', ['playwright', 'test'], {
    cwd: racine,
    stdio: 'inherit',
    detached: true, // son propre groupe : l'arrêt atteint aussi les navigateurs
    env: { ...process.env, NAVINUM_PARTIES: 'etapes', NAVINUM_SUIVI: suivi, NAVINUM_LANCEMENT: date, NAVINUM_RAPPORT: rapport, NAVINUM_RAPPORT_TITRE: `Parties sur les vraies étapes, ${ensemble > 1 ? 'toutes en même temps' : 'une à la fois'}, serveur ${reel ? 'réel' : 'd\'essai'}` },
});
const arreter = () => {
    try { process.kill(-enfant.pid, 'SIGINT'); } catch { /* déjà fini */ }
    setTimeout(() => { try { process.kill(-enfant.pid, 'SIGKILL'); } catch { /* déjà fini */ } }, 20_000).unref();
};
garde.surArret((raison) => { console.error(`ARRÊT : ${raison}`); arreter(); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => garde.arreter('interrompue à la main'));

let lu = 0;
let enJeu = 0;
/** Charge du PC jusqu'à ce que toutes les parties soient en jeu (les chargements prennent tout le processeur, un moment). */
let chargements = null;
const relire = setInterval(() => {
    const lignes = fs.readFileSync(suivi, 'utf8').split('\n').slice(0, -1);
    for (const l of lignes.slice(lu)) {
        if (l !== 'jeu') garde.reponse(l === 'aucune' ? null : Number(l));
        else if (++enJeu === ensemble && ensemble > 1) chargements = pc.releve();
    }
    lu = lignes.length;
}, 1_000);

enfant.on('exit', (code) => {
    clearInterval(relire);
    fs.rmSync(suivi, { force: true });
    const texte = ['', '## Serveur et PC', '',
        `- Page d'accueil (sonde, toutes les 5 s) : ${texteSerie(serie(garde.sondes.filter((s) => s !== null)))}, ${garde.sondes.filter((s) => s === null).length} sans réponse`,
        ...(chargements ? [`- PC pendant les chargements : ${textePc(chargements)}`] : []),
        `- PC${chargements ? ' une fois tous en jeu' : ''} : ${textePc(pc.releve())}`,
        `- 3D : ${process.env.NAVINUM_CARTE_GRAPHIQUE ? 'carte graphique' : 'rendu logiciel (SwiftShader)'}`,
        ...(garde.arret ? [`- **Arrêt** : ${garde.arret}`] : []), ''].join('\n');
    fs.appendFileSync(rapport, texte);
    console.log(texte);
    process.exit(garde.arret ? 3 : code ?? 1);
});
