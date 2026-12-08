/*
 * « La malle à ranger » : écrans et commandes (#346), partie à plusieurs en ligne (#347). Les règles sont dans
 * src/logique/ (fonctions pures, testées) ; l'affichage dans src/affichage/ ; le lien avec l'équipe dans src/reseau/ ;
 * les textes et objets du thème dans src/themes/<thème>/.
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
import { annoncer, el, remplacer, svg } from './affichage/dom.js';
import { dessinMarchandise, dessinZone } from './affichage/dessins.js';
import { Commandes } from './affichage/commandes.js';
import { lettre, Plateau } from './affichage/plateau.js';
import { erreursDeConfiguration, validerPlansDuMusee } from './logique/configuration.js';
import { coincees, DUREE_VOTE, verdictLocal } from './logique/entrepot.js';
import { conseil, decider, NIVEAUX } from './logique/bot.js';
import {
    Abandon, annuler, aPasserAuServeur, arbitre, cloreVote, COUT_RETOUR, DUREE_RETOUR, enAttenteDeVerdict, entrepotRegle, entrepotSuivant,
    presentsDe, etatDeDepart, finir, finParLeServeur, juger, lotsDuServeur, mondeAffiche, planDe, pousser, PREPARATION, proposer,
    revenirAvantBlocage, tirerPlans, VERDICT_ORPHELIN, voteOuvert, voter,
} from './logique/equipe.js';
import { objetsEntrainement, reglages, tableDesZones, tirerLots } from './logique/jeu.js';
import { pas } from './logique/monde.js';
import { PLANS } from './logique/plans.js';
import { fusionnerInventaire, indicesRevele, inventaireDe, pagesDuCarnet, verdictDeja } from './logique/savoir.js';
import { equipeEnLigne, equipeLocale } from './reseau/equipe.js';
import textesVoyage from './themes/voyage/textes.json';
import zonesVoyage from './themes/voyage/zones.json';

/**
 * Packs de thème embarqués : un autre thème = un autre pack (textes, zones de l'entraînement) et une autre configuration.
 * Les objets et leurs zones (secrètes) sont dans la configuration, jamais dans le build.
 */
const PACKS = { voyage: { textes: textesVoyage, ...zonesVoyage } };
/** Après un `passer` refusé, l'arbitre attend avant de réessayer (ms). */
const PASSER_REESSAI = 5000;
/** Battement des positions à l'arrêt (ms). */
const BATTEMENT = 3000;
/** Seul (avec le bot, ou à l'entraînement) : personne à attendre, l'annonce du premier entrepôt est courte (ms, #360). */
const PREPARATION_SEUL = 2000;

const { NavinumAPI } = window;
const api = new NavinumAPI({ debug: /[?&]debug\b/.test(window.location.search), mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL });
const { erreurs } = NavinumAPI;
const app = document.getElementById('app');

const etat = {
    config: {}, pack: PACKS.voyage, reglages: reglages({}), bibliotheque: PLANS, plansPrets: Promise.resolve(),
    enLigne: false, manifeste: null, joueur: null, partie: null,
    // Objets et zones de la partie : ceux de la configuration (verdict du serveur), ou ceux de l'entraînement
    entrainement: true, objets: [], zones: [], passerApres: 0, verdictOuvert: null,
    // Savoir : ma part du carnet (serveur), indices épuisés, partie dont la fin a été envoyée
    part: [], indicesEpuises: new Set(), indiceEnVol: false, cleCarnet: '', finEnvoyee: null,
    equipe: null, partage: null, positions: {}, ecran: null, memoiresBots: {}, botEnVol: false, conseil: { cle: '', element: null },
    coincees: [], cleCoincees: '', message: null, confirmer: false, enVol: false, arbitrage: false,
    // Blocage (#360) : règle du plancher dite au premier blocage de la partie (clé de ce blocage), blocage annoncé
    plancherDit: null, blocageAnnonce: '', nomTouche: '', positionsRegle: {}, minuteurOuverture: null,
    attentes: new Map(), dernierSignal: 0, minuteur: null, verdictMinuteur: null, arrets: [],
};
let vue = null;

api.onError((info) => {
    // Conflit de version de l'état partagé : normal à plusieurs, `modifier()` relit et rejoue l'action ; partie
    // terminée par le serveur (une écriture partie juste avant la fin) : la fin se déduit, rien à signaler
    if (info.code === 'CONFLIT' || (info.code === 'PARTIE_TERMINEE' && finiParLeServeur())) return;
    console.warn(`[rangement] ${info.code} :`, info.message);
});

const textes = () => etat.pack.textes;
const nomZone = (id) => etat.zones.find(z => z.id === id)?.nom ?? id ?? '';
/** Objet d'une caisse (partie publique) ; à l'entraînement, marqué de la lettre de sa zone dans l'entrepôt. */
function objet(element) {
    const o = etat.objets[element];
    if (!o || typeof o.nom !== 'string') return { nom: String(element) };
    if (!etat.entrainement) return o;
    const rang = etat.partage?.zones.findIndex(z => z.zone === o.zone) ?? -1;
    return { ...o, icone: rang >= 0 ? lettre(rang) : '?' };
}
/** Épreuve tenue par le serveur (null à l'entraînement). */
const epreuve = () => (etat.entrainement ? null : etat.partie?.etat().epreuve ?? null);
const trouvesParLeServeur = () => (epreuve()?.resolus ?? []).map(r => r.index);
const reglesParLeServeur = () => [...trouvesParLeServeur(), ...(epreuve()?.passes ?? []).map(r => r.index)];
/** L'épreuve est finie (tout trouvé ou passé) : l'état partagé ne s'écrit plus, la fin s'en déduit. */
const finiParLeServeur = () => Boolean(epreuve()?.fin);
/** Champs révélés par le serveur pour un objet trouvé ou passé (`fiche`, `zone`), ou null. */
function revele(element) {
    const e = epreuve();
    return e ? [...e.resolus, ...e.passes].find(r => r.index === element)?.revele ?? null : null;
}
/** Bonne zone d'un objet : écrite sur la caisse à l'entraînement, sinon révélée par le serveur (null avant). */
const zoneDe = (element) => (etat.entrainement ? etat.objets[element]?.zone : revele(element)?.zone) ?? null;
const ficheDe = (element) => (etat.entrainement ? null : revele(element)?.fiche) || '';
const nomBot = () => textes().bots?.[0] || 'Bot';
/** Niveau du bot hors ligne (en ligne, le serveur le donne avec le bot) : `niveauBot` de la configuration. */
const niveauBot = () => (NIVEAUX.includes(etat.config.niveauBot) ? etat.config.niveauBot : 'moyen');
const maintenant = () => api.horloge.maintenant();
const moi = () => etat.equipe?.moi() ?? null;

function afficher(...contenu) {
    remplacer(app, ...contenu);
}

/**
 * Verdict d'une caisse posée dans la zone `etiquette` : par le serveur (`partie.verifier`, qui compte les erreurs), ou
 * par le jeu à l'entraînement. Un objet déjà trouvé (par un autre appareil) est juste, un objet passé non. Null si
 * le serveur n'a pas répondu : la caisse reste dans sa zone et l'arbitre redemandera (`VERDICT_ORPHELIN`).
 */
async function verdict(element, etiquette) {
    if (etat.entrainement) return verdictLocal(tableDesZones(etat.objets), element, etiquette);
    if (finiParLeServeur()) return null;
    try {
        const r = await etat.partie.verifier(etiquette, { element });
        // Déjà réglé (par un autre appareil) : juste s'il a été trouvé, faux s'il a été passé, d'après l'épreuve de la
        // réponse (appliquée par la librairie avant de rendre la main) ; inconnu : null, l'arbitre redemandera
        return r.deja ? verdictDeja(epreuve(), element) : r.juste;
    } catch (e) {
        if (!finiParLeServeur()) console.warn('[rangement] verdict non obtenu', e);
        return null;
    }
}

