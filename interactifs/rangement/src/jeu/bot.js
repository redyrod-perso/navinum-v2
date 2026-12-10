/*
 * Bots animés par cette page (#347) : seul dans l'équipe, un bot joue avec le joueur ; son cerveau est
 * `logique/bot.js`.
 */
import { decider, NIVEAUX } from '../logique/bot.js';
import { mondeAffiche, pousser, voteOuvert } from '../logique/equipe.js';
import { pas } from '../logique/monde.js';
import { ctx, enJeu, etat, joueurs, maintenant, noms } from '../etat.js';
import { majJeu } from '../ecrans/jeu.js';
import { ecrire } from './ecrire.js';
import { signalerPosition } from './positions.js';

/**
 * Une décision par bot et par battement (`decider()` de `logique/bot.js`) : un pas (signalé comme celui d'un joueur),
 * une poussée écrite par `modifier()` au nom du bot et refusée si une caisse finissait dans une zone, ou rien. Le bot
 * attend pendant un vote et pendant une poussée du joueur.
 */
export async function animerBots() {
    if (!etat.vue || !enJeu() || etat.botEnVol || etat.enVol || voteOuvert(etat.partage)) return;
    const humains = joueurs().filter(j => !j.bot && !j.parti).map(j => j.nom);
    for (const bot of etat.equipe.bots() || []) {
        const p = etat.partage;
        const d = decider(p, ctx(), {
            bot: bot.nom, niveau: NIVEAUX.includes(bot.niveau) ? bot.niveau : 'moyen', humains, maintenant: maintenant(),
            memoire: etat.memoiresBots[bot.nom], horloge: () => performance.now(),
        });
        etat.memoiresBots[bot.nom] = d.memoire;
        if (d.action.type === 'pas') {
            const m = mondeAffiche(p, ctx()).monde;
            const ici = m.dockers[noms().indexOf(bot.nom)];
            const suite = pas(m, ici.x, ici.y, d.action.sens);
            if (!suite) continue;
            etat.positions[bot.nom] = { x: suite.x, y: suite.y };
            signalerPosition(bot.nom);
            majJeu();
        } else if (d.action.type === 'pousser') {
            await pousserBot(bot.nom, d.action, p.entrepot);
        }
    }
}

async function pousserBot(nom, action, entrepot) {
    etat.botEnVol = true;
    try {
        const r = await ecrire((lu) => pousser(lu, ctx(entrepot), {
            joueur: nom, sens: action.sens, attendu: action.caisse, maintenant: maintenant(), horsZone: true,
        }));
        if (!r) return;
        if (r.positions[nom]) etat.positions[nom] = r.positions[nom];
        signalerPosition(nom);
        majJeu();
    } finally {
        etat.botEnVol = false;
    }
}
