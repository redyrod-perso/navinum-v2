/*
 * Voyage à plusieurs (#406), par la librairie @navinum/api : entrée en partie par les écrans communs
 * (`api.multijoueur.entree`, #426 : créer, rejoindre par code ou par lien, jouer seul), partie de voyage démarrée par
 * le créateur sans épreuve (variante `VOYAGE`), positions des autres joueurs (`partie.positions()`, interpolées),
 * état partagé du voyage (destination du groupe, avatars, battement, mission proposée, « prêts »), statuts de l'équipe.
 * Partie 2/2 : missions de l'équipe (une épreuve partagée de la partie par mission, `partie.epreuveSuivante()`, lancée
 * par le leader), destination suivante quand tous sont prêts (le leader peut forcer), messages vocaux (`api.voix`).
 *
 * La logique (encodage, interpolation, état partagé, statuts) est dans src/logique/equipe.js, testée.
 */
import { el } from './affichage/dom.js';
import { annoncer } from './affichage/annonce.js';
import { couleurTheme } from './affichage/theme.js';
import { api, app, erreurs, etatLocal } from './etat.js';
import {
    AIDE_DEPLIEE, RienAEcrire, TYPE_POSITION, VOYAGE, avecAvatar, avecFinis, avecProposition, avecTenue, avecVie, consignesDeLEquipe, creerSuivi,
    departSiTousPrets, encoderPosition, estVoyage, finManquee, finisDe, finisIci, lirePosition, lireVoyageCommun, marquerPret, membresDeLEquipe, memeLieu,
    missionDuGroupe, missionLancee, missionsDeLEquipe, nomsPresents, partirEnsemble, propositionALEquipe, sansProposition, suivreAide, suivreStatuts, texteEvenement, titreDeLIndice,
} from './logique/equipe.js';
import { REPETER_LECTURE, TYPE_LECTURE, encoderLecture, lireLecture, texteLecture } from './logique/lecture.js';
import { embarquerCommun, lireFerryCommun, partirCommun, passerCommun } from './logique/ferry.js';
import { cleEpreuve, missionsDuVoyage } from './logique/missions.js';
import { passerEquipeAuNiveau } from './logique/fin-niveau.js';
import { lireTenue, quiPose } from './logique/photo.js';
import { avecSuite, leadDe, suiteActive } from './logique/suite.js';
import { RIEN_TROUVE, avecTrouvailles, avecTrouvesDAvance, lireTrouvailles, lireTrouves, nouvelleTrouvaille } from './logique/trouvailles.js';
import { attendus, bougerSurLaPhoto, departDeLaPhoto, ecritLeDepart, lirePhotoCommune, pretPourLaPhoto } from './logique/photo-equipe.js';
import { demanderIndice, mettreEnReserve, preparerPartie } from './partie.js';

/** Hauteur des noms au-dessus des personnages (m). */
const HAUTEUR_NOM = 2.05;
/** Fréquence de la vérification du battement (ms) : seul l'arbitre écrit, au plus toutes les 5 min. */
const VERIFIER_VIE = 60 * 1000;

const groupe = {
    actif: false,
    /** Entré, mission en cours comprise : une mission de plus est nouvelle (#769). */
    entre: false,
    partie: null,
    entree: null,
    retirerEntree: null,
    positions: null,
    /** `?suivre` : le suivi est écrit dans l'état partagé, ou en route (activerSuite()). */
    suiteDite: false,
    /** nom → { suivi, destination, scene, recue (heure locale) } : positions reçues des autres joueurs. */
    autres: new Map(),
    statuts: new Map(),
    /** Écran de chargement (#581) : nom → où en est ce coéquipier (src/logique/lecture.js) ; mon signal, répété. */
    lectures: new Map(),
    minuteurLecture: null,
    commun: lireVoyageCommun(null, 1),
    /** « rang:étape » de la mission de l'équipe sans autre indice (#530), ou null. */
    sansIndice: null,
    indiceEnCours: false,
    /** Aide des consignes (l'indice de l'équipe) repliée ou non chez ce joueur (#592) : `suivreAide()`. */
    aide: AIDE_DEPLIEE,
    /** État partagé tel que reçu (le ferry-boat de l'équipe, #527, y est relu avec le plan de la scène). */
    brut: null,
    /** Photo de l'équipe à l'écran (#656) : prévenue quand un joueur a bougé, ou null. */
    suiviPhoto: null,
    /** Identifiant de la partie (idDuGroupe()). */
    id: null,
    /** Trouvaille en cours d'écriture (partagerTrouvailles()), ou null. */
    trouvaille: null,
    /** Mes niveaux finis sont en cours d'écriture (annoncerFinis()). */
    envoiFinis: false,
    /** Mission de l'équipe (`missionDuGroupe()`), ou null ; rangs des épreuves dont la fin a été traitée. */
    mission: null,
    finies: new Set(),
    /** Rangs des épreuves vues en cours dans cette page (#503) : leur fin compte même si j'avais déjà réussi la mission. */
    suivies: new Set(),
    /** Envoi de l'événement de fin de la dernière mission finie (le leader l'attend avant d'en lancer une autre). */
    envoiFin: Promise.resolve(null),
    /** Messages vocaux (`api.voix.pour(partie)`, une instance pour la partie), ou null. */
    voix: null,
    /** Autres joueurs montrés à la dernière image : [{ nom, initiale, couleur, x, z, estompe, apparence }]. */
    vus: [],
    couleurs: new Map(),
    minuteur: null,
    rebours: null,
    /**
     * Branchements du jeu (main.js) : { destination(), voyage(), limites(), avatar(), tenue() (promesse, #653), apparence(reglages), seul(),
     * niveau() (niveau de la partie reçu ou changé, #574), niveaux() (identifiants connus), finis(id) (mes niveaux finis, et avec la mission `id`, #697), verrous() (les niveaux finis de l'équipe, ou ses présents, ont changé), suivreNiveau() (le leader a fait passer l'équipe à un autre niveau, #684), entrer(rang), suivre(rang), equipe(), offres() (missions à confier, #503), proposition(p) (propositionALEquipe() et ses actions, ou null, #769), propositionRetiree(id, remplacee) (lancée, refusée ou remplacée, #712), fin(message), missionFermee() (mission solo dont la partie n'existe plus, #609), mission(m), missionFinie(m), nouvelleMission(mission) (#769), nouvelle({ type, joueur }) (un coéquipier a fait avancer la mission, #691), compagnon() (son nom, ou null), consignes(lignes), voix(etat),
     * message(titre, texte), lecture() (un coéquipier lit, a fini ou est entré, #581) }.
     */
    jeu: null,
};

