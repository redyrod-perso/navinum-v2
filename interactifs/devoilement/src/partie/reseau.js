/*
 * Déroulement d'une partie en réseau (#335) : entrée dans le groupe, départ, signaux des mineurs, hôte des ennemis,
 * départ et fin des manches à l'heure du serveur. La logique pure est dans src/logique/reseau.js (testée) ; l'entrée
 * en partie (écrans communs de la librairie) dans src/ecrans/salle.js.
 */
import { changerVies, finir, rendreJoueur, replacerDistant, retirerJoueur } from '../logique/moteur.js';
import {
    DECOMPTE, INTERVALLE_ENNEMIS, abandonnerAttentes, annonceDeFin, annonceDeManche, attendreAnnonce, PAUSE_ENTRE_MANCHES, SIGNAL, aEnvoyer, annoncesEnvoyees, appliquerEnnemis, appliquerInstantane, appliquerSignal,
    appliquerTotaux, avancerManche, champsAnnonces, creerAnnonces, creerEmetteur, creerSuiveur, devenirHote, ecrireFinDeManche, ennemisRecus, estHote, etatDesEnnemis,
    finPrete, instantane, instantaneAEcrire, lireInstantane, noter, noterEvenements, numeroDeDepart, peutCommencerMaintenant, suivre, tempsRestant, totauxComplets, totauxDe,
} from '../logique/reseau.js';
import { initiales } from '../logique/joueurs.js';
import { el } from '../affichage/dom.js';
import { attendreLeRobot, attenteDuDepart } from '../affichage/attente.js';
import { MOI, api, app, fixerMoi, jeu, moi, rappels } from '../contexte.js';
import { ecranAccueilReseau, entrerParLien } from '../ecrans/salle.js';

/**
 * Repère du journal temps réel (#425) : annonce, réception et départ des manches, pour reconstituer une partie avec
 * `app:temps-reel:chronologie` (aucun nom de joueur : le serveur ajoute le pseudo).
 */
function reperer(evenement, donnees) {
    api.tempsReel?.journal?.noter(evenement, donnees);
}

/** Partie en réseau commencée (sinon : un joueur et son bot sur cet appareil, mode borne). */
export function enReseau() {
    return Boolean(jeu.reseau?.commencee);
}

/** Au démarrage (hors borne) : la partie du groupe, retrouvée après un rechargement, sinon l'accueil. */
export async function entrerEnReseau(manifest) {
    api.horloge.synchroniser?.()?.catch?.(() => null); // heure du serveur : départs et fins des manches
    const partie = api.multijoueur.partie({ interactif: manifest?.id });
    jeu.reseau = { partie, commencee: false, hote: false, manches: {}, fins: {}, attentes: new Map() };
    partie.onChange((e) => surPartie(e));
    partie.onSignal((s) => surSignal(s));
    partie.onEtatPartage(({ etat }) => surEtatPartage(etat));
    const retrouvee = await partie.reprendre().catch(() => null);
    if (retrouvee && partie.etat().etape !== 'lobby') return undefined; // onChange montre la partie retrouvée
    ecranAccueilReseau(); // écrans communs : salle d'attente retrouvée, sinon le choix
    if (!retrouvee) await entrerParLien(); // lien partagé : directement dans la salle d'attente
    return undefined;
}

/** Changement d'état de la partie (serveur, temps réel) : salle d'attente, départ, présence (hôte). */
function surPartie(e) {
    const r = jeu.reseau;
    attenteDuDepart(app, e.etape === 'en_cours' && !r.commencee, () => el('p', { class: 'nv-doux dv-attente', role: 'status' }, 'La partie se prépare…'));
    if (e.etape !== 'en_cours') oublierLeRobot();
    if (e.etape === 'lobby') return undefined; // salle d'attente : écrans communs (src/ecrans/salle.js)
    if (e.etape === 'en_cours' && !r.commencee) {
        // Seul : le bot vient avec la réponse du serveur au départ (la librairie montre la partie partie avant elle)
        const seulSansBot = e.joueurs.filter((j) => !j.bot).length === 1 && !e.joueurs.some((j) => j.bot);
        if (!seulSansBot) return commencerPartieReseau(e);
        r.attenteBot ??= attendreLeRobot({
            enCours: () => !r.commencee && r.partie.etat().etape === 'en_cours',
            sansReponse: () => Boolean(r.departDemande),
            commencer: () => commencerPartieReseau(r.partie.etat()),
        });
        return undefined;
    }
    if (e.etape === 'hors' && !r.commencee && e.exclu && jeu.ecran === 'salon') {
        return ecranAccueilReseau('Tu as été retiré de la partie.'); // sinon les écrans communs reviennent au choix
    }
    // Partie fermée par le serveur pendant une veille (#609) : plus de manche à jouer ; l'accueil dit pourquoi (écrans communs)
    if (e.etape === 'hors' && r.commencee && e.fermee) return partieFermee();
    majPresents(e);
    return majHote();
}

