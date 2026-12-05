/*
 * « Les Archives oubliées » : salle isométrique avec Phaser 3, en solo (phase 1, #260, mode entraînement) ou en
 * équipe de 2 à 8 joueurs qui se voient bouger (phase 2, #261), avec les énigmes de la mission (phase 3, #262).
 *
 * Organisation :
 * - src/monde/ : la logique du monde (projection, carte Tiled, collisions, profondeur, commandes, objets, caméra), en
 *   fonctions pures sans DOM ni Phaser, testées par `npm test` ;
 * - src/reseau/ : la logique du multijoueur (interpolation des autres joueurs, envoi des positions, signaux
 *   prédéfinis, équipe, chronomètre commun), en fonctions pures testées par `npm test` ;
 * - src/enigmes/ : les énigmes, pilotées par la configuration (un affichage par type générique : code, choix, ordre,
 *   association, zone), logique testée par `npm test` ;
 * - src/scenes/ : Phaser (dessin de la salle et du personnage), chargé à la demande ;
 * - src/interface/ : commandes de la page (clavier, joystick virtuel) ;
 * - src/main.js (ce fichier) : les écrans HTML et le lien avec Navinum.
 *
 * Navinum, uniquement par la librairie @navinum/api (aucun fetch ni stockage direct, vérifié par la CI) :
 * configuration (fiches des objets, énigmes sans leurs secrets, vitesse, durée), joueur, bandeau, événements de jeu
 * (XP), équipe (`api.multijoueur` : l'hôte crée un groupe privé et partage son code ou son lien, puis lance la
 * partie), positions et signaux (`partie.signaler`), présence, chronomètre commun (`api.horloge`, échéance de
 * l'épreuve), énigmes vérifiées par le serveur (`partie.verifier`, dépendances, validation à deux, indices
 * progressifs `partie.indice`, indices répartis `partie.onPart` / `partager`). Pas de pause : le jeu se joue en direct
 * à plusieurs (décision du porteur) ; aucune action n'est donc déclarée au bandeau.
 */
import './styles.css';
import { annoncer, el, remplacer } from './affichage/dom.js';
import { listeEnigmesObjet, listeEquipe, listeMiens, vueEnigme } from './enigmes/affichage.js';
import { indicesEquipe, indicesPour, mesIndices } from './enigmes/indices.js';
import { alerteEntre, bilan, debriefing, formaterDuree, lireEnigmes, lireMission, nouveautes, progression } from './enigmes/mission.js';
import { encoderReponse, messageVerification } from './enigmes/reponses.js';
import { appliquerAttention, suiviAttention } from './interface/attention.js';
import { avecTutorielVu, etapesTutoriel, lireTutoriel, parcours, tutorielVu } from './interface/tutoriel.js';
import { ecouterCommandes } from './interface/commandes.js';
import { fichesDesObjets, suiviExamens } from './monde/interactions.js';
import {
    annonceChrono, autresJoueurs, avatars, changementsPresence, codeLisible, dureeMission, echeance, ecranDe,
    formaterRestant, phrasePresence,
} from './reseau/equipe.js';
import { acces, dansLaPhrase, lireSalles, phrasePorteFermee, phraseSalleExaminee } from './monde/salles.js';
import { creerEmetteur, lirePosition } from './reseau/positions.js';
import { SIGNAUX, creerLimiteur, encoderSignal, lireSignal } from './reseau/signaux.js';
import { TOUCHE_PARLER, boutonParler, debutParole, dernierMessage, dureeLisible, messageErreurVoix, phraseMessageMuet, phraseParole } from './reseau/voix.js';

const { NavinumAPI } = window;
const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
const { erreurs } = NavinumAPI;
const app = document.getElementById('app');
const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** Mission gagnée : temps laissé aux personnages pour sauter de joie avant le bilan (ms ; pose fixe si mouvement réduit). */
const DELAI_VICTOIRE = reduit ? 900 : 1800;
const afficherFps = /[?&]fps\b/.test(window.location.search);

const etat = {
    nom: document.title.split(' — ')[0],
    config: null,
    joueur: null,
    fiches: [],
    suivi: null,
    aPortee: null,
    panneau: null,
    scene: null,
    debut: 0,
    partie: null, // api.multijoueur (créée au démarrage)
    multi: false, // dans la salle avec une équipe
    emetteur: null,
    limiteur: creerLimiteur(),
    repere: false, // en train de poser un repère
    chrono: null,
    finie: false,
    enigmes: [], // énigmes de la configuration (sans leurs secrets)
    ouverte: null, // énigme affichée dans le panneau
    saisies: new Map(), // rang → réponse en cours (gardée d'un rendu à l'autre)
    portraitAccepte: false, // « Jouer quand même » en portrait (#321) : on ne le redemande plus de la visite
    // Boutons qui se signalent quand ils deviennent utiles (#322) ; énigme à deux qui attend un second joueur
    attention: { examiner: suiviAttention(), parler: suiviAttention() },
    attenteConjointe: null, // { objet, rang, expire }
    tutoriel: lireTutoriel({}), // textes du tutoriel (#323, manifeste)
    tuto: null, // tutoriel en cours (parcours des étapes), ou null
    tutoApresBriefing: false, // le tutoriel est proposé à la fermeture du briefing
    arretOrientation: null,
    messages: new Map(), // rang → dernier message de vérification
    part: [], // mes indices répartis (serveur)
    entrainement: false, // « S'entraîner seul » : la partie se lance seule
    voix: null, // messages vocaux de la partie (#293, api.voix), null sans équipe
    arretsVoix: [],
    dernierVocal: null, // dernier message reçu d'un coéquipier, à signaler
    salles: [], // salles de la mission (#263), la première est celle où l'on entre
    salle: null, // salle où est le joueur
    sallesJoueurs: new Map(), // nom → salle où est chaque coéquipier (d'après ses positions)
    sallesExplorees: new Set(),
};

/** Titre d'un objet de la mission (fiche de la configuration), où qu'il soit. */
const titreObjet = (id) => (etat.config?.objets || []).find((f) => f?.id === id)?.titre || id;
/** Titre d'une salle. */
const titreSalle = (id) => etat.salles.find((s) => s.id === id)?.titre ?? id;
/** Coéquipiers dans la même salle que nous (salle inconnue : on les suppose avec nous). */
const memeSalle = (nom) => (etat.sallesJoueurs.get(nom) ?? etat.salles[0]?.id) === etat.salle?.id;

/** Partie avec une épreuve (énigmes vérifiées par le serveur) ? */
const epreuve = () => (etat.multi ? etat.partie?.etat().epreuve ?? null : null);
/** Seul dans la partie (entraînement) : une énigme « à deux » se valide en deux temps. */
const seul = () => (etat.partie?.etat().joueurs.filter((j) => !j.parti).length ?? 1) <= 1;

function afficher(...contenu) {
    app.className = 'nv-conteneur ao-page';
    app.replaceChildren(el('h1', {}, etat.nom), ...contenu.filter(Boolean));
}

function erreurBloquante(e) {
    const { titre, message } = erreurs.decrire(e);
    afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, `${titre} : ${message}`));
}

function evenement(type, donnees) {
    api.gamification.evenement(type, donnees).catch(() => null);
}

// --- Écrans HTML -----------------------------------------------------------------------------------------------------
function aide() {
    return el('ul', { class: 'nv-doux ao-aide' },
        el('li', {}, 'Flèches ou Z Q S D : se déplacer (joystick sur écran tactile).'),
        el('li', {}, 'Entrée ou « Examiner » : examiner l’objet signalé par la loupe ; les énigmes s’y cachent.'),
        el('li', {}, 'I : vos indices et ceux de l’équipe.'));
}

function ecranPseudo() {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
        onsubmit: async (e) => {
            e.preventDefault();
            const pseudo = String(new FormData(e.target).get('pseudo') || '').trim();
            if (!pseudo) return;
            formulaire.querySelector('button').disabled = true;
            try {
                // Borne : joueur créé sur place, rien n'est conservé sur l'appareil
                etat.joueur = await api.auth.connecter({ pseudo, memoriser: false });
                apresIdentification();
            } catch (err) {
                erreurBloquante(err);
            }
        },
    },
    el('label', { class: 'nv-champ' }, el('span', {}, 'Votre nom'),
        el('input', { class: 'nv-saisie', name: 'pseudo', required: true, maxlength: '40', autocomplete: 'off' })),
    el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Jouer'));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

