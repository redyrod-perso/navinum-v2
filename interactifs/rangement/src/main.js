/*
 * « La malle à ranger » : écrans et commandes de la partie seule, hors ligne (#346). Les règles sont dans src/logique/
 * (fonctions pures, testées) ; l'affichage dans src/affichage/ ; les textes et objets du thème dans src/themes/<thème>/.
 *
 * Hors ligne, le jeu simule ce que fera le serveur (#345, #348) : tirage des objets de chaque entrepôt et verdict d'une
 * caisse par une table locale (`verdictLocal`). Le second docker est le coéquipier (le bot arrive avec #347) : immobile,
 * le joueur peut le prendre en main (« Changer de docker ») ; sur la même case que le joueur, il pousse avec lui, ce qui
 * suffit pour les caisses lourdes.
 *
 * Seul accès à Navinum : la librairie @navinum/api (configuration, bandeau, heure du serveur).
 */
import './styles.css';
import { annoncer, el, remplacer } from './affichage/dom.js';
import { Commandes } from './affichage/commandes.js';
import { lettre, Plateau } from './affichage/plateau.js';
import { erreursDeConfiguration, validerPlansDuMusee } from './logique/configuration.js';
import {
    alerte, annuler, coincees, creerEntrepot, creerPartie, finDEntrepot, issueDuVote, juger, proposer,
    recommencer, restant, tirerPlan, verdictLocal,
} from './logique/entrepot.js';
import { jouerAvecCoequipier, reglages, scoreEntrepot, tableDesZones, tirerLots } from './logique/jeu.js';
import { PLANS } from './logique/plans.js';
import textesVoyage from './themes/voyage/textes.json';
import objetsVoyage from './themes/voyage/objets.json';

/** Packs de thème embarqués : un autre thème = un autre pack (textes, zones, objets) et une autre configuration. */
const PACKS = { voyage: { textes: textesVoyage, ...objetsVoyage } };
const MOI = 'moi';

const { NavinumAPI } = window;
const api = new NavinumAPI({ debug: /[?&]debug\b/.test(window.location.search) });
const app = document.getElementById('app');

const etat = {
    config: {}, pack: PACKS.voyage, reglages: reglages({}), bibliotheque: PLANS, plansPrets: Promise.resolve(),
    partie: null, lots: [], entrepot: null, controle: 0, coincees: [], erreurs: {}, inventaire: [],
    score: 0, message: null, vote: false, bilan: null, minuteur: null, verdictMinuteur: null,
};
let vue = null;

api.onError((info) => console.warn(`[rangement] ${info.code} :`, info.message));

const textes = () => etat.pack.textes;
const objet = (element) => etat.pack.objets[element] || { nom: String(element) };
const nomZone = (id) => etat.pack.zones.find(z => z.id === id)?.nom ?? id ?? '';
const nomBot = () => textes().bots?.[0] || 'Bot';
const maintenant = () => api.horloge.maintenant();

function afficher(...contenu) {
    remplacer(app, ...contenu);
}

// --- Écran 1 (minimal) : accueil -----------------------------------------------------------------------------------
function ecranAccueil() {
    const t = textes();
    afficher(el('section', { class: 'nv-panneau nv-pile en-accueil' },
        el('h1', {}, etat.config.titre || t.titre),
        el('p', {}, etat.config.consigne || t.consigne),
        el('p', { class: 'nv-doux' }, t.accueil),
        el('p', { class: 'nv-doux' }, `${nomBot()} (bot) joue avec vous.`),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: partir }, 'Partir')));
}

async function partir() {
    await etat.plansPrets;
    const r = etat.reglages;
    etat.lots = tirerLots(etat.pack.objets, r.caisses) || [];
    if (etat.lots.length !== r.caisses.length) {
        afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, 'Pas assez d\'objets dans le thème pour cette partie.'));
        return;
    }
    etat.partie = creerPartie(r.difficultes);
    Object.assign(etat, { erreurs: {}, inventaire: [], score: 0 });
    majScore();
    introEntrepot();
}