/** Départ fait ou manqué : le robot n'est plus attendu. */
function oublierLeRobot() {
    jeu.reseau.attenteBot?.();
    jeu.reseau.attenteBot = null;
}

/** La partie n'existe plus : boucle, quiz et attentes arrêtés, retour à l'accueil. */
function partieFermee() {
    const r = jeu.reseau;
    rappels.arreterBoucle();
    jeu.quiz?.pause();
    clearInterval(r.attente);
    arreterAttentes();
    r.commencee = false;
    return ecranAccueilReseau();
}

/** Départ de la partie : joueurs dans l'ordre du serveur (humains, puis le bot), même rang et couleur partout. */
async function commencerPartieReseau(e) {
    const r = jeu.reseau;
    oublierLeRobot();
    r.commencee = true;
    jeu.ecran = 'jeu';
    const noms = e.joueurs.map((j) => j.nom);
    fixerMoi(Math.max(0, e.joueurs.findIndex((j) => j.moi)));
    const depart = Math.max(1, Math.min(jeu.niveaux.length, Math.round(Number(e.options?.niveau)) || 1)) - 1;
    jeu.partie = {
        numero: depart,
        noms,
        bots: e.joueurs.map((j) => Boolean(j.bot)),
        pilotes: e.joueurs.map((j) => Boolean(j.bot && j.pilote)),
        niveaux: e.joueurs.map((j) => j.niveau ?? null),
        initiales: initiales(noms),
        scores: noms.map(() => 0),
        score: 0,
        bonnes: 0,
    };
    // Première manche : quelques secondes après le départ donné par le serveur ; les suivantes, dans l'état partagé
    r.fins = {}; // celles d'une partie précédente dans la même page finiraient les manches de celle-ci
    r.manches = { [depart]: (Number.isFinite(e.debut) ? e.debut : api.horloge.maintenant()) + DECOMPTE };
    try {
        surEtatPartage((await r.partie.etatPartage.lire()).etat);
    } catch { /* état partagé illisible : la première manche */ }
    // Page rechargée en pleine partie : la dernière manche annoncée ; si elle a commencé, l'instantané de la grille est
    // demandé aux autres (preparerManche)
    jeu.partie.numero = Math.max(...Object.keys(r.manches).map(Number).filter((k) => k < jeu.niveaux.length));
    return rappels.lancerNiveau();
}