// --- Accueil -------------------------------------------------------------------------------------------------------
function presentation() {
    const t = textes();
    return [
        el('h1', {}, etat.config.titre || t.titre),
        el('p', {}, etat.config.consigne || t.consigne),
        el('p', { class: 'en-ordre' }, t.ordre),
        el('p', { class: 'nv-doux' }, t.accueil),
        etat.entrainement ? el('p', { class: 'nv-doux' }, t.entrainement) : null,
    ];
}

/** Hors ligne : le joueur et son bot sur cet appareil. */
function ecranAccueilHorsLigne() {
    etat.ecran = 'accueil';
    afficher(el('section', { class: 'nv-panneau nv-pile en-accueil' }, ...presentation(),
        el('p', { class: 'nv-doux' }, `${nomBot()} (bot) joue avec vous.`),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: partirHorsLigne }, 'Partir')));
}

function partirHorsLigne() {
    brancherEquipe(equipeLocale({ moi: 'vous', bot: nomBot(), niveau: niveauBot() }));
    rendre();
    arbitrer();
}

/** En ligne : créer une équipe (groupe privé, code à partager) ou en rejoindre une par son code. */
function ecranAccueil(message = null) {
    etat.ecran = 'accueil';
    const invitation = api.multijoueur.codeInvitation();
    if (invitation) return ecranRejoindre(invitation);
    afficher(
        message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null,
        el('section', { class: 'nv-panneau nv-pile en-accueil' }, ...presentation(),
            el('p', { class: 'nv-doux' }, 'De 1 à 4 joueurs ; seul, un bot joue avec vous (le serveur lui choisit un nom).'),
            el('div', { class: 'en-choix' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: creerEquipe }, 'Créer une équipe'),
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--large', onclick: () => ecranRejoindre() }, 'Rejoindre une équipe'))),
    );
    return app.querySelector('button')?.focus();
}

function nomDuJoueur() {
    return etat.joueur?.pseudo || 'Docker';
}

async function creerEquipe(e) {
    e.target.disabled = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // groupe privé, nom généré ; le salon s'affiche (surPartie)
    } catch (err) {
        e.target.disabled = false;
        annoncerErreur(err);
    }
}

function ecranRejoindre(code = null) {
    etat.ecran = 'rejoindre';
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile en-accueil',
        onsubmit: async (ev) => {
            ev.preventDefault();
            const saisi = String(new FormData(ev.target).get('code') || '').trim();
            if (!saisi) return;
            const bouton = formulaire.querySelector('button[type="submit"]');
            bouton.disabled = true;
            try {
                await etat.partie.rejoindreParCode(saisi, nomDuJoueur());
            } catch (err) {
                bouton.disabled = false;
                formulaire.querySelector('.en-erreur')?.remove();
                formulaire.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur en-erreur', role: 'alert' }, erreurs.decrire(err).message));
            }
        },
    },
    el('h1', {}, 'Rejoindre une équipe'),
    el('p', {}, 'Demandez le code de l\'équipe à son hôte (6 lettres et chiffres), ou ouvrez le lien qu\'il vous a envoyé.'),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Code de l\'équipe'),
        el('input', { class: 'nv-saisie', name: 'code', required: true, maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code || '' })),
    el('div', { class: 'en-choix' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Rejoindre'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => ecranAccueil() }, 'Retour')));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

/** Salon (lobby) : code, joueurs ; l'hôte lance la partie. Redessiné à chaque changement. */
function rendreSalon(e) {
    const premier = etat.ecran !== 'salon';
    etat.ecran = 'salon';
    afficher(el('section', { class: 'nv-panneau nv-pile en-accueil' },
        el('h1', {}, `Équipe « ${e.nomGroupe} »`),
        el('p', {}, 'Code à donner aux autres joueurs : ', el('strong', { class: 'en-code' }, e.code || '')),
        el('h2', {}, `Dockers (${e.joueurs.length}${Number.isInteger(e.joueursMax) ? ` / ${e.joueursMax}` : ''})`),
        el('ul', { class: 'en-joueurs' }, e.joueurs.map(j => el('li', {}, j.nom, j.leader ? ' (hôte)' : '', j.moi ? ' (vous)' : '',
            !j.moi && e.presents.length && !e.presents.includes(j.nom) ? ' : connexion…' : ''))),
        e.leader ? null : el('p', { class: 'nv-doux' }, 'L\'hôte lance la partie quand tout le monde est là.'),
        el('div', { class: 'en-choix' },
            e.leader ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: lancerPartie },
                e.joueurs.length > 1 ? 'Lancer la partie' : 'Lancer la partie (avec un bot)') : null,
            el('button', { type: 'button', class: 'nv-bouton', onclick: () => etat.partie.quitter() }, 'Quitter l\'équipe'))));
    if (premier) app.querySelector('button')?.focus();
}

async function lancerPartie(ev) {
    ev.target.disabled = true;
    try {
        await etat.partie.demarrer('rangement', etat.entrainement ? {} : { epreuve: '/objets' });
    } catch (err) {
        ev.target.disabled = false;
        annoncerErreur(err);
    }
}

function annoncerErreur(err) {
    const { message } = erreurs.decrire(err);
    app.querySelector('.en-erreur')?.remove();
    app.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur en-erreur', role: 'alert' }, message));
}

/** Changement d'état de la partie (serveur, temps réel) : salon, jeu, présence, sortie. */
function surPartie(e, avant) {
    if (e.etape === 'lobby') return rendreSalon(e);
    if (e.etape === 'en_cours' || e.etape === 'terminee') {
        if (!etat.equipe) {
            brancherEquipe(equipeEnLigne(etat.partie));
            rendre();
        }
        // Un joueur arrive ou revient : il doit voir nos dockers, même immobiles
        if (e.presents.some(n => !avant.presents.includes(n))) envoyerPositions(true);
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
        return ecranAccueil(e.exclu ? 'L\'hôte vous a retiré de l\'équipe.' : null);
    }
    return undefined;
}

// --- Équipe et état partagé ----------------------------------------------------------------------------------------
function brancherEquipe(equipe) {
    debrancherEquipe();
    Object.assign(etat, {
        equipe, partage: equipe.actuel(), positions: {}, ecran: null, attentes: new Map(), message: null, confirmer: false,
        memoiresBots: {}, conseil: { cle: '', element: null },
    });
    etat.arrets = [equipe.onEtat(surEtat), equipe.onPosition(surPosition)];
    etat.minuteur = setInterval(tic, 250);
}

function debrancherEquipe() {
    clearInterval(etat.minuteur);
    etat.arrets.splice(0).forEach(arret => arret());
    vue?.commandes.debrancher();
    vue = null;
    etat.equipe = null;
    etat.partage = null;
}

/** Joueurs puis bots, dans l'ordre de la partie : le rang d'un nom est le numéro de son docker. */
const joueurs = () => etat.equipe?.joueurs() ?? [];
const noms = () => joueurs().map(j => j.nom);
const mesBots = () => (etat.equipe?.bots() ?? []).map(b => b.nom);
const mesDockers = () => [moi(), ...mesBots()];

/** Bibliothèque où chercher un plan de l'état partagé : celle du jeu et les plans du musée (validés par l'arbitre). */
const bibliothequeComplete = () => [...etat.bibliotheque, ...(Array.isArray(etat.config.plans) ? etat.config.plans : [])];

/** Contexte d'une action sur l'entrepôt `entrepot` vu par cette page (voir `logique/equipe.js`). */
function ctx(entrepot = etat.partage?.entrepot) {
    return { planDe: (ref) => planDe(ref, bibliothequeComplete()), noms: noms(), positions: etat.positions, entrepot };
}