// --- Intro d'un entrepôt ------------------------------------------------------------------------------------------
function introEntrepot() {
    const t = textes();
    const n = etat.partie.entrepot;
    const difficulte = etat.partie.difficultes[n];
    afficher(el('section', { class: 'nv-panneau nv-pile en-intro' },
        el('p', { class: 'nv-doux' }, `${majuscule(t.entrepot)} ${n + 1} sur ${etat.partie.difficultes.length} · ${difficulte}`),
        el('h1', {}, t.lieux?.[difficulte] || majuscule(t.entrepot)),
        el('p', {}, etat.config.consigne || t.consigne),
        tempsAnnonce(difficulte),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: commencerEntrepot, autofocus: true }, 'Entrer')));
    app.querySelector('button').focus();
}

function tempsAnnonce(difficulte) {
    const limite = etat.reglages.tempsLimite[difficulte];
    return limite ? el('p', { class: 'nv-doux' }, `Temps : ${duree(limite * 1000)}`) : null;
}

function commencerEntrepot() {
    const n = etat.partie.entrepot;
    const difficulte = etat.partie.difficultes[n];
    const tire = tirerPlan(etat.bibliotheque, difficulte);
    etat.entrepot = creerEntrepot({
        plan: tire.plan, nbDockers: 2, elements: etat.lots[n].elements, etiquettes: etat.lots[n].etiquettes,
        annulations: etat.reglages.annulations, debut: maintenant(), limite: etat.reglages.tempsLimite[difficulte],
    });
    Object.assign(etat, { controle: 0, message: null, vote: false, coincees: [] });
    construireJeu();
    calculerCoincees();
    majJeu();
    clearInterval(etat.minuteur);
    etat.minuteur = setInterval(tic, 250);
}

// --- Écran 2 (et 7 en paysage) : le jeu ----------------------------------------------------------------------------
function construireJeu() {
    const t = textes();
    const n = etat.partie.entrepot;
    const difficulte = etat.partie.difficultes[n];
    const plateau = new Plateau({
        textes: t, nomZone, objet,
        dockers: [{ nom: 'vous', initiale: 'V' }, { nom: `${nomBot()} (bot)`, initiale: nomBot().slice(0, 1), bot: true }],
    });
    plateau.creer(etat.entrepot);
    const commandes = vue?.commandes || new Commandes({ onPas: bouger, onTouche: touche });
    const temps = el('span', { class: 'en-temps', role: 'timer', 'aria-label': 'Temps restant' });
    const annulations = el('span', { class: 'en-annulations' });
    const legende = el('ul', { class: 'en-legende', 'aria-label': 'Zones' },
        etat.entrepot.zones.map((z, i) => el('li', {}, el('b', {}, lettre(i)), ' ', nomZone(z.etiquette))));
    const message = el('p', { class: 'en-message', role: 'status' });
    const verdict = el('div', { class: 'en-verdict', role: 'status', hidden: true });
    const outils = el('div', { class: 'en-outils', role: 'group', 'aria-label': 'Outils' });
    const coequipier = el('p', { class: 'en-coequipier nv-doux' });
    vue = { plateau, commandes, temps, annulations, message, verdict, outils, coequipier };
    afficher(el('section', { class: 'en-jeu', 'aria-label': `${majuscule(t.entrepot)} ${n + 1}` },
        el('header', { class: 'en-entete' },
            el('span', { class: 'en-entete__lieu' }, `${n + 1}/${etat.partie.difficultes.length} · ${t.lieux?.[difficulte] || ''}`),
            temps, annulations),
        el('p', { class: 'en-consigne' }, etat.config.consigne || t.consigne),
        legende,
        el('div', { class: 'en-centre' }, plateau.racine, verdict),
        message, coequipier, outils,
        el('div', { class: 'en-commandes' }, commandes.croix())));
    commandes.brancher();
}