/** Prépare la manche en réseau : heure du départ, signaux, mineurs distants, hôte des ennemis. */
export function preparerManche() {
    const r = jeu.reseau;
    const { etat, partie } = jeu;
    r.debut = r.manches[partie.numero] ?? api.horloge.maintenant();
    const maintenant = api.horloge.maintenant();
    if (r.immediat === partie.numero) {
        // Seul, « Commencer maintenant » (#541) : départ à la fin du chargement, écrit pour une page rechargée
        r.debut = maintenant;
        r.manches[partie.numero] = maintenant;
        r.partie.etatPartage.modifier((p) => avancerManche(p, partie.numero, maintenant))
            .catch((e) => console.warn('[jeu] départ avancé non écrit :', e));
    }
    r.immediat = null;
    // Arrivé en cours de manche (page rechargée) : grille et totaux demandés aux autres, mineur immobile en attendant
    const rejoint = maintenant > r.debut + 1000;
    r.instantane = rejoint ? { depuis: performance.now(), demande: -Infinity, apres: maintenant - 1000 } : null;
    // Un peu au-dessus de l'intervalle du groupe : la librairie envoie tout de suite, rien n'est remplacé en attente.
    // Numéros à partir du temps écoulé dans la manche : après un rechargement, au-dessus des anciens
    r.emetteur = creerEmetteur((r.partie.intervalleSignaux || 250) + 15, numeroDeDepart(r.debut, maintenant));
    r.suiveurs = partie.noms.map(() => creerSuiveur({ rejoint }));
    r.annonces = creerAnnonces();
    r.totaux = {};
    r.finEnvoyee = false;
    r.dernierInstantane = -Infinity;
    r.dernierEnnemis = -Infinity;
    r.decompte = null;
    r.finAnnoncee = null;
    etat.joueurs.forEach((j, k) => { j.distant = k !== MOI && !partie.pilotes[k]; });
    r.hote = null;
    majHote();
    majPresents(r.partie.etat());
    // Fin annoncée par l'hôte : relue tant qu'elle manque (#428), jusqu'à l'attente de la manche suivante
    const numero = partie.numero;
    attendreAnnonce(r.partie, r.attentes, `fin-${numero}`, annonceDeFin(numero), (cause) => surEtatPartage({ fins: { [numero]: cause } }));
}

/** Fin de la partie en réseau (écran de fin) : plus aucune annonce à attendre. */
export function arreterAttentes() {
    if (jeu.reseau?.attentes) abandonnerAttentes(jeu.reseau.attentes);
}

/**
 * Son mineur attend l'instantané de la grille (arrivé en cours de manche) : 4 s au plus ; jusqu'à la fin de la manche
 * si l'instantané était trop gros pour l'état partagé (`repriseALaMancheSuivante()`, #394).
 */
export function enAttenteInstantane() {
    const r = jeu.reseau;
    if (r?.instantane && !r.instantane.manche && performance.now() - r.instantane.depuis > 4000) {
        console.info('[jeu] instantané de la grille non reçu : la manche reprend avec la grille de départ');
        r.instantane = null;
    }
    return Boolean(r?.instantane);
}

/** Revenu en cours de manche, grille impossible à reprendre (#394) : il attend la manche suivante (voile affiché). */
export function repriseALaMancheSuivante() {
    return Boolean(jeu.reseau?.instantane?.manche);
}

/** Événements du moteur sur cet appareil : captures et demandes de contact de son mineur, à annoncer. */
export function noterEvenement(e) {
    if (jeu.reseau?.annonces) noterEvenements(jeu.reseau.annonces, [e], MOI);
}

/** Absent de la présence temps réel depuis plus longtemps (ms) : parti (téléphone éteint, réseau coupé). */
const ABSENCE_MAX = 5000;
/**
 * Hôte revenu (veille, #441) : pendant ce temps (ms), il applique encore l'état des ennemis de celui qui l'a remplacé,
 * rejoué par le hub à la reconnexion, plutôt que de repartir de son état d'avant la veille.
 */
const REPRISE_ENNEMIS = 2 * INTERVALLE_ENNEMIS + 1000;

/**
 * Joueurs partis (page fermée, partie quittée, ou absents de la présence depuis ABSENCE_MAX) : leur mineur disparaît,
 * leur surface reste ; revenus, ils reprennent au bord. Aucun bot n'est ajouté, la manche continue même avec un seul
 * joueur. Appelée à chaque changement de la partie et à chaque image (délai d'absence).
 */
export function majPresents(e = jeu.reseau?.partie.etat()) {
    const r = jeu.reseau;
    if (!r?.commencee || !jeu.etat || !e?.joueurs) return;
    r.absences ??= {};
    const maintenant = performance.now();
    for (const j of jeu.etat.joueurs) {
        if (j.rang === MOI || !j.distant) continue;
        const nom = jeu.partie.noms[j.rang];
        const infos = e.joueurs.find((x) => x.nom === nom);
        const absent = Array.isArray(e.presents) && e.presents.length > 0 && !e.presents.includes(nom);
        if (!absent) delete r.absences[nom];
        else r.absences[nom] ??= maintenant;
        const parti = Boolean(infos?.parti) || (absent && maintenant - r.absences[nom] > ABSENCE_MAX);
        if (parti === j.parti) continue;
        if (parti) {
            retirerJoueur(jeu.etat, j);
            r.suiveurs[j.rang].chemin = [];
            rappels.annoncer(`${jeu.partie.noms[j.rang]} a quitté la partie : sa surface reste.`);
        } else {
            rendreJoueur(jeu.etat, j);
            rappels.annoncer(`${jeu.partie.noms[j.rang]} est de retour.`);
        }
        jeu.plateau?.calculerBords(jeu.etat.grille);
    }
}