const enJeu = () => Boolean(etat.partage && !etat.partage.fin && !finiParLeServeur() && maintenant() >= etat.partage.debut);

/** Nouvel état partagé (le nôtre, celui d'un autre joueur, ou relu à la reconnexion). */
function surEtat(nouveau) {
    const avant = etat.partage;
    etat.partage = nouveau;
    if (!nouveau) return;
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

/** Mes dockers déplacés par l'état reçu (caisse tombée sur eux, caisse dessous poussée) : position renvoyée. */
function poserMesDockers() {
    if (!enJeu()) return;
    const m = mondeAffiche(etat.partage, ctx());
    for (const nom of mesDockers()) {
        const d = m.monde.dockers[noms().indexOf(nom)];
        const avant = etat.positions[nom];
        if (d && (!avant || avant.x !== d.x || avant.y !== d.y)) {
            etat.positions[nom] = { x: d.x, y: d.y };
            if (avant) signalerPosition(nom);
        }
    }
}

function surPosition(nom, donnees) {
    if (!etat.partage || donnees.e !== etat.partage.entrepot || !Number.isInteger(donnees.x) || !Number.isInteger(donnees.y)) return;
    if (mesDockers().includes(nom)) return;
    etat.positions[nom] = { x: donnees.x, y: donnees.y };
    if (vue) majJeu();
}

function signalerPosition(nom) {
    const p = etat.positions[nom];
    if (!p || !etat.partage) return;
    const bot = (etat.equipe.bots() || []).find(b => b.nom === nom);
    try {
        etat.equipe.signaler({ x: p.x, y: p.y, e: etat.partage.entrepot }, nom === moi() ? null : bot?.id);
    } catch (e) {
        console.warn('[rangement] position non envoyée', e);
    }
    etat.dernierSignal = Date.now();
}

/** Positions de mes dockers (battement, ou un joueur arrive : `force`). */
function envoyerPositions(force = false) {
    if (!enJeu() || (!force && Date.now() - etat.dernierSignal < BATTEMENT)) return;
    mesDockers().forEach(signalerPosition);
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
        annoncer(vb.par === moi() ? 'Vous proposez de recommencer : les autres votent.' : `${vb.par} propose de recommencer l'${textes().entrepot}.`);
    }
    if (vb?.issue && (!va || va.a !== vb.a || !va.issue)) {
        const issues = {
            accepte: `${majuscule(textes().entrepot)} recommencé.`,
            refuse: `${vb.non === moi() ? 'Vous avez' : `${vb.non} a`} dit non : on continue.`,
            annule: 'Vote annulé : tout le monde n\'a pas répondu à temps.',
        };
        afficherMessage(issues[vb.issue]);
    }
    for (const l of apres.lourdes) {
        if (l.joueur !== moi() && !mesBots().includes(l.joueur) && !avant.lourdes.some(k => k.joueur === l.joueur && k.a === l.a)) {
            afficherMessage(`${l.joueur} attend de l'aide pour une ${textes().caisseLourde} : poussez vers la ${l.sens < 0 ? 'gauche' : 'droite'}, vite !`);
        }
    }
}

function afficherMessage(texte) {
    etat.message = texte;
    annoncer(texte);
}

// --- Arbitre -------------------------------------------------------------------------------------------------------
/** Joueurs présents (bots compris : ils disent toujours oui) et bots, pour un vote. */
function presentsDuVote() {
    const bots = joueurs().filter(j => j.bot).map(j => j.nom);
    return { presents: [...presentsDe(joueurs(), etat.equipe.presents(), moi()), ...bots], bots };
}

const jeSuisArbitre = () => etat.equipe && arbitre(joueurs(), etat.equipe.presents(), moi()) === moi();

/** Tâches de l'arbitre : départ, fin d'un vote, fin d'un entrepôt, caisse restée sans verdict. Une à la fois. */
async function arbitrer() {
    if (etat.arbitrage || !jeSuisArbitre() || finiParLeServeur()) return;
    const p = etat.partage;
    const t = maintenant();
    let action = null;
    const aPasser = etat.entrainement ? [] : aPasserAuServeur(p, reglesParLeServeur());
    if (!p) action = ecrireDepart;
    else if (aPasser.length && Date.now() >= etat.passerApres) action = () => passerAuServeur(aPasser);
    else if (!p.fin && t >= p.debut) {
        const vote = voteOuvert(p);
        const limite = p.plans[p.entrepot].limite;
        const { presents, bots } = presentsDuVote();
        if (vote && (t - vote.a >= DUREE_VOTE || presents.filter(n => !bots.includes(n)).every(n => vote.oui.includes(n)))) {
            action = () => ecrire((lu) => cloreVote(lu, ctx(p.entrepot), { ...presentsDuVote(), maintenant: maintenant() }));
        } else if (p.caisses.every(c => c.fixee) || (limite && t >= p.debut + limite * 1000)) {
            action = () => ecrire((lu) => finir(lu, ctx(p.entrepot), { maintenant: maintenant() }));
        } else {
            const orphelines = verdictsOrphelins(p, t);
            if (orphelines.length) action = () => jugerCaisses(orphelines, p.entrepot);
        }
    }
    if (!action) return;
    etat.arbitrage = true;
    try {
        await action();
    } finally {
        etat.arbitrage = false;
    }
}