function majJeu() {
    if (!vue || !etat.entrepot) return;
    const e = etat.entrepot;
    vue.plateau.maj(e, { controle: etat.controle, coincees: etat.coincees });
    vue.annulations.textContent = `↶ ${e.annulations}`;
    vue.annulations.setAttribute('aria-label', `${e.annulations} annulation${e.annulations > 1 ? 's' : ''}`);
    majTemps();
    const t = textes();
    const message = etat.message || (etat.coincees.length ? t.coincee : '');
    vue.message.textContent = message;
    vue.message.className = `en-message${message ? ' nv-alerte nv-alerte--info' : ''}`;
    vue.coequipier.textContent = etat.controle === 0
        ? `${nomBot()} (bot) attend. Sur votre case, il pousse avec vous les caisses lourdes (×2).`
        : `Vous déplacez ${nomBot()} (bot). Revenez à votre docker avec « Changer de docker ».`;
    // Les outils sont redessinés : le bouton qui avait le focus (clavier) le garde
    const focus = [...vue.outils.children].indexOf(document.activeElement);
    vue.outils.replaceChildren(...(etat.vote ? outilsVote() : outilsJeu(e)));
    if (focus >= 0) {
        const cible = vue.outils.children[focus];
        (cible && !cible.disabled ? cible : vue.outils.querySelector('button:not(:disabled)'))?.focus();
    }
}

function outilsJeu(e) {
    return [
        el('button', { type: 'button', class: 'nv-bouton', disabled: e.annulations <= 0 || e.historique.length === 0, onclick: faireAnnuler, 'aria-keyshortcuts': 'U' }, `Annuler (${e.annulations})`),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => { etat.vote = true; majJeu(); vue.outils.querySelector('button')?.focus(); } }, 'Recommencer'),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret', 'aria-pressed': String(etat.controle === 1), onclick: changerDocker, 'aria-keyshortcuts': 'E' }, '⇄ Changer de docker'),
    ];
}

function outilsVote() {
    return [
        el('span', { class: 'en-outils__question' }, `Recommencer l'${textes().entrepot} ?`),
        el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: faireRecommencer }, 'Oui'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => { etat.vote = false; majJeu(); } }, 'Non'),
    ];
}

function majTemps() {
    const reste = restant(etat.entrepot, maintenant());
    if (reste === null) {
        vue.temps.textContent = '';
        return;
    }
    const enAlerte = alerte(etat.entrepot, maintenant());
    vue.temps.textContent = enAlerte ? `Plus que ${duree(reste)}` : duree(reste);
    vue.temps.classList.toggle('en-temps--alerte', enAlerte);
}

function tic() {
    if (!etat.entrepot || !vue) return;
    majTemps();
    verifierFin();
}

// --- Actions -------------------------------------------------------------------------------------------------------
function bouger(sens) {
    if (!etat.entrepot || etat.bilan) return;
    const r = jouerAvecCoequipier(etat.entrepot, etat.controle, sens, maintenant());
    etat.entrepot = r.entrepot;
    etat.message = r.evenement === 'tentative' ? textes().lourde : null;
    if (r.evenement === 'tentative') annoncer(textes().lourde);
    if (r.pousse) {
        jugerCaisses(r.aJuger);
        calculerCoincees();
    }
    majJeu();
    verifierFin();
}

function touche(cle) {
    if (!etat.entrepot || etat.bilan) return false;
    if (cle === 'u') { faireAnnuler(); return true; }
    if (cle === 'e') { changerDocker(); return true; }
    return false;
}

function changerDocker() {
    etat.controle = etat.controle === 0 ? 1 : 0;
    annoncer(etat.controle === 0 ? 'Vous déplacez votre docker' : `Vous déplacez ${nomBot()}`);
    majJeu();
}

function faireAnnuler() {
    const r = annuler(etat.entrepot);
    if (!r) {
        etat.message = etat.entrepot.annulations <= 0 ? 'Plus d\'annulation' : 'Rien à annuler';
        annoncer(etat.message);
        majJeu();
        return;
    }
    etat.entrepot = r.entrepot;
    etat.message = null;
    jugerCaisses(r.aJuger);
    calculerCoincees();
    majJeu();
    verifierFin();
}

function faireRecommencer() {
    const t = maintenant();
    // Seul avec le bot : le joueur propose (il dit oui), le bot dit toujours oui → accepté
    const propose = proposer(etat.entrepot, MOI, t);
    etat.vote = false;
    if (issueDuVote(propose, [MOI, 'bot'], t, ['bot']) === 'accepte') {
        const r = recommencer(propose);
        etat.entrepot = r.entrepot;
        etat.message = null;
        jugerCaisses(r.aJuger);
        calculerCoincees();
        annoncer(`${majuscule(textes().entrepot)} recommencé`);
    }
    majJeu();
    verifierFin();
}

