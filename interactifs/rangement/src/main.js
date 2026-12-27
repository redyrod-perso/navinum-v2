/*
 * « La malle à ranger » (#346, #347, #348, #360) : démarrage de la page et branchement sur Navinum. Le reste est
 * rangé par rôle (#370) :
 * - `src/etat.js` : l'état de la page, à un seul endroit, et ses accesseurs ;
 * - `src/ecrans/` : accueil (écrans communs d'entrée en partie), attente et pause entre deux entrepôts, jeu, fin (`rendre.js` choisit l'écran) ;
 * - `src/jeu/` : déroulement de la partie (équipe, battement), arbitrage, verdict, carnet, bot, commandes du joueur,
 *   positions des dockers, écriture dans l'état partagé ;
 * - `src/logique/` : les règles, en fonctions pures testées ; `src/affichage/` : plateau, commandes, dessins ;
 *   `src/reseau/` : l'équipe en ligne ou sur cet appareil ; `src/themes/<thème>/` : textes et zones du thème.
 *
 * Une seule façon de jouer, pilotée par l'**état partagé** de l'équipe (`src/logique/equipe.js`) :
 * - en ligne : groupe de 1 à 4 joueurs (`api.multijoueur`), plus un bot quand on est seul (`partie.bots()`, animé par
 *   cette page : son cerveau est `src/logique/bot.js`) ; retour après un rechargement (`partie.reprendre()`) ;
 * - hors ligne (sans Navinum) : le joueur et son bot sur cet appareil (`equipeLocale`), mêmes règles.
 *
 * Qui fait quoi : chaque appareil écrit ses actions (poussée, verdict, annulation, vote) par `modifier()` ; l'arbitre
 * (joueur présent de plus petit rang) écrit le départ, clôt les votes, règle la fin de chaque entrepôt (rangé ou temps
 * écoulé) et juge une caisse restée sans verdict. Les dockers se voient par le signal `pos` (à chaque pas, toutes les
 * 3 s à l'arrêt, et quand un joueur arrive). Temps commun : `debut` de l'état partagé, heure du serveur.
 *
 * Savoir (#348) : les objets de chaque entrepôt sont tirés par le serveur au démarrage (`epreuve.lots`, avec les bonnes
 * zones du lot mélangées) ; le verdict d'une caisse est demandé au serveur (`partie.verifier(zone, { element })`), qui
 * seul connaît les bonnes zones et compte les erreurs ; à la fin du temps d'un entrepôt, l'arbitre passe les objets
 * restants (`partie.passer`). Les fiches viennent du serveur (`revele`). Le dernier verdict juste ou le dernier objet
 * passé termine l'épreuve : l'état partagé n'est alors plus écrit, chaque appareil en déduit la fin
 * (`finParLeServeur()`). Sans objets dans la configuration, ou hors ligne : **entraînement** (chaque caisse porte sa
 * zone, verdict par le jeu), sans rien de secret dans le build.
 *
 * Savoir (#348, partie 2) : bouton « Carnet » pendant le jeu (`src/logique/savoir.js`) : les pages du carnet réparties
 * par le serveur (`partie.onPart`), à partager (`partie.partager` → `etat.partages`, « Pages de l'équipe ») ; seul avec
 * le bot, « Demander à <bot> » sur une caisse (`partie.indice(rang)`, indices d'équipe). À la fin : événement
 * `rangement.termine` (XP et médailles calculées par le serveur, `scoreSession`, jamais par le jeu) et inventaire du
 * joueur gardé dans `api.memoire` (noms des marchandises déjà rangées).
 *
 * Seul accès à Navinum : la librairie @navinum/api (configuration, joueur, partie, bandeau, heure du serveur).
 */
import './styles.css';
import { el } from './affichage/dom.js';
import { erreursDeConfiguration, reglagesBruts, validerPlansDuMusee } from './logique/configuration.js';
import { objetsEntrainement, reglages } from './logique/jeu.js';
import { PLANS } from './logique/plans.js';
import { api, erreurs, etat, finiParLeServeur, PACKS, textes } from './etat.js';
import { ecranAccueil, ecranAccueilHorsLigne, entrerParLien } from './ecrans/accueil.js';
import { afficher } from './ecrans/commun.js';
import { surPart } from './jeu/carnet.js';
import { surPartie } from './jeu/partie.js';