/** Caisses dans une zone sans verdict depuis `VERDICT_ORPHELIN` ms (l'appareil qui a poussé est parti entre-temps). */
function verdictsOrphelins(p, t) {
    const cle = (a) => `${p.entrepot}:${a.element}:${a.x},${a.y}`;
    const attente = enAttenteDeVerdict(p);
    etat.attentes = new Map(attente.map(a => [cle(a), etat.attentes.get(cle(a)) ?? t]));
    return attente.filter(a => t - etat.attentes.get(cle(a)) >= VERDICT_ORPHELIN);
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
    // Seul avec le bot (#360) : on ne pousse jamais à deux, les caisses lourdes deviennent ordinaires
    const plans = tirerPlans(etat.bibliotheque, r.difficultes, r.tempsLimite, Math.random, { allege: joueurs().some(j => j.bot) });
    // Objets tirés par le serveur au démarrage (lots et bonnes zones mélangées) ; à l'entraînement, par le jeu
    const lots = etat.entrainement ? tirerLots(etat.objets, r.caisses) : lotsDuServeur(epreuve()?.lots, r.caisses);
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

/**
 * Écrit une action par `modifier()` ; rend son résultat, ou null si elle a été abandonnée (ce que le joueur a vu ne
 * tient plus) ou n'a pas pu être écrite (réseau : message).
 */
async function ecrire(action) {
    let resultat = null;
    try {
        await etat.equipe.modifier((lu) => {
            resultat = action(lu);
            return resultat.etat;
        });
        return resultat;
    } catch (e) {
        // Épreuve finie par le serveur : l'état partagé ne s'écrit plus, la fin se déduit (rendre)
        if (!(e instanceof Abandon) && !finiParLeServeur()) {
            console.warn('[rangement] état partagé non écrit', e);
            afficherMessage('Connexion difficile : votre action n\'a pas été enregistrée.');
            if (vue) majJeu();
        }
        return null;
    }
}

// --- Écrans de la partie -------------------------------------------------------------------------------------------
/** Écran selon l'état partagé et l'heure : préparation, annonce de l'entrepôt (et bilan du précédent), jeu, fin. */
function rendre() {
    if (!etat.equipe) return;
    const p = finiParLeServeur() && etat.partage
        ? finParLeServeur(etat.partage, ctx(), { trouves: trouvesParLeServeur(), fin: epreuve().fin })
        : etat.partage;
    if (!p) {
        if (etat.ecran !== 'preparation') {
            etat.ecran = 'preparation';
            vue?.commandes.debrancher();
            vue = null;
            afficher(el('p', { class: 'nv-doux', role: 'status' }, `Préparation de l'${textes().entrepot}…`));
        }
        return;
    }
    majScore(p.score);
    if (p.fin) {
        if (etat.ecran !== 'fin') ecranFin(p);
        majFiches();
        return;
    }
    if (maintenant() < p.debut) {
        // Plateau réglé (#360) gardé à l'écran avec le bilan ; sinon (premier entrepôt) l'annonce
        const regle = entrepotRegle(p, ctx());
        const cle = `${regle ? 'pause' : 'attente'}-${p.entrepot}`;
        if (etat.ecran !== cle) (regle ? ecranPause(p, regle) : ecranAttente(p));
        else majAttente(p);
        majFiches();
        // Ouverture à l'heure dite, sans attendre le battement suivant
        clearTimeout(etat.minuteurOuverture);
        etat.minuteurOuverture = setTimeout(rendre, Math.max(0, p.debut - maintenant()) + 20);
        return;
    }
    const cle = `jeu-${p.entrepot}-${noms().join(',')}`;
    if (etat.ecran !== cle) {
        etat.ecran = cle;
        construireJeu(p);
    }
    majJeu();
}

/**
 * Annonce du premier entrepôt jusqu'à son ouverture, commune à toute l'équipe ; « Commencer » l'ouvre tout de suite
 * (n'importe quel joueur). Aussi l'annonce d'un entrepôt suivant quand le plateau réglé ne peut pas être montré (état
 * d'avant #360, sans positions) : avec le bilan du précédent.
 */
function ecranAttente(p) {
    etat.ecran = `attente-${p.entrepot}`;
    vue?.commandes.debrancher();
    vue = null;
    const t = textes();
    const b = p.bilan;
    const compte = el('p', { class: 'en-compte', role: 'timer', 'aria-live': 'off' });
    // Le compte à rebours et le bouton d'abord : visibles sans défilement, même en paysage sous un long bilan
    afficher(el('section', { class: 'nv-panneau nv-pile en-intro' },
        compte,
        boutonSuivant(p, 'Commencer'),
        b ? el('div', { class: 'en-bilan' },
            el('h1', { tabindex: '-1' }, b.cause === 'range' ? t.range : t.tempsEcoule),
            el('p', {}, resumeBilan(b)),
            fiches(b.fixees),
            passees(b.passer)) : null,
        ...annonceEntrepot(p, b ? 'h2' : 'h1')));
    if (p.entrepot === 0) etat.plancherDit = null; // nouvelle partie : la règle du plancher sera redite
    app.querySelector('h1').focus();
    annoncer(b ? `${b.cause === 'range' ? t.range : t.tempsEcoule} ${resumeBilan(b)}` : `${majuscule(t.entrepot)} ${p.entrepot + 1}. ${t.ordre}`);
    majAttente(p);
}

/** Annonce d'un entrepôt : lieu, rang, difficulté, temps, consigne, et que l'ordre compte (#360). */
function annonceEntrepot(p, titre) {
    const t = textes();
    const ref = p.plans[p.entrepot];
    return [
        el(titre, { tabindex: '-1' }, t.lieux?.[ref.difficulte] || majuscule(t.entrepot)),
        el('p', { class: 'nv-doux' }, `${majuscule(t.entrepot)} ${p.entrepot + 1} sur ${p.plans.length} · ${ref.difficulte}${ref.limite ? ` · ${duree(ref.limite * 1000)}` : ''}`),
        el('p', {}, etat.config.consigne || t.consigne),
        el('p', { class: 'en-ordre' }, t.ordre),
    ];
}

/** « Entrepôt suivant » (ou « Commencer ») : n'importe quel joueur ouvre l'entrepôt annoncé tout de suite (#360). */
function boutonSuivant(p, texte) {
    return el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal en-suivant', onclick: () => ouvrirSuivant(p.entrepot) }, texte);
}

async function ouvrirSuivant(entrepot) {
    await ecrire((lu) => entrepotSuivant(lu, ctx(entrepot), { maintenant: maintenant() }));
    rendre();
}

/** Légende des zones : lettre, drapeau ou emblème du pays (#361, décoratif) et nom. */
function legendeDe(zones) {
    return el('ul', { class: 'en-legende', 'aria-label': 'Zones' },
        zones.map((z, i) => {
            const dessin = dessinZone(z.zone);
            return el('li', {}, el('b', {}, lettre(i)), dessin ? el('span', { class: 'en-legende__drapeau' }, svg(dessin)) : null, ' ', nomZone(z.zone));
        }));
}

/**
 * Pause après un entrepôt réglé (#360) : son plateau reste affiché (caisses où elles ont fini), avec le bilan, le score
 * et « Entrepôt suivant » ; sans clic, le suivant s'ouvre seul à la fin de la pause (`PAUSE`, 30 s).
 */
function ecranPause(p, regle) {
    etat.ecran = `pause-${p.entrepot}`;
    vue?.commandes.debrancher();
    vue = null;
    const t = textes();
    const b = p.bilan;
    const contexte = { ...ctx(b.entrepot), positions: etat.positionsRegle };
    const m = mondeAffiche(regle, contexte);
    const plateau = new Plateau({
        textes: t, nomZone, objet,
        dockers: joueurs().map(j => ({ nom: nomAffiche(j), initiale: (j.nom.trim()[0] || '?').toUpperCase(), bot: j.bot })),
        onCase: (x, y) => nommerCaisseEn(plateau, m, x, y),
    });
    plateau.creer(m);
    plateau.maj(m, { controle: noms().indexOf(moi()) });
    const legende = legendeDe(regle.zones);
    afficher(el('section', { class: 'en-jeu en-jeu--pause', 'aria-label': `${majuscule(t.entrepot)} ${b.entrepot + 1} : bilan` },
        el('header', { class: 'en-entete' },
            el('span', { class: 'en-entete__lieu' }, `${b.entrepot + 1}/${p.plans.length} · ${t.lieux?.[p.plans[b.entrepot].difficulte] || ''}`),
            el('span', { class: 'en-temps' }, `Score : ${p.score}`)),
        legende,
        el('div', { class: 'en-centre' }, plateau.racine),
        el('div', { class: 'en-pause' },
            el('h1', { tabindex: '-1' }, b.cause === 'range' ? t.range : t.tempsEcoule),
            el('p', {}, resumeBilan(b)),
            el('div', { class: 'en-pause__suite' }, boutonSuivant(p, `${majuscule(t.entrepot)} suivant`), el('p', { class: 'en-compte nv-doux', role: 'timer', 'aria-live': 'off' })),
            fiches(b.fixees),
            passees(b.passer),
            el('div', { class: 'en-pause__annonce' }, ...annonceEntrepot(p, 'h2')))));
    app.querySelector('h1').focus();
    annoncer(`${b.cause === 'range' ? t.range : t.tempsEcoule} ${resumeBilan(b)}. Score de l'équipe : ${p.score}.`);
    majAttente(p);
}

function majAttente(p) {
    const compte = app.querySelector('.en-compte');
    if (!compte) return;
    const s = Math.max(1, Math.ceil((p.debut - maintenant()) / 1000));
    compte.textContent = etat.ecran?.startsWith('pause-')
        ? `Sinon, il s'ouvre seul dans ${s} s.`
        : `${majuscule(textes().entrepot)} ${p.entrepot + 1} : ouverture dans ${s} s`;
}

function resumeBilan(b) {
    const t = textes();
    const n = b.fixees.length;
    return `${n} ${t.caisse}${n > 1 ? 's' : ''} rangée${n > 1 ? 's' : ''}${b.passer.length ? `, ${b.passer.length} passée${b.passer.length > 1 ? 's' : ''}` : ''}`
        + ` · ${b.erreurs} erreur${b.erreurs > 1 ? 's' : ''}`
        + (b.retours ? ` · ${b.retours} poussée${b.retours > 1 ? 's' : ''} défaite${b.retours > 1 ? 's' : ''} (−${b.retours * COUT_RETOUR})` : '')
        + ` · ${b.score} points`;
}

function nomAffiche(j) {
    if (j.nom === moi()) return 'vous';
    return j.bot ? `${j.nom} (bot)` : j.nom;
}

function construireJeu(p) {
    const t = textes();
    const ref = p.plans[p.entrepot];
    const plateau = new Plateau({
        textes: t, nomZone, objet,
        dockers: joueurs().map(j => ({ nom: nomAffiche(j), initiale: (j.nom.trim()[0] || '?').toUpperCase(), bot: j.bot })),
        onCase: (x, y) => { if (enJeu()) nommerCaisseEn(plateau, mondeAffiche(etat.partage, ctx()), x, y); },
    });
    plateau.creer(mondeAffiche(p, ctx()));
    const commandes = vue?.commandes || new Commandes({ onPas: bouger, onTouche: touche });
    const temps = el('span', { class: 'en-temps', role: 'timer', 'aria-label': 'Temps restant' });
    const annulations = el('span', { class: 'en-annulations' });
    const legende = legendeDe(p.zones);
    const message = el('p', { class: 'en-message', role: 'status' });
    const verdictBandeau = el('div', { class: 'en-verdict', role: 'status', hidden: true });
    const outils = el('div', { class: 'en-outils', role: 'group', 'aria-label': 'Outils' });
    const coequipier = el('p', { class: 'en-coequipier nv-doux' });
    // Blocage (#360) : deux boutons sous le message, construits une fois (le focus clavier reste dessus)
    const blocage = el('div', { class: 'en-blocage', role: 'group', 'aria-label': 'Blocage', hidden: true },
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: faireRevenir }, 'Revenir avant le blocage'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: demanderRecommencer }, 'Recommencer'));
    // Zone réservée sous le plateau (à côté en paysage), de hauteur fixe : message, blocage, équipe, et la fiche
    // par-dessus ; le plateau ne change jamais de taille et n'est jamais recouvert (#360)
    const infos = el('div', { class: 'en-infos' }, el('div', { class: 'en-infos__texte' }, message, coequipier), blocage, verdictBandeau);
    const carnet = el('dialog', { class: 'nv-panneau en-carnet', 'aria-labelledby': 'en-carnet-titre' });
    carnet.addEventListener('close', () => { etat.cleCarnet = ''; });
    vue = { plateau, commandes, temps, annulations, message, verdict: verdictBandeau, outils, coequipier, blocage, carnet };
    afficher(el('section', { class: 'en-jeu', 'aria-label': `${majuscule(t.entrepot)} ${p.entrepot + 1}` },
        el('header', { class: 'en-entete' },
            el('span', { class: 'en-entete__lieu' }, `${p.entrepot + 1}/${p.plans.length} · ${t.lieux?.[ref.difficulte] || ''}`),
            temps, annulations),
        el('p', { class: 'en-consigne' }, etat.config.consigne || t.consigne),
        legende,
        el('div', { class: 'en-centre' }, plateau.racine),
        infos, outils,
        el('div', { class: 'en-commandes' }, commandes.croix()),
        carnet));
    commandes.brancher();
    poserMesDockers();
    envoyerPositions(true);
}