/** Une partie de voyage à plusieurs est-elle en cours ? */
export const enGroupe = () => groupe.actif;

/** Identifiant de la partie de voyage en cours, ou null en jouant seul (#840). */
export const idDuGroupe = () => (groupe.actif ? groupe.id : null);

/** Code de la partie de voyage en cours, ou null en jouant seul (#842). */
export const codeDuGroupe = () => (groupe.actif ? groupe.partie.etat().code ?? null : null);

const ecrireCommun = (fn) => groupe.partie.etatPartage.modifier(fn).then((r) => {
    surCommun(r?.etat);
    return r;
}).catch((e) => {
    if (e instanceof RienAEcrire) return null;
    console.warn('État du voyage non écrit :', e);
    return 'echec';
});

/** Teinte [r, g, b] du joueur `n`, lue une fois dans le thème (`--nv-joueur-n`). */
function teinteDuJoueur(n) {
    if (!groupe.couleurs.has(n)) groupe.couleurs.set(n, couleurTheme(`--nv-joueur-${n}`));
    return groupe.couleurs.get(n);
}

/** Équipe à afficher (liste du HUD). */
export function membres() {
    return groupe.actif ? membresDeLEquipe(groupe.partie.etat(), groupe.statuts, groupe.commun.avatars) : [];
}

/** Joueurs à photographier (#653), quiPose(). */
export const modelesDeLaPhoto = () => quiPose(membres(), groupe.commun.tenues);

/* Photo de l'équipe (#656, src/logique/photo-equipe.js) : `rang`, celui de l'épreuve de la mission photographiée */

/** Photo de l'équipe telle que reçue (lirePhotoCommune()), ou null hors groupe. */
export const photoDuGroupe = (rang) => (groupe.actif ? lirePhotoCommune(groupe.brut, rang) : null);

const ecrirePhoto = (fn, rang) => (groupe.actif ? ecrireCommun((b) => fn(b, {
    rang, moi: monNom(), presents: nomsPresents(membres()), maintenant: horloge(),
})) : Promise.resolve(null));

/** Je suis prêt pour la séquence, ou je n'en ai pas : l'équipe ne m'attend plus. */
export const pretPourPhoto = (rang) => ecrirePhoto(pretPourLaPhoto, rang);
/** J'ai bougé pendant la pose : flou chez tous. */
export const bougerSurPhoto = (rang) => ecrirePhoto(bougerSurLaPhoto, rang);
/** Coéquipiers attendus par le photographe. */
export const attendusSurPhoto = (rang) => (groupe.actif ? attendus(photoDuGroupe(rang), nomsPresents(membres())) : []);

/** Pendant l'attente : donne le départ quand c'est à moi de le faire (un joueur parti ou trop lent). Rend la fonction qui arrête. */
export function veillerAuDepart(rang) {
    const minuteur = setInterval(() => {
        const photo = photoDuGroupe(rang);
        if (!photo || photo.depart !== null) clearInterval(minuteur);
        else if (ecritLeDepart(photo, { moi: monNom(), presents: nomsPresents(membres()), maintenant: horloge() })) ecrirePhoto(departDeLaPhoto, rang);
    }, 1000);
    return () => clearInterval(minuteur);
}

/** Appelle `fn` à chaque changement de l'état partagé, tant que la fonction rendue n'est pas appelée. */
export function suivrePhoto(fn) {
    groupe.suiviPhoto = fn;
    return () => { if (groupe.suiviPhoto === fn) groupe.suiviPhoto = null; };
}

/** Le joueur `nom` de l'équipe (membres()), ou null. */
export const joueurDeLEquipe = (nom) => membres().find((m) => m.nom === nom) ?? null;

/** Joueurs présents de l'équipe. */
export const presentsDeLEquipe = () => membres().filter((m) => m.statut !== 'parti');

/* Suivre un lead (#781, essai) : src/logique/suite.js */

/** Lead que je suis : { nom, rang, position (celle de la dernière image, null : pas ici, ou pas encore reçue) }, ou null : je me déplace librement. */
export function leadSuivi() {
    if (!groupe.actif || !suiteActive(groupe.brut)) return null;
    const equipe = membres();
    const recue = groupe.autres.get(equipe.find((m) => m.leader)?.nom)?.recue;
    const lead = leadDe(groupe.brut, equipe, recue === undefined ? null : performance.now() - recue);
    return lead && { ...lead, position: groupe.vus.find((v) => v.nom === lead.nom) ?? null };
}

/** Leader avec `?suivre` : l'équipe le suit, une fois pour la partie. */
function activerSuite() {
    if (!etatLocal.suivre || groupe.suiteDite || !groupe.entre || suiteActive(groupe.brut) || !suisLeader()) return;
    groupe.suiteDite = true;
    ecrireCommun(avecSuite).then((r) => { if (r === 'echec') groupe.suiteDite = false; });
}

/** Suis-je le leader de la partie de voyage ? */
export const suisLeader = () => groupe.actif && Boolean(membres().find((m) => m.moi)?.leader);

/**
 * Niveau de difficulté de la partie de voyage (#574) : { id, figee, hote (je suis l'hôte) } ; `id` null si la partie n'en
 * a pas ; null hors groupe. Une fois l'équipe passée au niveau suivant (#684), c'est celui-là, figé.
 */
export function niveauDuGroupe() {
    if (!groupe.actif) return null;
    const { difficulte, leader } = groupe.partie.etat();
    const propose = niveauPropose();
    if (propose) return { id: propose, figee: true, hote: Boolean(leader) };
    return { id: difficulte?.id ?? null, figee: Boolean(difficulte?.figee), hote: Boolean(leader) };
}