/**
 * Fin de manche : les totaux annoncés par chaque appareil font foi (même classement partout). Rend vrai quand tous les
 * joueurs encore là ont envoyé leur dernier signal, ou après `attente` secondes.
 */
export function totauxPrets(depuis, attente = 3.5) {
    const r = jeu.reseau;
    appliquerTotaux(jeu.etat, r.totaux);
    return totauxComplets(jeu.etat, r.totaux) || depuis >= attente;
}

/**
 * Hôte des ennemis : le premier joueur présent (`partie.arbitre()`), le même sur tous les appareils. S'il part, le
 * suivant le devient et simule les ennemis à partir du dernier état reçu.
 */
function majHote() {
    const r = jeu.reseau;
    if (!r?.commencee || !jeu.etat) return;
    // Présence encore incomplète, deux appareils peuvent se croire hôtes un instant : celui qui reçoit l'état des
    // ennemis d'un joueur de rang inférieur lui laisse la main un moment (`cede`)
    // Arrivé en cours de manche : pas hôte avant d'avoir reçu l'état des ennemis (instantané)
    const hote = estHote(r.partie, { cede: r.cede ?? 0, instantane: r.instantane, maintenant: performance.now() });
    if (hote === r.hote) return;
    const reprise = r.hote === false && hote;
    r.hote = hote;
    devenirHote(jeu.etat, hote);
    if (reprise) {
        r.repriseLe = performance.now();
        console.info('[jeu] cet appareil devient l’hôte des ennemis');
        if (jeu.etat.fini) annoncerFinDeManche(); // l'ancien hôte n'avait pas annoncé la manche suivante
    }
}

/** Avant le départ commun de la manche : compte à rebours ; rend vrai tant que la manche n'a pas commencé. */
export function decompter(r) {
    const maintenant = api.horloge.maintenant();
    const niveau = jeu.niveaux[jeu.partie.numero];
    jeu.etat.tempsRestant = tempsRestant(niveau.duree, r.debut, maintenant) ?? jeu.etat.tempsRestant;
    const reste = Math.ceil((r.debut - maintenant) / 1000);
    if (reste > 0) {
        if (reste !== r.decompte) rappels.annoncer(`Départ dans ${reste} s`);
        r.decompte = reste;
        return true;
    }
    if (r.decompte) {
        rappels.annoncer('C’est parti !');
        r.decompte = 0;
    }
    return false;
}

/** Direction d'un mineur distant à ce pas : il suit le chemin reçu (src/logique/reseau.js). */
export function directionDistante(j, dt) {
    const s = jeu.reseau.suiveurs[j.rang];
    const suite = suivre(s, j.curseur, dt);
    if (suite.saut) {
        if (suite.bloque) console.debug(`[jeu] mineur ${j.rang} bloqué en ${j.curseur.x},${j.curseur.y}, replacé en ${suite.saut.x},${suite.saut.y}`);
        replacerDistant(jeu.etat, j, suite.saut, s.vies ?? j.vies);
        return null;
    }
    if (s.vies !== null) changerVies(j, s.vies);
    j.rattrapage = suite.rattrapage;
    return suite.direction;
}

/**
 * Après chaque image : signal du mineur (au plus un par intervalle), avec l'état des ennemis pour l'hôte. À la fin de
 * la manche, le dernier chemin part tout de suite (la capture qui finit la manche), ou dès que le serveur a répondu au
 * signal précédent (#609 : la boucle rappelle `emettre` jusque-là).
 */
