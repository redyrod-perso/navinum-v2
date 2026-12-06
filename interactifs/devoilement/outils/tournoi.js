/*
 * Tournoi des bots (#334) : des centaines de manches simulées sans écran, pour régler les trois niveaux du bot sur
 * des chiffres. Chaque manche : un bot seul contre les ennemis d'un niveau par défaut du jeu, 3 vies, une graine.
 *
 *   npm run tournoi                      40 manches par niveau du jeu et par niveau du bot
 *   npm run tournoi -- --parties 100 --bots difficile --niveaux 1,8 --images 60
 *   npm run tournoi -- --duels           bots face à face, deux par manche (chaque paire de --bots)
 *
 * `--images` : images par seconde de la simulation (30 par défaut : le mineur avance de moins d'une case par image,
 * comme dans le navigateur). Les manches sont réparties sur les cœurs de la machine.
 */
import { jouerEnParallele, niveauxParDefaut } from './simulation.js';
import { NOMS_NIVEAUX_BOT } from '../src/logique/bot.js';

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
if (options.duels) {
    // Chaque paire de bots, chacun à son tour au premier départ (la graine paire inverse les places)
    const paires = options.bots.flatMap((a, k) => options.bots.slice(k + 1).map((b) => [a, b]));
    const duels = paires.flatMap(([a, b]) => rangs.flatMap((rang) => Array.from({ length: options.parties }, (_, n) => ({
        paire: [a, b], rang, graine: n + 1, bots: n % 2 ? [b, a] : [a, b],
    }))));
    const resultats = await jouerEnParallele(duels, { image: 1 / options.images, dureeMax: options.dureeMax });
    afficherDuels(resultats, paires, rangs, (Date.now() - debut) / 1000);
} else {
    const resultats = await jouerEnParallele(travaux, { image: 1 / options.images, dureeMax: options.dureeMax });
    afficher(resultats, options, rangs, niveaux, (Date.now() - debut) / 1000);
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
        duels: args.includes('--duels'),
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

function afficherDuels(resultats, paires, rangs, secondes) {
    console.log(`Duels : ${resultats.length} manches à deux bots, ${un(secondes)} s de calcul.\n`);
    console.log('| Duel (A contre B) | Niveau | Manches | A gagne | B gagne | Égalité | Surface A / B | Vies perdues A / B | Mèches allumées par A / B |');
    console.log('|---|---|---|---|---|---|---|---|---|');
    for (const [a, b] of paires) {
        for (const rang of [...rangs, null]) {
            const manches = resultats.filter((r) => r.paire[0] === a && r.paire[1] === b && (rang === null || r.rang === rang));
            const de = (m, bot) => m.joueurs.find((j) => j.bot === bot);
            const gagne = (bot, autre) => manches.filter((m) => de(m, bot).rang < de(m, autre).rang).length;
            const moy = (bot, champ) => un(moyenne(manches.map((m) => de(m, bot)[champ])));
            const pc = (n) => `${Math.round((100 * n) / manches.length)} %`;
            console.log(`| ${a} contre ${b} | ${rang ?? '**tous**'} | ${manches.length} | ${pc(gagne(a, b))} | ${pc(gagne(b, a))} | `
                + `${pc(manches.length - gagne(a, b) - gagne(b, a))} | ${moy(a, 'pourcentage')} % / ${moy(b, 'pourcentage')} % | `
                + `${moy(a, 'viesPerdues')} / ${moy(b, 'viesPerdues')} | ${moy(a, 'attaques')} / ${moy(b, 'attaques')} |`);
        }
    }
    const exces = Math.max(...resultats.flatMap((r) => r.joueurs.map((j) => j.exces)));
    console.log(`\nVitesse : au plus ${un(Math.max(0, exces))} case d'avance sur la vitesse d'un joueur.`);
}
