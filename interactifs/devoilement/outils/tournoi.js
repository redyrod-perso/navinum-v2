/*
 * Tournoi des bots (#334) : des centaines de manches simulées sans écran, pour régler les trois niveaux du bot sur
 * des chiffres. Chaque manche : un bot seul contre les ennemis d'un niveau par défaut du jeu, 3 vies, une graine.
 *
 *   npm run tournoi                      40 manches par niveau du jeu et par niveau du bot
 *   npm run tournoi -- --parties 100 --bots difficile --niveaux 1,8 --images 60
 *
 * `--images` : images par seconde de la simulation (30 par défaut : le mineur avance de moins d'une case par image,
 * comme dans le navigateur). Les manches sont réparties sur les cœurs de la machine.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { jouerManche, niveauxParDefaut } from './simulation.js';
import { NOMS_NIVEAUX_BOT } from '../src/logique/bot.js';

if (isMainThread) {
    const options = lireOptions(process.argv.slice(2));
    const niveaux = niveauxParDefaut();
    const rangs = options.niveaux ?? niveaux.map((_, k) => k + 1);
    const travaux = [];
    for (const bot of options.bots) {
        for (const rang of rangs) {
            for (let graine = 1; graine <= options.parties; graine += 1) travaux.push({ bot, rang, graine });
        }
    }
    const debut = Date.now();
    const nbWorkers = Math.max(1, Math.min(availableParallelism() - 1, travaux.length));
    const resultats = [];
    await Promise.all(Array.from({ length: nbWorkers }, (_, w) => new Promise((fini, echec) => {
        const part = travaux.filter((_, k) => k % nbWorkers === w);
        const worker = new Worker(new URL(import.meta.url), { workerData: { travaux: part, images: options.images, dureeMax: options.dureeMax } });
        worker.on('message', (r) => resultats.push(r));
        worker.on('error', echec);
        worker.on('exit', fini);
    })));
    afficher(resultats, options, rangs, niveaux, (Date.now() - debut) / 1000);
} else {
    const niveaux = niveauxParDefaut();
    const { travaux, images, dureeMax } = workerData;
    for (const { bot, rang, graine } of travaux) {
        const r = jouerManche(niveaux[rang - 1], { bot, graine, image: 1 / images, dureeMax });
        parentPort.postMessage({ bot, rang, graine, ...r });
    }
}

function lireOptions(args) {
    const valeur = (nom) => {
        const k = args.indexOf(`--${nom}`);
        return k >= 0 ? args[k + 1] : undefined;
    };
    return {
        parties: Number(valeur('parties') ?? 40),
        bots: (valeur('bots') ?? NOMS_NIVEAUX_BOT.join(',')).split(','),
        niveaux: valeur('niveaux')?.split(',').map(Number),
        images: Number(valeur('images') ?? 30),
        dureeMax: Number(valeur('duree-max') ?? 300),
    };
}

function moyenne(liste) {
    return liste.length ? liste.reduce((a, b) => a + b, 0) / liste.length : 0;
}

function un(n) {
    return n.toFixed(1).replace('.', ',');
}

function ligne(bot, libelle, manches) {
    const reussies = manches.filter((m) => m.reussi);
    const temps = moyenne(manches.map((m) => m.duree));
    const immobile = moyenne(manches.map((m) => m.immobile));
    const causes = {};
    for (const m of manches) for (const [c, n] of Object.entries(m.causes)) causes[c] = (causes[c] ?? 0) + n;
    const vies = Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${un(n / manches.length)}`).join(', ');
    return `| ${bot} | ${libelle} | ${manches.length} | ${Math.round((100 * reussies.length) / manches.length)} % | `
        + `${un(moyenne(manches.map((m) => m.pourcentage)))} % | ${un(moyenne(manches.map((m) => m.viesPerdues)))} ${vies ? `(${vies})` : ''} | `
        + `${un(immobile)} s (${un((100 * immobile) / Math.max(temps, 1))} %) | ${Math.round(temps)} s | `
        + `${reussies.length ? `${Math.round(moyenne(reussies.map((m) => m.duree)))} s` : '–'} | `
        + `${manches.filter((m) => m.fin === 'dernier').length} |`;
}

function afficher(resultats, options, rangs, niveaux, secondes) {
    console.log(`Tournoi : ${resultats.length} manches (${options.parties} par niveau du jeu et par bot), `
        + `${options.images} images/s, ${un(secondes)} s de calcul.\n`);
    console.log('| Bot | Niveau | Manches | Réussies | Surface moyenne | Vies perdues (causes) | Immobile dans le voile | Durée moyenne | Durée si réussie | Éliminé |');
    console.log('|---|---|---|---|---|---|---|---|---|---|');
    for (const bot of options.bots) {
        const siennes = resultats.filter((r) => r.bot === bot);
        for (const rang of rangs) {
            const n = niveaux[rang - 1];
            const regles = `${n.rodeurs} r., ${n.gardiens} g.${n.traqueur ? ', traq.' : ''}, obj. ${n.objectif} %${n.duree ? `, ${n.duree} s` : ''}`;
            console.log(ligne(bot, `${rang} (${regles})`, siennes.filter((r) => r.rang === rang)));
        }
        console.log(ligne(bot, '**tous**', siennes));
    }
    const exces = Math.max(...resultats.map((r) => r.exces));
    console.log(`\nVitesse : au plus ${un(Math.max(0, exces))} case d'avance sur la vitesse d'un joueur (moins d'un pas : arrondi d'une image).`);
}