export function emettre(r) {
    majHote();
    majPresents();
    const j = moi();
    noter(r.emetteur, j.curseur, jeu.pause ? null : jeu.commandes.direction(), j.vies);
    const maintenant = performance.now();
    const ennemis = r.hote && maintenant - r.dernierEnnemis >= INTERVALLE_ENNEMIS && !jeu.etat.fini;
    // Annonces (mèche, captures, demandes de contact) ; demande d'instantané toutes les 2 s ; dernier signal de la manche
    const extra = champsAnnonces(r.annonces, j);
    if (ennemis) extra.e = etatDesEnnemis(jeu.etat);
    if (r.instantane && !r.instantane.manche && maintenant - r.instantane.demande > 2000) extra.q = 1;
    const dernier = Boolean(jeu.etat.fini) && !r.finEnvoyee;
    if (dernier) extra.f = 1;
    const donnees = aEnvoyer(r.emetteur, maintenant, extra, { forcer: dernier, enCours: Boolean(r.partie.signalEnCours?.(SIGNAL)) });
    if (!donnees) return;
    annoncesEnvoyees(r.annonces, donnees);
    if (donnees.e) r.dernierEnnemis = maintenant;
    if (donnees.q) r.instantane.demande = maintenant;
    if (donnees.f) r.finEnvoyee = true;
    // Ses totaux (surface, score, points de la manche) : ils font foi en fin de manche ; pas avant l'instantané quand la
    // page a été rechargée (ses totaux sont alors à zéro et écraseraient les bons chez les autres)
    const signal = { m: jeu.partie.numero, ...donnees, ...(r.instantane ? {} : { s: totauxDe(j) }) };
    // 512 octets au plus : l'état des ennemis attend le signal suivant plutôt que de faire perdre des points
    if (JSON.stringify(signal).length > 500) delete signal.e;
    try {
        r.partie.signaler(SIGNAL, signal);
    } catch (e) {
        console.warn('[jeu] signal non envoyé :', e);
    }
}

/** Fin annoncée par l'hôte : la manche finit ici une fois joués les chemins reçus (sa dernière capture comprise). */
export function finirSiAnnoncee(r) {
    if (!r.finAnnoncee || jeu.etat.fini) return;
    if (!finPrete(r.suiveurs, r.finAnnoncee.depuis, performance.now())) return;
    for (const e of finir(jeu.etat, r.finAnnoncee.cause)) rappels.traiter(e);
    r.finAnnoncee = null;
}

/**
 * Signal d'un autre joueur : son chemin, ses annonces (captures, mèche, demandes de contact, totaux) ; l'état des
 * ennemis s'il vient de l'hôte (pas pour l'hôte lui-même) ; une demande d'instantané (joueur revenu).
 */
function surSignal({ joueur, type, donnees, moi: deMoi, pilote, a }) {
    const r = jeu.reseau;
    if (deMoi || pilote || type !== SIGNAL || !r?.commencee || !jeu.etat || donnees?.m !== jeu.partie.numero) return;
    const rang = jeu.partie.noms.indexOf(joueur);
    if (rang < 0 || rang === MOI || !r.suiveurs?.[rang]) return;
    const j = jeu.etat.joueurs[rang];
    if (j.parti && !jeu.etat.fini) majPresents(r.partie.etat()); // ses signaux arrivent avant la présence
    for (const e of appliquerSignal(jeu.etat, MOI, rang, donnees, { suiveur: r.suiveurs[rang], totaux: r.totaux })) rappels.traiter(e);
    if (donnees.q === 1) envoyerInstantane(joueur);
    if (jeu.etat.fini || !donnees.e) return;
    const suite = ennemisRecus({ hote: r.hote, rang, moi: MOI, depuisReprise: performance.now() - (r.repriseLe ?? -Infinity), fenetre: REPRISE_ENNEMIS });
    if (suite === 'ignorer') return;
    if (suite === 'ceder') {
        r.cede = performance.now() + 2 * INTERVALLE_ENNEMIS + 1000;
        majHote();
    }
    appliquerEnnemis(jeu.etat, donnees.e, Number.isFinite(a) ? (api.horloge.maintenant() - a) / 1000 : 0);
}

/**
 * Un joueur revenu en cours de manche demande la grille : le premier joueur présent autre que lui l'écrit dans
 * l'état partagé (grille en plages, totaux, vies, ennemis), au plus une fois toutes les 2 s.
 */
