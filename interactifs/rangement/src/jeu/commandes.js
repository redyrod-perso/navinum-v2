/*
 * Actions du joueur (#346, #347, #360) : pas et poussées (croix, clavier), annuler, revenir avant un blocage,
 * recommencer (vote de l'équipe), ouvrir l'entrepôt suivant, nom de la caisse touchée.
 */
import { annoncer } from '../affichage/dom.js';
import {
    annuler, COUT_RETOUR, DUREE_RETOUR, entrepotSuivant, mondeAffiche, pousser, proposer, revenirAvantBlocage, voteOuvert, voter,
} from '../logique/equipe.js';
import { pas } from '../logique/monde.js';
import { ctx, enJeu, etat, maintenant, mesDockers, moi, noms, objet, textes } from '../etat.js';
import { afficherMessage } from '../ecrans/commun.js';
import { majJeu } from '../ecrans/jeu.js';
import { rendre } from '../ecrans/rendre.js';
import { arbitrer } from './arbitrage.js';
import { ouvrirCarnet } from './carnet.js';
import { ecrire } from './ecrire.js';
import { signalerPosition } from './positions.js';
import { jugerCaisses } from './verdict.js';

export function bouger(sens) {
    if (!etat.vue || !enJeu() || etat.enVol) return;
    const p = etat.partage;
    const m = mondeAffiche(p, ctx());
    const d = m.monde.dockers[noms().indexOf(moi())];
    if (!d) return;
    const suite = pas(m.monde, d.x, d.y, sens);
    if (!suite) return;
    if (suite.type === 'poussee' || suite.type === 'tentative') {
        pousserCaisse(sens, suite.caisse);
        return;
    }
    etat.positions[moi()] = { x: suite.x, y: suite.y };
    signalerPosition(moi());
    if (etat.message && !voteOuvert(p)) etat.message = null;
    majJeu();
    nommerCaisseTouchee(sens);
}

async function pousserCaisse(sens, caisse) {
    etat.enVol = true;
    const joueur = moi();
    const entrepot = etat.partage.entrepot;
    const aides = mesDockers().filter(n => n !== joueur);
    try {
        const r = await ecrire((lu) => pousser(lu, ctx(entrepot), {
            joueur, sens, attendu: { element: caisse.element, x: caisse.x, y: caisse.y }, maintenant: maintenant(), aides,
        }));
        if (!r) return;
        // Mes dockers ont bougé (celui qui pousse prend la place de la caisse, celui qui aide le suit)
        for (const nom of mesDockers()) {
            if (r.positions[nom]) etat.positions[nom] = r.positions[nom];
        }
        mesDockers().forEach(signalerPosition);
        // Seul avec un bot : il vient sur ma case ; la poussée suivante l'emmène (`aides`)
        const bot = (etat.equipe.bots() || [])[0];
        if (r.evenement === 'tentative') afficherMessage(bot ? `${bot.nom} (robot) arrive : pousse encore quand il est sur la même case que toi.` : textes().lourde);
        else etat.message = null;
        majJeu();
        nommerCaisseTouchee(sens, caisse.element);
        await jugerCaisses(r.aJuger, entrepot);
    } finally {
        etat.enVol = false;
    }
}

/** Raccourcis clavier du jeu (les flèches sont dans `affichage/commandes.js`) : U annule, C ouvre le carnet. */
export function touche(cle) {
    if (!etat.vue || !enJeu()) return false;
    if (cle === 'u') { faireAnnuler(); return true; }
    if (cle === 'c' && !etat.entrainement) { ouvrirCarnet(); return true; }
    return false;
}

export async function faireAnnuler() {
    if (etat.enVol) return;
    etat.enVol = true;
    const entrepot = etat.partage.entrepot;
    try {
        const r = await ecrire((lu) => annuler(lu, ctx(entrepot)));
        if (!r) {
            afficherMessage(etat.partage.annulations <= 0 ? 'Plus d\'annulation' : 'Rien à annuler');
            majJeu();
            return;
        }
        etat.message = null;
        await jugerCaisses(r.aJuger, entrepot);
    } finally {
        etat.enVol = false;
    }
}

