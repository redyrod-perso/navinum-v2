/*
 * Déroulement de la partie (#347) : l'équipe branchée sur cette page (en ligne ou hors ligne, `reseau/equipe.js`),
 * les changements reçus (état de la partie, état partagé) et le battement de 250 ms (temps, positions, arbitre, bots).
 */
import { annoncer } from '../affichage/dom.js';
import { majuscule } from '../logique/libelles.js';
import { abandonnerAttentes, attendreAnnonce, equipeEnLigne, equipeLocale } from '../reseau/equipe.js';
import { rappelerActivite } from '../logique/activite.js';
import { annonceAttendue } from '../logique/equipe.js';
import { api, etat, finiParLeServeur, maintenant, mesBots, moi, nomBot, niveauBot, textes } from '../etat.js';
import { ecranAccueil, ecranAccueilHorsLigne, entreeAffichee } from '../ecrans/accueil.js';
import { afficherMessage, fermerVue, majAttente } from '../ecrans/commun.js';
import { majTemps, majVerdictOuvert, montrerVerdict } from '../ecrans/jeu.js';
import { rendre } from '../ecrans/rendre.js';
import { arbitrer } from './arbitrage.js';
import { reperesEtat } from '../reseau/reperes.js';
import { animerBots } from './bot.js';
import { envoyerPositions, poserMesDockers, surPosition } from './positions.js';

/** Hors ligne : le joueur et son bot sur cet appareil (accueil, ou « Un nouvel entrepôt » à la fin). */
export function partirHorsLigne() {
    brancherEquipe(equipeLocale({ moi: 'toi', bot: nomBot(), niveau: niveauBot() }));
    rendre();
    arbitrer();
}

/**
 * « Quitter la partie » pendant le jeu (#532) : en ligne, départ voulu (plus de reprise) et retour au menu par
 * `surPartie` (étape `hors`) ; hors ligne, retour direct à l'accueil.
 */
export async function quitterLaPartie() {
    if (etat.equipe?.enLigne) {
        await etat.partie.quitter();
        return;
    }
    debrancherEquipe();
    ecranAccueilHorsLigne();
}

function brancherEquipe(equipe) {
    debrancherEquipe();
    Object.assign(etat, {
        equipe, partage: equipe.actuel(), positions: {}, ecran: null, attentes: new Map(), message: null, confirmer: false,
        memoiresBots: {}, conseil: { cle: '', element: null }, annonces: new Map(),
    });
    etat.arrets = [equipe.onEtat(surEtat), equipe.onPosition(surPosition)];
    etat.minuteur = setInterval(tic, 250);
}

function debrancherEquipe() {
    clearInterval(etat.minuteur);
    etat.rejouer?.detruire();
    etat.rejouer = null;
    if (etat.annonces) abandonnerAttentes(etat.annonces);
    etat.equipe?.arreter();
    etat.arrets.splice(0).forEach(arret => arret());
    fermerVue();
    etat.equipe = null;
    etat.partage = null;
}

/** Changement d'état de la partie (serveur, temps réel) : salon, jeu, présence, sortie. */
export function surPartie(e, avant) {
    // Salle d'attente : écrans communs (affichés s'ils ne le sont pas, ex. page rechargée dans la salle)
    if (e.etape === 'lobby') return entreeAffichee() ? undefined : ecranAccueil();
    if (e.etape === 'en_cours' || e.etape === 'terminee') {
        if (!etat.equipe) {
            brancherEquipe(equipeEnLigne(etat.partie));
            rendre();
        }
        // Présence, départs, et ce que le serveur a réglé (objets trouvés ou passés, fin de l'épreuve)
        const cle = (x) => `${x.presents.join()}|${x.joueurs.map(j => `${j.nom}:${j.parti ? 1 : 0}`).join()}`
            + `|${x.epreuve?.resolus.length}|${x.epreuve?.passes.length}|${x.epreuve?.fin}`
            + `|${x.partages?.length}|${JSON.stringify(x.epreuve?.indices ?? {}).length}`;
        if (cle(e) !== cle(avant)) {
            majVerdictOuvert();
            rendre();
            arbitrer();
        }
        return undefined;
    }
    if (e.etape === 'hors' && avant.etape !== 'hors') {
        debrancherEquipe();
        // Retiré par l'hôte : l'accueil avec un message ; sinon les écrans communs reviennent seuls au choix
        if (e.exclu || !entreeAffichee()) return ecranAccueil(e.exclu ? 'L\'hôte t\'a retiré de l\'équipe.' : null);
        return undefined;
    }
    return undefined;
}