function envoyerInstantane(demandeur) {
    const r = jeu.reseau;
    const e = r.partie.etat();
    const repondant = e.joueurs.find((x) => !x.bot && !x.parti && x.nom !== demandeur && (!e.presents?.length || e.presents.includes(x.nom)));
    if (!repondant?.moi || r.instantane || jeu.etat.fini || performance.now() - r.dernierInstantane < 2000) return;
    r.dernierInstantane = performance.now();
    // Trop gros malgré la grille compacte (#394 : n'arrive pas avec la grille du jeu) : le joueur revenu le saura et
    // attendra la manche suivante, plutôt que de jouer sur une autre grille que les autres
    const photo = instantaneAEcrire({ m: jeu.partie.numero, t: api.horloge.maintenant(), ...instantane(jeu.etat, r.totaux), e: etatDesEnnemis(jeu.etat) });
    if (photo.trop) console.warn('[jeu] instantané trop gros pour l’état partagé : reprise à la manche suivante');
    r.partie.etatPartage.modifier((p) => ({ ...(p && typeof p === 'object' ? p : {}), instantane: photo }))
        .catch((err) => console.warn('[jeu] instantané non écrit :', err));
}

/** Instantané reçu (cet appareil est arrivé en cours de manche) : grille, totaux, vies et ennemis repris. */
function recevoirInstantane(photo) {
    const r = jeu.reseau;
    // Un instantané plus ancien que la demande (autre rechargement) ne vaut pas
    const suite = jeu.etat ? lireInstantane(photo, r.instantane, jeu.partie.numero) : 'ignorer';
    if (suite === 'ignorer') return;
    if (suite === 'manche-suivante') {
        // Grille impossible à reprendre : son mineur reste hors du jeu jusqu'à la manche suivante (preparerManche)
        r.instantane.manche = true;
        retirerJoueur(jeu.etat, moi());
        rappels.annoncer('Reprise à la manche suivante : la grille de cette manche n’a pas pu être retrouvée.');
        return;
    }
    if (!appliquerInstantane(jeu.etat, photo)) return;
    if (photo.e) appliquerEnnemis(jeu.etat, photo.e, Number.isFinite(photo.t) ? (api.horloge.maintenant() - photo.t) / 1000 : 0);
    r.instantane = null;
    jeu.plateau?.calculerBords(jeu.etat.grille);
    rappels.annoncer('Partie retrouvée : ton mineur reprend au bord.');
    majHote();
}

/** État partagé : départ de chaque manche et fin annoncée par l'hôte. */
function surEtatPartage(etat) {
    const r = jeu.reseau;
    if (!r || !etat || typeof etat !== 'object') return;
    for (const [cle, debut] of Object.entries(etat.manches ?? {})) {
        if (!Number.isFinite(debut)) continue;
        if (r.manches[cle] !== debut) reperer('manche.annonce-recue', { manche: Number(cle), dans: Math.round(debut - api.horloge.maintenant()) });
        r.manches[cle] = debut;
    }
    for (const [cle, cause] of Object.entries(etat.fins ?? {})) if (r.fins[cle] !== cause) reperer('manche.fin-recue', { manche: Number(cle), cause });
    Object.assign(r.fins, etat.fins ?? {});
    // L'hôte a fini la manche (objectif, temps, dernier en jeu) : elle finit ici aussi, une fois joués les derniers
    // chemins reçus (finirSiAnnoncee, à chaque image)
    const cause = r.fins[jeu.partie?.numero];
    if (r.commencee && cause && jeu.etat && !jeu.etat.fini && !r.finAnnoncee) r.finAnnoncee = { cause, depuis: performance.now() };
    if (etat.instantane && r.commencee) recevoirInstantane(etat.instantane);
}

/** L'hôte annonce la fin de la manche et l'heure de la suivante (après le classement, le cartel et son quiz). */
export function annoncerFinDeManche() {
    const r = jeu.reseau;
    const numero = jeu.partie.numero;
    const cause = jeu.etat.fini;
    if (!r.hote || !cause || cause === 'abandon' || r.fins[numero]) return;
    const suivante = numero + 1 < jeu.niveaux.length ? numero + 1 : null;
    const debutSuivante = suivante === null ? null : api.horloge.maintenant() + PAUSE_ENTRE_MANCHES;
    r.partie.etatPartage.modifier((p) => ecrireFinDeManche(p, numero, cause, debutSuivante)).then(({ version } = {}) => reperer('manche.annoncee', { manche: numero, suivante, cause, version }))
        .catch((e) => {
            reperer('manche.annonce-echec', { manche: numero, code: e?.code ?? null });
            console.warn('[jeu] manche suivante non annoncée :', e);
        });
}