/** Niveau où le leader a fait passer l'équipe (#684), ou null (aucun, inconnu de ce jeu, ou hors groupe). */
export function niveauPropose() {
    const { niveau } = groupe.commun;
    return groupe.actif && niveau && groupe.jeu.niveaux().includes(niveau) ? niveau : null;
}

/** À plusieurs : niveaux finis dans la destination `rang` par chaque joueur présent (#697) ; null hors groupe. */
export const finisDuGroupe = (rang) => (groupe.actif ? finisIci(groupe.commun.finis, nomsPresents(membres()), rang) : null);

/** Dit à l'équipe les niveaux que j'ai finis, avec la mission `finie` qui vient de l'être ; déjà dits, ou en route : aucun appel. */
function annoncerFinis(finie = null) {
    const [moi, finis] = [monNom(), groupe.jeu.finis(finie)];
    const dits = finisDe(groupe.commun.finis, moi);
    if (groupe.envoiFinis || finis.every((f) => dits.includes(f))) return;
    groupe.envoiFinis = true;
    ecrireCommun((b) => avecFinis(b, moi, finis)).then(() => { groupe.envoiFinis = false; });
}

/** Leader : toute l'équipe passe au niveau `id` ; chacun suit en voyant l'état partagé. Rend 'echec' si ce n'est pas écrit. */
export const passerAuNiveauEnGroupe = (id) => ecrireCommun((b) => passerEquipeAuNiveau(b, {
    niveau: id, finie: groupe.mission?.fini ? groupe.mission.mission.id : null,
}));

/** L'équipe vient de changer de niveau (#684) : la mission en cours se lit dans le voyage de ce niveau. */
export function relireMission() {
    if (!groupe.actif) return;
    suivreMission(groupe.partie.etat());
    majConsignes();
}

/**
 * Hôte : niveau de la partie, vu par toute l'équipe ; `figer` : il ne change plus. Un envoi à la fois ; un choix remplacé
 * avant son tour n'est pas envoyé. Rejette l'erreur de la librairie (`DIFFICULTE_FIGEE`…).
 */
let envoiNiveau = Promise.resolve();
let dernierEnvoi = 0;
export function reglerNiveau(id, { figer = false } = {}) {
    const n = ++dernierEnvoi;
    envoiNiveau = envoiNiveau.catch(() => {}).then(() => (figer || n === dernierEnvoi
        ? groupe.partie.regler({ difficulte: id, ...(figer ? { figer: true } : {}) }) : null));
    return envoiNiveau;
}

/** Mon rang dans le groupe (0 : le premier ; 0 en jouant seul). */
export function monRang() {
    return groupe.actif ? Math.max(0, membres().findIndex((m) => m.moi)) : 0;
}

/** Ma couleur dans le groupe (1 à 6), ou null en jouant seul. */
export function maCouleur() {
    return groupe.actif ? membres().find((m) => m.moi)?.couleur ?? null : null;
}

/**
 * Prépare l'entrée en partie. `jeu` : branchements de main.js. Rend `seul` (rien à faire : le joueur joue seul),
 * `groupe` (la partie de voyage reprend après un rechargement) ou `entree` (les écrans communs sont affichés).
 */
export function brancherGroupe(jeu, interactif) {
    groupe.jeu = jeu;
    groupe.partie = preparerPartie(interactif);
    if (groupe.branche) return; // un autre joueur arrive après une session perdue (#671) : même partie, déjà suivie
    groupe.branche = true;
    groupe.partie.onChange(surChangement);
    groupe.partie.onEtatPartage(({ etat }) => surCommun(etat));
}

/**
 * Partie retrouvée par `partie.reprendre()` : une partie de voyage ? En cours (variante `VOYAGE`) : on y entre. Dans
 * le lobby : c'est la salle d'attente d'un voyage à plusieurs (la variante n'est posée qu'au lancement ; une mission
 * solo démarre aussitôt créée), on la réaffiche.
 */
export function reprendreGroupe(etat) {
    if (etat?.etape === 'lobby') {
        afficherEntree();
        return true;
    }
    if (!estVoyage(etat) || etat.etape !== 'en_cours') return false;
    entrerEnGroupe();
    return true;
}

/**
 * Écrans communs d'entrée en partie (créer, rejoindre, jouer seul, salle d'attente), en pleine page, avec la
 * présentation du voyage dessous au premier choix. `seul()` : « Jouer seul » (le voyage solo, sans partie).
 * `depuisLeJeu` : demandés par le joueur depuis son voyage (#786), une mission en cours attend, et le lien qui a pu ouvrir la page ne compte plus.
 */
export function afficherEntree({ seul = groupe.jeu.seul, depuisLeJeu = false } = {}) {
    groupe.entree ??= api.multijoueur.entree(groupe.partie, {
        // « Lancer la partie » (créateur) : la partie de voyage, sans épreuve (missions à plusieurs : partie 2)
        lancer: (p) => p.demarrer(VOYAGE),
        seulChoisi: () => {
            retirerEntree();
            mettreEnReserve(false);
            seul();
        },
    });
    retirerEntree();
    if (depuisLeJeu) {
        mettreEnReserve(true);
        groupe.entree.retour(); // le choix, sans le message d'un essai d'avant
    }
    const zone = el('div', { class: 'wt-entree' });
    const presentation = el('section', { class: 'nv-panneau wt-entree__presentation' },
        el('p', {}, 'Voyage seul, ou à plusieurs (jusqu’à 8), chacun sur son appareil : les voyageurs se voient explorer et partent ensemble vers la destination suivante.'));
    app.classList.add('wt-app--entree');
    app.replaceChildren(zone, presentation);
    const retirerVue = groupe.entree.afficher(zone);
    const suivre = (vue) => { presentation.hidden = vue.ecran !== 'choix'; };
    const arret = groupe.entree.onChange(suivre);
    suivre(groupe.entree.modele());
    groupe.retirerEntree = () => { retirerVue(); arret(); app.classList.remove('wt-app--entree'); };
    // Lien partagé (`?nvgroupe=<code>`) : directement dans la salle d'attente
    if (!depuisLeJeu) groupe.entree.demarrer().catch((e) => console.warn('Entrée par le lien :', e));
}

function retirerEntree() {
    groupe.retirerEntree?.();
    groupe.retirerEntree = null;
}

