/*
 * État de la page (#370) : le seul endroit où il vit. Les écrans (`src/ecrans/`) et le jeu (`src/jeu/`) le lisent et
 * l'écrivent ici, avec les accesseurs ci-dessous (titres, salle des coéquipiers, épreuve, joueur seul…).
 *
 * Seul accès à Navinum : la librairie @navinum/api (`api`, créée ici une fois pour toute la page).
 */
import { suiviAttention } from './interface/attention.js';
import { lireTutoriel } from './interface/tutoriel.js';
import { seulDans } from './reseau/equipe.js';
import { creerLimiteur } from './reseau/signaux.js';

export const { NavinumAPI } = window;
export const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
export const { erreurs } = NavinumAPI;
export const app = document.getElementById('app');
export const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** Mission gagnée : temps laissé aux personnages pour sauter de joie avant le bilan (ms ; pose fixe si mouvement réduit). */
export const DELAI_VICTOIRE = reduit ? 900 : 1800;
export const afficherFps = /[?&]fps\b/.test(window.location.search);

export const etat = {
    nom: document.title.split(' — ')[0],
    config: null,
    joueur: null,
    joueurDuPoste: false, // en place sur l'écran du musée, venu du portail (#5) : jamais déconnecté par le jeu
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
    rejouer: null, // panneau « Rejouer avec d'autres » de l'écran de fin (#503), ou null
    enigmes: [], // énigmes de la configuration (sans leurs secrets)
    ouverte: null, // énigme affichée dans le panneau
    saisies: new Map(), // rang → réponse en cours (gardée d'un rendu à l'autre)
    libererTourner: null, // focus gardé dans « Tourne ton téléphone » (#454) : rend le focus et retire le piège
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
export const titreObjet = (id) => (etat.config?.objets || []).find((f) => f?.id === id)?.titre || id;
/** Titre d'une salle. */
export const titreSalle = (id) => etat.salles.find((s) => s.id === id)?.titre ?? id;
/** Coéquipiers dans la même salle que nous (salle inconnue : on les suppose avec nous). */
export const memeSalle = (nom) => (etat.sallesJoueurs.get(nom) ?? etat.salles[0]?.id) === etat.salle?.id;

/** Partie avec une épreuve (énigmes vérifiées par le serveur) ? */
export const epreuve = () => (etat.multi ? etat.partie?.etat().epreuve ?? null : null);
/** Seul dans la partie (entraînement) : une énigme « à deux » se valide en deux temps. */
export const seul = () => seulDans(etat.partie?.etat());

/** Coéquipiers dans la partie (pas l'entraînement seul) : le chrono tourne pour eux pendant le tutoriel. */
export const avecCoequipiers = () => etat.multi && !etat.entrainement;