function majJeu() {
    if (!vue || !enJeu()) return;
    const p = etat.partage;
    const m = mondeAffiche(p, ctx());
    calculerCoincees(m);
    vue.plateau.maj(m, { controle: noms().indexOf(moi()), coincees: etat.coincees });
    vue.annulations.textContent = `↶ ${p.annulations}`;
    vue.annulations.setAttribute('aria-label', `${p.annulations} annulation${p.annulations > 1 ? 's' : ''}`);
    majTemps();
    // Une caisse posée dans une zone attend son verdict (serveur) : ce n'est pas un blocage, même un instant
    const bloque = etat.coincees.length > 0 && !voteOuvert(p) && !etat.confirmer && enAttenteDeVerdict(p).length === 0;
    const message = etat.message || (bloque ? texteBlocage() : '');
    vue.message.textContent = message;
    vue.message.className = `en-message${message ? ' nv-alerte nv-alerte--info' : ''}`;
    vue.blocage.hidden = !bloque;
    vue.coequipier.hidden = bloque;
    vue.coequipier.textContent = texteEquipe();
    // Les outils sont redessinés : le bouton qui avait le focus (clavier) le garde
    const focus = [...vue.outils.children].indexOf(document.activeElement);
    const vote = voteOuvert(p);
    vue.outils.replaceChildren(...(vote ? outilsVote(vote) : etat.confirmer ? outilsConfirmer() : outilsJeu(p)));
    if (focus >= 0) {
        const cible = vue.outils.children[focus];
        (cible && !cible.disabled ? cible : vue.outils.querySelector('button:not(:disabled)'))?.focus();
    }
    if (vue.carnet.open) rendreCarnet();
}

function texteEquipe() {
    const bot = (etat.equipe.bots() || [])[0];
    if (!bot) {
        const presents = presentsDe(joueurs(), etat.equipe.presents(), moi());
        const autres = joueurs().filter(j => j.nom !== moi()).map(j => j.nom + (j.bot || presents.includes(j.nom) ? '' : ' (absent)'));
        return `Avec ${autres.join(', ')}. Une ${textes().caisseLourde} se pousse à deux, dans le même sens.`;
    }
    // Plan allégé (seul avec le bot, #360) : pas de caisse lourde, donc rien à dire sur elles
    const allege = Boolean(etat.partage?.plans[etat.partage.entrepot]?.allege);
    const aide = allege ? `${bot.nom} (bot) vous suit.` : `${bot.nom} (bot) vous suit. Poussez une ${textes().caisseLourde} : le bot vient la pousser avec vous.`;
    if (bot.niveau === 'difficile') {
        const element = conseilDuBot();
        if (element !== null) return `${bot.nom} (bot) : « On fait tomber ${objet(element).nom} d'abord ? » ${aide}`;
    }
    return bot.niveau === 'facile' ? aide : `${aide} Le bot rapproche aussi des caisses, sans jamais les ranger.`;
}

/** Conseil du bot difficile (ordre des chutes), recalculé quand les caisses ou ma case changent, borné à 150 ms. */
function conseilDuBot() {
    const p = etat.partage;
    const ici = etat.positions[moi()];
    const cle = `${p.entrepot}|${p.caisses.map(c => `${c.x},${c.y}${c.fixee ? 'f' : ''}`).join(';')}|${ici ? `${ici.x},${ici.y}` : ''}`;
    if (etat.conseil.cle !== cle) {
        const horloge = () => performance.now();
        etat.conseil = { cle, element: conseil(p, ctx(), { joueur: moi(), echeance: horloge() + 150, horloge }) };
    }
    return etat.conseil.element;
}

function outilsJeu(p) {
    return [
        // Pendant un blocage, « Recommencer » est sous son message (et « Annuler » cède la place en petit paysage)
        el('button', { type: 'button', class: 'nv-bouton en-outil--annuler', disabled: p.annulations <= 0 || p.historique.length === 0, onclick: faireAnnuler, 'aria-keyshortcuts': 'U' }, `Annuler (${p.annulations})`),
        el('button', { type: 'button', class: 'nv-bouton en-outil--recommencer', onclick: demanderRecommencer }, 'Recommencer'),
        // Carnet : pages réparties et indices (objets du musée seulement ; rien à l'entraînement)
        etat.entrainement ? null : el('button', { type: 'button', class: 'nv-bouton', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'C', onclick: ouvrirCarnet }, `Carnet (${contenuDuCarnet().nombre})`),
    ].filter(Boolean);
}

// --- Carnet : pages réparties, partage, indices du bot (#348) ------------------------------------------------------
const seulAvecLeBot = () => !joueurs().some(j => !j.bot && j.nom !== moi());