function surChangement(etat, avant) {
    // Partie fermée par le serveur pendant une veille (#609), en mission seul : la mission s'arrête
    if (!groupe.actif && etat.fermee && !avant?.fermee) groupe.jeu.missionFermee();
    if (!estVoyage(etat) && !groupe.actif) return;
    if (!groupe.actif && etat.etape === 'en_cours' && estVoyage(etat)) {
        entrerEnGroupe();
        return;
    }
    if (!groupe.actif) return;
    if (etat.etape === 'terminee' || etat.etape === 'hors') {
        finirGroupe(etat.exclu ? 'Tu as été retiré de la partie : tu continues le voyage seul.'
            : etat.fermee ? 'La partie à plusieurs s’est arrêtée pendant ton absence : tu continues le voyage seul.'
            : 'La partie à plusieurs est terminée : tu continues le voyage seul.');
        return;
    }
    const { statuts, evenements } = suivreStatuts(groupe.statuts, etat);
    groupe.statuts = statuts;
    groupe.jeu.niveau(); // après les présents (#697), avant la mission : elle se lit dans le voyage du niveau de la partie
    groupe.jeu.verrous();
    if (evenements.length) {
        annoncer(evenements.map(texteEvenement).join(' '));
        // Un joueur est parti : les présents restants sont peut-être tous prêts (l'arbitre seul écrit)
        if (groupe.commun.prets && groupe.partie.arbitre() === etat.moi) {
            const depuis = groupe.jeu.destination();
            ecrireCommun((b) => departSiTousPrets(b, { depuis, presents: nomsPresents(membres()), nombreDestinations: groupe.jeu.voyage().length }));
        }
    }
    groupe.jeu.equipe();
    suivreMission(etat);
    activerSuite(); // le leader a pu changer, ou l'écriture échouer
    annoncerFinis(); // d'ordinaire déjà dits : redit si l'écriture avait échoué
    majConsignes();
}

/**
 * Mission de l'équipe d'après l'état de la partie : le jeu suit l'étape en cours, les indices et les explications
 * communs ; à la fin de l'épreuve (une fois par épreuve), la mission est réussie chez chacun (XP pour chacun).
 */
function suivreMission(etat) {
    const m = missionDuGroupe(groupe.jeu.voyage(), etat);
    const avant = groupe.mission;
    groupe.mission = m;
    // Finie pendant une veille, la suivante déjà lancée (#769) : comptée et fêtée d'abord
    const manquee = finManquee(avant, m, groupe.finies);
    if (manquee) finir(manquee);
    if (m && !m.fini) groupe.suivies.add(m.rang);
    if (m && avant?.rang !== m.rang && !m.fini) {
        if (groupe.entre) groupe.jeu.nouvelleMission(m.mission);
        annoncer(`${groupe.entre ? 'Nouvelle mission pour l’équipe' : 'Mission de l’équipe'} : ${m.mission.titre}. Étape ${m.etape + 1} : ${m.mission.etapes[m.etape].consigne}.`);
    } else if (m && avant?.rang === m.rang && m.etape > avant.etape && !m.fini) {
        // Étape réglée par un coéquipier (ou par moi) : la suivante pour toute l'équipe
        const { joueur: par, passee } = m.resolus.get(m.etape - 1) ?? {};
        const qui = par && par !== etat.moi ? `${par} a ${passee ? 'passé' : 'réussi'} l’étape ${m.etape}. ` : '';
        if (qui) groupe.jeu.nouvelle({ type: 'etape', joueur: par, passee });
        annoncer(`${qui}Étape ${m.etape + 1} : ${m.mission.etapes[m.etape].consigne}.`);
    } else if (m && avant?.rang === m.rang && m.etape === avant.etape && !m.fini) {
        // Indice révélé à l'équipe (#530) : annoncé à chacun, avec qui l'a demandé
        const nouveaux = m.indicesPar.slice(avant.indicesPar?.length ?? 0);
        if (nouveaux.length) annoncer(nouveaux.map((i) => `${titreDeLIndice(i, etat.moi)}, −5 XP chacun : ${i.texte}`).join(' '));
        for (const i of nouveaux) if (i.joueur !== etat.moi) groupe.jeu.indiceRecu({ titre: titreDeLIndice(i, etat.moi), texte: i.texte, joueur: joueurDeLEquipe(i.joueur) });
    }
    // Fin d'abord : un panneau d'étape ouvert y lit la dernière étape réglée
    if (m?.fini && !groupe.finies.has(m.rang)) finir(m);
    groupe.jeu.mission(m && !m.fini ? m : null);
}

/** Fin de la mission `m`, traitée une fois par épreuve. */
function finir(m) {
    groupe.finies.add(m.rang);
    groupe.envoiFin = Promise.resolve(groupe.jeu.missionFinie(m)).catch(() => null);
    annoncerFinis(m.mission.id);
}

/** Mission proposée, et consignes d'équipe du HUD (« 2/3 prêts », indice), avec leurs boutons. */
function majConsignes() {
    if (!groupe.actif) return;
    const titre = (id) => missionsDuVoyage(groupe.jeu.voyage()).find((m) => m.id === id)?.titre ?? null;
    const m = groupe.mission;
    const sansIndice = Boolean(m) && groupe.sansIndice === `${m.rang}:${m.etape}`;
    const lignes = consignesDeLEquipe({ commun: groupe.commun, membres: membres(), mission: m, maintenant: horloge(), sansIndice, compagnon: groupe.jeu.compagnon() !== null });
    const proposee = propositionALEquipe({ commun: groupe.commun, membres: membres(), mission: m, titre });
    groupe.jeu.proposition(proposee && { ...proposee, actions: { lancer: lancerProposition, refuser: () => ecrireCommun(sansProposition) } });
    groupe.aide = suivreAide(groupe.aide, m, membres().find((j) => j.moi)?.nom);
    groupe.jeu.consignes(lignes.map((l) => ({
        texte: l.texte,
        boutons: l.actions.map((a) => BOUTONS[a]),
        repli: l.aide ? { replie: groupe.aide.repliee, basculer: basculerAide } : null,
    })));
    // Compte à rebours du départ forcé (leader) : rafraîchi chaque seconde tant qu'il y a des « prêts »
    clearTimeout(groupe.rebours);
    if (groupe.commun.prets) groupe.rebours = setTimeout(majConsignes, 1000);
}