function ecranAccueil(message = null) {
    const invitation = api.multijoueur.codeInvitation();
    afficher(
        message ? el('p', { class: 'nv-alerte', role: 'status' }, message) : null,
        el('section', { class: 'nv-panneau nv-pile' },
            etat.enigmes.length ? el('h2', {}, `Mission : ${etat.mission.titre}`) : null,
            el('p', {}, etat.enigmes.length
                ? `2049. Les Archives ont fermé leurs portes il y a dix ans. Entrez en équipe : ${etat.enigmes.length} énigmes se cachent dans les objets de ses ${etat.salles.length} salles, et les portes ne s’ouvrent qu’au fil des énigmes. Chacun de vous détient une partie des indices : partagez-les !`
                : '2049. Les Archives ont fermé leurs portes il y a dix ans. Entrez en équipe dans les archives : des objets y attendent quelqu’un pour raconter leur histoire.'),
            aide(),
            el('div', { class: 'ao-choix' },
                el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', onclick: creerEquipe }, 'Créer une équipe'),
                el('button', { class: 'nv-bouton nv-bouton--large', onclick: () => ecranRejoindre(invitation) }, 'Rejoindre une équipe'),
                el('button', { class: 'nv-bouton nv-bouton--large', onclick: sEntrainer }, 'S’entraîner seul'))),
    );
    app.querySelector('button')?.focus();
}

/**
 * Entraînement en solo (q32) : avec des énigmes, une partie à un seul joueur, lancée tout de suite (le serveur vérifie
 * les réponses ; un mécanisme à deux se fait en deux temps) ; sans énigme, la salle seule, hors ligne (phase 1).
 */
async function sEntrainer(e) {
    if (!etat.enigmes.length) return entrer();
    e.target.disabled = true;
    etat.entrainement = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // surPartie lance la partie dès le salon
    } catch (err) {
        etat.entrainement = false;
        erreurBloquante(err);
    }
    return undefined;
}

/** Joueur identifié : ouvert par un lien d'invitation, on propose tout de suite d'entrer dans l'équipe. */
function apresIdentification() {
    const invitation = api.multijoueur.codeInvitation();
    return invitation ? ecranRejoindre(invitation) : ecranAccueil();
}

function nomDuJoueur() {
    // Libellé du joueur (son pseudo Navinum), jamais son nom réel
    return etat.joueur?.pseudo || 'Archiviste';
}

function alerteDans(formulaire, err) {
    const { titre, message } = erreurs.decrire(err);
    formulaire.querySelector('.ao-erreur')?.remove();
    formulaire.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur ao-erreur', role: 'alert' }, `${titre} : ${message}`));
}

async function creerEquipe(e) {
    e.target.disabled = true;
    try {
        await etat.partie.creer(nomDuJoueur()); // groupe privé, nom généré ; le salon s'affiche (surPartie)
    } catch (err) {
        erreurBloquante(err);
    }
}

/** Rejoindre une équipe par son code (saisi, ou lu dans le lien d'invitation : `?nvgroupe=`). */
function ecranRejoindre(code = null) {
    const formulaire = el('form', {
        class: 'nv-panneau nv-pile',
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
                alerteDans(formulaire, err);
            }
        },
    },
    el('p', {}, 'Demandez le code de l’équipe à son hôte (6 lettres et chiffres), ou ouvrez le lien qu’il vous a envoyé.'),
    el('label', { class: 'nv-champ' }, el('span', {}, 'Code de l’équipe'),
        el('input', { class: 'nv-saisie ao-code', name: 'code', required: true, maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code || '' })),
    el('div', { class: 'ao-choix' },
        el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-bouton--large' }, 'Rejoindre'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => ecranAccueil() }, 'Retour')));
    afficher(formulaire);
    formulaire.querySelector('input').focus();
}

/** Salon de l'équipe (lobby) : code, lien, joueurs ; l'hôte lance la partie. Redessiné à chaque changement. */
function rendreSalon(e) {
    const lien = etat.partie.lienInvitation();
    const copier = async (ev) => {
        try {
            await navigator.clipboard.writeText(lien);
            ev.target.textContent = 'Lien copié';
            annoncer('Lien d’invitation copié.');
        } catch {
            ev.target.textContent = 'Copie impossible : sélectionnez le lien';
        }
    };
    const joueurs = el('ul', { class: 'ao-equipe' }, e.joueurs.map((j) => el('li', {},
        j.nom, j.leader ? ' (hôte)' : '', j.moi ? ' (vous)' : '',
        !j.moi && e.presents.length && !e.presents.includes(j.nom) ? ' — connexion…' : '')));
    app.className = 'nv-conteneur ao-page';
    remplacer(app,
        el('h1', {}, etat.nom),
        el('section', { class: 'nv-panneau nv-pile', 'aria-labelledby': 'ao-salon-titre' },
            el('h2', { id: 'ao-salon-titre' }, `Équipe « ${e.nomGroupe} »`),
            el('p', {}, 'Code à donner aux autres joueurs : ', el('strong', { class: 'ao-code-equipe' }, codeLisible(e.code))),
            lien ? el('p', { class: 'ao-lien' },
                el('input', { class: 'nv-saisie', readonly: true, value: lien, 'aria-label': 'Lien d’invitation', onfocus: (ev) => ev.target.select() }),
                el('button', { type: 'button', class: 'nv-bouton', onclick: copier }, 'Copier le lien')) : null,
            el('h3', {}, `Joueurs (${e.joueurs.length}${Number.isInteger(e.joueursMax) ? ` / ${e.joueursMax}` : ''})`),
            joueurs,
            e.leader
                ? el('button', { class: 'nv-bouton nv-bouton--principal nv-bouton--large', 'data-cle': 'lancer', onclick: lancerPartie },
                    e.joueurs.length > 1 ? 'Lancer la partie' : 'Lancer la partie (seul pour l’instant)')
                : el('p', { class: 'nv-doux' }, 'L’hôte lance la partie quand tout le monde est là.'),
            el('button', { type: 'button', class: 'nv-bouton', onclick: quitterEquipe }, 'Quitter l’équipe')),
    );
}

async function lancerPartie(ev) {
    if (ev) ev.target.disabled = true;
    try {
        // Avec des énigmes : épreuve vérifiée par le serveur (`enigmes` de la configuration : solutions, dépendances,
        // validation à deux, indices ; durée et mode lus par le serveur dans la configuration)
        await etat.partie.demarrer('salle-archives', etat.enigmes.length ? { epreuve: '/enigmes' } : {});
    } catch (err) {
        if (ev) ev.target.disabled = false;
        if (etat.entrainement) {
            etat.entrainement = false;
            rendreSalon(etat.partie.etat()); // l'hôte (seul) peut relancer, ou quitter
        }
        annoncer(erreurs.decrire(err).message);
    }
}

async function quitterEquipe() {
    await etat.partie.quitter();
    ecranAccueil();
}

/** Changement d'état de la partie (serveur, temps réel) : écran à montrer, équipe dans la salle, présence. */
function surPartie(e, avant) {
    const ecran = ecranDe(e);
    if (ecran === 'salon') {
        if (!etat.entrainement) return rendreSalon(e);
        // Entraînement : rien à attendre, la partie se lance seule (une fois)
        if (avant.etape !== 'lobby' && e.leader) {
            afficher(el('p', { role: 'status' }, 'Préparation de l’entraînement…'));
            lancerPartie();
        }
        return undefined;
    }
    if (ecran === 'jeu') {
        if (!etat.multi) return entrer({ multi: true });
        majEquipeScene(e);
        const changements = changementsPresence(avant.presents, e.presents, e.moi);
        const phrase = phrasePresence(changements);
        if (phrase) journal(phrase);
        // Un joueur arrive ou revient : il doit nous voir, même si nous ne bougeons pas
        if (changements.arrives.length) etat.emetteur?.forcer();
        majEquipeHud(e);
        majEnigmes(e, avant);
        majPortes();
        return undefined;
    }
    if (ecran === 'fin' && etat.multi) {
        majEnigmes(e, avant);
        return finDePartie(e);
    }
    if (ecran === 'accueil' && avant.etape !== 'hors' && !etat.multi) {
        return ecranAccueil(e.exclu ? 'L’hôte vous a retiré de l’équipe.' : null);
    }
    return undefined;
}

/** Signal reçu d'un joueur (position, ou signal prédéfini). Les données viennent d'un autre navigateur : lues avec prudence. */
function surSignal({ joueur, type, donnees, moi }) {
    const scene = etat.scene;
    const monde = scene?.monde;
    if (!etat.multi || !monde) return;
    if (type === 'position') {
        if (moi) return;
        const position = lirePosition(donnees, monde.largeur, monde.hauteur);
        if (!position) return;
        // Salle du coéquipier (#263) : il n'est dessiné que s'il est dans la nôtre
        const salle = position.salle ?? etat.salles[0]?.id;
        if (etat.sallesJoueurs.get(joueur) !== salle) {
            etat.sallesJoueurs.set(joueur, salle);
            majEquipeScene(etat.partie.etat());
            majEquipeHud(etat.partie.etat());
        }
        if (salle === etat.salle?.id) scene.positionDistante(joueur, position);
        return;
    }
    const signal = lireSignal(type, donnees, monde.largeur, monde.hauteur);
    if (!signal) return;
    const ailleurs = signal.salle && signal.salle !== etat.salle?.id; // posé dans une autre salle : annoncé, pas dessiné
    const avatar = avatars(etat.partie.etat().joueurs).get(joueur) ?? 0;
    if (!ailleurs) scene.afficherSignal(moi ? `${joueur} (vous)` : joueur, signal, avatar);
    if (!moi) {
        const objet = signal.objet ? titreObjet(signal.objet) : null;
        journal(`${joueur}${ailleurs ? ` (${titreSalle(signal.salle)})` : ''} : ${signal.libelle}${objet ? ` (${objet})` : ''}.`);
    }
}