api.onError((info) => {
    // Conflit de version de l'état partagé : normal à plusieurs, `modifier()` relit et rejoue l'action ; partie
    // terminée par le serveur (une écriture partie juste avant la fin) : la fin se déduit, rien à signaler
    if (info.code === 'CONFLIT' || (info.code === 'PARTIE_TERMINEE' && finiParLeServeur())) return;
    console.warn(`[rangement] ${info.code} :`, info.message);
});

/** Configuration et manifeste ; hors ligne (sans Navinum) : valeurs par défaut du manifeste, sinon celles du jeu. */
async function chargerConfiguration() {
    try {
        // `manifeste` : ni lancement ni Navinum joignable, seulement les valeurs par défaut du manifeste
        const { config, manifest, source } = await api.configuration.charger();
        return { config: config || {}, manifeste: manifest || null, enLigne: source !== 'manifeste' };
    } catch {
        try {
            const manifeste = await api.interactifs.chargerManifeste(new URL('navinum.json', document.baseURI).href);
            return { config: manifeste.defaults || {}, manifeste: null, enLigne: false };
        } catch {
            return { config: {}, manifeste: null, enLigne: false };
        }
    }
}

async function demarrer() {
    api.horloge.synchroniser?.()?.catch?.(() => null);
    Object.assign(etat, await chargerConfiguration());
    etat.pack = PACKS[etat.config.theme] || PACKS.voyage;
    // Objets du musée (partie publique : la zone, la fiche et les indices restent sur le serveur) ; sans eux, ou hors
    // ligne, l'entraînement
    // (le rang d'un objet est celui du serveur : la liste est gardée telle quelle)
    const objetsConfig = Array.isArray(etat.config.objets) ? etat.config.objets : [];
    etat.entrainement = !etat.enLigne || objetsConfig.length === 0;
    etat.objets = etat.entrainement ? objetsEntrainement(etat.pack.zones) : objetsConfig;
    etat.zones = etat.entrainement || !Array.isArray(etat.config.zones) ? etat.pack.zones : etat.config.zones;
    const erreursConfig = erreursDeConfiguration({ ...etat.config, ...reglagesBruts(etat.config) });
    if (erreursConfig.length) console.warn(`[rangement] configuration : ${erreursConfig.join(' ; ')} (réglages par défaut du jeu)`);
    etat.reglages = reglages(erreursConfig.length ? {} : etat.config);
    document.title = `${etat.config.titre || textes().titre} — Navinum`;
    if (etat.config.bandeau !== false) {
        try { api.bandeau.afficher({ entete: true }); } catch { /* jamais bloquant */ }
    }
    // Plans ajoutés par le musée : validés pendant l'accueil, un par image (2 s au plus chacun)
    etat.plansPrets = validerPlansDuMusee(etat.config.plans, { attendre: () => new Promise(requestAnimationFrame) })
        .then((valides) => { etat.bibliotheque = [...PLANS, ...valides]; })
        .catch(() => null);
    if (/[?&]debug\b/.test(window.location.search)) Object.assign(window, { rangement: etat }); // essais
    if (!etat.enLigne) return ecranAccueilHorsLigne();
    try {
        etat.partie = api.multijoueur.partie({ interactif: etat.manifeste?.id });
        etat.partie.onChange(surPartie);
        if (!etat.entrainement) etat.partie.onPart(surPart); // ma part du carnet : lue au démarrage, relue quand elle change
        etat.joueur = await api.auth.exigerJoueur();
        // Page rechargée en pleine partie : le joueur reprend sa place (#276) ; surPartie montre l'entrepôt
        if (await etat.partie.reprendre()) return undefined;
        ecranAccueil();
        return await entrerParLien(); // lien partagé : directement dans la salle d'attente
    } catch (e) {
        return afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message));
    }
}

demarrer();