/** Croix et bouton « Aide » des consignes (#592) : chez ce joueur seulement, rien n'est envoyé à l'équipe. */
function basculerAide() {
    groupe.aide = { ...groupe.aide, repliee: !groupe.aide.repliee };
    majConsignes();
}

const horloge = () => (typeof api.horloge?.maintenant === 'function' ? api.horloge.maintenant() : Date.now());

/** Boutons des consignes d'équipe : texte et action. */
const BOUTONS = {
    pret: { texte: 'Je suis prêt', action: () => etrePret() },
    forcer: { texte: 'Partir maintenant', action: () => partirEnGroupe() },
    indice: { texte: 'Indice · −5 XP', action: () => indiceDeLEquipe() },
};

/**
 * « Indice » des consignes (#530) : l'indice suivant de l'étape en cours de la mission de l'équipe, demandé par ce joueur.
 * Le serveur le compte une fois et le publie à l'équipe (`x-navinum.epreuve.indices.equipe`) : il arrive à chacun par
 * l'état de la partie (suivreMission()). Plus d'indice : le bouton disparaît pour cette étape.
 * `demande` (indicesDeLEquipe()) : ce que le joueur voyait en le demandant au compagnon (#691). Un indice arrivé depuis est rendu sans
 * en payer un autre. Rend { texte, joueur? }, null (plus d'indice), ou undefined (rien demandé, ou échec déjà affiché).
 */
export async function indiceDeLEquipe(demande = null) {
    const m = missionDeLEquipe();
    if (!m || groupe.indiceEnCours) return undefined;
    if (demande) {
        if (demande.cle !== `${m.rang}:${m.etape}`) return undefined;
        const arrive = m.indicesPar[demande.vus];
        if (arrive) return arrive;
    }
    groupe.indiceEnCours = true;
    let r;
    try {
        r = await demanderIndice(m.etape);
        // Plus d'indice (celui-ci était le dernier, ou il n'y en a plus) : le bouton disparaît pour cette étape
        if (!r || r.reste === 0) groupe.sansIndice = `${m.rang}:${m.etape}`;
        if (!r && !demande) annoncer('Pas d’autre indice pour cette étape.');
    } catch (e) {
        console.warn('Indice non reçu :', e);
        groupe.jeu.message('Indice non reçu', e?.code ? erreurs.decrire(e).message : 'Vérifie la connexion, puis réessaie.');
    } finally {
        groupe.indiceEnCours = false;
    }
    majConsignes();
    return r;
}

/** Indices de l'étape en cours de la mission de l'équipe : { cle, vus, textes (« Indice de Léa : … »), reste (null : inconnu) }, ou null sans mission. */
export function indicesDeLEquipe() {
    const m = missionDeLEquipe();
    if (!m) return null;
    const cle = `${m.rang}:${m.etape}`;
    return { cle, vus: m.indicesPar.length, textes: m.indicesPar.map((i) => `${titreDeLIndice(i, monNom())} : ${i.texte}`), reste: groupe.sansIndice === cle || m.plusDIndice ? 0 : m.indicesPar.at(-1)?.reste ?? null };
}

/** Ce que l'équipe a trouvé pour l'étape en cours (#691), RIEN_TROUVE sans mission ; null hors groupe. */
export function trouvaillesDeLEquipe(brut = groupe.brut) {
    if (!groupe.actif) return null;
    const m = missionDeLEquipe();
    return m ? lireTrouvailles(brut, m) : RIEN_TROUVE;
}

/** Objets de mission trouvés par l'équipe depuis le début de la partie (#770) : { [cleObjet()]: nom } ; vide hors groupe. */
export const trouvesDeLEquipe = () => (groupe.actif ? lireTrouves(groupe.brut) : {});

/**
 * Dit à l'équipe ce que j'ai trouvé : { objets, lieu, refuses, ou } (avecTrouvailles()). Déjà su, ou déjà en route : aucun appel. La promesse
 * rendue attend l'écriture, réussie ou non. Entre deux missions, seuls les objets `avance` sont dits (avecTrouvesDAvance(), #811).
 */
export async function partagerTrouvailles({ avance = [], ...trouve }) {
    const m = missionDeLEquipe();
    if (!groupe.actif || (!m && !avance.length)) return;
    const quoi = m ? { rang: m.rang, etape: m.etape, moi: monNom(), ...trouve } : { moi: monNom(), ids: avance, ou: trouve.ou };
    const avec = m ? avecTrouvailles : avecTrouvesDAvance;
    const cle = JSON.stringify(quoi);
    if (groupe.trouvaille === cle) return;
    try {
        avec(groupe.brut, quoi);
    } catch (e) {
        if (e instanceof RienAEcrire) return;
        throw e;
    }
    groupe.trouvaille = cle;
    await ecrireCommun((b) => avec(b, quoi));
    if (groupe.trouvaille === cle) groupe.trouvaille = null;
}

/** Un vote attend ce joueur ou l'équipe (#691) : départ vers la destination suivante, mission proposée au leader. */
export const voteEnCours = () => groupe.actif && Boolean(groupe.commun.prets || (groupe.commun.proposition && suisLeader()));

/**
 * Mission proposée à l'équipe (« Accepter » d'un PNJ) : le leader la lance aussitôt, un autre joueur l'écrit dans l'état
 * partagé pour le leader. Rend un message d'erreur à montrer, ou null.
 */
export async function proposerMission(mission) {
    if (suisLeader()) return lancerMission(mission);
    const moi = membres().find((m) => m.moi);
    if (await ecrireCommun((b) => avecProposition(b, mission.id, moi?.nom ?? '')) === 'echec') return 'Vérifie la connexion, puis réessaie.';
    annoncer(`Mission proposée à l’équipe : ${mission.titre}.`);
    return null;
}

/** Leader : la mission proposée est lancée. */
async function lancerProposition() {
    const id = groupe.commun.proposition?.mission;
    const mission = missionsDuVoyage(groupe.jeu.voyage()).find((m) => m.id === id);
    if (!mission) return;
    const erreur = await lancerMission(mission);
    if (erreur) groupe.jeu.message('Mission non lancée', erreur);
}

