/*
 * Tâches de l'arbitre (#347, #348) : le joueur présent de plus petit rang écrit le départ, clôt les votes, règle la
 * fin de chaque entrepôt (rangé ou temps écoulé), juge une caisse restée sans verdict et passe au serveur les objets
 * des entrepôts réglés. Une tâche à la fois ; le choix est fait par `tacheDeLArbitre()` (`logique/arbitrage.js`).
 */
import { el } from '../affichage/dom.js';
import { orphelins, presentsDuVote, tacheDeLArbitre } from '../logique/arbitrage.js';
import { estArbitre } from '../reseau/equipe.js';
import { aPasserAuServeur, lotsDuDepart } from '../logique/epreuve.js';
import {
    Abandon, cloreVote, enAttenteDeVerdict, etatDeDepart, finir, planDe, PREPARATION, tirerPlans,
} from '../logique/equipe.js';
import { tirerLots } from '../logique/jeu.js';
import {
    api, bibliothequeComplete, ctx, epreuve, etat, finiParLeServeur, joueurs, maintenant, moi, reglesParLeServeur, seulAvecLeBot,
} from '../etat.js';
import { afficher } from '../ecrans/commun.js';
import { repereTache } from '../reseau/reperes.js';
import { ecrire } from './ecrire.js';
import { jugerCaisses } from './verdict.js';

/** Après un `passer` refusé, l'arbitre attend avant de réessayer (ms). */
const PASSER_REESSAI = 5000;
/** Seul (avec le bot, ou à l'entraînement) : personne à attendre, l'annonce du premier entrepôt est courte (ms, #360). */
const PREPARATION_SEUL = 2000;

const jeSuisArbitre = () => estArbitre(etat.equipe);
const presentsDeLaPage = () => presentsDuVote(joueurs(), etat.equipe.presents(), moi());

/** Tâches de l'arbitre : départ, fin d'un vote, fin d'un entrepôt, caisse restée sans verdict. Une à la fois. */
export async function arbitrer() {
    if (etat.arbitrage || !jeSuisArbitre() || finiParLeServeur()) return;
    const p = etat.partage;
    const t = maintenant();
    const aPasser = etat.entrainement ? [] : aPasserAuServeur(p, reglesParLeServeur());
    const tache = tacheDeLArbitre(p, { maintenant: t, aPasser, passerPermis: Date.now() >= etat.passerApres, ...presentsDeLaPage() });
    let action = {
        depart: ecrireDepart,
        passer: () => passerAuServeur(aPasser),
        clore: () => ecrire((lu) => cloreVote(lu, ctx(p.entrepot), { ...presentsDeLaPage(), maintenant: maintenant() })),
        finir: () => ecrire((lu) => finir(lu, ctx(p.entrepot), { maintenant: maintenant() })),
    }[tache] ?? null;
    if (tache === 'orphelins') {
        const r = orphelins(enAttenteDeVerdict(p), etat.attentes, { entrepot: p.entrepot, maintenant: t });
        etat.attentes = r.attentes;
        if (r.orphelines.length) action = () => jugerCaisses(r.orphelines, p.entrepot);
    }
    if (!action) return;
    repereTache(api, { tache, entrepot: p?.entrepot ?? null });
    etat.arbitrage = true;
    try {
        await action();
    } finally {
        etat.arbitrage = false;
    }
}

/** Objets d'un entrepôt dont le temps est écoulé (écrit dans l'état partagé) : passés au serveur, fiches révélées. */
async function passerAuServeur(rangs) {
    try {
        await etat.partie.passer(rangs);
    } catch (e) {
        if (!finiParLeServeur()) console.warn('[rangement] objets non passés', e);
        etat.passerApres = Date.now() + PASSER_REESSAI;
    }
}

async function ecrireDepart() {
    await etat.plansPrets;
    const r = etat.reglages;
    // Objets tirés par le serveur au démarrage (lots et bonnes zones mélangées) ; à l'entraînement, par le jeu.
    // Départ optimiste de l'hôte (#506) : tant que le serveur n'a pas répondu, pas de lots ; on attend le battement
    // suivant au lieu d'annoncer une fausse erreur de configuration.
    const lots = etat.entrainement ? tirerLots(etat.objets, r.caisses) : lotsDuDepart(epreuve(), r.caisses);
    if (lots === undefined) return;
    // Seul avec le bot (#360) : on ne pousse jamais à deux, les caisses lourdes deviennent ordinaires
    const plans = tirerPlans(etat.bibliotheque, r.difficultes, r.tempsLimite, Math.random, { allege: joueurs().some(j => j.bot) });
    if (plans.some(p => !p) || !lots) {
        afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, etat.entrainement
            ? 'Pas assez de plans ou d\'objets dans le thème pour cette partie.'
            : 'Les objets tirés ne vont pas avec les entrepôts : vérifiez « Caisses de chaque entrepôt » dans la configuration.'));
        return;
    }
    await ecrire((lu) => {
        if (lu) throw new Abandon('départ déjà écrit');
        // À plusieurs, le temps que chacun reçoive l'état ; seul, personne à attendre (#360)
        const preparation = seulAvecLeBot() ? PREPARATION_SEUL : PREPARATION;
        return { etat: etatDeDepart({ plans, lots, annulations: r.annulations, plan: planDe(plans[0], bibliothequeComplete()), debut: maintenant() + preparation }) };
    });
}