/** Ce que montre le carnet : mes pages, celles de l'équipe, et (seul avec le bot) les indices déjà révélés. */
function contenuDuCarnet() {
    const p = etat.partage;
    const { miennes, equipe } = pagesDuCarnet(etat.part, etat.partie?.etat().partages, moi());
    const bot = (etat.equipe?.bots() || [])[0] ?? null;
    const indices = bot && p ? indicesRevele(epreuve()?.indices, p.caisses.map(c => c.element)) : [];
    return { miennes, equipe, bot, indices, nombre: miennes.length + equipe.length + indices.length };
}

function ouvrirCarnet() {
    if (!vue || vue.carnet.open) return;
    rendreCarnet();
    vue.carnet.showModal();
    vue.carnet.querySelector('button')?.focus();
}

/** Redessine le carnet ouvert quand son contenu change (le bouton qui a le focus le garde : `data-cle`). */
function rendreCarnet() {
    const c = contenuDuCarnet();
    const p = etat.partage;
    const aDemander = c.bot && p ? p.caisses.filter(k => !k.fixee).map(k => k.element) : [];
    const cle = JSON.stringify([c.miennes, c.equipe, c.indices, aDemander, [...etat.indicesEpuises], etat.indiceEnVol]);
    if (cle === etat.cleCarnet) return;
    etat.cleCarnet = cle;
    const seul = seulAvecLeBot();
    const page = (texte, ...suite) => el('li', {}, el('p', {}, texte), ...suite);
    remplacer(vue.carnet,
        el('h2', { id: 'en-carnet-titre' }, 'Carnet'),
        c.bot ? el('section', { class: 'en-carnet__bot' },
            el('h3', {}, `Carnet de ${c.bot.nom} (bot)`),
            c.indices.length
                ? el('ul', { class: 'en-carnet__pages' }, c.indices.map(i => page(`${objet(i.element).nom} : ${i.textes.join(' ')}`)))
                : el('p', { class: 'nv-doux' }, `${c.bot.nom} peut vous donner un indice sur une marchandise de cet ${textes().entrepot}.`),
            el('div', { class: 'en-carnet__demandes' }, aDemander.map(element => el('button', {
                type: 'button', class: 'nv-bouton', 'data-cle': `indice-${element}`,
                disabled: etat.indiceEnVol || etat.indicesEpuises.has(element), onclick: () => demanderIndice(element),
            }, etat.indicesEpuises.has(element) ? `${objet(element).nom} : plus d'indice` : `Demander à ${c.bot.nom} : ${objet(element).nom}`)))) : null,
        el('h3', {}, 'Vos pages'),
        c.miennes.length
            ? el('ul', { class: 'en-carnet__pages' }, c.miennes.map(m => page(m.texte, seul ? null : m.partagee
                ? el('span', { class: 'nv-doux' }, 'Partagée avec l\'équipe')
                : el('button', { type: 'button', class: 'nv-bouton', 'data-cle': `partager-${m.element}`, onclick: () => partagerPage(m.element) }, 'Partager'))))
            : el('p', { class: 'nv-doux' }, 'Aucune page pour vous dans ce carnet.'),
        seul ? null : el('h3', {}, 'Pages de l\'équipe'),
        seul ? null : (c.equipe.length
            ? el('ul', { class: 'en-carnet__pages' }, c.equipe.map(e => page(e.texte, el('span', { class: 'nv-doux' }, `Partagée par ${e.joueur}`))))
            : el('p', { class: 'nv-doux' }, 'Aucune page partagée pour l\'instant.')),
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal', 'data-cle': 'fermer-carnet' }, 'Fermer')));
}

/** « Demander à <bot> » : indice suivant de la marchandise, compté par le serveur et révélé à toute l'équipe. */
async function demanderIndice(element) {
    if (etat.indiceEnVol || finiParLeServeur()) return;
    etat.indiceEnVol = true;
    if (vue?.carnet.open) rendreCarnet();
    try {
        const r = await etat.partie.indice(element);
        if (r?.reste === 0) etat.indicesEpuises.add(element);
        annoncer(`${objet(element).nom} : ${r?.texte ?? ''}`);
    } catch (e) {
        // Plus d'indice (ou marchandise déjà réglée) : le bouton s'éteint
        if (e?.code === 'CONFLIT') etat.indicesEpuises.add(element);
        else console.warn('[rangement] indice non obtenu', e);
    } finally {
        etat.indiceEnVol = false;
        if (vue?.carnet.open) rendreCarnet();
        if (vue) majJeu();
    }
}

/** « Partager » une page de mon carnet : toute l'équipe la voit (`etat.partages`). */
async function partagerPage(element) {
    try {
        await etat.partie.partager(element);
    } catch (e) {
        annoncerErreur(e);
    }
    if (vue) majJeu();
}

/** Ma part du carnet a changé (démarrage de la partie, redistribution après un départ). */
function surPart(part) {
    etat.part = Array.isArray(part) ? part : [];
    if (vue) majJeu();
}

function outilsConfirmer() {
    const seul = !joueurs().some(j => !j.bot && j.nom !== moi());
    return [
        el('span', { class: 'en-outils__question' }, seul ? `Recommencer l'${textes().entrepot} ?` : 'Proposer de recommencer ?'),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: proposerRecommencer }, 'Oui'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => { etat.confirmer = false; majJeu(); } }, 'Non'),
    ];
}

function outilsVote(vote) {
    const { presents, bots } = presentsDuVote();
    const attendus = presents.length - bots.length;
    if (vote.oui.includes(moi())) {
        return [el('span', { class: 'en-outils__question' }, `Recommencer : ${vote.oui.length} oui sur ${attendus}…`)];
    }
    return [
        el('span', { class: 'en-outils__question' }, `${vote.par} veut recommencer : d'accord ?`),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => voterRecommencer(vote, true) }, 'Oui'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => voterRecommencer(vote, false) }, 'Non'),
    ];
}

function majTemps() {
    const p = etat.partage;
    const limite = p.plans[p.entrepot].limite;
    if (!limite) {
        vue.temps.textContent = '';
        return;
    }
    const reste = Math.max(0, p.debut + limite * 1000 - maintenant());
    const enAlerte = reste > 0 && reste <= 30000;
    vue.temps.textContent = enAlerte ? `Plus que ${duree(reste)}` : duree(reste);
    vue.temps.classList.toggle('en-temps--alerte', enAlerte);
}

function tic() {
    if (!etat.equipe) return;
    const p = etat.partage;
    if (p && !p.fin) {
        if (maintenant() >= p.debut && !etat.ecran?.startsWith('jeu-')) rendre();
        else if (vue) majTemps();
        else if (maintenant() < p.debut) majAttente(p);
    }
    envoyerPositions();
    arbitrer();
    animerBots();
}

// --- Actions du joueur ---------------------------------------------------------------------------------------------
function bouger(sens) {
    if (!vue || !enJeu() || etat.enVol) return;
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
        if (r.evenement === 'tentative') afficherMessage(bot ? `${bot.nom} (bot) arrive : poussez encore quand vous êtes sur la même case.` : textes().lourde);
        else etat.message = null;
        majJeu();
        nommerCaisseTouchee(sens, caisse.element);
        await jugerCaisses(r.aJuger, entrepot);
    } finally {
        etat.enVol = false;
    }
}

/** Verdict de chaque caisse immobilisée dans une zone, écrit par cet appareil (et des caisses qui tombent ensuite). */
async function jugerCaisses(aJuger, entrepot) {
    const file = [...aJuger];
    while (file.length) {
        const a = file.shift();
        const juste = await verdict(a.element, a.etiquette);
        // Pas de réponse, ou dernier verdict qui termine l'épreuve : l'état partagé ne s'écrit plus (fin déduite)
        if (juste === null || finiParLeServeur()) continue;
        const r = await ecrire((lu) => juger(lu, ctx(entrepot), { ...a, juste }));
        if (r) file.push(...r.aJuger);
    }
}