/** Verdict de chaque caisse immobilisée dans une zone (et des caisses qui tombent ensuite dans une zone). */
function jugerCaisses(aJuger) {
    const file = [...aJuger];
    const table = tableDesZones(etat.pack.objets);
    while (file.length) {
        const { caisse, element, etiquette } = file.shift();
        const actuelle = etat.entrepot.monde.caisses.find(c => c.id === caisse);
        if (!actuelle || actuelle.fixee) continue;
        const juste = verdictLocal(table, element, etiquette);
        const r = juger(etat.entrepot, caisse, juste);
        etat.entrepot = r.entrepot;
        file.push(...r.aJuger);
        if (juste) {
            etat.inventaire.push({ element, entrepot: etat.partie.entrepot });
        } else {
            etat.erreurs[element] = (etat.erreurs[element] || 0) + 1;
        }
        montrerVerdict(juste, element);
    }
}

function montrerVerdict(juste, element) {
    const o = objet(element);
    const t = textes();
    clearTimeout(etat.verdictMinuteur);
    const fermer = () => { vue.verdict.hidden = true; };
    vue.verdict.className = `en-verdict${juste ? '' : ' en-verdict--fausse'}`;
    vue.verdict.replaceChildren(...(juste
        ? [el('p', { class: 'en-verdict__titre' }, `🔒 ${o.icone || ''} ${o.nom} · ${nomZone(o.zone)}`), el('p', { class: 'en-verdict__fiche' }, o.fiche)]
        : [el('p', { class: 'en-verdict__titre' }, t.fausse), el('p', { class: 'en-verdict__fiche' }, `${o.nom} retourne à sa place de départ.`)]),
    el('button', { type: 'button', class: 'nv-bouton nv-bouton--discret en-verdict__fermer', 'aria-label': 'Fermer', onclick: fermer }, '×'));
    vue.verdict.hidden = false;
    annoncer(juste ? `${o.nom} : bonne zone, ${nomZone(o.zone)}. ${o.fiche}` : `${o.nom} : ${t.fausse}`);
    etat.verdictMinuteur = setTimeout(fermer, juste ? 9000 : 4000);
}

/** Caisses coincées : calcul borné à 150 ms (au-delà, rien n'est signalé). */
function calculerCoincees() {
    const horloge = () => performance.now();
    etat.coincees = coincees(etat.entrepot, { echeance: horloge() + 150, horloge });
}

// --- Écran 4 : entrepôt rangé ou temps écoulé --------------------------------------------------------------------
function verifierFin() {
    if (!etat.entrepot || etat.bilan) return;
    const t = maintenant();
    const fin = finDEntrepot(etat.entrepot, etat.partie, t);
    if (!fin) return;
    clearInterval(etat.minuteur);
    vue?.commandes.debrancher();
    const fixees = etat.entrepot.monde.caisses.filter(c => c.fixee).map(c => c.element);
    const erreurs = etat.entrepot.erreurs;
    const score = scoreEntrepot({ fixees, erreurs: etat.erreurs, range: fin.cause === 'range', restant: restant(etat.entrepot, t) });
    etat.score += score;
    majScore();
    // Temps écoulé : les caisses non fixées sont passées (en ligne : `partie.passer(fin.passer)`, #348)
    etat.bilan = { ...fin, fixees, erreurs, score };
    ecranBilan();
}