export function demanderRecommencer() {
    etat.confirmer = true;
    majJeu();
    etat.vue.outils.querySelector('button')?.focus();
}

/**
 * « Revenir avant le blocage » (#360) : poussées défaites jusqu'à une position soluble (solveur borné à
 * `DUREE_RETOUR`), par l'état partagé ; sans annulation, `COUT_RETOUR` points par poussée défaite.
 */
export async function faireRevenir() {
    if (etat.enVol || !etat.partage) return;
    etat.enVol = true;
    const entrepot = etat.partage.entrepot;
    try {
        const horloge = () => performance.now();
        const r = await ecrire((lu) => revenirAvantBlocage(lu, ctx(entrepot), { echeance: horloge() + DUREE_RETOUR, horloge }));
        if (!r) {
            majJeu();
            return;
        }
        const n = r.defaites;
        afficherMessage(`${n} poussée${n > 1 ? 's' : ''} défaite${n > 1 ? 's' : ''} : −${n * COUT_RETOUR} points.`
            + (r.trouve ? '' : ' Toujours bloqué ? Reviens encore, ou recommence.'));
        majJeu();
        etat.vue?.outils.querySelector('button:not(:disabled)')?.focus();
        await jugerCaisses(r.aJuger, entrepot);
    } finally {
        etat.enVol = false;
    }
}

/** Nom de la marchandise de la caisse en (x, y), s'il y en a une : près d'elle et annoncé (#360). */
export function nommerCaisseEn(plateau, m, x, y) {
    const caisse = m.monde.caisses.find(c => c.x === x && c.y === y);
    if (!caisse) return;
    plateau.montrerNom(m, caisse.id);
    annoncer(`${caisse.lourde ? textes().caisseLourde : textes().caisse} : ${objet(caisse.element).nom}`);
}

/**
 * Mon docker touche une caisse (celle qu'il vient de pousser, `poussee` ; ou une voisine sur sa rangée, du côté où il va
 * d'abord) :
 * son nom s'affiche près d'elle et il est annoncé, une fois tant que la caisse et le docker restent où ils sont.
 */
function nommerCaisseTouchee(sens = null, poussee = null) {
    if (!etat.vue || !enJeu()) return;
    const m = mondeAffiche(etat.partage, ctx());
    const d = m.monde.dockers[noms().indexOf(moi())];
    if (!d) return;
    const cotes = sens === 'gauche' ? [-1, 1] : [1, -1];
    const caisse = (poussee !== null ? m.monde.caisses.find(c => c.element === poussee) : null)
        ?? cotes.map(dx => m.monde.caisses.find(c => c.y === d.y && c.x === d.x + dx)).find(Boolean);
    const cle = caisse ? `${etat.partage.entrepot}|${caisse.id}|${caisse.x},${caisse.y}|${d.x},${d.y}` : '';
    if (cle === etat.nomTouche) return;
    etat.nomTouche = cle;
    if (caisse) nommerCaisseEn(etat.vue.plateau, m, caisse.x, caisse.y);
}

export async function proposerRecommencer() {
    etat.confirmer = false;
    const entrepot = etat.partage.entrepot;
    await ecrire((lu) => proposer(lu, ctx(entrepot), { joueur: moi(), maintenant: maintenant() }));
    majJeu();
    arbitrer();
}

export async function voterRecommencer(vote, oui) {
    const entrepot = etat.partage.entrepot;
    await ecrire((lu) => voter(lu, ctx(entrepot), { joueur: moi(), oui, a: vote.a, maintenant: maintenant() }));
    majJeu();
}

/** « Entrepôt suivant » ou « Commencer » (#360) : n'importe quel joueur ouvre l'entrepôt annoncé tout de suite. */
export async function ouvrirSuivant(entrepot) {
    await ecrire((lu) => entrepotSuivant(lu, ctx(entrepot), { maintenant: maintenant() }));
    rendre();
}