/** Coéquipiers à dessiner : ceux de notre salle. */
function majEquipeScene(e) {
    etat.scene?.majEquipe(autresJoueurs(e).filter((j) => memeSalle(j.nom)));
}

/** Message court dans la salle (présence, signaux), annoncé aussi aux lecteurs d'écran. */
function journal(texte) {
    const zone = etat.vues?.journal;
    if (zone) {
        zone.textContent = texte;
        zone.hidden = false;
        clearTimeout(zone.minuteur);
        zone.minuteur = setTimeout(() => { zone.hidden = true; }, 5000);
    }
    annoncer(texte);
}

function majEquipeHud(e) {
    const zone = etat.vues?.equipe;
    if (!zone) return;
    const presents = new Set(e.presents);
    const ou = (j) => (etat.salles.length > 1 && !memeSalle(j.nom) ? ` (${titreSalle(etat.sallesJoueurs.get(j.nom))})` : '');
    zone.textContent = `Équipe : ${e.joueurs.map((j) => (j.moi ? `${j.nom} (vous)` : `${j.nom}${presents.has(j.nom) ? ou(j) : ' (déconnecté)'}`)).join(', ')}`;
}

/** Envoie un signal prédéfini, au point donné (repère) ou à la position du joueur. */
function envoyerSignal(type, point = null) {
    if (!etat.multi || !etat.scene || etat.finie) return;
    if (!etat.limiteur.autoriser(type, performance.now())) {
        annoncer('Signal déjà envoyé, patientez un instant.');
        return;
    }
    const ou = point || etat.scene.positionJoueur();
    const objet = type === 'trouve' ? etat.aPortee?.id ?? null : null;
    try {
        etat.partie.signaler(type, encoderSignal(ou, objet, etat.salle?.id));
    } catch (err) {
        annoncer(erreurs.decrire(err).message);
    }
}

function basculerRepere(oui = !etat.repere) {
    etat.repere = oui;
    const { canvas, boutonsSignaux } = etat.vues;
    canvas.classList.toggle('ao-canvas--repere', oui);
    boutonsSignaux.get('repere')?.setAttribute('aria-pressed', String(oui));
    if (oui) journal('Touchez la salle pour poser le repère (Entrée : à vos pieds, Échap : annuler).');
}

function chronometre() {
    const e = etat.partie.etat();
    // Avec une épreuve, l'échéance est celle du serveur (début + durée de la configuration) ; sinon on la calcule
    const fin = e.epreuve?.echeance ?? echeance(e.debut, etat.config.duree);
    let avant = Infinity;
    const tic = () => {
        const restant = api.horloge.restant(fin);
        etat.vues.chrono.textContent = formaterRestant(restant);
        const secondes = Math.ceil(restant / 1000);
        // Alertes de la mission (#263, ex. 15, 10, 5 min) : texte de la configuration, à toute l'équipe ; sinon les
        // annonces ordinaires du chronomètre
        const alerte = epreuve() ? alerteEntre(etat.mission.alertes, avant, secondes) : null;
        const annonce = annonceChrono(avant, secondes);
        if (alerte) {
            journal(alerte.texte);
            etat.vues.chrono.classList.remove('ao-chrono--alerte');
            void etat.vues.chrono.offsetWidth; // relance l'animation
            etat.vues.chrono.classList.add('ao-chrono--alerte');
        } else if (annonce && Number.isFinite(avant)) {
            annoncer(annonce);
        }
        avant = secondes;
        if (restant <= 0) tempsEcoule();
    };
    tic();
    etat.chrono = setInterval(tic, 250);
}

function tempsEcoule() {
    clearInterval(etat.chrono);
    if (etat.finie) return;
    if (epreuve()) {
        // Le serveur décide de la fin (la librairie la lui demande à l'échéance) : finDePartie suit
        etat.scene?.figer(true);
        annoncer('Temps écoulé !');
        return;
    }
    etat.finie = true;
    majTourner();
    fermerTutoriel({ annonce: false });
    etat.scene?.figer(true);
    basculerRepere(false);
    const { fin } = etat.vues;
    fin.replaceChildren(
        el('h2', { id: 'ao-fin-titre' }, 'Temps écoulé'),
        el('p', {}, `Objets examinés : ${etat.suivi?.nombre ?? 0} / ${etat.suivi?.total ?? 0}. Les énigmes de la mission arrivent bientôt.`),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: quitterSalle }, 'Revenir à l’accueil'));
    fin.showModal();
    fin.querySelector('button').focus();
    annoncer('Temps écoulé : la partie est terminée.');
}

async function quitterSalle() {
    clearInterval(etat.chrono);
    fermerVoix();
    etat.arretOrientation?.();
    etat.arretOrientation = null;
    api.pleinEcran?.deverrouillerOrientation?.();
    etat.lance?.jeu.destroy(false);
    Object.assign(etat, { multi: false, scene: null, lance: null, finie: false, repere: false, emetteur: null, ouverte: null, part: [], entrainement: false, debut: 0, salle: null });
    Object.assign(etat, { attention: { examiner: suiviAttention(), parler: suiviAttention() }, attenteConjointe: null });
    etat.saisies.clear();
    etat.messages.clear();
    await etat.partie.quitter();
    ecranAccueil();
}

// --- Orientation (#321) ---------------------------------------------------------------------------------------------
/** Téléphone tenu en portrait (écran tactile étroit) : c'est là qu'on propose de tourner l'appareil. */
const portraitTelephone = window.matchMedia?.('(orientation: portrait) and (pointer: coarse) and (max-width: 700px)') ?? null;

/** Montre « Tournez votre téléphone » en portrait sur téléphone, tant que le joueur n'a pas choisi de jouer quand même. */
function majTourner() {
    const tourner = etat.vues?.tourner;
    if (!tourner?.isConnected) return;
    const montrer = Boolean(portraitTelephone?.matches) && !etat.portraitAccepte && !etat.finie;
    if (tourner.hidden === !montrer) return;
    tourner.hidden = !montrer;
    if (montrer) tourner.querySelector('button').focus();
}

/**
 * Pendant la partie : suit l'orientation (écran « Tournez votre téléphone ») et, en plein écran, verrouille le paysage
 * si l'appareil le permet (Android ; rien sur iPhone ni sur ordinateur, sans erreur), par la librairie.
 */
function suivreOrientation() {
    etat.arretOrientation?.();
    const verrouiller = (actif) => { if (actif) api.pleinEcran?.verrouillerOrientation?.('landscape'); };
    const arretPleinEcran = api.pleinEcran?.onChange?.(verrouiller) ?? (() => {});
    verrouiller(api.pleinEcran?.actif?.());
    portraitTelephone?.addEventListener?.('change', majTourner);
    etat.arretOrientation = () => {
        arretPleinEcran();
        portraitTelephone?.removeEventListener?.('change', majTourner);
    };
    majTourner();
}

// --- Énigmes (#262) --------------------------------------------------------------------------------------------------
/** L'état de la partie a changé : annonces (énigme résolue, énigme ouverte), progression, panneaux ouverts. */
function majEnigmes(e, avant) {
    if (!etat.enigmes.length || !e.epreuve) return;
    const { resolues, ouvertes } = nouveautes(avant?.epreuve, e.epreuve, etat.enigmes);
    // Énigme à deux résolue : plus personne n'attend (#322)
    if (etat.attenteConjointe && resolues.some(({ enigme }) => enigme.rang === etat.attenteConjointe.rang)) {
        etat.attenteConjointe = null;
        if (etat.aPortee && !etat.aPortee.vers && etat.vues) surPortee(etat.aPortee);
    }
    // Une seule annonce pour tout ce qui vient de changer (sinon la dernière masquerait les autres)
    const phrases = resolues.filter(({ joueur }) => joueur && joueur !== e.moi)
        .map(({ enigme, joueur }) => `${joueur} a résolu « ${enigme.titre} » !`);
    for (const enigme of ouvertes) {
        phrases.push(`Nouvelle énigme accessible : « ${enigme.titre} » (${titreObjet(enigme.objet)}).`);
    }
    // Salles qui viennent de s'ouvrir (#263)
    for (const salle of etat.salles) {
        if (salle.requiert.length && avant?.epreuve && !acces(salle, etat.enigmes, avant.epreuve).ouverte && acces(salle, etat.enigmes, e.epreuve).ouverte) {
            phrases.push(`La porte vers ${dansLaPhrase(salle.titre)} est maintenant ouverte !`);
        }
    }
    if (phrases.length) journal(phrases.join(' '));
    majProgressionEnigmes();
    if (etat.panneau) rendrePanneau();
    if (etat.vues?.indices?.open) rendreIndices();
}