function touche(cle) {
    if (!vue || !enJeu()) return false;
    if (cle === 'u') { faireAnnuler(); return true; }
    if (cle === 'c' && !etat.entrainement) { ouvrirCarnet(); return true; }
    return false;
}

// --- Bots animés par cette page (#347) -----------------------------------------------------------------------------
/**
 * Une décision par bot et par battement (`decider()` de `logique/bot.js`) : un pas (signalé comme celui d'un joueur),
 * une poussée écrite par `modifier()` au nom du bot et refusée si une caisse finissait dans une zone, ou rien. Le bot
 * attend pendant un vote et pendant une poussée du joueur.
 */
async function animerBots() {
    if (!vue || !enJeu() || etat.botEnVol || etat.enVol || voteOuvert(etat.partage)) return;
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

async function faireAnnuler() {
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

function demanderRecommencer() {
    etat.confirmer = true;
    majJeu();
    vue.outils.querySelector('button')?.focus();
}

/**
 * Message du blocage (caisses coincées), annoncé une fois par blocage ; au premier de la partie, avec la règle du
 * plancher (#360).
 */
function texteBlocage() {
    const t = textes();
    if (etat.plancherDit === null) etat.plancherDit = etat.cleCoincees;
    const texte = etat.plancherDit === etat.cleCoincees ? `${t.coincee} ${t.plancher}` : t.coincee;
    if (etat.blocageAnnonce !== etat.cleCoincees) {
        etat.blocageAnnonce = etat.cleCoincees;
        annoncer(texte);
    }
    return texte;
}

/**
 * « Revenir avant le blocage » (#360) : poussées défaites jusqu'à une position soluble (solveur borné à
 * `DUREE_RETOUR`), par l'état partagé ; sans annulation, `COUT_RETOUR` points par poussée défaite.
 */
async function faireRevenir() {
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
            + (r.trouve ? '' : ' Toujours bloqué ? Revenez encore, ou recommencez.'));
        majJeu();
        vue?.outils.querySelector('button:not(:disabled)')?.focus();
        await jugerCaisses(r.aJuger, entrepot);
    } finally {
        etat.enVol = false;
    }
}

/** Nom de la marchandise de la caisse en (x, y), s'il y en a une : près d'elle et annoncé (#360). */
function nommerCaisseEn(plateau, m, x, y) {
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
    if (!vue || !enJeu()) return;
    const m = mondeAffiche(etat.partage, ctx());
    const d = m.monde.dockers[noms().indexOf(moi())];
    if (!d) return;
    const cotes = sens === 'gauche' ? [-1, 1] : [1, -1];
    const caisse = (poussee !== null ? m.monde.caisses.find(c => c.element === poussee) : null)
        ?? cotes.map(dx => m.monde.caisses.find(c => c.y === d.y && c.x === d.x + dx)).find(Boolean);
    const cle = caisse ? `${etat.partage.entrepot}|${caisse.id}|${caisse.x},${caisse.y}|${d.x},${d.y}` : '';
    if (cle === etat.nomTouche) return;
    etat.nomTouche = cle;
    if (caisse) nommerCaisseEn(vue.plateau, m, caisse.x, caisse.y);
}

async function proposerRecommencer() {
    etat.confirmer = false;
    const entrepot = etat.partage.entrepot;
    await ecrire((lu) => proposer(lu, ctx(entrepot), { joueur: moi(), maintenant: maintenant() }));
    majJeu();
    arbitrer();
}

async function voterRecommencer(vote, oui) {
    const entrepot = etat.partage.entrepot;
    await ecrire((lu) => voter(lu, ctx(entrepot), { joueur: moi(), oui, a: vote.a, maintenant: maintenant() }));
    majJeu();
}

/** Titre d'une fiche : le dessin de la marchandise (#361, décoratif) à la place de son emoji quand il existe. */
function titreIllustre(element) {
    const o = objet(element);
    const dessin = o.image ? null : dessinMarchandise(o.icone);
    if (!dessin) return [titreRange(element)];
    const zone = zoneDe(element);
    return [el('span', { class: 'en-vignette' }, svg(dessin)), `${o.nom}${zone ? ` · ${nomZone(zone)}` : ''}`];
}
/** Titre d'un objet rangé : icône, nom et zone (révélée par le serveur). */
function titreRange(element) {
    const o = objet(element);
    const zone = zoneDe(element);
    return `${o.icone || ''} ${o.nom}${zone ? ` · ${nomZone(zone)}` : ''}`.trim();
}