/** Nouvel état partagé (le nôtre, celui d'un autre joueur, ou relu à la reconnexion). */
function surEtat(nouveau) {
    const avant = etat.partage;
    etat.partage = nouveau;
    if (!nouveau) return;
    reperesEtat(api, avant, nouveau, maintenant());
    if (!avant || avant.entrepot !== nouveau.entrepot) {
        etat.positionsRegle = etat.positions; // pour montrer le plateau réglé pendant la pause
        etat.positions = {}; // nouvel entrepôt : tous les dockers au départ
        etat.memoiresBots = {};
        etat.confirmer = false;
    }
    annoncerChangements(avant, nouveau);
    poserMesDockers();
    rendre();
    arbitrer();
}

/** Ce qui a changé dans l'état reçu : verdicts, votes, caisse lourde qui attend un second docker. */
function annoncerChangements(avant, apres) {
    if (!avant || avant.entrepot !== apres.entrepot || apres.fin) return;
    for (const c of apres.caisses) {
        const a = avant.caisses.find(k => k.element === c.element);
        if (c.fixee && a && !a.fixee) montrerVerdict(true, c.element);
        else if ((apres.erreurs[c.element] || 0) > (avant.erreurs[c.element] || 0)) montrerVerdict(false, c.element);
    }
    const va = avant.vote;
    const vb = apres.vote;
    // Vote ouvert : la question est dans les outils (pas de message en double), annoncée aux lecteurs d'écran
    if (vb && !vb.issue && (!va || va.a !== vb.a)) {
        etat.message = null;
        annoncer(vb.par === moi() ? 'Tu proposes de recommencer : les autres votent.' : `${vb.par} propose de recommencer l'${textes().entrepot}.`);
    }
    if (vb?.issue && (!va || va.a !== vb.a || !va.issue)) {
        const issues = {
            accepte: `${majuscule(textes().entrepot)} recommencé.`,
            refuse: `${vb.non === moi() ? 'Tu as' : `${vb.non} a`} dit non : on continue.`,
            annule: 'Vote annulé : tout le monde n\'a pas répondu à temps.',
        };
        afficherMessage(issues[vb.issue]);
    }
    for (const l of apres.lourdes) {
        if (l.joueur !== moi() && !mesBots().includes(l.joueur) && !avant.lourdes.some(k => k.joueur === l.joueur && k.a === l.a)) {
            afficherMessage(`${l.joueur} attend de l'aide pour une ${textes().caisseLourde} : pousse vers la ${l.sens < 0 ? 'gauche' : 'droite'}, vite !`);
        }
    }
}

/** Écran du musée (#638) : pas de « Toujours là ? » pendant le compte à rebours d'un entrepôt, bilan affiché. */
const activite = rappelerActivite(() => api.poste.signalerActivite());

/** Battement (250 ms) : ouverture de l'entrepôt, temps restant, positions, tâches de l'arbitre, bots. */
function tic() {
    if (!etat.equipe) return;
    const p = etat.partage;
    activite(Boolean(p && !p.fin && !finiParLeServeur() && maintenant() < p.debut), performance.now());
    if (p && !p.fin) {
        if (maintenant() >= p.debut && !etat.ecran?.startsWith('jeu-')) rendre();
        else if (etat.vue) majTemps();
        else if (maintenant() < p.debut) majAttente(p);
    }
    envoyerPositions();
    arbitrer();
    animerBots();
    attendreLesAnnonces();
}

/**
 * Attente garantie (#428) : état de départ pas encore reçu, ou pause avant l'entrepôt suivant (qu'un coéquipier peut
 * ouvrir plus tôt) ; l'état partagé est relu tant que l'annonce manque. La valeur relue passe aussi par `onEtat` ; si
 * elle n'est pas encore arrivée là, elle est appliquée ici (la plus récente connue de l'équipe).
 */
function attendreLesAnnonces() {
    const { equipe } = etat;
    attendreAnnonce(equipe, etat.annonces, annonceAttendue(etat.partage, maintenant()), () => {
        const actuel = equipe.actuel();
        if (etat.equipe === equipe && actuel && actuel !== etat.partage) surEtat(actuel);
    });
}