function majProgressionEnigmes() {
    const zone = etat.vues?.enigmesHud;
    const ep = epreuve();
    if (!zone || !ep || !etat.enigmes.length) return;
    if (zone.hidden) {
        zone.hidden = false;
        etat.vues.boutonIndices.hidden = false;
        etat.vues.touches.textContent += ' · I : indices';
    }
    const { resolues, total } = progression(etat.enigmes, ep);
    zone.textContent = `Énigmes : ${resolues} / ${total}`;
    const bouton = etat.vues.boutonIndices;
    if (bouton) bouton.textContent = `Indices (${mesIndices(etat.part, etat.enigmes).length + indicesEquipe(etat.partie.etat(), etat.enigmes).length})`;
}

/** Redessine un conteneur en gardant le focus sur le contrôle qui l'avait (même `data-cle`), et la saisie en cours. */
function redessiner(conteneur, ...enfants) {
    const cle = conteneur.contains(document.activeElement) ? document.activeElement?.dataset?.cle : null;
    remplacer(conteneur, ...enfants);
    if (cle) {
        const cible = conteneur.querySelector(`[data-cle="${CSS.escape(cle)}"]`);
        // Bouton devenu inactif (élément arrivé en tête ou en queue) : l'autre bouton de la même ligne
        const actif = cible?.disabled ? cible.closest('li')?.querySelector('button:not([disabled])') : cible;
        actif?.focus();
    }
}

/** Panneau de l'objet examiné : sa fiche et ses énigmes, ou l'énigme ouverte. */
function rendrePanneau() {
    const { panneau } = etat.vues;
    const fiche = etat.panneau;
    if (!fiche) return;
    const ep = epreuve();
    const enigme = etat.ouverte;
    if (enigme) {
        redessiner(panneau, ...vueEnigme({
            enigme,
            enigmes: etat.enigmes,
            epreuve: ep ?? null,
            saisie: etat.saisies.get(enigme.rang),
            maj: (valeur, redessinerAussi = true) => {
                etat.saisies.set(enigme.rang, valeur);
                if (redessinerAussi) rendrePanneau();
            },
            message: etat.messages.get(enigme.rang) ?? null,
            indices: indicesPour(enigme, etat.part, etat.partie?.etat(), etat.enigmes),
            actions: {
                valider: () => validerEnigme(enigme),
                indice: () => demanderIndice(enigme),
                partager: seul() ? null : partagerIndice, // seul : personne avec qui partager
                retour: () => ouvrirEnigme(null),
            },
        }));
        return;
    }
    redessiner(panneau,
        el('h2', { id: 'ao-panneau-titre' }, fiche.titre),
        fiche.image ? el('img', { class: 'ao-panneau__image', src: fiche.image, alt: fiche.legende || fiche.titre }) : null,
        el('p', {}, fiche.texte),
        fiche.legende ? el('p', { class: 'nv-doux ao-panneau__legende' }, fiche.legende) : null,
        ep ? listeEnigmesObjet(etat.enigmes, fiche.id, ep, ouvrirEnigme) : null,
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal', 'data-cle': 'fermer' }, 'Fermer')),
    );
}

/** Ouvre une énigme dans le panneau (null : retour à la fiche de l'objet), focus sur son titre. */
function ouvrirEnigme(enigme) {
    etat.ouverte = enigme;
    rendrePanneau();
    const cible = enigme
        ? etat.vues.panneau.querySelector('input, button[aria-pressed], select, button')
        : etat.vues.panneau.querySelector(`[data-cle="enigme-${etat.dernierOuverte}"]`) ?? etat.vues.panneau.querySelector('button');
    if (enigme) etat.dernierOuverte = enigme.rang;
    cible?.focus();
}

async function validerEnigme(enigme) {
    const r = encoderReponse(enigme, etat.saisies.get(enigme.rang));
    if (r.erreur) {
        etat.messages.set(enigme.rang, { ton: 'erreur', texte: r.erreur });
        rendrePanneau();
        annoncer(r.erreur);
        return;
    }
    try {
        const resultat = await etat.partie.verifier(r.reponse, { element: enigme.rang });
        const message = messageVerification(resultat, { seul: seul() });
        etat.messages.set(enigme.rang, message);
        annoncer(message.texte);
        if (message.ton === 'succes') {
            const d = debriefing(enigme, epreuve());
            if (d?.explication) annoncer(`Énigme résolue ! ${d.explication}`);
        }
    } catch (err) {
        const texte = erreurs.est(err, 'VERROUILLE') ? 'Cette énigme est encore fermée.' : erreurs.decrire(err).message;
        etat.messages.set(enigme.rang, { ton: 'erreur', texte });
        annoncer(texte);
    }
    rendrePanneau();
}

async function demanderIndice(enigme) {
    try {
        const indice = await etat.partie.indice(enigme.rang);
        const texte = indice?.texte ? `Indice ${indice.rang} : ${indice.texte}` : 'Indice reçu.';
        etat.messages.set(enigme.rang, { ton: 'indice', texte: indice?.reste === 0 ? `${texte} (c’était le dernier)` : texte });
        annoncer(texte);
    } catch (err) {
        const texte = erreurs.est(err, 'CONFLIT') ? 'Plus d’indice pour cette énigme : comptez sur l’équipe !' : erreurs.decrire(err).message;
        etat.messages.set(enigme.rang, { ton: 'erreur', texte });
        annoncer(texte);
    }
    rendrePanneau();
    majProgressionEnigmes();
}

async function partagerIndice(indice) {
    try {
        await etat.partie.partager(indice.element);
        annoncer('Indice partagé avec l’équipe.');
    } catch (err) {
        annoncer(erreurs.decrire(err).message);
    }
    if (etat.panneau) rendrePanneau();
    if (etat.vues?.indices?.open) rendreIndices();
    majProgressionEnigmes();
}

/** Un joueur a validé une énigme « à deux » : on prévient l'équipe qu'il attend un second joueur, et combien de temps. */
function surAttente(a) {
    if (a.moi || a.prets >= a.requis) return;
    const enigme = etat.enigmes.find((e) => e.rang === a.index);
    if (!enigme) return;
    const secondes = a.expire ? Math.max(1, Math.ceil(api.horloge.restant(a.expire) / 1000)) : null;
    journal(`${a.joueur ?? 'Un coéquipier'} a validé « ${enigme.titre} » : il faut un second joueur${secondes ? ` dans les ${secondes} s` : ''} !`);
    // Appel (#322) : si l'on est devant l'objet de l'énigme, « Examiner » se signale (sinon, dès qu'on y arrive)
    etat.attenteConjointe = { objet: enigme.objet, rang: enigme.rang, expire: a.expire ?? null };
    if (etat.aPortee && !etat.aPortee.vers && etat.vues) surPortee(etat.aPortee);
}

/** Mes indices répartis ont changé (démarrage, redistribution après un départ). */
function surPart(part) {
    etat.part = part;
    majProgressionEnigmes();
    if (etat.panneau) rendrePanneau();
    if (etat.vues?.indices?.open) rendreIndices();
}