/**
 * Leader : nouvelle épreuve de la partie de voyage pour la mission (la variante reste `VOYAGE` ; la mission se lit dans
 * la clé de l'épreuve). La précédente doit être finie (`EPREUVE_EN_COURS`). Rend un message d'erreur, ou null.
 */
async function lancerMission(mission) {
    const finie = groupe.mission?.fini ? groupe.mission.mission.id : null;
    if (groupe.mission && !groupe.mission.fini) return `Finis d’abord la mission en cours : « ${groupe.mission.mission.titre} ».`;
    try {
        // Mes XP de la mission finie d'abord : après epreuveSuivante(), son score repart de zéro (#467)
        await groupe.envoiFin;
        await groupe.partie.epreuveSuivante(cleEpreuve(mission), { variante: VOYAGE });
    } catch (e) {
        console.warn('Mission non lancée :', e);
        return e?.code ? erreurs.decrire(e).message : 'Vérifie la connexion, puis réessaie.';
    }
    ecrireCommun((b) => missionLancee(b, finie));
    return null;
}

/** Le panneau d'étape n'a plus reçu d'indice (#530) : plus de bouton « Indice » dans les consignes pour cette étape. */
export function sansAutreIndice() {
    const m = missionDeLEquipe();
    if (!m) return;
    groupe.sansIndice = `${m.rang}:${m.etape}`;
    majConsignes();
}

/** Le nom du leader, ou null. */
export const nomDuLeader = () => (groupe.actif ? membres().find((m) => m.leader)?.nom ?? null : null);

/** La mission de l'équipe en cours (pas finie), ou null. */
export const missionDeLEquipe = () => (groupe.actif && groupe.mission && !groupe.mission.fini ? groupe.mission : null);

/** Missions déjà faites par l'équipe dans cette partie (identifiants), ou null hors groupe : voir suiviDesOffres() (#503). */
export const faitesEnGroupe = () => (groupe.actif ? missionsDeLEquipe(groupe.commun, groupe.mission) : null);

/** Les mêmes, sans celle qui vient de finir : une mission déjà là a été refaite (#684). */
export const dejaFaitesEnGroupe = () => (groupe.actif ? groupe.commun.faites : null);

/** L'épreuve de rang `rang` a-t-elle été jouée devant ce joueur (pas retrouvée déjà finie au rechargement) ? */
export const missionSuivie = (rang) => groupe.suivies.has(rang);

/** Mon « prêt » pour la destination suivante (tous prêts : l'équipe part). */
function etrePret() {
    const depuis = groupe.jeu.destination();
    const moi = groupe.partie.etat().moi;
    return ecrireCommun((b) => marquerPret(b, {
        depuis, moi, presents: nomsPresents(membres()), nombreDestinations: groupe.jeu.voyage().length, maintenant: horloge(),
    }));
}

/** La partie de voyage commence (ou reprend) : on lit la destination du groupe, puis on y entre. */
async function entrerEnGroupe() {
    if (groupe.actif) return;
    groupe.actif = true;
    groupe.id = groupe.partie.etat().groupe;
    groupe.jeu.niveau();
    retirerEntree();
    groupe.statuts = suivreStatuts(new Map(), groupe.partie.etat()).statuts;
    if (!groupe.positions) {
        groupe.positions = groupe.partie.positions({ type: TYPE_POSITION, battement: 3000 });
        groupe.positions.onPosition(({ joueur, donnees }) => recevoirPosition(joueur, donnees));
        groupe.partie.onSignal(({ joueur, type, donnees, moi }) => {
            const lecture = type === TYPE_LECTURE && !moi && groupe.actif ? lireLecture(donnees) : null;
            if (lecture) noterLecture(joueur, lecture);
        });
    }
    try {
        surCommun((await groupe.partie.etatPartage.lire()).etat);
    } catch (e) {
        console.warn('État du voyage non lu :', e);
    }
    annoncerFinis();
    // Mon avatar pour la liste de l'équipe des autres (#404 : la partie ne le porte pas)
    const reglages = groupe.jeu.avatar();
    const envoi = reglages ? ecrireCommun((b) => avecAvatar(b, groupe.partie.etat().moi, reglages)) : null;
    // Ma tenue sur la photo souvenir (#653) : la tenue seule, jamais le genre
    Promise.all([groupe.jeu.tenue(), envoi]).then(([tenue]) => {
        if (!groupe.actif) return;
        // Vérifié avant sur l'état connu : pour la plupart des joueurs, aucun appel
        const moi = groupe.partie.etat().moi;
        if (lireTenue(groupe.commun.tenues[moi]) !== tenue) ecrireCommun((b) => avecTenue(b, moi, tenue));
    });
    clearInterval(groupe.minuteur);
    groupe.minuteur = setInterval(battement, VERIFIER_VIE);
    groupe.jeu.entrer(groupe.commun.destination);
    // Reprise en pleine mission : l'étape, les indices et les explications communs reviennent avec l'état
    suivreMission(groupe.partie.etat());
    groupe.entre = true;
    activerSuite();
    majConsignes();
}

/** Battement : l'arbitre seul écrit l'état partagé toutes les 5 min (sinon le serveur abandonne la partie à 15 min). */
function battement() {
    if (!groupe.actif || groupe.partie.arbitre() !== groupe.partie.etat().moi) return;
    ecrireCommun((b) => avecVie(b, Date.now()));
}