/** Après le cartel : attendre le départ commun de la manche `numero` (déjà partie : on la rejoint en cours). */
export function attendreManche(numero) {
    const r = jeu.reseau;
    jeu.partie.numero = numero;
    const texte = el('p', { class: 'dv-grand dv-chiffre', role: 'status' });
    const commencer = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', hidden: true, onclick: () => commencerMaintenant(numero, commencer) },
        'Commencer maintenant');
    jeu.vues.cartel.replaceChildren(el('article', { class: 'nv-panneau nv-pile dv-cartel' },
        el('h2', {}, `Manche ${numero + 1} / ${jeu.niveaux.length}`), texte,
        el('p', { class: 'nv-petit nv-doux' }, 'Tous les mineurs partent ensemble.'), commencer));
    reperer('manche.attente', { manche: numero, connue: Number.isFinite(r.manches[numero]) });
    // Annonce de l'hôte manquée (veille, flux muet) : relue à intervalle croissant jusqu'à ce qu'elle arrive (#428)
    abandonnerAttentes(r.attentes);
    if (!Number.isFinite(r.manches[numero])) {
        attendreAnnonce(r.partie, r.attentes, `manche-${numero}`, annonceDeManche(numero), (debut) => surEtatPartage({ manches: { [numero]: debut } }));
    }
    const tic = () => {
        const debut = r.manches[numero];
        if (!Number.isFinite(debut)) {
            texte.textContent = 'En attente de l’hôte…';
            return;
        }
        // Chargée un peu avant le départ (image) ; le plateau affiche ensuite le compte à rebours
        const maintenant = api.horloge.maintenant();
        const reste = r.immediat === numero ? 0 : debut - DECOMPTE - maintenant;
        if (reste > 0) {
            commencer.hidden = !peutCommencerMaintenant({ ...quiPeutCommencer(), debut, maintenant });
            texte.textContent = `Départ dans ${Math.ceil((reste + DECOMPTE) / 1000)} s`;
            return;
        }
        clearInterval(r.attente);
        r.attente = null;
        reperer('manche.depart', { manche: numero, retard: Math.round(-reste) });
        rappels.lancerNiveau();
    };
    clearInterval(r.attente);
    r.attente = setInterval(tic, 250);
    tic();
}

/** Qui voit « Commencer maintenant » (#541) : l'hôte de la partie (leader), ou le joueur seul (avec ou sans bot). */
function quiPeutCommencer() {
    const e = jeu.reseau.partie.etat();
    const humains = (e.joueurs ?? []).filter((j) => !j.bot && !j.parti);
    return { leader: Boolean(e.leader), seul: humains.length <= 1 };
}

/**
 * « Commencer maintenant » (#541) : seul, la manche part dès son chargement ; à plusieurs, l'hôte avance le départ
 * commun dans l'état partagé (décompte du plateau gardé), les autres le reçoivent et partent avec lui.
 */
function commencerMaintenant(numero, bouton) {
    const r = jeu.reseau;
    if (jeu.partie.numero !== numero || !Number.isFinite(r.manches[numero])) return undefined;
    bouton.disabled = true;
    if (quiPeutCommencer().seul) {
        r.immediat = numero; // départ fixé à la fin du chargement (preparerManche)
        reperer('manche.commencer-maintenant', { manche: numero, seul: true });
        return undefined;
    }
    const debut = api.horloge.maintenant() + DECOMPTE;
    reperer('manche.commencer-maintenant', { manche: numero, seul: false });
    // Reçu par tous (cet appareil compris) par onEtatPartage : l'attente de chacun voit le départ avancer
    return r.partie.etatPartage.modifier((p) => avancerManche(p, numero, debut))
        .catch((e) => {
            bouton.disabled = false;
            console.warn('[jeu] départ non avancé :', e);
            rappels.annoncer('Le départ n’a pas pu être avancé : réessaie.');
        });
}