function montrerVerdict(juste, element) {
    if (!vue) return;
    const o = objet(element);
    const t = textes();
    clearTimeout(etat.verdictMinuteur);
    const fermer = () => {
        etat.verdictOuvert = null;
        if (vue) vue.verdict.hidden = true;
    };
    etat.verdictOuvert = juste ? element : null;
    vue.verdict.className = `en-verdict${juste ? '' : ' en-verdict--fausse'}`;
    vue.verdict.replaceChildren(...(juste
        ? [el('p', { class: 'en-verdict__titre' }, '🔒 ', ...titreIllustre(element)), el('p', { class: 'en-verdict__fiche' }, ficheDe(element))]
        : [el('p', { class: 'en-verdict__titre' }, t.fausse), el('p', { class: 'en-verdict__fiche' }, `${o.nom} retourne à sa place de départ.`)]),
    el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret en-verdict__fermer', 'aria-label': 'Fermer', onclick: fermer }, '×'));
    vue.verdict.hidden = false;
    if (juste) annoncer(`${titreRange(element)} : bonne zone. ${ficheDe(element)}`);
    else annoncer(`${o.nom} : ${t.fausse}`);
    etat.verdictMinuteur = setTimeout(fermer, juste ? 9000 : 4000);
}

/**
 * La fiche arrive avec l'état de la partie (serveur), parfois après l'état partagé qui a fixé la caisse : le bandeau
 * ouvert est complété à son arrivée.
 */
function majVerdictOuvert() {
    const element = etat.verdictOuvert;
    if (!vue || element === null || vue.verdict.hidden) return;
    const [titre, fiche] = vue.verdict.querySelectorAll('p');
    if (!titre || !fiche || fiche.textContent) return;
    titre.textContent = `🔒 ${titreRange(element)}`;
    fiche.textContent = ficheDe(element);
}

/** Caisses coincées : recalculées quand les caisses bougent, calcul borné à 150 ms (au-delà, rien n'est signalé). */
function calculerCoincees(m) {
    const cle = `${etat.partage.entrepot}|${etat.partage.caisses.map(c => `${c.x},${c.y}${c.fixee ? 'f' : ''}`).join(';')}`;
    if (cle === etat.cleCoincees) return;
    etat.cleCoincees = cle;
    const horloge = () => performance.now();
    etat.coincees = coincees(m, { echeance: horloge() + 150, horloge });
}

// --- Fin de partie -------------------------------------------------------------------------------------------------
/**
 * Fiches relisibles des objets rangés ou passés (révélées par le serveur ; à l'entraînement, le nom et la zone
 * seulement). Les fiches des objets passés arrivent un peu après le bilan (l'arbitre les passe au serveur) : la liste
 * est complétée à leur arrivée (`majFiches()`).
 */
function fiches(elements) {
    if (!elements.length) return null;
    const liste = el('ul', { class: 'en-fiches' });
    liste.dataset.elements = elements.join(',');
    remplirFiches(liste);
    return liste;
}

function remplirFiches(liste) {
    const elements = liste.dataset.elements.split(',').map(Number);
    liste.dataset.signature = elements.map(e => (ficheDe(e) ? 1 : 0) + (zoneDe(e) ? 2 : 0)).join('');
    liste.replaceChildren(...elements.map((element) => {
        const fiche = ficheDe(element);
        const titre = titreIllustre(element);
        return el('li', {}, fiche
            ? el('details', {}, el('summary', {}, ...titre), el('p', {}, fiche))
            : el('span', { class: 'en-fiches__titre' }, ...titre));
    }));
}

/** Listes de fiches de l'écran : redessinées quand une fiche ou une zone est arrivée du serveur. */
function majFiches() {
    for (const liste of app.querySelectorAll('.en-fiches[data-elements]')) {
        const signature = liste.dataset.elements.split(',').map(Number).map(e => (ficheDe(e) ? 1 : 0) + (zoneDe(e) ? 2 : 0)).join('');
        if (signature !== liste.dataset.signature) remplirFiches(liste);
    }
}

/** Caisses passées (temps écoulé) : à part des caisses rangées, avec leur zone et leur fiche, pour apprendre d'où elles venaient. */
function passees(elements, titre = 'h2') {
    if (!elements?.length) return null;
    return el('div', { class: 'en-passees' }, el(titre, {}, `Passées (${elements.length})`), fiches(elements));
}

/**
 * Une ligne par joueur pour l'écran de fin : caisses rangées et erreurs tenues par le serveur (`score` : objets trouvés
 * par le joueur). Le bot reste sans résultat (il n'est jamais crédité). À l'entraînement, seul sur l'appareil : les
 * totaux de l'équipe ; à plusieurs, les noms seulement (aucune valeur par joueur).
 */
function lignesJoueurs(p) {
    const t = textes();
    const caisses = (n) => `${n} ${t.caisse}${n > 1 ? 's' : ''} rangée${n > 1 ? 's' : ''}`;
    const fautes = (n) => `${n} erreur${n > 1 ? 's' : ''}`;
    const serveur = etat.entrainement ? [] : etat.partie?.etat().joueurs ?? [];
    const humains = joueurs().filter(j => !j.bot);
    return joueurs().map((j) => {
        const nom = majuscule(nomAffiche(j));
        if (j.bot) return nom; // jamais crédité : pas de résultat
        const s = serveur.find(k => k.nom === j.nom);
        if (s) return `${nom} : ${caisses(s.score || 0)}, ${fautes(s.erreurs || 0)}`;
        if (etat.entrainement && humains.length === 1) {
            return `${nom} : ${caisses(p.inventaire.length)}, ${fautes(Object.values(p.erreurs).reduce((a, b) => a + b, 0))}`;
        }
        return nom;
    });
}

function ecranFin(p) {
    etat.ecran = 'fin';
    vue?.commandes.debrancher();
    vue = null;
    const t = textes();
    const erreursTotal = Object.values(p.erreurs).reduce((a, b) => a + b, 0);
    const b = p.bilan;
    afficher(el('section', { class: 'nv-panneau nv-pile en-fin' },
        b ? el('p', { class: 'nv-doux' }, `${b.cause === 'range' ? t.range : t.tempsEcoule} ${resumeBilan(b)}`) : null,
        el('h1', { tabindex: '-1' }, `Score de l'équipe : ${p.score}`),
        el('p', {}, `${p.inventaire.length} ${t.caisse}${p.inventaire.length > 1 ? 's' : ''} rangée${p.inventaire.length > 1 ? 's' : ''}, ${erreursTotal} erreur${erreursTotal > 1 ? 's' : ''}`),
        el('ul', { class: 'en-joueurs', 'aria-label': 'Équipe' }, lignesJoueurs(p).map(ligne => el('li', {}, ligne))),
        el('h2', {}, 'Inventaire'),
        fiches(p.inventaire) || el('p', { class: 'nv-doux' }, 'Aucune marchandise rangée.'),
        passees(p.lots.flatMap(l => l.elements).filter(e => !p.inventaire.includes(e)), 'h3'),
        etat.entrainement ? el('p', { class: 'nv-doux' }, t.entrainement) : el('div', { class: 'en-inventaire', 'aria-live': 'polite' }),
        el('div', { class: 'en-fin__boutons' },
            etat.equipe.enLigne
                ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => etat.partie.quitter() }, 'Quitter l\'équipe')
                : el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: partirHorsLigne }, `Un nouvel ${t.entrepot}`),
            el('button', { type: 'button', class: 'nv-bouton', onclick: () => api.bandeau.retourPortail?.() }, 'Retour au parcours'))));
    app.querySelector('h1').focus();
    annoncer(`Score de l'équipe : ${p.score}`);
    if (!etat.entrainement) terminerPourLeServeur(p);
}

/**
 * Fin de partie, une fois par partie et par appareil : événement `rangement.termine` (le serveur reprend le résultat
 * de la partie, `scoreSession` : XP et médailles ne dépendent d'aucune valeur du navigateur) et inventaire du joueur
 * gardé dans `api.memoire` (noms des marchandises rangées ; jamais leur zone ni leur fiche).
 */
async function terminerPourLeServeur(p) {
    const groupe = etat.partie?.etat().groupe;
    if (!groupe || etat.finEnvoyee === groupe) return;
    etat.finEnvoyee = groupe;
    api.gamification.evenement('rangement.termine', { groupe, joueur: moi() }).catch(() => null);
    const ranges = p.inventaire.map(e => objet(e).nom);
    let inventaire = ranges;
    try {
        const memoire = await api.memoire.lire();
        const nouvelle = fusionnerInventaire(memoire, ranges);
        inventaire = inventaireDe(nouvelle);
        if (JSON.stringify(inventaire) !== JSON.stringify(inventaireDe(memoire))) await api.memoire.ecrire(nouvelle);
    } catch (e) {
        console.warn('[rangement] inventaire non gardé', e);
    }
    afficherInventaire(inventaire);
}

/** Inventaire du joueur (toutes ses parties) : les marchandises de cette configuration déjà rangées au moins une fois. */
function afficherInventaire(noms) {
    const zone = app.querySelector('.en-inventaire');
    if (!zone) return;
    const deCetteListe = etat.objets.map(o => o.nom).filter(n => noms.includes(n));
    const total = etat.objets.length;
    zone.replaceChildren(
        el('h3', {}, 'Votre inventaire'),
        el('p', {}, deCetteListe.length >= total
            ? `Inventaire complet : les ${total} marchandises rangées au moins une fois !`
            : `${deCetteListe.length} marchandise${deCetteListe.length > 1 ? 's' : ''} sur ${total} rangée${deCetteListe.length > 1 ? 's' : ''} au moins une fois, toutes parties confondues.`),
        deCetteListe.length ? el('p', { class: 'nv-doux' }, deCetteListe.join(' · ')) : null,
        deCetteListe.length < total ? el('p', { class: 'nv-doux' }, 'Rejouez pour découvrir les autres marchandises.') : null);
}

function majScore(score) {
    if (api.bandeau.actif?.()) api.bandeau.score?.(score);
}

// --- Outils ---------------------------------------------------------------------------------------------------------
function duree(ms) {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function majuscule(texte) {
    return texte ? texte[0].toUpperCase() + texte.slice(1) : '';
}

/**
 * Entrepôts de la configuration, avec les valeurs du jeu pour ce qui manque (pour les contrôler). Les plans du musée
 * sont contrôlés un à un par `validerPlansDuMusee()` : un plan invalide n'écarte que lui-même.
 */
function reglagesBruts(config) {
    const defaut = reglages({});
    return {
        difficultes: config.difficultes ?? defaut.difficultes,
        caissesParEntrepot: config.caissesParEntrepot ?? defaut.caisses,
        plans: [],
    };
}

// --- Démarrage ------------------------------------------------------------------------------------------------------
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
        try { api.bandeau.afficher(); } catch { /* jamais bloquant */ }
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
        return ecranAccueil();
    } catch (e) {
        return afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message));
    }
}

demarrer();