function surCommun(brut) {
    if (!groupe.actif) return;
    const avant = groupe.commun;
    const trouveAvant = trouvaillesDeLEquipe();
    const trouvesAvant = JSON.stringify(trouvesDeLEquipe());
    groupe.brut = brut ?? null;
    groupe.commun = lireVoyageCommun(brut, groupe.jeu.voyage().length);
    groupe.suiviPhoto?.();
    if (JSON.stringify(avant.avatars) !== JSON.stringify(groupe.commun.avatars)) groupe.jeu.equipe();
    if (JSON.stringify(avant.finis) !== JSON.stringify(groupe.commun.finis)) {
        groupe.jeu.niveau();
        groupe.jeu.verrous();
    }
    // La proposition d'un autre joueur : annoncée (le leader la lance depuis sa carte)
    const p = groupe.commun.proposition;
    if (p && p.mission !== avant.proposition?.mission && p.par !== groupe.partie.etat().moi) {
        const titre = missionsDuVoyage(groupe.jeu.voyage()).find((m) => m.id === p.mission)?.titre;
        if (titre) annoncer(`${p.par} propose la mission « ${titre} ».${suisLeader() ? ' Boutons Lancer pour l’équipe et Plus tard.' : ''}`);
    }
    if (avant.proposition && p?.mission !== avant.proposition.mission) groupe.jeu.propositionRetiree(avant.proposition.mission, Boolean(p));
    const trouve = trouvaillesDeLEquipe();
    const nouvelle = nouvelleTrouvaille(trouveAvant, trouve, groupe.partie.etat().moi);
    if (nouvelle) groupe.jeu.nouvelle(nouvelle);
    if (avant.faites.length !== groupe.commun.faites.length || JSON.stringify(trouve) !== JSON.stringify(trouveAvant)
        || JSON.stringify(trouvesDeLEquipe()) !== trouvesAvant) groupe.jeu.offres();
    // Un coéquipier est prêt à partir : annoncé (le compteur est dans le HUD)
    const nouveaux = (groupe.commun.prets?.noms ?? []).filter((n) => !(avant.prets?.noms ?? []).includes(n) && n !== groupe.partie.etat().moi);
    if (nouveaux.length) annoncer(`${nouveaux.join(', ')} ${nouveaux.length > 1 ? 'sont prêts' : 'est prêt'} à partir.`);
    // Qui suit un lead part avec lui (#781)
    const moi = groupe.partie.etat().moi;
    const prets = groupe.commun.prets?.noms ?? [];
    if (prets.includes(leadSuivi()?.nom) && !prets.includes(moi) && !groupe.pretEnCours) {
        groupe.pretEnCours = true;
        etrePret().finally(() => { groupe.pretEnCours = false; });
    }
    // L’équipe part vers la destination suivante (tous prêts, ou départ forcé) : chacun suit
    if (groupe.commun.destination !== groupe.jeu.destination()) groupe.jeu.suivre(groupe.commun.destination);
    // Le leader a fait passer l'équipe au niveau suivant (#684)
    if (niveauPropose()) groupe.jeu.suivreNiveau();
    majConsignes();
}

function recevoirPosition(joueur, donnees) {
    if (!groupe.actif) return;
    const p = lirePosition(donnees, groupe.jeu.limites());
    if (!p) return;
    if (!groupe.autres.has(joueur)) groupe.autres.set(joueur, { suivi: creerSuivi(), destination: p.destination, scene: p.scene });
    const autre = groupe.autres.get(joueur);
    if (!memeLieu(p, autre)) autre.suivi.oublier();
    autre.destination = p.destination;
    autre.scene = p.scene;
    const lecture = groupe.lectures.get(joueur);
    if (!lecture?.entre || lecture.destination !== p.destination) noterLecture(joueur, { destination: p.destination, entre: true });
    autre.recue = performance.now();
    autre.suivi.recevoir(p, autre.recue);
}

/* ------------------------------------------------------------------------------------------------------------
 * Écran de chargement et tutoriel (#581, src/logique/lecture.js) : chacun lit à son rythme, sans attendre les autres
 * ---------------------------------------------------------------------------------------------------------- */

function noterLecture(joueur, lecture) {
    groupe.lectures.set(joueur, lecture);
    groupe.jeu.lecture();
}

/**
 * Sur l'écran de chargement : dit à l'équipe où j'en suis, `{ ecran, total }` (ecran 0 : fini ; total 0 : rien à lire), et le
 * répète ; null : je l'ai quitté (mes positions disent alors que je suis entré). Sans effet hors groupe.
 */
export function direMaLecture(lecture) {
    clearInterval(groupe.minuteurLecture);
    if (!lecture || !groupe.actif) return;
    const dire = () => groupe.partie.signaler(TYPE_LECTURE, encoderLecture({ ...lecture, destination: groupe.jeu.destination() }));
    dire();
    groupe.minuteurLecture = setInterval(dire, REPETER_LECTURE);
}

/** Où en sont mes coéquipiers dans cette destination, en une ligne ; '' : rien à dire, ou hors groupe. */
export const lectureDeLEquipe = () => (groupe.actif ? texteLecture(membres(), groupe.lectures, groupe.jeu.destination()) : '');

/* ------------------------------------------------------------------------------------------------------------
 * Ferry-boat de l'équipe (#527, src/logique/ferry.js) : un bateau pour tous, dans l'état partagé
 * ---------------------------------------------------------------------------------------------------------- */

/** Horloge commune de la partie (ms), celle des départs du ferry-boat. */
export const horlogeCommune = () => horloge();

/** Mon nom dans la partie (null hors groupe). */
export const monNom = () => (groupe.actif ? groupe.partie.etat().moi : null);

/** Ferry de l'équipe en cours ou fini (lireFerryCommun()), pour le ferry `ferry` de la destination jouée ; null sinon. */
export const ferryDuGroupe = (ferry) => (groupe.actif ? lireFerryCommun(groupe.brut, ferry, groupe.jeu.destination()) : null);

const ecrireFerry = (fn, ferry, autres = {}) => ecrireCommun((b) => fn(b, {
    ferry, moi: monNom(), maintenant: horloge(), destination: groupe.jeu.destination(), ...autres,
}));

/**
 * « Monter à bord » à plusieurs : lance le bateau (départ dans quelques secondes, jusqu'à l'arrêt `vers` d'une ligne,
 * #555) ou y prend place. Rend l'issue de
 * l'écriture (#535) : 'ecrit', 'rien' (l'état avait changé : déjà parti, complet, déjà à bord) ou 'echec' (pas
 * écrit : réseau, serveur), que la bulle affiche (src/logique/ferry.js issueEmbarquement()).
 */