/** Panneau « Indices » : les miens (à partager) et ceux de l'équipe, toutes énigmes confondues. */
function rendreIndices() {
    const { indices } = etat.vues;
    const miens = mesIndices(etat.part, etat.enigmes, etat.partie.etat().partages);
    const equipe = indicesEquipe(etat.partie.etat(), etat.enigmes);
    redessiner(indices,
        el('h2', { id: 'ao-indices-titre' }, 'Indices'),
        el('h3', {}, 'Vos indices'),
        miens.length
            ? listeMiens(miens.map((i) => ({ ...i, texte: i.enigme ? `${i.enigme.titre} : ${i.texte}` : i.texte })), seul() ? null : partagerIndice)
            : el('p', { class: 'nv-doux' }, 'Vous n’avez pas d’indice en propre : vos coéquipiers en ont peut-être.'),
        el('h3', {}, 'Indices de l’équipe'),
        equipe.length ? listeEquipe(equipe) : el('p', { class: 'nv-doux' }, 'Aucun indice partagé pour l’instant.'),
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal', 'data-cle': 'fermer-indices' }, 'Fermer')));
}

function ouvrirIndices() {
    const { indices } = etat.vues;
    if (!epreuve() || etat.finie || etat.panneau || indices.open) return;
    etat.scene?.figer(true);
    rendreIndices();
    indices.showModal();
    indices.querySelector('button')?.focus();
}

/** Fin de la partie décidée par le serveur : mission réussie ou temps écoulé, et ce que l'équipe a résolu. */
function finDePartie(e) {
    if (etat.finie) return;
    etat.finie = true;
    majTourner();
    fermerTutoriel({ annonce: false });
    clearInterval(etat.chrono);
    etat.scene?.figer(true);
    basculerRepere(false);
    fermerVoix();
    for (const d of [etat.vues.panneau, etat.vues.indices]) if (d?.open) d.close();
    const ep = e.epreuve;
    const { resolues, total } = progression(etat.enigmes, ep);
    const gagne = ep?.mode === 'cooperatif' ? ep.resultat === 'gagne' : resolues === total;
    const titre = gagne ? 'Mission accomplie !' : 'Temps écoulé';
    const b = bilan(e, etat.enigmes);
    const resume = ep?.mode === 'course' && !seul()
        ? (e.gagnant ? `${e.gagnant === e.moi ? 'Vous gagnez' : `${e.gagnant} gagne`} la course aux énigmes.` : 'Égalité : pas de gagnant.')
        : `${seul() ? 'Entraînement' : 'Équipe'} : ${resolues} énigme${resolues > 1 ? 's' : ''} résolue${resolues > 1 ? 's' : ''} sur ${total}.`;
    const { fin } = etat.vues;
    fin.replaceChildren(
        el('h2', { id: 'ao-fin-titre' }, titre),
        el('p', { class: 'nv-doux' }, etat.mission.titre),
        el('p', {}, resume),
        // Résultats (#263) : temps, indices, réponses fausses, et ce que chacun a résolu
        el('dl', { class: 'ao-resultats' },
            b.duree !== null && gagne ? [el('dt', {}, 'Temps'), el('dd', { class: 'ao-resultats__nombre' }, formaterDuree(b.duree))] : null,
            el('dt', {}, 'Indices demandés'), el('dd', { class: 'ao-resultats__nombre' }, String(b.indices)),
            el('dt', {}, 'Réponses fausses'), el('dd', { class: 'ao-resultats__nombre' }, String(b.erreurs)),
            seul() ? null : b.parJoueur.map((j) => [el('dt', {}, j.moi ? `${j.nom} (vous)` : j.nom), el('dd', {}, j.resolues.length ? j.resolues.join(', ') : '—')])),
        // Débriefing : explication et anecdote de chaque énigme résolue, à déplier
        el('ul', { class: 'ao-bilan' }, etat.enigmes.map((enigme) => {
            const d = debriefing(enigme, ep);
            const ligne = [d ? '✓ ' : '✗ ', el('strong', {}, enigme.titre), d?.joueur ? ` (résolue par ${d.joueur})` : (d ? '' : ' (non résolue)')];
            return el('li', {}, d && (d.explication || d.anecdote)
                ? el('details', {}, el('summary', {}, ...ligne), d.explication ? el('p', {}, d.explication) : null, d.anecdote ? el('p', { class: 'ao-debrief__anecdote' }, d.anecdote) : null)
                : ligne);
        })),
        el('button', { class: 'nv-bouton nv-bouton--principal', onclick: quitterSalle }, 'Revenir à l’accueil'));
    // Mission gagnée (#264) : les personnages sautent de joie un instant, puis le bilan s'ouvre (sauf salle quittée)
    const scene = etat.scene;
    const montrer = () => {
        if (!etat.finie || etat.scene !== scene || fin.open) return;
        fin.showModal();
        fin.querySelector('button').focus();
        annoncer(`${titre} ${resume}`);
    };
    if (gagne && scene) {
        scene.celebrer();
        setTimeout(montrer, DELAI_VICTOIRE);
    } else {
        montrer();
    }
    // Gamification (#263) : le serveur reprend le résultat de la partie (scoreSession) ; gains affichés par le bandeau
    if (e.groupe) evenement('mission.terminee', { groupe: e.groupe, joueur: e.moi });
}

// --- La salle --------------------------------------------------------------------------------------------------------
async function entrer({ multi = false } = {}) {
    const bouton = app.querySelector('button');
    if (bouton) bouton.disabled = true;
    etat.multi = multi;
    etat.finie = false;
    const partie = multi ? etat.partie.etat() : null;
    // On entre par la première salle (#263) ; les objets examinés se comptent sur toute la mission
    etat.salle = etat.salles[0];
    etat.sallesJoueurs.clear();
    etat.sallesExplorees.clear();
    etat.suivi = suiviExamens((etat.config.objets || []).map((f) => f?.id).filter(Boolean));

    const canvas = el('canvas', { class: 'ao-canvas', role: 'img', 'aria-label': `${etat.salle.titre}, vue de dessus en perspective.` });
    const scene = el('div', { class: 'ao-scene' }, canvas);
    const progression = el('p', { class: 'ao-progression' });
    const fps = el('p', { class: 'ao-fps', hidden: !afficherFps });
    const chrono = el('p', { class: 'ao-chrono', hidden: !multi, 'aria-label': 'Temps restant' });
    const equipe = el('p', { class: 'ao-equipe-hud', hidden: !multi });
    // Énigmes : affichées dès que l'épreuve est connue (le démarrage est d'abord local, l'épreuve suit du serveur)
    const enigmesHud = el('p', { class: 'ao-progression', hidden: true });
    const boutonIndices = el('button', { type: 'button', class: 'nv-bouton ao-bouton-indices', hidden: true, title: 'Indices (touche I)', onclick: ouvrirIndices }, 'Indices');
    const touches = el('p', { class: 'ao-touches nv-doux' }, multi
        ? `Flèches / ZQSD : se déplacer · Entrée : examiner · 1 à 4 : signaux${etat.entrainement ? '' : ' · V (maintenir) : parler'}`
        : 'Flèches / ZQSD : se déplacer · Entrée : examiner');
    const indices = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-indices-titre' });
    indices.addEventListener('close', () => { if (!etat.panneau && !etat.finie) etat.scene?.figer(false); });
    const journalZone = el('p', { class: 'ao-journal', hidden: true });
    const joystick = el('div', { class: 'ao-joystick', 'aria-hidden': 'true' }, el('span', { class: 'ao-joystick__bouton' }));
    const examiner = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal ao-examiner', disabled: true, onclick: examinerObjet }, 'Examiner');
    const panneau = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-panneau-titre' });
    panneau.addEventListener('close', fermerPanneau);
    const briefing = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-briefing-titre' });
    briefing.addEventListener('close', () => {
        if (!etat.panneau && !etat.finie) etat.scene?.figer(false);
        if (etat.tutoApresBriefing) {
            etat.tutoApresBriefing = false;
            proposerTutoriel();
        }
    });
    const fin = el('dialog', { class: 'nv-panneau ao-panneau', 'aria-labelledby': 'ao-fin-titre' });
    fin.addEventListener('cancel', (ev) => ev.preventDefault()); // la partie est finie : on revient par le bouton
    // Signaux prédéfinis (multijoueur) : touches 1 à 4, ou boutons
    const boutonsSignaux = new Map(Object.entries(SIGNAUX).map(([type, def], i) => [type, el('button', {
        type: 'button',
        class: 'nv-bouton ao-signal',
        title: `${def.libelle} (touche ${i + 1})`,
        ...(type === 'repere' ? { 'aria-pressed': 'false' } : {}),
        onclick: () => (type === 'repere' ? basculerRepere() : envoyerSignal(type)),
    }, el('span', { 'aria-hidden': 'true' }, def.icone), ` ${def.libelle}`)]));
    const signaux = el('div', { class: 'ao-signaux', role: 'group', 'aria-label': 'Signaux à l’équipe', hidden: !multi }, [...boutonsSignaux.values()]);
    // Messages vocaux (#293) : bouton à maintenir, son des messages reçus, dernier message à signaler
    const boutonParlerVue = el('button', { type: 'button', class: 'nv-bouton ao-parler', hidden: true, 'aria-pressed': 'false' }, '🎙 Parler');
    const boutonSon = el('button', { type: 'button', class: 'nv-bouton ao-son', hidden: true, 'aria-pressed': 'false', onclick: basculerSonVoix }, '🔇 Couper le son');
    const boutonEcouter = el('button', { type: 'button', class: 'nv-bouton ao-son', hidden: true, onclick: () => etat.voix?.ecouter() }, '🔊 Écouter les messages');
    const dernierVocal = el('p', { class: 'ao-vocal', hidden: true });
    const voix = el('div', { class: 'ao-voix', role: 'group', 'aria-label': 'Messages vocaux', hidden: true }, boutonParlerVue, boutonSon, boutonEcouter, dernierVocal);
    etat.vues = { canvas, progression, fps, examiner, panneau, chrono, equipe, journal: journalZone, fin, boutonsSignaux, enigmesHud, boutonIndices, indices, touches, briefing, voix, boutonParler: boutonParlerVue, boutonSon, boutonEcouter, dernierVocal };

    // Téléphone en portrait (#321) : le jeu se joue mieux en paysage ; on le propose, sans l'imposer
    const tourner = el('div', { class: 'ao-tourner', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ao-tourner-titre', hidden: true },
        el('p', { class: 'ao-tourner__icone', 'aria-hidden': 'true' }, '📱'),
        el('h2', { id: 'ao-tourner-titre' }, 'Tournez votre téléphone'),
        el('p', {}, 'Les Archives se jouent mieux en paysage : la salle est plus grande et les commandes ne la cachent pas.'),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => { etat.portraitAccepte = true; majTourner(); } }, 'Jouer quand même'));
    etat.vues.tourner = tourner;
    // Tutoriel (#323) : carte non bloquante dans la salle (la partie continue), et « ? » pour le revoir
    const tuto = el('div', { class: 'ao-tuto', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ao-tuto-titre', hidden: true });
    const aideTuto = el('button', { type: 'button', class: 'nv-bouton ao-aide-tuto', title: 'Tutoriel', 'aria-label': 'Revoir le tutoriel', onclick: lancerTutoriel }, '?');
    Object.assign(etat.vues, { tuto, aideTuto, signaux });
    etat.tuto = null;
    etat.tutoApresBriefing = false;
    ecouterEchapTutoriel();

    // La salle, et ses commandes en surimpression aux coins (HUD, joystick, « Examiner ») ; les actions d'équipe
    // (indices, signaux, voix) sont HORS de la salle (#321) : barre en bas en portrait, colonne sur le côté sinon
    app.className = 'ao-jeu';
    scene.append(
        el('div', { class: 'ao-hud' }, el('h1', { class: 'ao-titre' }, etat.nom), chrono, enigmesHud, progression, equipe, fps),
        journalZone, touches, joystick, examiner, aideTuto, tuto);
    app.replaceChildren(scene,
        el('div', { class: 'ao-actions' }, boutonIndices, signaux, voix), tourner, panneau, indices, briefing, fin);
    suivreOrientation();
    mettreAJourProgression();
    majProgressionEnigmes();

    if (multi) {
        etat.emetteur = creerEmetteur();
        majEquipeHud(partie);
        chronometre();
        brancherVoix();
        // Repère posé au doigt ou à la souris (seulement en mode repère : le canevas ne capte rien d'autre)
        canvas.addEventListener('pointerdown', (ev) => {
            if (!etat.repere || !etat.scene) return;
            const point = etat.scene.pointDuMonde(ev.clientX, ev.clientY);
            if (!point) return;
            envoyerSignal('repere', point);
            basculerRepere(false);
        });
    }

    try {
        const { lancerJeu } = await import('./scenes/jeu.js');
        const commandes = ecouterCommandes({
            joystick,
            actif: () => !etat.panneau && !etat.finie,
            onExaminer: () => {
                if (etat.repere) {
                    envoyerSignal('repere');
                    basculerRepere(false);
                } else {
                    examinerObjet();
                }
            },
        });
        if (multi) ecouterTouchesSignaux();
        const avatar = multi ? avatars(partie.joueurs).get(partie.moi) : undefined;
        const lance = lancerJeu({
            parent: scene,
            canvas,
            reduit,
            vitesse: etat.config.vitesse,
            avatar,
            libelle: multi ? partie.moi : undefined,
            delaiInterpolation: multi ? etat.config.intervalleSignaux + 100 : undefined,
            salle: etat.salle,
            direction: () => commandes.direction(),
            surDeplacement: multi ? (position, dir, orient, bouge) => {
                const donnees = etat.emetteur?.suivant(position, dir, orient, bouge, performance.now(), etat.salle?.id);
                if (donnees) etat.partie.signaler('position', donnees);
            } : undefined,
            surPret: (monde, salle) => surSallePrete(monde, salle, multi),
            surPortee,
        });
        etat.scene = lance.scene;
        etat.lance = lance;
        if (afficherFps) {
            window.archivesMesures = lance; // ?fps : accès aux mesures depuis la console (jeu.loop, scène)
            setInterval(() => { fps.textContent = `${Math.round(lance.jeu.loop.actualFps)} images/s`; }, 500);
        }
    } catch (e) {
        erreurBloquante(e);
    }
}

// --- Messages vocaux de l'équipe (#293, api.voix) : la logique d'affichage est dans src/reseau/voix.js ----------------
/** Branche la voix de la partie : rien si la librairie ne l'offre pas (le jeu reste jouable sans). */
function brancherVoix() {
    fermerVoix();
    if (typeof api.voix?.pour !== 'function' || etat.entrainement) return;
    const voix = api.voix.pour(etat.partie);
    etat.voix = voix;
    etat.dernierVocal = null;
    const { boutonParler: bouton, boutonSon, boutonEcouter, voix: groupe } = etat.vues;
    let parle = null;
    const arrets = [
        voix.brancher(bouton),
        voix.onEtat((v) => {
            const b = boutonParler(v, { multi: etat.multi, entrainement: etat.entrainement });
            bouton.hidden = !b.visible;
            bouton.title = b.titre;
            bouton.textContent = `🎙 ${b.texte}`;
            boutonSon.hidden = !b.visible && !v.sonCoupe;
            boutonSon.setAttribute('aria-pressed', String(v.sonCoupe));
            boutonSon.textContent = v.sonCoupe ? '🔊 Remettre le son' : '🔇 Couper le son';
            boutonEcouter.hidden = !v.lectureBloquee || v.sonCoupe;
            groupe.hidden = bouton.hidden && boutonSon.hidden && boutonEcouter.hidden && etat.vues.dernierVocal.hidden;
            const nouveau = debutParole(parle, v.parle);
            parle = v.parle;
            etat.scene?.majParole(v.parle, v.enregistre);
            if (v.enregistre) { // on parle : l'appel de « Parler » (#322) s'éteint
                etat.attention.parler.agi();
                appliquerAttention(bouton, { appel: false, nouvelle: false });
            }
            if (nouveau) journal(phraseParole(nouveau));
        }),
        voix.onMessageVocal((m) => {
            if (m.moi) return;
            etat.dernierVocal = dernierMessage(etat.dernierVocal, m);
            majDernierVocal();
            // Premier message reçu (#322) : « Parler » se signale une fois, jusqu'à ce qu'on réponde
            if (!bouton.hidden) appliquerAttention(bouton, etat.attention.parler.occasion('premier-message'));
            if (voix.etat().sonCoupe) journal(phraseMessageMuet(m.joueur));
        }),
        voix.onErreur(erreurVoix),
    ];
    etat.arretsVoix = arrets;
    // Relâcher la touche V (où que soit le focus) arrête et envoie
    const relacher = (ev) => { if (ev.key?.toLowerCase() === TOUCHE_PARLER) voix.arreter().catch(erreurVoix); };
    document.addEventListener('keyup', relacher);
    arrets.push(() => document.removeEventListener('keyup', relacher));
}

function fermerVoix() {
    etat.voix?.annuler(); // un enregistrement en cours est abandonné, pas envoyé (fin de partie, sortie)
    for (const arret of etat.arretsVoix ?? []) arret();
    etat.arretsVoix = [];
    etat.voix?.fermer();
    etat.voix = null;
    etat.dernierVocal = null;
    etat.scene?.majParole(null, false);
    const v = etat.vues;
    if (v?.voix) {
        v.voix.hidden = true;
        v.dernierVocal.hidden = true;
    }
}

function erreurVoix(err) {
    const info = err?.code && err?.titre ? err : erreurs.decrire(err);
    journal(messageErreurVoix(info));
}

function basculerSonVoix() {
    const voix = etat.voix;
    if (!voix) return;
    voix.couperSon(!voix.etat().sonCoupe);
    annoncer(voix.etat().sonCoupe ? 'Son des messages vocaux coupé.' : 'Son des messages vocaux rétabli.');
}

/** Dernier message reçu d'un coéquipier, avec « Signaler » (contenu déplacé, journalisé pour l'organisateur). */
function majDernierVocal() {
    const zone = etat.vues?.dernierVocal;
    const m = etat.dernierVocal;
    if (!zone) return;
    zone.hidden = !m;
    if (!m) return;
    const signaler = async () => {
        m.confirmer = false;
        try {
            await etat.voix?.signaler(m);
            m.signale = true;
            annoncer('Message signalé à l’organisateur.');
        } catch (err) {
            annoncer(erreurs.decrire(err).message);
        }
        majDernierVocal();
    };
    // Signaler se confirme (#322) : un appui involontaire sur téléphone n'envoie rien
    const confirmer = (oui) => () => {
        m.confirmer = oui;
        majDernierVocal();
        zone.querySelector('button')?.focus();
    };
    const libelle = el('span', {}, `Message de ${m.joueur}${m.duree ? ` (${dureeLisible(m.duree)})` : ''}`);
    zone.replaceChildren(...(m.confirmer && !m.signale
        ? [el('span', {}, `Signaler ce message de ${m.joueur} à l’organisateur ?`),
            el('button', { type: 'button', class: 'nv-bouton ao-signaler ao-signaler--confirmer', onclick: signaler }, 'Oui, signaler'),
            el('button', { type: 'button', class: 'nv-bouton ao-signaler', onclick: confirmer(false) }, 'Annuler')]
        : [libelle, ' ',
            el('button', { type: 'button', class: 'nv-bouton ao-signaler', disabled: m.signale, onclick: confirmer(true) }, m.signale ? 'Signalé' : 'Signaler…')]));
    etat.vues.voix.hidden = false;
}

let touchesSignauxEcoutees = false;
/** Touches 1 à 4 : signaux ; I : indices ; V : parler (#293) ; Échap : annule le repère. Hors des champs de saisie et des panneaux. */
function ecouterTouchesSignaux() {
    if (touchesSignauxEcoutees) return;
    touchesSignauxEcoutees = true;
    const types = Object.keys(SIGNAUX);
    document.addEventListener('keydown', (ev) => {
        if (!etat.multi || etat.panneau || etat.finie || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.target instanceof HTMLElement && ev.target.closest('input, textarea, select, dialog')) return;
        if (ev.key === 'Escape' && etat.repere) {
            basculerRepere(false);
            return;
        }
        if (ev.key === 'i' || ev.key === 'I') {
            ev.preventDefault();
            ouvrirIndices();
            return;
        }
        if (ev.key.toLowerCase() === TOUCHE_PARLER) { // maintenir pour parler (#293)
            ev.preventDefault();
            if (!ev.repeat && etat.voix?.disponible()) etat.voix.commencer().catch(erreurVoix);
            return;
        }
        const type = types[Number(ev.key) - 1];
        if (!type) return;
        ev.preventDefault();
        if (type === 'repere') basculerRepere();
        else envoyerSignal(type);
    });
}

function mettreAJourProgression() {
    const { suivi } = etat;
    etat.vues.progression.textContent = suivi ? `Objets examinés : ${suivi.nombre} / ${suivi.total}` : 'Chargement de la salle…';
}

function ficheDe(objet) {
    return etat.fiches.find((f) => f.id === objet?.id) ?? null;
}

/** Une salle est chargée (entrée dans la partie, ou porte franchie) : fiches de ses objets, coéquipiers, portes. */
function surSallePrete(monde, salle, multi) {
    const premiere = !etat.debut;
    etat.salle = salle;
    etat.fiches = fichesDesObjets(monde.objets, etat.config.objets);
    for (const f of etat.fiches) if (etat.suivi.estVu(f.id)) etat.scene?.marquerExamine(f.id);
    etat.debut ||= performance.now();
    etat.debutSalle = performance.now();
    mettreAJourProgression();
    if (multi) {
        majEquipeScene(etat.partie.etat());
        majEquipeHud(etat.partie.etat()); // « Bob (L'observatoire) » : relatif à notre salle
    }
    majPortes();
    const objets = `${etat.fiches.length} objet${etat.fiches.length > 1 ? 's' : ''} à examiner ici`;
    const texte = salle.texte ? ` ${salle.texte}` : '';
    if (premiere) {
        annoncer(multi
            ? `La partie commence. Vous êtes dans ${dansLaPhrase(salle.titre)} avec votre équipe : ${objets}.${texte}`
            : `Vous êtes dans ${dansLaPhrase(salle.titre)} : ${objets}.${texte}`);
        // Tutoriel (#323) : proposé après le briefing, ou dès l'entrée s'il n'y en a pas
        if (multi && etat.mission.briefing) {
            etat.tutoApresBriefing = true;
            ouvrirBriefing();
        } else {
            proposerTutoriel();
        }
    } else {
        journal(`Vous entrez dans ${dansLaPhrase(salle.titre)} : ${objets}.${texte}`);
    }
}

/** Briefing de la mission (#263), au début de la partie : le chronomètre tourne déjà, on le ferme pour jouer. */
function ouvrirBriefing() {
    const { briefing } = etat.vues;
    etat.scene?.figer(true);
    briefing.replaceChildren(
        el('h2', { id: 'ao-briefing-titre' }, etat.mission.titre),
        el('p', { class: 'ao-enigme__enonce' }, etat.mission.briefing),
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal' }, 'C’est parti !')));
    briefing.showModal();
    briefing.querySelector('button').focus();
}

// --- Tutoriel (#323) : logique des étapes dans src/interface/tutoriel.js -----------------------------------------------
/** Coéquipiers dans la partie (pas l'entraînement seul) : le chrono tourne pour eux pendant le tutoriel. */
const avecCoequipiers = () => etat.multi && !etat.entrainement;

/** À la première partie, propose le tutoriel une seule fois (mémoire du joueur) ; ensuite, bouton « ? ». */
async function proposerTutoriel() {
    if (!etat.tutoriel.proposer || etat.finie) return;
    let memoire;
    try {
        memoire = await api.memoire?.lire?.();
    } catch (err) {
        return; // mémoire illisible : on ne propose rien (le bouton « ? » reste là)
    }
    if (tutorielVu(memoire) || etat.finie || etat.tuto || !etat.vues?.tuto?.isConnected) return;
    Promise.resolve(api.memoire?.ecrire?.(avecTutorielVu(memoire))).catch(() => {});
    const t = etat.tutoriel;
    afficherCarteTuto({
        titre: 'Tutoriel',
        textes: [t.proposition, avecCoequipiers() ? t.avertissement : null],
        boutons: [['Voir le tutoriel (1 min)', lancerTutoriel, true], ['Passer', () => fermerTutoriel()]],
        annonce: `${t.proposition}${avecCoequipiers() ? ` ${t.avertissement}` : ''} Voir le tutoriel, ou Passer (Échap).`,
    });
}

/** Lance le tutoriel depuis la première étape (proposition acceptée, ou bouton « ? »). */
function lancerTutoriel() {
    if (etat.finie || !etat.vues?.tuto) return;
    etat.tuto = parcours(etapesTutoriel(etat.tutoriel, {
        equipe: etat.multi,
        voix: avecCoequipiers() && typeof api.voix?.pour === 'function',
        enigmes: etat.enigmes.length > 0,
        portes: etat.salles.length > 1,
    }));
    rendreEtapeTuto();
}

function rendreEtapeTuto() {
    const p = etat.tuto;
    if (!p || p.fini) {
        fermerTutoriel();
        return;
    }
    const e = p.etape;
    const rang = `${p.index + 1} / ${p.total}`;
    const aller = (sens) => () => {
        if (sens < 0) p.precedent(); else p.suivant();
        rendreEtapeTuto();
    };
    afficherCarteTuto({
        titre: e.titre,
        rang,
        textes: [e.texte, p.premiere && avecCoequipiers() ? etat.tutoriel.avertissement : null],
        boutons: [
            p.premiere ? null : ['Précédent', aller(-1)],
            [p.derniere ? 'Terminer' : 'Suivant', aller(1), true],
            ['Passer', () => fermerTutoriel()],
        ].filter(Boolean),
        annonce: `Tutoriel, étape ${p.index + 1} sur ${p.total} : ${e.titre}. ${e.texte}`,
    });
    marquerCibleTuto(e.cibles);
}

/** Remplit la carte du tutoriel et y met le focus (bouton principal). */
function afficherCarteTuto({ titre, rang = null, textes, boutons, annonce }) {
    const carte = etat.vues?.tuto;
    if (!carte) return;
    marquerCibleTuto(null);
    remplacer(carte,
        el('h2', { id: 'ao-tuto-titre' }, titre, rang ? el('span', { class: 'ao-tuto__rang' }, ` · étape ${rang}`) : null),
        textes.filter(Boolean).map((t) => el('p', {}, t)),
        el('div', { class: 'ao-tuto__boutons' }, boutons.map(([libelle, action, principal]) => el('button', {
            type: 'button', class: `nv-bouton${principal ? ' nv-bouton--principal' : ''}`, onclick: action,
        }, libelle))));
    carte.hidden = false;
    annoncer(annonce);
    carte.querySelector('.nv-bouton--principal')?.focus();
}

/** Met en évidence l'élément dont parle l'étape (le premier visible de la liste), ou rien. */
function marquerCibleTuto(cibles) {
    for (const n of document.querySelectorAll('.ao-tuto-cible')) n.classList.remove('ao-tuto-cible');
    const cible = (cibles ?? []).map((c) => etat.vues?.[c]).find((n) => n?.getClientRects?.().length);
    cible?.classList.add('ao-tuto-cible');
}

/** Ferme la carte (Passer, Terminer, Échap, fin de partie) ; le focus passe au « ? » (les flèches déplacent toujours). */
function fermerTutoriel({ annonce = true } = {}) {
    const carte = etat.vues?.tuto;
    etat.tuto = null;
    marquerCibleTuto(null);
    if (!carte || carte.hidden) return;
    const avaitFocus = carte.contains(document.activeElement);
    carte.hidden = true;
    carte.replaceChildren();
    if (annonce) annoncer('Tutoriel fermé. Le bouton « ? » le rouvre.');
    if (avaitFocus) etat.vues.aideTuto?.focus();
}

let echapTutorielEcoute = false;
/** Échap ferme le tutoriel (sauf quand un panneau est ouvert : Échap ferme alors le panneau). */
function ecouterEchapTutoriel() {
    if (echapTutorielEcoute) return;
    echapTutorielEcoute = true;
    document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape' || etat.vues?.tuto?.hidden !== false || document.querySelector('dialog[open]')) return;
        ev.preventDefault();
        fermerTutoriel();
    });
}

/** Salle où mène une porte. */
const salleDeLaPorte = (porte) => etat.salles.find((s) => s.id === porte?.vers) ?? null;

/** Accès à la salle où mène une porte (ouverte quand ses énigmes requises sont résolues). */
const accesPorte = (porte) => acces(salleDeLaPorte(porte), etat.enigmes, epreuve());

/** Marque au sol les portes fermées de la salle. */
function majPortes() {
    etat.scene?.majPortes((p) => !accesPorte(p).ouverte);
    if (etat.aPortee?.vers && etat.vues) surPortee(etat.aPortee); // devant une porte qui vient de s'ouvrir
}

/** Franchir une porte : la scène redémarre dans l'autre salle, devant la porte qui ramène. */
function passerPorte(porte) {
    const cible = salleDeLaPorte(porte);
    if (!cible || etat.finie) return;
    const { ouverte, manquantes } = accesPorte(porte);
    if (!ouverte) {
        journal(phrasePorteFermee(cible, manquantes));
        return;
    }
    const origine = etat.salle.id;
    etat.salle = cible;
    etat.aPortee = null;
    etat.emetteur?.forcer(); // les coéquipiers doivent savoir tout de suite que nous avons changé de salle
    etat.vues.canvas.setAttribute('aria-label', `${cible.titre}, vue de dessus en perspective.`);
    // La carte n'est lue qu'au chargement : l'arrivée exacte (devant la porte du retour) est calculée par la scène
    etat.scene.changerSalle(cible, { origine });
}

function surPortee(objet) {
    etat.aPortee = objet;
    const { examiner, canvas } = etat.vues;
    if (objet?.vers) {
        // Porte vers une autre salle (#263)
        const cible = salleDeLaPorte(objet);
        const { ouverte } = accesPorte(objet);
        examiner.disabled = !cible;
        examiner.textContent = cible ? `${ouverte ? 'Entrer' : 'Fermée'} : ${cible.titre}` : 'Porte';
        canvas.setAttribute('aria-label', `${etat.salle.titre}. Vous êtes devant la porte : ${cible?.titre ?? 'sans issue'}${ouverte ? '' : ' (fermée)'}.`);
        if (cible) annoncer(`Porte : ${cible.titre}${ouverte ? '. Entrée pour y aller.' : ', fermée.'}`);
        // Une porte ouverte attire l'œil (#322) ; une porte fermée, non (rien à faire)
        majAttentionExaminer(cible && ouverte ? `porte:${objet.vers}:ouverte` : null);
        etat.scene?.montrerPorte?.(cible && ouverte ? objet : null);
        return;
    }
    etat.scene?.montrerPorte?.(null);
    const fiche = ficheDe(objet);
    examiner.disabled = !fiche;
    examiner.textContent = fiche ? `Examiner : ${fiche.titre}` : 'Examiner';
    canvas.setAttribute('aria-label', fiche
        ? `${etat.salle.titre}. Vous êtes devant : ${fiche.titre}.`
        : `${etat.salle.titre}, vue de dessus en perspective.`);
    // Appel (#322) : objet pas encore examiné, ou énigme à deux qui attend un second joueur ici
    const attend = fiche && attenteConjointeSur(fiche.id);
    const aFaire = fiche && (!etat.suivi.estVu(fiche.id) || attend);
    if (fiche) annoncer(attend ? `Un coéquipier vous attend : ${fiche.titre}. Entrée pour examiner.` : aFaire ? `Objet à examiner : ${fiche.titre}. Entrée pour examiner.` : `${fiche.titre} à portée. Entrée pour examiner.`);
    majAttentionExaminer(aFaire ? `objet:${fiche.id}${attend ? `:conjoint:${attend.rang}` : ''}` : null);
}

/** Appel d'attention du bouton « Examiner » / « Entrer » (#322) : `cle` de l'occasion, ou null. */
function majAttentionExaminer(cle) {
    appliquerAttention(etat.vues?.examiner, etat.attention.examiner.occasion(cle));
}

/** Énigme à deux qui attend un second joueur sur cet objet (et pas encore expirée), ou null. */
function attenteConjointeSur(objet) {
    const a = etat.attenteConjointe;
    if (!a || a.objet !== objet) return null;
    if (a.expire && api.horloge.restant(a.expire) <= 0) return null;
    return a;
}

/** La salle courante a-t-elle été entièrement examinée ? (tous ses objets) */
const salleExaminee = () => etat.fiches.length > 0 && etat.fiches.every((f) => etat.suivi.estVu(f.id));

function examinerObjet() {
    etat.attention.examiner.agi();
    appliquerAttention(etat.vues?.examiner, { appel: false, nouvelle: false });
    if (etat.aPortee?.vers) {
        passerPorte(etat.aPortee);
        return;
    }
    const fiche = ficheDe(etat.aPortee);
    if (!fiche || etat.panneau) return;
    etat.scene?.interagir();
    etat.scene?.figer(true);
    etat.panneau = fiche;
    etat.ouverte = null;

    // Fiche de l'objet et, en partie avec épreuve, ses énigmes (rendrePanneau, redessiné quand la partie change)
    const { panneau } = etat.vues;
    rendrePanneau();
    panneau.showModal();
    (panneau.querySelector('.ao-enigme-bouton') ?? panneau.querySelector('button')).focus();

    if (etat.suivi.examiner(fiche.id)) {
        etat.scene?.marquerExamine(fiche.id);
        mettreAJourProgression();
        const { nombre, total } = etat.suivi;
        evenement('objet.examine', { objet: fiche.id, nombre, total });
        if (salleExaminee() && !etat.sallesExplorees.has(etat.salle.id)) {
            etat.sallesExplorees.add(etat.salle.id);
            etat.salleTermineeAAnnoncer = true;
            evenement('salle.exploree', { salle: etat.salle.id, objets: etat.fiches.length, secondes: Math.round((performance.now() - etat.debutSalle) / 1000) });
        }
    }
}

function fermerPanneau() {
    etat.panneau = null;
    etat.ouverte = null;
    if (!etat.finie) etat.scene?.figer(false);
    if (etat.salleTermineeAAnnoncer) {
        etat.salleTermineeAAnnoncer = false;
        annoncer(phraseSalleExaminee(etat.salle, etat.suivi.complet));
    }
}

// --- Démarrage -------------------------------------------------------------------------------------------------------
function appliquerConfiguration(config) {
    const vitesse = Number(config.vitesse);
    etat.config = {
        ...config,
        vitesse: Number.isFinite(vitesse) ? Math.min(6, Math.max(1.5, vitesse)) : 3.5,
        duree: dureeMission(config.duree),
        intervalleSignaux: 250,
    };
    etat.enigmes = lireEnigmes(config); // sans solution, indices, explication ni anecdote : ils restent sur le serveur
    etat.salles = lireSalles(config); // #263 : les salles de la mission, reliées par les portes des cartes
    etat.mission = lireMission(config); // #263 : titre, briefing, alertes de fin
    etat.tutoriel = lireTutoriel(config); // #323 : textes du tutoriel
}

async function demarrer() {
    try {
        const { config, manifest, interactif } = await api.configuration.charger();
        appliquerConfiguration(config);
        // Rythme des positions : celui du manifeste (x-navinum.signaux), qui règle aussi le retard d'interpolation
        const intervalle = Number(manifest?.configSchema?.['x-navinum']?.signaux?.intervalle);
        if (Number.isFinite(intervalle) && intervalle > 0) etat.config.intervalleSignaux = intervalle;
        etat.partie = api.multijoueur.partie({ interactif: manifest?.id });
        etat.partie.onChange(surPartie);
        etat.partie.onSignal(surSignal);
        if (etat.enigmes.length) {
            etat.partie.onPart(surPart); // mes indices répartis : lus au démarrage, relus quand ils changent
            etat.partie.onAttente(surAttente); // énigme à valider à deux : un coéquipier attend
        }
        if (/[?&]debug\b/.test(window.location.search)) Object.assign(window, { archivesPartie: etat.partie, archivesEtat: etat }); // essais
        api.horloge.synchroniser().catch(() => null); // chronomètre commun : heure du serveur
        // Nom du jeu : celui saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste ; jamais en dur
        etat.nom = interactif?.libelle || manifest?.libelle || etat.nom;
        document.title = `${etat.nom} — Navinum`;
        if (config.bandeau !== false) api.bandeau.afficher();
        // Aucune action de partie dans le bandeau : pas de pause dans ce jeu (le jeu final est en direct, #253)
        if (api.bandeau.actif()) api.bandeau.actions([]);
        if (config.modeBorne) return ecranPseudo();
        etat.joueur = await api.auth.exigerJoueur();
        // Page rechargée ou fermée en pleine partie : le joueur reprend sa place (#276) ; surPartie montre la salle
        if (await etat.partie.reprendre()) return undefined;
        return apresIdentification();
    } catch (e) {
        return erreurBloquante(e);
    }
}

demarrer();