function ecranBilan() {
    const t = textes();
    const { cause, fixees, erreurs, score, partie, passer } = etat.bilan;
    const titre = cause === 'range' ? t.range : t.tempsEcoule;
    afficher(el('section', { class: 'nv-panneau nv-pile en-bilan' },
        el('h1', {}, titre),
        el('p', {}, `${fixees.length} ${t.caisse}${fixees.length > 1 ? 's' : ''} rangée${fixees.length > 1 ? 's' : ''}`
            + `${passer.length ? `, ${passer.length} passée${passer.length > 1 ? 's' : ''}` : ''} · ${erreurs} erreur${erreurs > 1 ? 's' : ''} · ${score} points`),
        fiches(fixees),
        el('button', {
            type: 'button', class: 'nv-bouton nv-bouton--principal nv-bouton--large',
            onclick: () => {
                etat.partie = partie;
                etat.bilan = null;
                etat.entrepot = null;
                if (partie.fin) ecranFin();
                else introEntrepot();
            },
        }, partie.fin ? 'Voir le résultat' : `${majuscule(t.entrepot)} suivant`)));
    annoncer(titre);
    app.querySelector('h1').setAttribute('tabindex', '-1');
    app.querySelector('h1').focus();
}

/** Fiches relisibles des objets rangés. */
function fiches(elements) {
    if (!elements.length) return null;
    return el('ul', { class: 'en-fiches' }, elements.map((element) => {
        const o = objet(element);
        return el('li', {}, el('details', {},
            el('summary', {}, `${o.icone || ''} ${o.nom} · ${nomZone(o.zone)}`),
            el('p', {}, o.fiche)));
    }));
}

// --- Écran 6 : fin de partie --------------------------------------------------------------------------------------
function ecranFin() {
    const t = textes();
    const erreurs = Object.values(etat.erreurs).reduce((a, b) => a + b, 0);
    const rangees = etat.inventaire.map(i => i.element);
    afficher(el('section', { class: 'nv-panneau nv-pile en-fin' },
        el('h1', {}, `Score de l'équipe : ${etat.score}`),
        el('ul', { class: 'en-joueurs', 'aria-label': 'Joueurs' },
            el('li', {}, `Vous : ${rangees.length} ${t.caisse}${rangees.length > 1 ? 's' : ''} rangée${rangees.length > 1 ? 's' : ''}, ${erreurs} erreur${erreurs > 1 ? 's' : ''}`),
            el('li', {}, `${nomBot()} (bot)`)),
        el('h2', {}, 'Inventaire'),
        fiches(rangees) || el('p', { class: 'nv-doux' }, 'Aucune marchandise rangée.'),
        el('p', { class: 'nv-doux' }, t.demonstration),
        el('div', { class: 'en-fin__boutons' },
            el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: partir }, `Un nouvel ${t.entrepot}`),
            el('button', { type: 'button', class: 'nv-bouton', onclick: () => api.bandeau.retourPortail?.() }, 'Retour au parcours'))));
    annoncer(`Score de l'équipe : ${etat.score}`);
}

function majScore() {
    if (api.bandeau.actif?.()) api.bandeau.score?.(etat.score);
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
async function chargerConfiguration() {
    try {
        return (await api.configuration.charger()).config || {};
    } catch {
        // Hors ligne ou sans Navinum : valeurs par défaut du manifeste, sinon celles du jeu
        try {
            return (await api.interactifs.chargerManifeste(new URL('navinum.json', document.baseURI).href)).defaults || {};
        } catch {
            return {};
        }
    }
}

async function demarrer() {
    api.horloge.synchroniser?.();
    etat.config = await chargerConfiguration();
    etat.pack = PACKS[etat.config.theme] || PACKS.voyage;
    const erreurs = erreursDeConfiguration({ ...etat.config, ...reglagesBruts(etat.config) });
    if (erreurs.length) console.warn(`[rangement] configuration : ${erreurs.join(' ; ')} (réglages par défaut du jeu)`);
    etat.reglages = reglages(erreurs.length ? {} : etat.config);
    document.title = `${etat.config.titre || textes().titre} — Navinum`;
    if (etat.config.bandeau !== false) {
        try { api.bandeau.afficher(); } catch { /* jamais bloquant */ }
    }
    // Plans ajoutés par le musée : validés pendant l'accueil, un par image (2 s au plus chacun)
    etat.plansPrets = validerPlansDuMusee(etat.config.plans, { attendre: () => new Promise(requestAnimationFrame) })
        .then((valides) => { etat.bibliotheque = [...PLANS, ...valides]; })
        .catch(() => null);
    ecranAccueil();
}

demarrer();