export const monterAuFerry = (ferry, depuis, vers = null) => groupe.partie.etatPartage.modifier((b) => embarquerCommun(b, {
    ferry, moi: monNom(), maintenant: horloge(), destination: groupe.jeu.destination(), depuis, vers,
})).then((r) => {
    surCommun(r?.etat);
    return 'ecrit';
}).catch((e) => {
    if (e instanceof RienAEcrire) return 'rien';
    console.warn('Embarquement non écrit :', e);
    return 'echec';
});
/** « Partir » (le lanceur) : le bateau part sans attendre. */
export const partirAuFerry = (ferry) => ecrireFerry(partirCommun, ferry);
/** « Passer » (le lanceur) : tout le bateau accélère jusqu'à l'arrêt (#676). Rend 'echec' si ce n'est pas écrit. */
export const passerAuFerry = (ferry) => ecrireFerry(passerCommun, ferry);

/** Point de sortie : je suis prêt à partir (tous prêts : l'équipe part ; sinon « 2/3 prêts »). */
export const pretAPartir = () => etrePret();

/** Tout le groupe part vers la destination suivante (départ forcé par le leader ; chacun suit en voyant l'état partagé). */
export function partirEnGroupe() {
    const depuis = groupe.jeu.destination();
    return ecrireCommun((b) => partirEnsemble(b, depuis, groupe.jeu.voyage().length));
}

/** Nouvelle destination chargée : les positions reçues ailleurs ne valent plus. */
export function oublierPositions() {
    for (const autre of groupe.autres.values()) autre.suivi.oublier();
}

/** Source des autres joueurs pour le monde 3D (`monde.suivreAutres`) : ceux de ma destination et de ma scène, interpolés. */
export function autresJoueurs(maintenant) {
    if (!groupe.actif) {
        groupe.vus = [];
        return groupe.vus;
    }
    const ici = { destination: groupe.jeu.destination(), scene: groupe.jeu.scene() };
    groupe.vus = [];
    for (const m of membres()) {
        const autre = groupe.autres.get(m.nom);
        if (m.moi || !autre || !memeLieu(autre, ici)) continue;
        const p = autre.suivi.position(maintenant);
        if (!p) continue;
        groupe.vus.push({
            ...p, nom: m.nom, initiale: m.initiale, couleur: teinteDuJoueur(m.couleur), rang: m.couleur, estompe: m.statut === 'parti',
            apparence: groupe.jeu.apparence?.(m.avatar) ?? null, // tête de son avatar (#519)
        });
    }
    return groupe.vus;
}

/** Coéquipiers vus dans ma destination à la dernière image (autresJoueurs()) : carte et « Aller près de » (#529). */
export const coequipiersVus = () => (groupe.actif ? groupe.vus : []);

/** Après chaque image : ma position aux autres, et les noms au-dessus des autres (projetés par le monde). */
export function apresImage(monde, ecran) {
    if (!groupe.actif) return;
    groupe.positions.envoyer(encoderPosition(monde.etat, groupe.jeu.destination(), groupe.jeu.scene()));
    ecran.noms(groupe.vus.filter((v) => !v.parti).map((v) => ({ // `parti` : dans un aller-retour (#866, main.js passagersABord())
        nom: v.nom, initiale: v.initiale, couleur: v.rang, estompe: v.estompe, ecran: monde.projeter({ x: v.x, y: (v.y ?? monde.sol(v.x, v.z)) + HAUTEUR_NOM, z: v.z }),
    })));
}

/* ------------------------------------------------------------------------------------------------------------
 * Messages vocaux (`api.voix`) : maintenir « Parler » ; coupés en mode borne (le jeu n'entre pas à plusieurs) ou par
 * le musée (`vocal: false` : le bouton disparaît, état `disponible`).
 * ---------------------------------------------------------------------------------------------------------- */

function voixDuGroupe() {
    if (!groupe.voix && groupe.actif && typeof api.voix?.pour === 'function') {
        groupe.voix = api.voix.pour(groupe.partie);
        groupe.voix.onEtat((v) => groupe.jeu.voix(v));
        groupe.voix.onErreur((info) => groupe.jeu.avertir(info?.message ?? 'Message vocal non envoyé.'));
    }
    return groupe.voix;
}

/**
 * Branche les boutons vocaux de l'écran (à chaque destination) : `parler` (maintenu),
 * `ecouter` (lecture bloquée par le navigateur). Rend la fonction qui les débranche.
 */
export function brancherVoix({ parler, ecouter }) {
    const voix = voixDuGroupe();
    if (!voix) return () => {};
    const debrancher = voix.brancher(parler);
    ecouter.onclick = () => voix.ecouter();
    groupe.jeu.voix(voix.etat());
    return debrancher;
}

function fermerVoix() {
    groupe.voix?.annuler();
    groupe.voix?.fermer();
    groupe.voix = null;
}

/**
 * « Quitter le groupe » (menu, #532) : départ voulu de la partie de voyage (plus de reprise), le joueur continue seul.
 */
export async function quitterGroupe() {
    if (!groupe.actif) return;
    finirGroupe('Tu as quitté le groupe : tu continues le voyage seul.');
    await groupe.partie.quitter().catch((e) => console.warn('Groupe non quitté :', e));
}

/** La partie de voyage s'arrête (terminée, abandonnée, exclu) : le joueur continue seul. */
function finirGroupe(message) {
    groupe.actif = false;
    groupe.entre = false;
    clearInterval(groupe.minuteur);
    clearTimeout(groupe.rebours);
    direMaLecture(null);
    groupe.lectures.clear();
    fermerVoix();
    // Rien de cette partie ne vaut pour la suivante, dans la même page (#503) : ses épreuves recommencent au rang 1
    groupe.finies.clear();
    groupe.suivies.clear();
    groupe.statuts = new Map();
    groupe.commun = lireVoyageCommun(null, 1);
    groupe.brut = null;
    groupe.sansIndice = null;
    groupe.trouvaille = null;
    groupe.envoiFinis = false;
    groupe.suiteDite = false;
    groupe.mission = null;
    groupe.jeu.mission(null);
    groupe.jeu.consignes([]);
    groupe.jeu.proposition(null);
    groupe.aide = AIDE_DEPLIEE;
    groupe.positions?.oublier();
    groupe.autres.clear();
    groupe.vus = [];
    groupe.jeu.fin(message);
}
