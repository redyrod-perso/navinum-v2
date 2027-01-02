/*
 * WorldTrip (#373) : voyage éducatif en 3D. Lot 1 : la destination « Le marché », le personnage, la caméra à la
 * 3e personne, les commandes (clavier, souris, tactile), la qualité automatique et le chargement (partie 1) ; la
 * marchande et son dialogue, deux objets à ramasser, le carnet de voyage, les lieux proches et le menu (partie 2).
 * Lot 2 (#387) : catalogue de scènes et voyage réglé dans l'admin (1 à 3 destinations, leurs PNJ et leurs objets),
 * point de sortie vers la destination suivante, carnet de tout le voyage.
 * Lot 3 (#392) : missions confiées par les PNJ, étapes quiz et dialogue jugées par l'épreuve du serveur (une partie
 * solo par mission, src/partie.js), indices, explications révélées, reprise après un rechargement (partie 1) ; étape
 * collecte (« Donner… » un objet du carnet), repères de mission, onglet « Missions » du carnet, XP et médailles par les
 * règles du manifeste (événement `mission.terminee`, partie 2).
 * Lot 4 (#406, partie 1/2) : voyage à plusieurs (2 à 8 joueurs, chacun sur son appareil) : entrée par les écrans
 * communs de la librairie, partie de voyage, autres joueurs en 3D (couleur, nom), liste de l'équipe, départ ensemble
 * vers la destination suivante, reprise après un rechargement (src/groupe.js).
 * Lot 5 (#484, partie 1/2) : compagnon de voyage (« Lou » par défaut ; à plusieurs, chacun le sien, #691) : il suit le joueur, lui montre
 * où aller (son bouton ou touche C, #709), parle dans une bulle (src/logique/compagnon.js, src/ecrans/compagnon.js).
 * Partie 2/2 : il accompagne les missions (tête et bulle dans les panneaux, indices, réplique d'étape, réactions aux
 * verdicts et à la fin de mission), propose son aide au joueur immobile ; « Le compagnon parle de lui-même » au menu.
 *
 * Tutoriel (#531, #581) : écrans courts pendant le chargement, réglés dans l'admin, puis choix du niveau, puis « Entrer »
 * (src/logique/tutoriel.js, src/ecrans/tutoriel.js). Chaque écran se montre une fois par joueur (`api.dejaVu`) ; à plusieurs,
 * chacun lit à son rythme (src/logique/lecture.js). Dans le jeu (#582), trois bulles la première fois (src/logique/conseils.js) ;
 * « Revoir le tutoriel » et « Conseils dans le jeu » dans le menu.
 *
 * Organisation :
 * - src/scenes/ : catalogue des scènes (plan de chaque destination : obstacles, départ, emplacements nommés, #387) ;
 * - src/logique/ : déplacement et collisions, trajets, proximité, caméra, qualité, commandes, carnet, contenu d'une
 *   destination (voyage.js), sans DOM ni Babylon.js, testés par `npm test` ;
 * - src/scene/monde.js : Babylon.js (chargé à la demande : le moteur ne bloque pas l'écran de chargement) ;
 * - src/interface/ : écoute du clavier, de la souris et du toucher ; src/ecrans/ : chargement, exploration, panneaux ;
 * - outils/blender/ : scripts qui construisent les modèles public/modeles/*.glb.
 *
 * Navinum n'est joint que par la librairie @navinum/api (configuration, en-tête commun, commandes communes, joueur, mémoire, partie) : aucun
 * fetch ni stockage direct. Le carnet, les réglages et les missions sont gardés par api.memoire ; les réponses des
 * missions sont jugées par le serveur (épreuve).
 */
import './styles.css';
import { el } from './affichage/dom.js';
import { annoncer } from './affichage/annonce.js';
import { couleurTheme, eclaircir } from './affichage/theme.js';
import { api, app, erreurs, etatLocal } from './etat.js';
import { apparenceAvatar, couleurTenue } from './logique/avatar3d.js';
import { ecranChargement } from './ecrans/chargement.js';
import { ecranExploration } from './ecrans/exploration.js';
import {
    actionPour, libelle, nomCourt, ouvrirCarnet, ouvrirDialogue, ouvrirFerry, ouvrirFiche, ouvrirLigne, ouvrirSortie, verbe,
} from './ecrans/interactions.js';
import {
    accelerer, attenteAuPasseur, bulleFerry, choixEmbarquement, destinationsDepuis, duVehicule, embarquementEnCours, embarquementRefuse,
    issueEmbarquement, lireVehicule, nomDuBut, phaseFerry, resteTraversee, texteDuTrajet, texteRefus, trajetCommun, traversee, traverseePermise, vueFerry,
} from './logique/ferry.js';
import { autreMissionIci, etapeIci, suiteApresEtape, texteDeLaSuite } from './logique/conversation.js';
import { ecartDuRang } from './logique/suite.js';
import { rappelerActivite, seJoueSeul } from './logique/activite.js';
import { raccourci, repliqueABord } from './logique/ligne.js';
import { ouvrirFin, texteNiveau } from './ecrans/fin.js';
import { ouvrirPhoto } from './ecrans/photo.js';
import { ouvrirSequence } from './ecrans/sequence.js';
import { ouvrirMenu } from './ecrans/menu.js';
import { ouvrirNouvellePartie } from './ecrans/nouvelle-partie.js';
import { ouvrirRecommencer } from './ecrans/recommencer.js';
import { chargerImage } from './affichage/images.js';
import { miniCarte, ouvrirCarte } from './ecrans/carte.js';
import {
    ouvrirEtape, ouvrirMessage, ouvrirMission, ouvrirReussite,
} from './ecrans/missions.js';
import { gesteDuMiniJeu, ouvrirMiniJeu } from './ecrans/mini-jeu.js';
import { fermerPanneau, panneauOuvert } from './ecrans/panneau.js';
import { ouvrirTutoriel } from './ecrans/tutoriel.js';
import { ecouterCommandes } from './interface/commandes.js';
import { lieuLePlusProche, positionIci, veillePosition } from './logique/position.js';
import { cameraDepart } from './logique/camera.js';
import { tourAFaire } from './logique/drone.js';
import { coteContraire } from './logique/bulle-cote.js';
import { suiviOuverture } from './logique/repli.js';
import { ecranDuTour } from './logique/tour-ecran.js';
import {
    cleLieu, cleObjet, compteObjets, decouvertsDe, decouvrir, estRecente, lireMemoire, marquerLus, marquerNouveaux, memoireAEcrire, memoireSansLaVille, mouvementsReduits, radiansParPixel,
    objetsDe, ramassesDe, recusDe, reunir, villeCommencee, villeNeuve, visiter,
} from './logique/carnet.js';
import {
    destinationsRapides, flechesDeRue, lieuxDeLaCarte, lieuxDecouverts, lireCarte, lireLieux, pastillesCoequipiers, plaquesProches,
    traitDeLigne,
} from './logique/carte.js';
import { niveauxDifferents, niveauxDuVoyage, voyageComplet, vueDuNiveau } from './logique/choix-niveau.js';
import {
    avisQuartiersOuverts, bilanDuNiveau, derniereDuNiveau, niveauALArrivee, niveauFini, niveauSuivant, niveauxFinis, verrouDuNiveau,
} from './logique/fin-niveau.js';
import { quartiersHorsNiveau } from './logique/niveaux.js';
import { programmeDuNiveau } from './logique/programme.js';
import { rejoindrePermis } from './logique/equipe.js';
import {
    bonusGagne, choixEssaye, consigneDeLEtape, etapeDeLaPartie, etapeReussie, indiceRevele, lieuDeLEtape, marquesDeMission, miniJeuPerdu, missionAcceptee, motDeLaFin, objetsAvantLEtape,
    missionAuPoint, missionDeLaPartie, missionRefaite, missionReussie, missionsDuCarnet, missionsDuVoyage, personnageDeLEtape, reponsesDeLEtape,
    suiviDesOffres, texteDeLaReponse, trouvaillesDuJoueur, voyageFini, xpDeMission, xpDesGains, xpDuVoyage, progressionDuVoyage,
} from './logique/missions.js';
import { TENUE_COMPAGNON, TENUE_PAR_DEFAUT, avecCompagnon, estFlou, lireTenue, nomDuFichier, tenueDuGenre, texteDeLaPhoto, texteDuCarton } from './logique/photo.js';
import { creerTemps } from './logique/photo-equipe.js';
import { carnetQuiCompte, ramasserIci, recevoirIci, voirEnPartie } from './logique/carnet-partie.js';
import { RIEN_TROUVE, dejaDansLeCarnet, mentionDe } from './logique/trouvailles.js';
import { sequenceA } from './logique/sequence.js';
import PHOTOGRAPHE from './photographe1880.json';
import { creerSons } from './affichage/sons.js';
import { enFichier, tirageNet, tirer } from './affichage/tirage.js';
import { suiviCaches } from './logique/vue.js';
import { ecartAngle } from './logique/deplacement.js';
import { PORTEE, RAYON_AUTOUR, aPortee, angleVers, autourDeMoi, distance, distancesDes, pointsPresents, texteDistance } from './logique/proximite.js';
import {
    HAUTEUR_TETE, cadenceParoles, choisirCible, compagnonPresent, coteDuBut, dureeBulle, lireCompagnon, reactionAuVerdict, suiviAide, veilleImmobile,
} from './logique/compagnon.js';
import { tireur } from './logique/repliques.js';
import {
    lireQuartiers, quartierFermeProche, quartiersFermes, sansRefermer, texteChargementQuartier, texteFerme,
} from './logique/quartiers.js';
import { lieuxDuMonument, monumentsDuCarnet, pagesNouvelles } from './logique/monuments.js';
import {
    autreMonument, choisirMonument, dansLaPhrase, dejaFaitPour, detailDeLObjectif, lieuObtenu, monumentsRestants, nomDuRepere, objectifCourant, paroleDeLEtape, paroleDeLObjectif, paroleDuPartage,
    apportDeLaNouvelle, paroleDuFait, parleDeLObjectif, sujetDeLObjectif,
} from './logique/objectif.js';
import { dansLeNoir, verrouDuVehicule } from './logique/aller-retour.js';
import { arretConseille, avecVehicule, mesureDuGain, paroleDeLaDescente, suiviVehicule, valeursDeLArret } from './logique/vehicule-conseille.js';
import { objetSignale, signalesTrouves, suiviSignal } from './logique/objet-signale.js';
import { avisDuMonument, suiviAvis } from './logique/avis.js';
import { DUREE_BANDEAU, notificationDe, resumeDeLaMission, suiteDeLaMission, textesDeLaProposition } from './logique/annonces.js';
import { suiviConseils } from './logique/conseils.js';
import { suiviDirection } from './logique/direction.js';
import { suiviChemin, suiviParoles } from './logique/guidage.js';
import { CLES, MOMENTS, clesDesEcrans, ecransDuTutoriel, lireTutoriel } from './logique/tutoriel.js';
import { altitudeRepere, lireVoyage } from './logique/voyage.js';
import { ouvrirPseudo } from './ecrans/pseudo.js';
import {
    allerAuCompte, appareilPartage, choisirPseudo, garderEnAttente, pseudoPossible, pseudoPropose, remplacerVoyage, retrouverJoueur, voyageEnAttente,
} from './joueur.js';
import {
    commencerActivite, commencerMission, demanderIndice, epreuveFinie, etapePassee, partieEnCours, passerActivite, preparerPartie, quitterPartie, repondre, reprendrePartie,
    reussirActivite, signalerFin, signalerTrouvaille,
} from './partie.js';
import { SCENES, SCENE_PAR_DEFAUT } from './scenes/index.js';
import {
    afficherEntree, apresImage, attendusSurPhoto, autresJoueurs, bougerSurPhoto, brancherGroupe, codeDuGroupe, coequipiersVus, brancherVoix, dejaFaitesEnGroupe, direMaLecture, enGroupe, ferryDuGroupe, faitesEnGroupe, horlogeCommune, idDuGroupe, indiceDeLEquipe, indicesDeLEquipe, joueurDeLEquipe, leadSuivi, lectureDeLEquipe,
    finisDuGroupe, maCouleur, membres, missionDeLEquipe, missionSuivie, modelesDeLaPhoto, monNom, monRang, nomDuLeader, monterAuFerry, niveauDuGroupe, niveauPropose, oublierPositions, partagerTrouvailles, partirAuFerry, passerAuFerry, passerAuNiveauEnGroupe,
    photoDuGroupe, presentsDeLEquipe, pretAPartir, pretPourPhoto, proposerMission, quitterGroupe, reglerNiveau, relireMission, reprendreGroupe, sansAutreIndice, suisLeader, suivrePhoto, trouvaillesDeLEquipe, trouvesDeLEquipe, veillerAuDepart, voteEnCours,
} from './groupe.js';

api.onError((info) => console.warn(`[${etatLocal.nom}] ${info.code} :`, info.message));

/**
 * Partie en cours : le voyage (destinations de la configuration), la destination jouée (`destination` : son rang),
 * carnet et réglages (gardés par api.memoire), monde 3D, commandes, écran.
 */
const jeu = {
    /** Voyage au niveau joué ; `complet` : tous niveaux réunis, pour la mémoire et le carnet (src/logique/choix-niveau.js). */
    voyage: [], complet: [], destination: 0, carnet: null, options: null, garde: false, monde: null, commandes: null, ecran: null, aPortee: null,
    /** Carnet de la dernière partie à plusieurs (#840, src/logique/carnet-partie.js), ou null ; carnetDuJeu() dit lequel compte. */
    carnetPartie: null,
    /** Tutoriel (#581) : { actif, ecrans, bulles } de la configuration (src/logique/tutoriel.js). */
    tutoriel: lireTutoriel(null),
    /** Bulles de la première fois (#582) : leur suivi, et le nom du premier objet ramassé tant que sa bulle n'est pas vue. */
    conseils: { suivi: suiviConseils(), objet: null, /** La présentation de la boussole est à l'écran. */ boussole: false },
    /** Chemin jusqu'à l'objectif (#779, src/logique/guidage.js) : son suivi, et ce qu'il dit à cette image (null : rien à montrer). Chevrons : src/logique/direction.js. */
    chemin: suiviChemin(),
    conseilVehicule: suiviVehicule(),
    /** Marche épargnée par le trajet conseillé, mesurée sur les vrais chemins (#830), ou null. */
    mesure: null,
    /** Objet que Lou fait remarquer avant de parler du véhicule (#811, src/logique/objet-signale.js). */
    signal: suiviSignal(),
    guidage: null,
    direction: suiviDirection(),
    /**
     * Cartes d'avis (#685, src/logique/avis.js) ; monuments de la ville encore à découvrir, et celui qu'on montre ({ reste, monument }) ;
     * niveau suivant à proposer, objets restant à trouver.
     */
    avis: suiviAvis(),
    /** Cartes d'un indice pris par un coéquipier (#765), retirées à l'étape suivante. */
    avisIndices: [],
    /**
     * Temps forts des missions (#769), un à la fois et dans l'ordre, quand l'écran est libre : { fete() } (écran de la mission réussie ; `perdue()`
     * si la ville est quittée avant) ou { mission } (bandeau « Nouvelle mission »).
     */
    annonces: suiviAvis({ duree: DUREE_BANDEAU }),
    /** Consignes et mission proposée à l'équipe, reçues parfois avant l'écran de la ville. */
    consignes: [],
    proposition: null,
    restants: [],
    monument: null,
    suivant: null,
    objetsRestants: 0,
    /**
     * Objectif courant (#690, src/logique/objectif.js) : ligne « À faire », repère principal, but des cartes, « Où aller ? ». `depend` : ce
     * dont il a été tiré ; `objectifDit` : clé de celui qui a été annoncé, `aDire` : Lou doit encore le dire, après { situation, valeurs } (situation null : rien avant).
     */
    objectif: null,
    depend: [],
    objectifDit: null,
    aDire: null,
    /** À plusieurs (#691) : dernière avancée d'un coéquipier pas encore dite, { type: 'etape' | 'objet' | 'lieu', joueur } ; état de `api.voix`. */
    nouvelle: null,
    voix: null,
    /**
     * Niveau de difficulté (#574) : `niveaux` = { declares, proposes, voyages (id → voyage), differents } (lireLesNiveaux()) ;
     * `niveau` joué, ou coché sur l'écran de chargement (null : le jeu n'en déclare pas) ; `niveauFixe` : choisi pour tout
     * le voyage ; `dernierNiveau` : dernier joué seul (mémoire) ; `choix` : { ecran, fige, fixer(), attente (promesse),
     * entre, lecture (tutoriel ouvert) } de l'écran de chargement affiché ; `choixHote` : niveau coché par l'hôte, en avance sur la partie.
     */
    niveaux: null, niveau: null, niveauFixe: false, dernierNiveau: null, choix: null, choixHote: null,
    /** Joueur connecté (api.auth), ou null ; missions : { reussies, enCours } (src/logique/missions.js). */
    joueur: null,
    missions: { reussies: [], enCours: null },
    /** Progression des autres villes, telle qu'elle est dans la mémoire (#694, src/logique/carnet.js) : réécrite avec celle-ci. */
    autresVilles: {},
    /** Repères de mission de la destination : PNJ qui en confient une, cible de l'étape en cours, ou objet à chercher (#673) (majBandeau()). */
    marques: { offres: new Set(), cible: null, recherche: null, voir: null },
    /** Objets déjà au carnet au début de l'étape en cours (src/logique/missions.js objetsAvantLEtape()). */
    objetsAvant: null,
    /** Mission en cours perdue au rechargement (délai de retour passé) : son titre, annoncé à l'entrée. */
    interrompue: null,
    /** La partie à plusieurs s'est arrêtée pendant un chargement (#842) : le message, à montrer à l'arrivée ; null sinon. */
    groupeFini: null,
    /**
     * Voyage à plusieurs (#406) : destination où reprendre le voyage seul (la mémoire garde celle-ci, pas celle du
     * groupe), et destination du groupe reçue pendant un chargement (on y va dès l'entrée).
     */
    repriseSeul: 0,
    /** Page rouverte au retour de la connexion demandée par le jeu (#677) : le voyage reprend sans l'écran d'entrée. */
    retourConnexion: false,
    /** Ville du dernier tour de drone possible (#713, src/logique/drone.js tourAFaire()) ; undefined : on n'est encore entré nulle part. */
    tourVu: undefined,
    /**
     * Dernière position à pied, seul (#687) : { x, z, angle, destination, niveau }, ou null ; quand l'écrire ; heure (performance.now()) du
     * départ vers la connexion.
     */
    position: null,
    veillePosition: veillePosition(),
    versConnexion: -Infinity,
    /** « Te revoilà » attend ou se lit : Lou parle après. */
    revoila: false,
    attendue: null,
    /**
     * Missions à plusieurs (partie 2/2) : panneau d'étape ouvert ({ id, rang, vue } : réglée par un coéquipier, elle s'y
     * affiche), mission de l'équipe finie en attendant sa fermeture, débranchement des boutons vocaux de l'écran.
     */
    etapeOuverte: null,
    /** Mini-jeu ouvert par-dessus la ville (#850, src/ecrans/mini-jeu.js), ou null. */
    miniJeu: null,
    finEnAttente: null,
    /** Mission proposée à l'écran (#712) : { point, mission, vue, bloquee, attend (acceptée, réponse du leader attendue) }, ou null. */
    offreOuverte: null,
    /** Photo souvenir en préparation (#653) : { mission, tenue (promesse) }, ou null. */
    photo: null,
    /** La séquence du photographe, puis la photo, sont à l'écran (#656). */
    sequence: false,
    /** Objets cherchés que je viens de ramasser à plusieurs, leur bonus pas encore demandé (#770) : cleObjet() → { lieu, dire(xp) }. */
    pris: new Map(),
    photoOuverte: false,
    /**
     * Fin du niveau (#684) : `finEnCours`, de la dernière mission réussie à la photo refermée (un changement de niveau de l'équipe
     * attend) ; `bilanVu` : le panneau de fin a déjà été montré dans cette page ; `bilanOuvert` : ce panneau, tant qu'il est à l'écran.
     */
    finEnCours: false,
    bilanVu: false,
    bilanOuvert: null,
    /** « Recommencer cette ville » (#696) : effacement en cours, sauver() attend. */
    remise: false,
    debrancherVoix: null,
    /**
     * Carte d'une grande scène (#492) : { carte, url, mini, lieux } de la destination jouée (src/logique/carte.js), ou
     * null ; carrefour dont les plaques ont été annoncées.
     */
    carte: null,
    carrefour: null,
    /** Dernière téléportation près d'un coéquipier (#529, ms, performance.now()), ou null. */
    rejoint: null,
    /** Voile du fondu de cette téléportation (créé au premier usage). */
    fondu: null,
    /**
     * Compagnon de voyage (#484) : réglage de la configuration ({ actif, nom }), présent dans la destination jouée,
     * points d'intérêt déjà venus à portée (« Où aller ? » ne les montre plus), point montré par
     * « Où aller ? » (ou null), cadence des paroles, tireur de phrases, veille du joueur immobile, rythme de l'aide proposée, paroles selon le chemin (#779), indices restants de
     * l'étape en cours quand le serveur les a dits ({ id, rang, reste } ou null).
     */
    compagnon: {
        reglage: lireCompagnon(undefined), present: false, /** Bulle à l'écran dite de lui-même : 'objectif', 'partage', 'signal', 'autre' ou null */ spontanee: null, /** Mission où il a proposé de se répartir la recherche (#767), ou null */ partage: null, /** Objectif dont parle la bulle (sujetDeLObjectif()), ou null */ sujet: null, vus: new Set(), /** Ce qu'il a dit à bord du véhicule (#756) */ aBord: [], guide: null, cadence: cadenceParoles(), phrases: tireur(),
        veille: veilleImmobile(), paroles: suiviParoles(), aide: suiviAide(), reste: null,
    },
};
/**
 * Apparence 3D d'un avatar (#519, src/logique/avatar3d.js) : réglages ramenés au catalogue par le module `avatar` de
 * la librairie ; null sans réglages (apparence par défaut).
 */
function apparenceDe(reglages) {
    if (!reglages || !api.avatar) return null;
    const r = api.avatar.reglagesDepuis(reglages);
    return apparenceAvatar(r, api.avatar.couleurs(r));
}
/** Réglages de l'avatar du joueur ; `?avatar=<modèle>` (essais) pour un joueur qui n'en a pas. */
const mesReglages = () => jeu.joueur?.avatarReglages ?? api.avatar?.CATALOGUE.modeles[etatLocal.avatarEssai] ?? null;
/** Couleur du t-shirt : celle du rang à plusieurs, sinon la tenue de l'avatar, sinon celle du menu (#519). */
const maTenue = () => couleurTenue(apparenceDe(mesReglages()), {
    couleurRang: maCouleur() ? couleurTheme(`--nv-joueur-${maCouleur()}`) : null,
    couleurMenu: couleurTheme(`--nv-joueur-${jeu.options.couleur}`),
});

/** Destination jouée : { rang, scene (plan du catalogue), titre, accueil, points } (src/logique/voyage.js). */
const ici = () => jeu.voyage[jeu.destination];

/** Écran du musée (#638) : pas de « Toujours là ? » pendant un trajet ou un chargement (src/logique/activite.js). */
const activite = rappelerActivite(() => api.poste.signalerActivite());

/** Niveau de difficulté joué (#573, src/logique/niveaux.js), ou null si le manifeste n'en déclare pas. */
const niveauJoue = () => jeu.niveau;

/** Véhicule de la scène jouée (src/logique/ferry.js lireVehicule()), ou null ; relu seulement quand la scène change. */
function vehiculeIci() {
    const { plan } = ici();
    if (jeu.vehicule?.plan !== plan) jeu.vehicule = { plan, lu: lireVehicule(plan, { niveau: niveauJoue() }) };
    return jeu.vehicule.lu;
}

/**
 * Voyage de la configuration, revérifié, à chaque niveau de difficulté déclaré (#574 : en changer ne relit rien) : un
 * élément invalide est ignoré (console en mode debug). `?scene=<id>` (essais) ouvre seule cette scène du catalogue, vide.
 */
function lireLesNiveaux(config) {
    const vus = new Set(); // un même élément est relu à chaque niveau : signalé une fois
    const signaler = (message) => {
        if (etatLocal.debug && !vus.has(message)) console.warn(`[${etatLocal.nom}] ignoré : ${message}`);
        vus.add(message);
    };
    const source = etatLocal.scene ? { destinations: [{ scene: etatLocal.scene }] } : config;
    const declares = api.difficultes.declaration()?.niveaux ?? [];
    const ids = declares.length ? declares.map((n) => n.id) : [null];
    const voyages = new Map(ids.map((niveau) => [niveau, lireVoyage(source, SCENES, { parDefaut: SCENE_PAR_DEFAUT, signaler, niveau })]));
    const tous = [...voyages.values()];
    jeu.niveaux = { declares, proposes: niveauxDuVoyage(api.difficultes.proposes(), voyages), voyages, differents: niveauxDifferents(tous) };
    jeu.complet = voyageComplet(tous);
}

/** Le voyage devient celui du niveau `id`. */
function jouerAuNiveau(id) {
    jeu.niveau = jeu.niveaux.voyages.has(id) ? id : [...jeu.niveaux.voyages.keys()][0];
    jeu.voyage = jeu.niveaux.voyages.get(jeu.niveau);
}

/** Couleurs lues dans le thème pour la scène (README : « Couleurs de la scène ») ; null : valeur par défaut du jeu. `ciel`
 *  ne sert qu'à une scène qui ne déclare pas le sien (#616). */
function couleursDuTheme() {
    return { ciel: eclaircir(couleurTheme('--nv-brume'), 0.35), eau: couleurTheme('--nv-turquoise-clair'), barriere: couleurTheme('--nv-corail') };
}

/**
 * Quartiers fermés de la destination jouée (#488, grande scène) : selon ses missions réussies (`ouvreApres` du plan,
 * src/logique/quartiers.js), celles de l'équipe à plusieurs (#695 : les mêmes barrières pour tous). Aucun après le premier niveau
 * (#697 : toute la ville est ouverte). Recalculés seulement quand une mission est réussie (`cle`). `fermes` : ceux qu'une mission ouvre (carte,
 * véhicule) ; `barres` : ceux-là et les quartiers absents du niveau joué (#574 : bord de la zone, barrières) ; `ouverts` : ceux
 * que le niveau joué a ouverts d'emblée.
 */
function quartiersIci() {
    const d = ici();
    const reussies = missionsFaites();
    const cle = `${jeu.niveau}|${jeu.destination}|${reussies.join(',')}`;
    if (jeu.quartiers?.cle !== cle) {
        const quartiers = lireQuartiers(d.scene);
        const selonMissions = quartiersFermes(lireQuartiers(d.plan), { missions: d.missions ?? [], reussies, depart: d.plan.depart });
        const toutOuvert = jeu.niveaux.declares.findIndex((n) => n.id === jeu.niveau) > 0;
        const fermes = toutOuvert ? [] : jeu.monde && jeu.quartiers ? sansRefermer(selonMissions, jeu.quartiers.fermes) : selonMissions;
        const horsNiveau = quartiersHorsNiveau(d.scene, jeu.niveau, jeu.niveaux.proposes.niveaux);
        const ouverts = toutOuvert && !horsNiveau.length ? selonMissions : []; // « Tous les quartiers sont ouverts » : seulement si c'est vrai (#760)
        jeu.quartiers = { cle, quartiers, fermes, ouverts, barres: [...fermes, ...horsNiveau] };
    }
    return jeu.quartiers;
}

/** Mémoire du joueur : null sans joueur connecté (le voyage attend alors dans l'onglet, src/joueur.js). */
async function lireLaMemoire() {
    try {
        jeu.joueur = await api.auth.reprendre() ?? null;
        jeu.garde = Boolean(jeu.joueur);
        return jeu.garde ? await api.memoire.lire() : null;
    } catch (e) {
        console.warn(`[${etatLocal.nom}] mémoire du joueur indisponible :`, e);
        // Réseau coupé : promenade sans joueur, plutôt que d'écrire par-dessus un voyage non lu ; avecJoueur() le retrouvera
        if (pseudoPossible() && e?.code !== 'INTROUVABLE') Object.assign(jeu, { joueur: null, garde: false });
        return null;
    }
}

/** Niveau de tout le monde avant la mémoire version 6 : le plus complet d'alors, donc jamais un niveau optionnel (#760). */
const niveauAvant = () => jeu.niveaux.declares.findLast((n) => !n.optionnel)?.id ?? null;

/** Mémoire brute (ou null) → progression de la ville ouverte, revérifiée sur tous les niveaux ; celle des autres villes, telle quelle (#694). */
const lireSaMemoire = (m) => lireMemoire(m, jeu.complet, {
    niveauAvant: niveauAvant(), sceneConnue: (id) => Object.hasOwn(SCENES, id),
});

/**
 * Mémoire relue avec le contenu de tous les niveaux (#574 : jouer un niveau n'efface rien d'un autre) ; niveau de départ :
 * `?niveau=` (essais), sinon niveauALArrivee(). Avant la version 6, tout le monde jouait au niveau
 * le plus complet, le dernier déclaré.
 */
function relireMemoire(memoire) {
    // Voyage commencé sans joueur (#677) : retrouvé tel quel, ou réuni à celui du joueur qui vient d'arriver
    const attente = voyageEnAttente();
    jeu.reprise = estRecente(attente ?? memoire, jeu.complet, Date.now());
    // Invité parti vers son compte : sa mémoire le dit aussi (#687), mais elle ne s'efface pas avec l'onglet
    jeu.retourConnexion = attente?.connexion === true || (memoire?.connexion === true && estRecente(memoire, jeu.complet, Date.now()));
    // Joueur sans mémoire : c'est son premier voyage, celui qu'il vient de commencer
    if (attente && memoire) Object.assign(jeu, reunir(lireSaMemoire(memoire), lireSaMemoire(attente), jeu.complet, { memeVille: jeu.retourConnexion }));
    else Object.assign(jeu, lireSaMemoire(memoire ?? attente));
    if (attente && jeu.garde) {
        sauver();
        api.memoire.oublierAttente();
    }
    jeu.niveauFixe = niveauDEssai();
    jouerAuNiveau(jeu.niveauFixe ? etatLocal.niveau : niveauALArrivee(jeu.niveaux, jeu.dernierNiveau, jeu.destination, reussiesSeul(), !jeu.retourConnexion));
}

/** Ce que la mémoire garde. À plusieurs, la mission en cours est celle de l'équipe (dans la partie) : le voyage seul. */
const voyageAGarder = () => memoireAEcrire({
    ...jeu,
    ...(enGroupe() ? { destination: jeu.repriseSeul, missions: { ...jeu.missions, enCours: null } } : {}),
    // Fiche du portail (#706) : elle montre une ville par étape
    finis: jeu.niveaux.differents && jeu.voyage.length === 1 ? niveauxFinis(jeu.niveaux, 0, reussiesSeul()) : [],
}, Date.now());

/** Écrit le carnet et les réglages (sans joueur : dans l'onglet, en attendant). Une écriture à la fois, la dernière l'emporte. */
let ecriture = Promise.resolve();
function sauver({ connexion = false, keepalive = false } = {}) {
    if (jeu.remise) return; // ville en cours d'effacement (#696) : l'ancienne serait réécrite par-dessus
    const etat = { ...voyageAGarder(), ...(connexion ? { connexion } : {}) };
    jeu.veillePosition.ecrite(jeu.position, performance.now());
    if (!jeu.garde) {
        garderEnAttente(etat);
        return;
    }
    ecriture = ecriture.then(() => api.memoire.ecrire(etat, { keepalive })).catch((e) => {
        console.warn(`[${etatLocal.nom}] carnet non enregistré :`, e);
    });
}

/** « Se connecter » ou « Créer un compte » dans le panneau du profil (#677) : le voyage est gardé avant de quitter la page. */
async function avantConnexion() {
    if (jeu.carnet) {
        jeu.versConnexion = performance.now();
        sauver({ connexion: Boolean(jeu.monde) });
    }
    await ecriture;
}

/** Après chaque image (#687) : où est le joueur, à pied et seul ; ni à bord, ni pendant la photo. Rien sur un appareil partagé. */
function noterPosition() {
    if (enGroupe() || appareilPartage() || enTraversee() || jeu.sequence || jeu.photoOuverte) return;
    const { x, z, angle } = jeu.monde.etat;
    jeu.position = { x, z, angle, destination: jeu.destination, niveau: jeu.niveau ?? null };
    garderPosition();
}

/**
 * Écrit la position si elle a changé : de temps en temps, ou au `depart` (page cachée ou quittée). Pas en partant se connecter : le
 * voyage est déjà gardé, avec de quoi reprendre directement.
 */
function garderPosition({ depart = false } = {}) {
    // En équipe, la position n'est pas gardée ; l'heure l'est : une page rechargée après une longue visite ne refait pas le tour (#713)
    if (depart && jeu.monde && enGroupe() && !appareilPartage() && performance.now() - jeu.versConnexion >= 30000) sauver({ keepalive: true });
    if (!jeu.monde || enGroupe() || appareilPartage() || performance.now() - jeu.versConnexion < 30000) return;
    if (jeu.veillePosition.due(jeu.position, performance.now(), { depart })) sauver({ keepalive: depart });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) garderPosition({ depart: true }); });
window.addEventListener('pagehide', () => garderPosition({ depart: true }));

/** Position où reprendre dans la destination et au niveau montrés, ou null. À plusieurs, celle de l'équipe décide. */
const positionGardee = () => (enGroupe() || appareilPartage() ? null : positionIci(jeu.position, jeu));

/**
 * Session expirée que la librairie n'a pas pu reprendre (#671) ; elle montre « Ta session a expiré ». Le voyage attend dans
 * l'onglet : reconnecté, le joueur retrouve aussi sa mission en cours, dont la partie n'est pas quittée ici.
 */
function sessionPerdue() {
    Object.assign(jeu, { joueur: null, garde: false, sessionPerdue: true, photo: null });
    if (appareilPartage() && (jeu.sequence || jeu.photoOuverte || jeu.bilanOuvert)) fermerPanneau(); // ni sa photo (#656), ni son bilan
    avantConnexion();
    if (jeu.monde) avantPanneau();
}

/** « Continuer la visite » : promenade sans joueur. La mission en cours s'arrête ; la prochaine demandera un pseudo ou un compte. */
async function continuerSansJoueur() {
    jeu.sessionPerdue = false;
    if (!jeu.monde) { // écrans d'entrée en partie : ils ont besoin d'un joueur
        window.location.reload();
        return;
    }
    fermerPanneau();
    if (!enGroupe()) jeu.missions = { ...jeu.missions, enCours: null };
    await quitterPartie(); // à plusieurs : le voyage continue seul (branchements.fin)
    sauver();
    majBandeau();
    if (!panneauOuvert()) apresPanneau();
    annoncer('Tu peux continuer à te promener.');
}

async function demarrer() {
    try {
        const { config, manifest, interactif } = await api.configuration.charger();
        etatLocal.config = config;
        // Nom du jeu : celui saisi dans l'admin, à défaut celui du manifeste ; jamais en dur
        etatLocal.nom = interactif.libelle || manifest?.libelle || etatLocal.nom;
        document.title = `${etatLocal.nom} — Navinum`;
        api.auth.surSessionPerdue({ perdue: sessionPerdue, continuer: continuerSansJoueur });
        if (config.bandeau !== false) api.bandeau.afficher({
            entete: true,
            avantConnexion,
            avantPortail: () => {
                garderPosition({ depart: true });
                return ecriture;
            },
        });
        api.bandeau.ecran({ enPartie: false });
        lireLesNiveaux(config);
        jouerAuNiveau(jeu.niveaux.proposes.defaut);
        jeu.compagnon.reglage = lireCompagnon(config.compagnon, (m) => { if (etatLocal.debug) console.warn(`[${etatLocal.nom}] ignoré : ${m}`); });
        jeu.tutoriel = lireTutoriel(config.tutoriel, (m) => { if (etatLocal.debug) console.warn(`[${etatLocal.nom}] ignoré : ${m}`); });
        etatLocal.interactif = manifest?.id ?? null;
    } catch (e) {
        console.error(e);
        const message = e?.code ? erreurs.decrire(e).message : 'Le voyage n’a pas pu être chargé. Recharge la page.';
        app.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, message));
        return;
    }
    // Le moteur 3D (3 Mo) se télécharge pendant qu'on relit la mémoire (erreur éventuelle : au chargement de la
    // destination) ; on reprend à la destination où le joueur s'était arrêté
    import('./scene/monde.js').catch(() => {});
    relireMemoire(await lireLaMemoire());
    // `?qualite=` (essais) l'emporte sur le réglage gardé
    if (etatLocal.qualite !== 'auto') jeu.options.qualite = etatLocal.qualite;
    await entrerDansLeVoyage(etatLocal.config);
}

/**
 * Voyage à plusieurs (#406) : avec un joueur connecté (pas sur une borne, appareil partagé), les écrans communs
 * d'entrée en partie (créer, rejoindre, jouer seul). Ouvert sans joueur par un lien d'invitation ou celui d'une partie ouverte
 * (`?nvouverte=`, #503) : connexion par le
 * portail. Page rechargée : la partie de voyage reprend (sinon la mission solo en cours, comme avant).
 */
async function entrerDansLeVoyage(config) {
    const aPlusieurs = !config.modeBorne;
    if (aPlusieurs && !jeu.joueur && (api.multijoueur.codeInvitation() || api.multijoueur.idPartieOuverte())) {
        jeu.joueur = await api.auth.exigerJoueur().catch(() => null);
        jeu.garde = Boolean(jeu.joueur);
        if (jeu.garde) relireMemoire(await api.memoire.lire().catch(() => null));
    }
    jeu.repriseSeul = jeu.destination;
    const groupePossible = aPlusieurs && jeu.garde;
    let etat = null;
    if (jeu.garde) {
        preparerPartie(etatLocal.interactif);
        if (groupePossible) brancherGroupe(branchements, etatLocal.interactif);
        try {
            etat = await reprendrePartie({ seul: Boolean(jeu.missions.enCours) });
        } catch (e) {
            console.warn(`[${etatLocal.nom}] partie non retrouvée :`, e);
        }
    }
    if (groupePossible && reprendreGroupe(etat)) return;
    await retrouverMission(etat);
    // Une mission solo en cours se termine seul, un voyage quitté pour se connecter continue ; sinon, le choix : seul ou à plusieurs
    if (groupePossible && !jeu.missions.enCours && !jeu.retourConnexion) afficherEntree();
    else await chargerDestination();
}

/** Branchements du voyage à plusieurs (src/groupe.js). */
const branchements = {
    destination: () => jeu.destination,
    voyage: () => jeu.voyage,
    limites: () => ici().scene.limites,
    scene: () => ici().scene.id,
    avatar: () => jeu.joueur?.avatarReglages ?? null,
    /** Ma tenue sur la photo souvenir (#653). */
    tenue: () => maTenueDePhoto(),
    /** Apparence 3D de l'avatar d'un coéquipier (#519), ou null. */
    apparence: (reglages) => apparenceDe(reglages),
    seul: () => {
        // Entré dans une partie à plusieurs, puis ressorti (#786) : celle de la mission n'existe plus
        if (jeu.missions.enCours && !partieEnCours()) {
            interrompreMission();
            sauver();
        }
        chargerDestination();
    },
    niveau: () => majNiveau(),
    niveaux: () => [...jeu.niveaux.voyages.keys()],
    // Un voyage que le niveau ne change pas n'a rien à ouvrir : rien à écrire
    finis: (id) => (jeu.niveaux.differents ? jeu.voyage : []).flatMap((d, rang) => niveauxFinis(jeu.niveaux, rang, [...reussiesSeul(), id]).map((n) => `${rang}/${n}`)),
    verrous: () => majVerrou(),
    suivreNiveau: () => {
        if (jeu.monde) rattraperNiveau();
        else majNiveau(); // en chargement : pris en compte ici, ou à l'entrée
    },
    /** La partie de voyage commence ou reprend, à la destination du groupe. */
    entrer: (rang) => {
        // Une mission solo d'avant n'a plus de partie : elle reprendra au début (seul) ; à plusieurs, c'est la mission
        // de l'équipe qui compte. Reprise en pleine mission : l'état de la partie, reçu pendant l'entrée, a déjà mis
        // la mission de l'équipe en cours, elle n'est pas interrompue
        if (jeu.missions.enCours && jeu.missions.enCours.id !== missionDeLEquipe()?.mission.id) {
            interrompreMission();
        }
        jeu.destination = rang;
        jeu.objetsAvant = null; // ceux d'avant la partie n'y comptent pas (#840)
        chargerDestination();
    },
    suivre: suivreLeGroupe,
    equipe: () => {
        jeu.ecran?.equipe(membres());
        majLectures();
    },
    lecture: () => majLectures(),
    offres: () => { if (jeu.monde) majBandeau(); },
    propositionRetiree: (id, remplacee) => {
        const { offreOuverte: offre, monde } = jeu;
        const attend = offre?.attend && offre.mission.id === id;
        // Lancée, elle arrive par l'état de la partie, parfois un peu après : seulement si rien ne vient
        setTimeout(() => {
            if (attend && jeu.offreOuverte === offre) reproposer('Mission pas encore lancée : tu peux la proposer de nouveau.');
            else if (!attend && !remplacee && monde && jeu.monde === monde && enGroupe() && !suisLeader() && !missionDeLEquipe() && !faitesEnGroupe().includes(id)) {
                const titre = ici().missions.find((m) => m.id === id)?.titre;
                const leader = joueurDeLEquipe(nomDuLeader());
                if (titre && leader) notifier({ titre: `${leader.nom} préfère attendre`, detail: `« ${titre} » : elle peut être proposée de nouveau.`, joueur: leader });
            }
        }, 2000);
    },
    /** Mission proposée au leader (propositionALEquipe(), avec `actions`), ou null. */
    proposition: (p) => {
        jeu.proposition = p;
        majProposition();
    },
    /** L'équipe commence cette mission (#769) : bandeau chez chacun, dès que son écran est libre. */
    nouvelleMission: (mission) => jeu.annonces.ajouter({ mission }, performance.now()),
    /** Un coéquipier a fait avancer la mission (#691) : une notification (#769), et l'objectif qui change (annoncerObjectif()). */
    nouvelle: (n) => {
        jeu.nouvelle = n;
        const m = missionDeLEquipe();
        const joueur = joueurDeLEquipe(n.joueur);
        // Le panneau ouvert sur cette étape montre déjà la réponse du coéquipier
        const vue = n.type === 'etape' && jeu.etapeOuverte?.id === m?.mission.id && jeu.etapeOuverte.rang === m.etape - 1;
        const notification = m && joueur && jeu.monde && !vue ? notificationDe(n, m, presentsDeLEquipe().length) : null;
        if (notification) notifier({ ...notification, joueur });
    },
    /**
     * Un coéquipier a pris un indice, que chacun paie : notification ; il reste dans la bulle du compagnon (#765). Sans
     * compagnon, la ligne des consignes le montre.
     */
    indiceRecu: ({ titre, texte, joueur }) => {
        if (!jeu.monde?.compagnon) return;
        const avis = { titre: `${titre} · ${coutIndice()}`, detail: texte, icone: 'autour', joueur };
        jeu.avisIndices.push(avis);
        montrerAvis(avis);
    },
    compagnon: () => (compagnonPresent(jeu.compagnon.reglage) ? jeu.compagnon.reglage.nom : null),
    mission: suivreMissionDuGroupe,
    /**
     * Fin de la mission de l'équipe : l'événement de fin (XP) part tout de suite, avant que le leader ne lance la
     * suivante (le serveur juge l'épreuve qu'il nomme, `m.rang`, #481 : même arrivé en retard) ; la réussite s'affiche, elle, après la
     * fermeture d'un panneau d'étape ouvert. Rend la promesse de l'envoi (le leader l'attend avant d'en lancer une autre).
     */
    missionFinie: (m) => {
        const refaite = jeu.missions.reussies.some((r) => r.id === m.mission.id);
        // Déjà comptée avant un rechargement ; refaite avec l'équipe (#503), elle rapporte comme toute nouvelle partie
        if (refaite && !missionSuivie(m.rang)) return Promise.resolve(null);
        // Deux missions finies pendant qu'un même panneau était ouvert : la première est comptée, et fêtée la première
        if (jeu.finEnAttente) terminerMissionDuGroupe();
        const gains = signalerFin(m.mission, m.rang);
        jeu.finEnAttente = { m, gains, refaite, derniere: derniereDuNiveau(ici(), dejaFaitesEnGroupe() ?? [], m.mission.id) };
        if (!jeu.etapeOuverte) terminerMissionDuGroupe();
        return gains;
    },
    avertir: (texte) => (jeu.monde ? avertir(texte) : annoncer(texte)),
    consignes: (lignes) => {
        jeu.consignes = lignes;
        jeu.ecran?.consignes(lignes);
    },
    voix: (v) => {
        jeu.voix = v;
        jeu.ecran?.parole(v);
    },
    message: (titre, texte) => {
        annoncer(texte);
        if (panneauOuvert() && jeu.monde && !jeu.sessionPerdue) montrerAvis({ titre, detail: texte });
        if (panneauOuvert() || !jeu.monde || jeu.sessionPerdue) return;
        avantPanneau();
        ouvrirMessage(titre, texte, { surFermer: apresPanneau });
    },
    missionFermee: () => {
        const mission = missionEnCours();
        if (!mission) return;
        const pnj = pointDe(mission.pnj)?.donnees.nom;
        const message = `La mission « ${mission.titre} » s’est arrêtée pendant ton absence. ${pnj ? `Reparle à ${pnj}` : 'Reparle au personnage'} pour la recommencer.`;
        fermerPanneau(); // une étape ouverte n'a plus de partie pour la juger
        jeu.missions = { ...jeu.missions, enCours: null };
        sauver();
        majBandeau();
        branchements.message('Mission arrêtée', message);
    },
    fin: (message) => {
        jeu.repriseSeul = jeu.destination;
        jeu.attendue = null;
        jeu.pris.clear();
        if (jeu.niveauFixe) jeu.dernierNiveau = jeu.niveau;
        annoncer(message);
        majNiveau(); // sur l'écran de chargement : ce joueur choisit maintenant son niveau
        majLectures();
        if (!jeu.monde) {
            jeu.groupeFini = message; // en chargement : montré à l'arrivée dans la ville (#842)
            return;
        }
        jeu.ecran.equipe([]);
        jeu.ecran.noms([]);
        jeu.debrancherVoix?.();
        jeu.debrancherVoix = null;
        jeu.monde.teindre(maTenue());
        jeu.monde.retirerObjets(ramassesDe(carnetDuJeu(), ici())); // seul de nouveau : ceux de mon carnet quittent la scène (#840)
        sauver();
        if (jeu.offreOuverte?.attend) { // plus de leader pour répondre : dit dans le panneau de la mission
            reproposer(message);
            return;
        }
        if (panneauOuvert()) {
            montrerAvis({ titre: 'Voyage à plusieurs', detail: message }); // dès le panneau fermé (#842)
            return;
        }
        avantPanneau();
        ouvrirMessage('Voyage à plusieurs', message, { surFermer: apresPanneau });
    },
};

/** Titre de la mission en cours, à n'importe quel niveau, ou null. */
const titreEnCours = () => missionsDuVoyage(jeu.complet).find((m) => m.id === jeu.missions.enCours?.id)?.titre ?? null;

/** La mission en cours n'a plus de partie : à reprendre au début, dit à l'arrivée dans la ville. */
function interrompreMission() {
    jeu.interrompue = titreEnCours();
    jeu.missions = { ...jeu.missions, enCours: null };
}

/** Un joueur du groupe est parti vers la destination `rang` : tout le monde le suit (panneau ouvert refermé). */
function suivreLeGroupe(rang) {
    if (!jeu.monde) {
        jeu.attendue = rang; // destination en chargement : on y va dès l'entrée
        return;
    }
    fermerPanneau();
    annoncer(`L’équipe part pour ${jeu.voyage[rang]?.titre ?? 'la destination suivante'}.`);
    allerA(rang);
}

/**
 * Missions (#392) : une mission en cours avant un rechargement est retrouvée par `partie.reprendre()` (`etat`, lu par
 * entrerDansLeVoyage() ; étape = score de
 * la partie). Partie finie entre-temps (dernière réponse juste) : la mission est réussie. Partie perdue (délai de retour
 * passé) : la mission est à reprendre au début, auprès du même personnage. Le niveau n'est pas encore choisi (#574) :
 * la mission est cherchée dans tous les niveaux.
 */
async function retrouverMission(etat) {
    if (!jeu.garde || !missionsDuVoyage(jeu.complet).length) return;
    const memo = jeu.missions.enCours;
    const mission = etat ? missionDeLaPartie(jeu.complet, etat) : null;
    const ici0 = ici().index;
    if (mission && mission.destination === ici0 && etat.etape === 'en_cours' && !epreuveFinie(etat)) {
        const rang = etapeDeLaPartie(mission, etat);
        const garde = memo?.id === mission.id ? memo : null;
        jeu.missions = {
            ...jeu.missions,
            enCours: garde?.etape === rang ? garde : { id: mission.id, etape: rang, essais: [], indices: [], e: garde?.e ?? [], n: garde?.n ?? 0 },
        };
        return;
    }
    // Partie finie entre-temps (dernière réponse juste, puis rechargement) : la mission est réussie et ses XP comptés
    // maintenant, avant de quitter le groupe (le serveur y reprend le résultat). Déjà comptée (réussie) : rien de plus.
    const finie = mission && epreuveFinie(etat) && !jeu.missions.reussies.some((r) => r.id === mission.id);
    if (finie) {
        const garde = memo?.id === mission.id ? memo : { id: mission.id, etape: mission.etapes.length, essais: [], indices: [], e: [], n: 0 };
        jeu.missions = missionReussie({ ...jeu.missions, enCours: garde });
        jeu.missions = xpDeMission(jeu.missions, mission.id, xpDesGains(await signalerFin(mission)));
    }
    if (etat) await quitterPartie(); // finie, dans le lobby, ou d'une mission qui n'est plus là
    if (!finie && memo) {
        jeu.interrompue = missionsDuVoyage(jeu.complet).find((m) => m.id === memo.id)?.titre ?? null;
        jeu.missions = { ...jeu.missions, enCours: null };
    }
    if (!finie && !memo) return;
    sauver();
}

/* ------------------------------------------------------------------------------------------------------------
 * Niveau de difficulté sur l'écran de chargement (#574, src/logique/choix-niveau.js)
 * ---------------------------------------------------------------------------------------------------------- */

/** `?niveau=` (essais) : ce niveau, sans condition. */
const niveauDEssai = () => jeu.niveaux.declares.some((n) => n.id === etatLocal.niveau);

/** Ce qui ferme le niveau `id` dans la ville ouverte (#697), pour ce joueur ou pour l'équipe présente ; '' : ouvert. */
const verrouIci = (id) => (niveauDEssai() ? '' : verrouDuNiveau(jeu.niveaux, id, jeu.destination, {
    reussies: reussiesSeul(), equipe: finisDuGroupe(jeu.destination), faites: faitesEnGroupe() ?? [],
}));

/** Niveau à montrer et à jouer, d'après la partie de voyage (à plusieurs) ou le choix du joueur (seul). */
function vueNiveauIci() {
    const groupe = niveauDuGroupe();
    // L'hôte voit la carte qu'il vient de cocher sans attendre la réponse du serveur
    if (groupe?.hote && !groupe.figee && jeu.choixHote) groupe.id = jeu.choixHote;
    const { proposes, differents } = jeu.niveaux;
    const declares = jeu.niveaux.declares.map((n) => ({ ...n, programme: programmeDuNiveau(jeu.niveaux, n.id, jeu.destination) }));
    const verrous = Object.fromEntries(declares.map(({ id }) => [id, verrouIci(id)]));
    const finis = enGroupe() ? [] : niveauxFinis(jeu.niveaux, jeu.destination, reussiesSeul());
    return vueDuNiveau({ declares, proposes, differents, choisi: jeu.niveau, fixe: jeu.niveauFixe, groupe, verrous, finis });
}

/** Mission en cours, seul, absente du niveau `id` : elle s'arrête si on y joue. Son titre, ou null. */
function missionPerdue(id) {
    const enCours = !enGroupe() && jeu.missions.enCours;
    if (!enCours || missionsDuVoyage(jeu.niveaux.voyages.get(id) ?? []).some((m) => m.id === enCours.id)) return null;
    return missionsDuVoyage(jeu.complet).find((m) => m.id === enCours.id)?.titre ?? null;
}

/**
 * Le niveau a pu changer (carte cochée, partie de voyage, départ de l'hôte) : le voyage et l'écran de chargement suivent.
 * Une fois figé pour cette destination, plus rien ne bouge.
 */
function majNiveau() {
    const { choix } = jeu;
    if (choix?.fige) return;
    const vue = vueNiveauIci();
    const avant = jeu.niveau;
    if (vue.id !== avant) jouerAuNiveau(vue.id);
    if (!choix) return;
    if (vue.mode === 'choix') {
        jeu.niveauFixe = false;
        // Le niveau de la partie vient de se fermer (#697 : arrivée, départ) : l'équipe voit celui qui le remplace
        const groupe = niveauDuGroupe();
        if (groupe?.id && vue.id !== (jeu.choixHote ?? groupe.id)) {
            choisirNiveau(vue.id);
            return;
        }
    }
    choix.ecran.reprise(!enGroupe() && !appareilPartage() && villeCommencee(jeu));
    // L'hôte avait cliqué « Entrer », mais un autre de ses onglets a figé un autre niveau : il le voit avant d'entrer
    if (choix.entre && vue.pret && vue.id !== avant) {
        choix.entre = false;
        choix.ecran.liberer();
    }
    const perdue = vue.mode === 'choix' ? missionPerdue(vue.id) : null;
    choix.ecran.niveau(vue, perdue ? `Ta mission en cours « ${perdue} » n’est pas à ce niveau : elle reprendra au début.` : '');
    const nom = jeu.niveaux.declares.find((n) => n.id === vue.id)?.nom;
    if (vue.mode === 'attente' && vue.id !== choix.annonce) annoncer(`L’hôte choisit le niveau : ${nom}.`);
    if (vue.mode === 'ligne' && choix.annonce) annoncer(`${vue.texte}.`);
    choix.annonce = vue.mode === 'attente' ? vue.id : null;
    if (!vue.pret) return;
    choix.fige = true;
    choix.fixer();
}

/** Une carte est cochée : seul, le niveau change ; l'hôte l'envoie aussi à son équipe. */
function choisirNiveau(id) {
    if (!enGroupe()) jouerAuNiveau(id);
    else {
        jeu.choixHote = id;
        reglerNiveau(id).catch((e) => {
            // Redit à « Entrer », qui envoie le niveau à nouveau ; figé entre-temps : la partie l'emporte
            console.warn('Niveau non envoyé :', e);
        });
    }
    majNiveau();
}

/** « Entrer » : le niveau est fixé (pour toute l'équipe si je suis l'hôte), puis on entre dès que la destination est prête. */
async function entrerAuNiveau() {
    const { choix } = jeu;
    choix.entre = true;
    choix.ecran.occuper();
    await api.boutons.image(); // l'appui se voit avant tout travail (#689)
    const groupe = niveauDuGroupe();
    if (groupe?.hote && groupe.id && !groupe.figee) {
        try {
            await reglerNiveau(jeu.niveau, { figer: true });
        } catch (e) {
            console.warn('Niveau non figé :', e);
            jeu.choixHote = null;
            // Déjà figé (autre onglet) et reçu : l'écran montre le niveau de la partie, rien à refaire
            if (!choix.fige) {
                choix.entre = false;
                majNiveau();
                choix.ecran.refuser(e?.code ? erreurs.decrire(e).message : 'Niveau non enregistré. Vérifie la connexion, puis réessaie.');
                return;
            }
        }
    } else if (!groupe) jeu.niveauFixe = true;
    majNiveau();
    if (choix.entre) choix.ouvrir?.();
}

/** Contenu de la destination une fois le niveau fixé (src/scene/monde.js, `contenu`). */
async function contenuAuNiveau(choix, exploration) {
    choix.ecran.decor();
    await choix.attente;
    jeu.niveauFixe = true;
    if (!enGroupe()) {
        const perdue = missionPerdue(jeu.niveau);
        if (perdue) {
            jeu.interrompue = perdue;
            jeu.missions = { ...jeu.missions, enCours: null };
            quitterPartie();
        }
        if (perdue || jeu.dernierNiveau !== jeu.niveau) {
            jeu.dernierNiveau = jeu.niveau;
            sauver();
        }
    }
    const destination = ici();
    if (destination !== choix.destination) {
        jeu.carte = preparerCarte(destination);
        exploration.remplacerMini(jeu.carte?.mini ?? null);
    }
    return { points: destination.points, ramasses: ramassesDe(carnetDuJeu(), destination), fermes: quartiersIci().barres, vehicule: vehiculeIci(), depart: destination.plan.depart };
}

/**
 * Écran de chargement de la destination `jeu.destination` (titre et accueil de la configuration, niveau de difficulté),
 * puis son monde 3D ; « Entrer » une fois tout prêt.
 */
async function chargerDestination() {
    let chargement = null;
    let choix = null;
    try {
        const destination = ici();
        chargement = ecranChargement(destination, { choisir: choisirNiveau, entrer: entrerAuNiveau, nouvellePartie, revoir: () => montrerTutoriel(jeu.choix, destination) });
        choix = { ecran: chargement, fige: false, entre: false, annonce: null, fixer: null, ouvrir: null, destination: null, monde: null, quitte: false };
        choix.attente = new Promise((fixer, quitter) => Object.assign(choix, { fixer, quitter }));
        choix.attente.catch(() => {});
        choix.fini = new Promise((finir) => { choix.finir = finir; });
        jeu.choix = choix;
        majNiveau();
        app.replaceChildren(chargement.racine);
        app.classList.add('wt-app--chargement');
        direMaLecture({ ecran: 0, total: 0 });
        majLectures();
        // Retour d'une connexion demandée par le jeu (#687) : on reprend sans rien demander
        if (jeu.retourConnexion && positionGardee()) entrerAuNiveau();
        jeu.retourConnexion = false;
        proposerTutoriel(choix, destination);
        // Demandé avant les modèles 3D (#622) : sinon il arrive après eux, et la mini-carte est vide à l'entrée
        const fond = adresseCarte(lireCarte(destination.scene));
        if (fond) chargerImage(fond);

        // Le moteur 3D (3 Mo, déjà là après la première destination), puis les modèles (barre : src/logique/chargement.js)
        // D'abord une image de cet écran, et la ville quittée libérée (#689)
        const [{ creerMonde }] = await Promise.all([import('./scene/monde.js'), jeu.arret ?? api.boutons.image()]);
        jeu.arret = null;
        chargement.progres(0.5, 'Chargement du décor…');
        // Compagnon de voyage (#484) : à plusieurs aussi, chacun le sien, sur son écran seulement (#691)
        jeu.compagnon.present = compagnonPresent(jeu.compagnon.reglage);
        // Le canvas doit avoir sa taille pour créer le moteur : l'écran d'exploration est posé derrière, invisible (styles.css)
        jeu.carte = preparerCarte(ici());
        choix.destination = ici(); // au niveau coché pour l'instant ; contenuAuNiveau() la refait s'il change
        const exploration = ecranExploration({ carnet: (onglet) => carnet({ onglet }), menu, interagir, lou: boutonDeLou, carte: voirSurLaCarte, zoomer: (sens) => jeu.commandes?.zoomer(sens), compris: conseilVu, couper: couperConseils, sons: () => reglerSons(jeu.options.sons === false), avis: ouvrirAvis, bandeauVu: () => jeu.annonces.retirer(jeu.annonces.premier) }, destination,
            jeu.compagnon.present ? { nom: jeu.compagnon.reglage.nom } : null, jeu.carte?.mini ?? null,
            { touchesOuvertes: !jeu.options.touchesVues && !etatLocal.mobile, sons: jeu.options.sons !== false });
        // Rappel des touches déplié au premier lancement seulement (#513) : gardé à la prochaine sauvegarde
        if (!etatLocal.mobile) jeu.options = { ...jeu.options, touchesVues: true };
        app.append(exploration.racine);
        const monde = await creerMonde(exploration.canvas, {
            mobile: etatLocal.mobile,
            reduit: mouvementsReduits(jeu.options, etatLocal.reduit),
            qualite: jeu.options.qualite,
            lointain: etatLocal.lointain,
            sansVie: etatLocal.sansVie,
            perf: etatLocal.perf,
            ambiance: etatLocal.ambiance,
            // À plusieurs, chacun a la couleur de son rang dans la partie (distincte jusqu'à 6) ; seul, celle de la tenue
            // de son avatar, sinon celle du menu ; la tête de son avatar (#519)
            couleur: maTenue(),
            avatar: apparenceDe(mesReglages()),
            rang: monRang(),
            couleurs: couleursDuTheme(),
            scene: destination.scene,
            depart: ici().plan.depart, // du niveau coché pour l'instant : ce qu'on charge d'abord
            // Tous niveaux confondus, pour charger les modèles pendant que le joueur choisit (#574)
            points: jeu.complet[jeu.destination].points,
            vehicules: [...jeu.niveaux.voyages].map(([niveau, voyage]) => lireVehicule(voyage[jeu.destination].plan, { niveau })).filter(Boolean),
            contenu: () => contenuAuNiveau(choix, exploration),
            presse: () => choix.entre || choix.quitte,
            // Ressources lourdes hors du build (#485) : modèles et terrains des grandes scènes (#487)
            ressource: (chemin) => api.ressources.url(chemin),
            compagnon: jeu.compagnon.present ? { couleur: couleurTheme('--nv-turquoise'), fleche: () => jeu.guidage } : null,
            onCompagnon: surCompagnon,
            onElan: (evenement) => (evenement === 'debut' ? sons.jouer('elan') : sons.couper('elan')),
            onQuartier: surChargementQuartier,
            onProgres: (f) => {
                activite(true, performance.now()); // écran du musée (#638) : le joueur attend ; un chargement bloqué ne signale rien
                chargement.progres(0.5 + f * 0.5, `Chargement du décor : ${Math.round(f * 100)} %`);
            },
            onIps: (ips, cran) => { if (exploration.ips) exploration.ips.textContent = `${ips.toFixed(0)} i/s · ${cran.nom}${cran.lointain ? ' · détail au loin' : ''}`; },
            onImage: miseAJourInterface,
        });
        if (choix.quitte) {
            monde.arreter();
            monde.liberer();
            return;
        }
        choix.monde = monde;
        // Déjà « Entrer » (niveau choisi) : on entre ; sinon au clic
        if (choix.entre) await ouvrirLaVille(exploration, monde);
        else {
            choix.ouvrir = () => ouvrirLaVille(exploration, monde);
            chargement.pret();
        }
    } catch (e) {
        if (choix?.quitte) return;
        const message = e?.code ? erreurs.decrire(e).message : 'La destination n’a pas pu être chargée. Recharge la page.';
        console.error(e);
        if (chargement) chargement.erreur(message);
        else app.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, message));
    } finally {
        choix?.finir();
    }
}

/** Écran de chargement quitté sans entrer (#786) : la ville préparée derrière s'arrête ; la suivante attend que sa mémoire soit rendue. */
function quitterLeChargement() {
    const { choix } = jeu;
    const { monde } = choix;
    choix.quitte = true;
    choix.quitter(new Error('Écran de chargement quitté'));
    monde?.arreter();
    jeu.arret = monde ? api.boutons.image().then(() => monde.liberer()) : choix.fini;
    jeu.choix = null;
}

/** Où en sont les coéquipiers, sur l'écran de chargement (à plusieurs, #581) ; rien une fois entré. */
function majLectures() {
    if (!jeu.monde) jeu.choix?.ecran.equipe(lectureDeLEquipe());
}

/** Écrans du tutoriel pour `destination`, par appareil, sans ceux des clés `vus` (src/logique/tutoriel.js). */
function ecransIci(destination, vus = []) {
    const aPlusieurs = enGroupe() || etatLocal.tutoriel === 'plusieurs';
    const pour = (appareil) => ecransDuTutoriel(jeu.tutoriel, {
        accueil: destination.accueilTutoriel, appareil, aPlusieurs, voix: etatLocal.config.vocal !== false && typeof api.voix?.pour === 'function', vus,
    });
    return { clavier: pour('clavier'), toucher: pour('toucher') };
}
const monAppareil = () => (etatLocal.mobile ? 'toucher' : 'clavier');

/** Écran de chargement affiché : le tutoriel s'ouvre s'il reste des écrans que ce joueur n'a pas vus. */
async function proposerTutoriel(choix, destination) {
    const ecrans = ecransIci(destination)[monAppareil()];
    if (etatLocal.tutoriel === 'non' || !ecrans.length) return;
    choix.ecran.tutoriel({ lu: false });
    const vus = [];
    if (!etatLocal.tutoriel) {
        for (const cle of clesDesEcrans(ecrans)) if (await api.dejaVu.vu(cle)) vus.push(cle);
    }
    // Navinum a pu tarder à répondre : le joueur est peut-être déjà en train d'entrer, ou de revoir le tutoriel
    if (jeu.choix === choix && !choix.entre && !choix.lecture) montrerTutoriel(choix, destination, vus);
}

/**
 * Tutoriel (#581) par-dessus l'écran de chargement `choix.ecran` de `destination` : le chargement continue derrière. Lu ou
 * passé, il ne revient plus de lui-même (`api.dejaVu`) ; fermé par un chargement en échec, il reviendra.
 */
function montrerTutoriel(choix, destination, vus = []) {
    let total = 0;
    const tutoriel = ouvrirEcrans(destination, vus, {
        surEcran: (ou) => { // le second argument (éléments de la page) ne va pas aux coéquipiers
            total = ou.total;
            direMaLecture(ou);
        },
        surFermer: ({ lu }) => {
            choix.lecture = false;
            if (lu) choix.ecran.tutoriel({ lu });
            direMaLecture({ ecran: 0, total });
            choix.ecran.lecture(null);
        },
    });
    if (!tutoriel) return;
    choix.lecture = true;
    choix.ecran.lecture((avancement) => (avancement.erreur ? tutoriel.fermer() : tutoriel.avancement(avancement)));
}

/** Ouvre les écrans du tutoriel de `destination`, retenus comme vus à la fermeture ; null s'il n'y en a pas. */
function ouvrirEcrans(destination, vus, { enJeu = false, surEcran, surFermer }) {
    const ecrans = ecransIci(destination, vus);
    const appareil = monAppareil();
    if (!ecrans[appareil].length) return null;
    return ouvrirTutoriel({
        ecrans,
        appareil,
        destination: destination.titre,
        personnage: destination.accueilTutoriel?.personnage?.nom,
        missions: destination.missions.length,
        reduit: mouvementsReduits(jeu.options, etatLocal.reduit),
        enJeu,
        surEcran,
        surFermer: (fin) => {
            if (fin.vu) api.dejaVu.marquer(...clesDesEcrans(ecrans[appareil]));
            surFermer(fin);
        },
    });
}

/**
 * « Revoir le tutoriel » du menu (#582) : tout ce qui était déjà vu est oublié (`api.dejaVu`, rien d'autre dans la mémoire),
 * bulles comprises ; tous les écrans se montrent, puis on revient au menu. Le jeu continue comme quand le menu est ouvert.
 */
function revoirTutoriel() {
    const { monde } = jeu;
    api.dejaVu.effacer();
    jeu.conseils.suivi.oublier();
    jeu.conseils.objet = null;
    avantPanneau();
    ouvrirEcrans(ici(), [], {
        enJeu: true,
        surFermer: () => {
            if (jeu.monde !== monde) return; // le groupe est parti ailleurs pendant la lecture
            apresPanneau();
            menu({ retour: 'tutoriel' }); // sauf si un autre panneau a pris la place
        },
    });
}

/* ------------------------------------------------------------------------------------------------------------
 * Conseils dans le jeu (#582, src/logique/conseils.js)
 * ---------------------------------------------------------------------------------------------------------- */

/** Texte de la bulle de `moment` pour l'appareil du joueur ; '' : pas de bulle. */
const texteConseil = (moment) => jeu.tutoriel.bulles[moment][monAppareil()];

/** À la première destination : bulles déjà vues par ce joueur (`?tutoriel` : aucune ; `?tutoriel=non` : jamais de bulle). */
async function preparerConseils() {
    if (etatLocal.tutoriel === 'non') return;
    const vus = [];
    if (!etatLocal.tutoriel) {
        for (const moment of Object.keys(MOMENTS)) if (await api.dejaVu.vu(CLES.bulle(moment))) vus.push(moment);
    }
    jeu.conseils.suivi.connaitre(vus);
}

/** Bulle vue (« Compris », geste fait, temps écoulé) : elle ne reviendra pas. */
function conseilVu(moment) {
    if (jeu.conseils.suivi.fait(moment)) retenirConseil(moment);
}
function retenirConseil(moment) {
    if (moment === 'objet') jeu.conseils.objet = null;
    api.dejaVu.marquer(CLES.bulle(moment));
}

/** « Plus de conseils » : coupe aussi les bulles suivantes, jusqu'à ce que le menu les remette. */
function couperConseils(moment) {
    conseilVu(moment);
    jeu.options = { ...jeu.options, conseils: false };
    sauver();
    avertir('Conseils coupés. Pour les remettre : Menu, Aide.');
}

/** Après chaque image : la bulle du moment. `proche` : point à portée, ou null ; `libre` : rien d'autre à sa place. Rend vrai si elle est là. */
function majConseil(proche, libre) {
    const { suivi, objet } = jeu.conseils;
    const mission = jeu.missions.enCours?.etape === 0 ? missionEnCours() : null;
    const cible = jeu.monde.tour ? null : jeu.objectif?.cible;
    const candidats = jeu.options.conseils === false ? [] : [
        objet ? { moment: 'objet', variables: { objet } } : null,
        proche?.type === 'pnj' ? { moment: 'personnage', variables: { personnage: proche.donnees.nom } } : null,
        mission ? { moment: 'mission', variables: { mission: mission.titre } } : null,
        // La boussole du bloc « À faire » (#766), après le bonjour du compagnon et jusqu'à ce que le joueur arrive ; vue, elle laisse la place à la
        // règle des monuments
        !suivi.connait('boussole') && cible && distance(jeu.monde.etat, cible) > PORTEE && (jeu.conseils.boussole || !jeu.ecran.bulle?.visible) ? { moment: 'boussole' } : null,
    ].filter((c) => c && texteConseil(c.moment));
    // La règle des monuments (#685) : seulement s'il n'y a rien de plus pressé à dire
    const monument = jeu.objectif?.type === 'monument' ? jeu.restants.find((m) => m.id === jeu.objectif.cible?.monument) : null;
    if (monument && !candidats.length && !jeu.monde.tour && !jeu.avis.attend && jeu.options.conseils !== false && texteConseil('monument')) {
        candidats.push({ moment: 'monument', variables: { monument: dansLaPhrase(nomDuRepere(monument)) } });
    }
    const { montrer, finis } = suivi.pas({ candidats, libre, maintenant: performance.now() });
    finis.forEach(retenirConseil);
    jeu.conseils.boussole = montrer?.moment === 'boussole' || (jeu.conseils.boussole && !libre);
    jeu.ecran.conseil(montrer && {
        moment: montrer.moment,
        cle: JSON.stringify(montrer),
        contenu: () => api.texte.rendre(texteConseil(montrer.moment), { variables: montrer.variables }),
        // La boussole est présentée par le compagnon (#766), s'il est là
        tete: montrer.moment === 'boussole' && Boolean(jeu.monde.compagnon),
        suite: montrer.moment === 'boussole' && enGroupe() ? 'Ce que l’un trouve compte pour toute l’équipe.' : '',
    });
    return Boolean(montrer);
}

/** Après chaque image : chevrons du prochain virage, ou pour se retourner (#779). `libre` : ni panneau, ni trajet en véhicule. */
function majDirection(libre) {
    const { etat } = jeu.monde;
    jeu.ecran.direction(jeu.direction.pas({
        maintenant: performance.now(), libre: libre && !jeu.monde.tour, position: etat, vitesse: etat.vitesse ?? 0, angle: etat.angle,
        lacet: jeu.commandes.camera.etat().lacet, guide: jeu.guidage,
    }));
}

/**
 * La ville se prépare derrière l'écran de chargement, qui ne s'efface qu'une fois qu'elle répond (#689) : fondu court, ou d'un coup en
 * mouvements réduits.
 */
async function ouvrirLaVille(exploration, monde) {
    const { choix } = jeu;
    // Replacé là où il était (#687), sinon au départ
    const gardee = positionGardee();
    const place = gardee && monde.reprendre(gardee);
    await monde.chauffer((place ?? ici().plan.depart).angle);
    const voile = el('div', { class: 'wt-app--chargement wt-voile', inert: true, 'aria-hidden': 'true' });
    const haut = window.scrollY;
    entrer(exploration, monde, place);
    // Safari (iPhone) garde le défilement de l'écran d'avant ou du clavier, même si la page n'est plus que l'écran de jeu (#765)
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (jeu.monde !== monde || mouvementsReduits(jeu.options, etatLocal.reduit)) return;
    voile.append(choix.ecran.racine);
    app.append(voile);
    voile.scrollTop = haut;
    await api.boutons.image();
    voile.classList.add('wt-voile--parti');
    setTimeout(() => voile.remove(), 300);
}

/** Blocs de l'écran cachés pendant le tour d'arrivée (#828), à chaque image. */
function majTour(tour = Boolean(jeu.monde.tour), geste = jeu.commandes.direction().intensite > 0) {
    jeu.ecran.tour(jeu.ecranDuTour.pas({ tour, geste, panneau: panneauOuvert() }));
}

/** Un geste du joueur passe le tour d'arrivée ; ses blocs reviennent aussitôt. */
function passerLeTour() {
    if (!jeu.monde?.tour) return;
    jeu.monde.passerTour();
    majTour(true, true);
}

function entrer(exploration, monde, place) {
    const destination = ici();
    const { scene: plan } = destination;
    direMaLecture(null);
    jeu.ecran = exploration;
    quartiersIci(); // point de départ de la visite (missions de l'équipe reçues pendant le chargement) : ensuite, rien ne se referme
    exploration.canvas.setAttribute('aria-label', destination.plan.texte); // du niveau joué (#760)
    jeu.monde = monde;
    monde.retirerObjets(ramassesDe(carnetDuJeu(), destination)); // groupe arrêté pendant le chargement (#840) : la scène était celle de la partie
    if (jeu.noir?.son) sons.couper(jeu.noir.son); // trajet dans le noir (#866), quitté en route
    jeu.noir = null;
    jeu.ferryCommun = null; // bateau de l'équipe suivi (#527) : celui de la destination d'avant ne vaut plus
    jeu.embarquement = null; // embarquement envoyé (#535) : idem
    jeu.bulleFerry = false;
    jeu.aPortee = null;
    // Quartiers (#488) : fermés à la création du monde, bulle et chargement remis à zéro
    jeu.fermesPoses = monde.fermes;
    jeu.bulleFerme = null;
    jeu.quartierAttendu = null;
    jeu.avis.vider();
    Object.assign(jeu, { monument: null, objectif: null, depend: [], objectifDit: null, aDire: null, nouvelle: null });
    app.classList.remove('wt-app--chargement');
    app.replaceChildren(exploration.racine);
    jeu.commandes = ecouterCommandes({
        zone: exploration.zone,
        // Déplacement : commandes communes (#427), joystick de l'écran (hors de la scène : glisser sur la scène tourne
        // la caméra), Entrée laissée aux raccourcis du jeu
        deplacement: api.commandes.ecouter({ joystick: exploration.joystick, actif: () => !panneauOuvert(), touchesAction: [] }),
        joystick: exploration.joystick,
        camera: cameraDepart((place ?? destination.plan.depart).angle),
        // reculMax : recul maximal du cran de qualité en cours (#521)
        options: () => ({ sensibilite: radiansParPixel(jeu.options.sensibilite), inverser: jeu.options.inverser, reculMax: jeu.monde?.reculMax, joystick: jeu.options.joystick }),
        actif: () => !panneauOuvert(),
        surGeste: () => { if (!panneauOuvert()) passerLeTour(); },
        raccourcis: {
            interagir, carnet: () => carnet(), compagnon: () => boutonDeLou(), lieux: () => boutonDeLou({ tab: true }),
            menu: () => (jeu.ecran.lou.ouverte ? jeu.ecran.lou.fermer() : menu()), ...(jeu.carte ? { carte: () => voirLaCarte() } : {}),
        },
    });
    jeu.monde.suivreAutres((maintenant) => passagersABord(autresJoueurs(maintenant)));
    jeu.monde.suivreLead({ actif: () => leadSuivi() !== null, lead: positionDuLead, rejoindre: rejoindreLeLead });
    jeu.mene = null;
    // Tour de drone (#670) : un seul par arrivée dans une ville, jamais quand on reprend un voyage à peine quitté (page rechargée)
    const reprise = jeu.reprise && jeu.carnet.lieux.includes(cleLieu(destination));
    jeu.reprise = false;
    const tour = tourAFaire({ ville: cleLieu(destination), vue: jeu.tourVu, reprise, replace: Boolean(place) });
    jeu.tourVu = tour ? null : cleLieu(destination); // vu une fois qu'on reste ici : l'équipe peut repartir aussitôt (plus bas)
    jeu.monde.demarrer(jeu.commandes, jeu.commandes.camera, { tour: tour ? { libre: () => !panneauOuvert() } : null });
    jeu.ecranDuTour = ecranDuTour();
    jeu.ouverture = suiviOuverture();
    majTour(tour && !mouvementsReduits(jeu.options, etatLocal.reduit)); // avant la première image : les blocs n'apparaissent pas pour repartir
    api.bandeau.ecran({ enPartie: true, retour: revenirAuChoix });
    // « Choisir un pseudo » dans le panneau du profil (#677), tant qu'il n'y a pas de joueur
    if (pseudoPossible()) api.bandeau.proposerPseudo(() => avecJoueur('Pour garder ton voyage : ta ville, ton carnet et tes missions.', () => {}));
    // Le bouton « Entrer » a disparu : le focus va à la scène (raccourcis du jeu), pas au premier bouton du bandeau
    exploration.zone.focus({ preventScroll: true });
    appliquerMouvementsReduits();
    majCompteurs();
    if (!place) exploration.arrivee();
    exploration.equipe(membres());
    exploration.consignes(jeu.consignes);
    majProposition();
    if (enGroupe()) jeu.debrancherVoix = brancherVoix(exploration.voix);
    majBandeau();
    preparerConseils();
    // Lieux de la carte autour du départ (#492) : dits dans l'annonce de l'arrivée, qui remplacerait la leur
    jeu.carrefour = null;
    const autourDuDepart = decouvrirAutour({ annoncer: false });
    // Arrivée dans la destination : le lieu entre dans le carnet
    if (!jeu.carnet.lieux.includes(cleLieu(destination))) {
        jeu.carnet = visiter(jeu.carnet, destination, jeu.complet);
        sauver();
    }
    const mission = missionEnCours();
    jeu.compagnon.vus = new Set();
    jeu.compagnon.guide = null;
    jeu.compagnon.veille = veilleImmobile();
    // Le compagnon présente la destination (sa phrase est dite dans l'annonce d'arrivée) ; à plusieurs, il dit seulement l'objectif
    const presentation = enGroupe() || place ? null : direCompagnon('arrivee', { lieu: destination.titre }, { spontanee: true });
    // Niveau précédent fini : la ville est ouverte, et le joueur ne croit pas avoir tout perdu (#695)
    const ouverts = avisQuartiersOuverts(destination, missionsFaites(), {
        ouverts: quartiersIci().ouverts, niveau: jeu.niveaux.declares.find((n) => n.id === niveauJoue())?.nom,
    });
    const revoila = place && `Te revoilà : ${lieuLePlusProche(lireLieux(plan), place) ?? destination.titre}`;
    jeu.revoila = Boolean(revoila);
    if (revoila) montrerAvis({ titre: revoila, bref: true });
    else if (ouverts) montrerAvis({ ...ouverts, icone: 'autour', ouvrir: () => carnet({ onglet: 'missions' }) });
    annoncer([
        revoila ? `${revoila}.` : destination.plan.texte,
        ouverts && !revoila ? `${ouverts.titre}. ${ouverts.detail}.` : '',
        `Objets trouvés : ${compteObjets(carnetDuJeu(), destination)}.`,
        mission ? `Mission en cours : ${mission.titre}, étape ${jeu.missions.enCours.etape + 1}.` : '',
        jeu.interrompue ? `La mission « ${jeu.interrompue} » a été interrompue : elle reprendra au début.` : '',
        presentation,
        autourDuDepart,
        jeu.monde.compagnon ? `C : demander à ${jeu.compagnon.reglage.nom}.` : '',
        'Tab : lieux proches.',
    ].filter(Boolean).join(' '));
    jeu.interrompue = null;
    if (jeu.groupeFini && !enGroupe()) montrerAvis({ titre: 'Voyage à plusieurs', detail: jeu.groupeFini });
    jeu.groupeFini = null;
    // Le groupe est parti pendant le chargement : on le suit
    if (enGroupe() && jeu.attendue !== null && jeu.attendue !== jeu.destination) {
        const rang = jeu.attendue;
        jeu.attendue = null;
        allerA(rang);
        return;
    }
    jeu.attendue = null;
    if (rattraperNiveau()) return; // l'équipe est passée au niveau suivant pendant le chargement (#684) : le tour se fera là
    jeu.tourVu = cleLieu(destination);
    // Page rechargée une fois le niveau fini : le bilan revient, sans la photo
    if (reprise && !jeu.bilanVu) finDuNiveau();
    // `?debug` : état du personnage et de la caméra lisibles dans la console (recette, mesures)
    if (etatLocal.debug) {
        window.worldtrip = {
            personnage: jeu.monde.etat, camera: jeu.commandes.camera, jeu, apparenceDe,
            /** Bateau de l'équipe dans l'état partagé (#527), à plusieurs. */
            ferry: () => ({ commun: ferryDuGroupe(vehiculeIci()), moi: monNom(), maintenant: horlogeCommune() }),
        };
    }
}

/**
 * Point de sortie : on quitte cette destination pour la suivante (elle devient celle de la reprise). À plusieurs,
 * toute l'équipe part (état partagé : chacun suit, suivreLeGroupe()).
 */
function partir() {
    if (enGroupe()) pretAPartir();
    else allerA(jeu.destination + 1);
}

/** Quitte la destination jouée pour celle de rang `rang`. */
function allerA(rang) {
    // Une mission en cours ne se joue qu'ici : elle est abandonnée (elle reste à faire si le voyage recommence)
    // (à plusieurs, l'équipe ne part pas en pleine mission : la sortie le refuse)
    if (jeu.missions.enCours && !enGroupe()) {
        jeu.missions = { ...jeu.missions, enCours: null };
        quitterPartie();
    }
    quitterLaScene();
    if (rang !== jeu.destination) jeu.tourVu = null;
    jeu.destination = rang;
    oublierPositions();
    sauver();
    chargerDestination();
}

/** Arrête la scène jouée : voix, commandes et monde 3D. */
function quitterLaScene() {
    jeu.debrancherVoix?.();
    jeu.debrancherVoix = null;
    jeu.annonces.vider().forEach((a) => a.perdue?.());
    jeu.commandes.arreter();
    const { monde } = jeu;
    monde.arreter();
    jeu.arret = api.boutons.image().then(() => monde.liberer()); // l'écran suivant se montre d'abord (#689)
    jeu.monde = null;
    jeu.quartiers = null;
    api.bandeau.proposerPseudo(null);
    api.bandeau.ecran({ enPartie: false, retour: null });
}

/**
 * Retour de l'en-tête (#704) : l'écran de choix du niveau, où « Reprendre » ramène au même endroit. À plusieurs, le niveau est celui de
 * l'équipe : rend `false`, l'en-tête ouvre la page du jeu sur le portail.
 */
function revenirAuChoix() {
    if (!jeu.monde || enGroupe()) return false;
    sauver();
    fermerPanneau();
    quitterLaScene();
    Object.assign(jeu, { niveauFixe: false, reprise: true });
    chargerDestination();
    relireMission();
    return true;
}

/** Le carnet qui compte ici (#840) : le mien, ou celui de la partie en équipe. Objets, étapes et guidage ne lisent que lui ; monuments, carte et voyage rapide, jeu.carnet. */
const carnetDuJeu = () => carnetQuiCompte(jeu, idDuGroupe());

const pointsDuJeu = () => pointsPresents(ici().points, ramassesDe(carnetDuJeu(), ici()));

/**
 * Chargement d'un quartier au premier passage (#488) : `etat` = { nom, recus, total, echec } (src/scene/monde.js), ou
 * null une fois le quartier là. Début et fin annoncés une fois.
 */
function surChargementQuartier(etat) {
    if (!jeu.ecran) return;
    if (!etat) {
        jeu.ecran.chargementQuartier(null);
        if (jeu.quartierAttendu) annoncer(`${jeu.quartierAttendu} : chargé.`);
        jeu.quartierAttendu = null;
        return;
    }
    if (jeu.quartierAttendu !== etat.nom) annoncer(`Chargement du quartier ${etat.nom}…`);
    jeu.quartierAttendu = etat.nom;
    jeu.ecran.chargementQuartier({
        texte: etat.echec ? `${etat.nom} : le chargement a échoué, nouvel essai dans quelques secondes…`
            : texteChargementQuartier(etat.nom, etat.recus, etat.total),
        fraction: etat.total > 0 ? Math.min(1, etat.recus / etat.total) : null,
    });
}

/**
 * « Voir sur la carte » d'un quartier fermé (#488) : la carte agrandie (#492), où le quartier et la mission qui l'ouvre
 * sont listés ; sur une scène sans carte, le carnet (missions).
 */
function voirSurLaCarte() {
    if (jeu.carte) voirLaCarte();
    else carnet();
}

/* ------------------------------------------------------------------------------------------------------------
 * Carte, voyage rapide et plaques de rue (#492)
 * ---------------------------------------------------------------------------------------------------------- */

/** Adresse de l'image de `carte` (lireCarte()), ou null : petite scène, ou image non publiée. */
function adresseCarte(carte) {
    if (!carte) return null;
    try {
        return api.ressources.url(carte.image);
    } catch (e) {
        // Ressource non déclarée (manifeste pas à jour) : pas de carte plutôt qu'un plan vide
        console.warn(`[${etatLocal.nom}] carte indisponible :`, e);
        return null;
    }
}

/** Carte de `destination` : { carte, url, mini, lieux, nommes, ligne (trait de sa ligne, #556) }, ou null (petite scène, ou image de la carte non publiée). */
function preparerCarte(destination) {
    const carte = lireCarte(destination.scene);
    const url = adresseCarte(carte);
    if (!url) return null;
    // Arrêts et trait limités à la desserte du niveau, comme le véhicule (vehiculeIci())
    const vehicule = lireVehicule(destination.plan, { niveau: niveauJoue() });
    const ligne = traitDeLigne(vehicule);
    const mini = miniCarte(carte, url, { carte: () => voirLaCarte(), voyage: () => voirLaCarte({ voyageDabord: true }) }, ligne);
    return { carte, url, mini, lieux: lireLieux(destination.plan), nommes: lieuxDeLaCarte(destination.plan, vehicule), ligne };
}

/**
 * Ce que montrent la mini-carte et la carte agrandie : joueur, lieux nommés (découverts ou non, #529), but de la
 * mission, quartiers fermés, coéquipiers (#529).
 */
function etatDeLaCarte() {
    const decouverts = decouvertsDe(jeu.carnet, ici());
    const q = quartiersIci();
    const cible = jeu.objectif?.cible;
    return {
        joueur: jeu.monde.etat,
        // Embarcadères et repères : toujours connus ; lieux du voyage rapide : découverts ou à découvrir
        lieux: jeu.carte.nommes.map((l) => ({ ...l, decouvert: l.type !== 'lieu' || decouverts.includes(l.id) })),
        coequipiers: pastillesCoequipiers(coequipiersVus()),
        moi: enGroupe() ? membres().find((m) => m.moi) ?? null : null,
        but: cible ? { x: cible.x, z: cible.z } : null,
        fermes: q.fermes.map((f) => q.quartiers.find((x) => x.id === f.id)).filter(Boolean),
    };
}

/** Lieux de la carte à portée du joueur : découverts (carnet), montrés (#685), annoncés (sinon, rend le texte de l'annonce). */
function decouvrirAutour({ annoncer: dire = true } = {}) {
    if (!jeu.carte) return '';
    // En équipe (#840), un lieu déjà dans mon carnet reste à voir pendant la partie : y passer compte pour l'étape, sans rien annoncer
    const revus = enGroupe() ? lieuxDecouverts(jeu.carte.lieux, jeu.monde.etat, decouvertsDe(carnetDuJeu(), ici())) : [];
    if (revus.length) Object.assign(jeu, voirEnPartie(jeu, idDuGroupe(), ici(), revus, jeu.complet));
    const nouveaux = lieuxDecouverts(jeu.carte.lieux, jeu.monde.etat, decouvertsDe(jeu.carnet, ici()));
    if (!nouveaux.length) {
        if (revus.length) {
            sauver();
            majMarques();
        }
        return '';
    }
    jeu.carnet = decouvrir(jeu.carnet, ici(), nouveaux, jeu.complet);
    // Pages de monuments (#493) : découvertes avec leur lieu ; la dernière de la destination envoie l'événement de sa médaille
    const { pages, evenement } = pagesNouvelles(jeu.carnet, ici(), nouveaux);
    if (pages.length) jeu.carnet = marquerNouveaux(jeu.carnet, ici(), pages.flatMap(lieuxDuMonument).filter((l) => nouveaux.includes(l)));
    majCompteurs();
    sauver();
    majMarques(); // un lieu à voir avant de répondre (#690)
    if (evenement) signalerMonuments(evenement);
    const { faites, total } = monumentsDuCarnet(jeu.voyage, jeu.carnet);
    pages.forEach((m, i) => montrerAvis({
        ...avisDuMonument(m, { faites: faites - pages.length + 1 + i, total }), icone: 'monuments', ouvrir: () => carnet({ onglet: 'monuments', depart: m.id }),
    }));
    if (pages.length && dire) conseilVu('monument'); // il a compris la règle ; au départ, la page est venue sans rien faire
    const lieux = jeu.carte.lieux.filter((l) => nouveaux.includes(l.id));
    // Un lieu sans monument n'a pas de page : la carte le montre
    for (const l of lieux.filter((x) => dire && !pages.some((m) => lieuxDuMonument(m).includes(x.id)))) {
        montrerAvis({ titre: `Lieu découvert : ${l.nom}`, detail: 'Sur ta carte : le voyage rapide peut t’y ramener', icone: 'autour', ouvrir: () => voirLaCarte({ centre: l }) });
    }
    const page = pages.length
        ? ` Nouvelle page dans le carnet : ${pages.map((m) => m.nom).join(', ')} (monuments : ${faites} sur ${total}).` : '';
    const texte = `Lieu découvert : ${lieux.map((l) => l.nom).join(', ')}. Il est sur la carte${etatLocal.mobile ? '' : ' (M)'}, le voyage rapide peut t’y ramener.${page}`;
    if (dire) annoncer(texte);
    return texte;
}

/* ------------------------------------------------------------------------------------------------------------
 * Avis à l'écran et objectif (#685) : src/logique/avis.js, src/logique/objectif.js
 * ---------------------------------------------------------------------------------------------------------- */

/** Carte d'avis, à son tour ; l'annonce aux lecteurs d'écran est à faire à part (ou avertir()). */
const montrerAvis = (avis) => jeu.avis.ajouter(avis, performance.now());

/** Message court, lu et montré : ce qui ne se voyait pas à l'écran. */
function avertir(texte, { bref = true, ...avis } = {}) {
    annoncer(texte);
    montrerAvis({ titre: texte, bref, ...avis });
}

/** Ce qu'a fait un coéquipier (#769) : une notification à sa couleur. Déjà dit aux lecteurs d'écran par l'équipe (src/groupe.js). */
const notifier = (avis) => montrerAvis(avis);

/** Carte de la mission proposée à l'équipe (#769). */
function majProposition() {
    const { proposition: p } = jeu;
    const mission = p && missionsDuVoyage(jeu.voyage).find((m) => m.id === p.mission);
    const par = p && (joueurDeLEquipe(p.par) ?? membres()[0]);
    jeu.ecran?.proposition(mission && par ? {
        titre: mission.titre, resume: resumeDeLaMission(mission, pointDe(mission.pnj)), ...textesDeLaProposition(p), par,
        lancer: p.lancer ? p.actions.lancer : null, refuser: p.actions.refuser,
    } : null);
}

/**
 * Temps forts des missions (#769), à chaque image : le suivant, une fois l'écran libre. L'écran de la mission réussie s'ouvre ; le bandeau
 * reste quelques secondes. Rend vrai s'il y en a un à l'écran.
 */
function majAnnonces() {
    const annonce = jeu.annonces.pas({ libre: !panneauOuvert() && !jeu.sequence, maintenant: performance.now() });
    if (annonce?.fete) {
        jeu.annonces.retirer(annonce);
        annonce.fete();
    }
    const mission = annonce?.mission;
    const o = jeu.objectif;
    jeu.ecran.nouvelleMission(mission ? {
        cle: mission.id,
        etiquette: enGroupe() ? 'Nouvelle mission pour l’équipe' : 'Nouvelle mission',
        titre: mission.titre,
        resume: resumeDeLaMission(mission, pointDe(mission.pnj), { metier: false }),
        objectif: o?.rang !== undefined && o.mission.id === mission.id ? `À faire : ${o.texte}` : '',
    } : null);
    return Boolean(annonce);
}

/** Carte touchée : elle a servi, et ouvre ce dont elle parle ; une notification part, rien de plus. */
function ouvrirAvis(avis) {
    if (panneauOuvert()) return;
    jeu.avis.retirer(avis);
    avis.ouvrir?.();
}

/** À chaque image : l'objectif courant (#690), la ligne « À faire », la distance et la flèche vers sa cible. */
function majObjectif(q) {
    const { etat } = jeu.monde;
    jeu.monument = jeu.carte ? choisirMonument(jeu.restants, etat, { ...q, fermes: q.barres, actuel: jeu.monument?.monument?.id }) : null;
    const leader = !enGroupe() || suisLeader();
    // Refait seulement si ce dont il dépend a changé : la ligne ne se redessine pas à chaque image
    const depend = [jeu.marques, jeu.monument?.reste, jeu.monument?.monument, jeu.suivant?.id, jeu.suivant?.verrou, jeu.objetsRestants, q.barres, leader, Boolean(leadSuivi()), jeu.trajetConseille?.sans];
    const refait = !jeu.objectif || depend.some((v, i) => v !== jeu.depend[i]);
    const suivi = () => suiviDesOffres(jeu.missions, faitesEnGroupe());
    if (refait) {
        jeu.depend = depend;
        jeu.aPied = objectifCourant({
            destination: ici(), suivi: suivi(), marques: jeu.marques, monument: jeu.monument, restants: jeu.restants, suivant: jeu.suivant, leader,
            lieux: jeu.carte?.lieux ?? [], objets: jeu.objetsRestants, quartiers: q.quartiers, fermes: q.barres,
        });
    }
    // Le véhicule de la ville, s'il épargne une longue marche (#811)
    const vehicule = vehiculeIci();
    const trajet = jeu.conseilVehicule.pas({ objectif: jeu.aPied, position: etat, vehicule, quartiers: q.quartiers, fermes: q.barres, libre: !enTraversee() && !leadSuivi(), guide: jeu.guidage, maintenant: performance.now() });
    if (trajet !== jeu.trajetConseille) jeu.mesure = trajet && mesureDuGain(trajet, jeu.aPied.cible);
    if (refait || trajet !== jeu.trajetConseille) {
        jeu.trajetConseille = trajet;
        const o = jeu.objectif = avecVehicule(jeu.aPied, trajet, vehicule);
        jeu.ecran.objectif({
            texte: o.texte,
            etape: o.rang === undefined ? null : [o.rang + 1, o.mission.etapes.length],
            icone: { monument: 'monuments', niveau: 'drapeau', ferme: 'cadenas', sortie: 'drapeau', libre: 'coche' }[o.type],
            detail: detailDeLObjectif(o, ici(), suivi(), jeu.monument, o.rang === undefined ? null : consigneIci(o.mission, o.rang)),
            actions: actionsDeLObjectif(o, leader),
        });
        // Objectif rempli ou changé (#708) : la bulle qui en parlait n'a plus lieu d'être
        const { sujet } = jeu.compagnon;
        if (sujet && sujet !== sujetDeLObjectif(o)) {
            jeu.ecran.bulle?.cacher();
            jeu.compagnon.sujet = null;
        }
        if (autreMonument(jeu.compagnon.guide, jeu.compagnon.guideSur, o)) redirigerLeGuide(o.cible);
    }
    const { cible } = jeu.objectif;
    // En véhicule, on ne marche pas : la cible à vol d'oiseau, et le chemin est refait à la descente
    const g = jeu.guidage = jeu.chemin.pas({ position: etat, cible: enTraversee() ? null : cible, ...jeu.monde.passages, maintenant: performance.now() });
    if (!g?.cherche) jeu.mesure?.pas(jeu.monde.passages); // jamais les deux calculs à la même image
    if (!cible) jeu.ecran.distance('');
    else if (distance(etat, cible) <= PORTEE) jeu.ecran.distance('ici');
    else if (!g?.patiente) { // sinon, ce qui est affiché reste, le temps du calcul
        jeu.ecran.distance(texteDistance(g?.metres ?? distance(etat, cible)), ecartAngle(jeu.commandes.camera.etat().lacet, angleVers(etat, g?.prochain ?? cible)));
    }
}

/** Boutons de la ligne « À faire » dépliée. */
function actionsDeLObjectif({ type, cible }, leader) {
    const { suivant } = jeu;
    return [
        type === 'niveau' && leader && { texte: texteNiveau(suivant.nom), faire: () => passerAuNiveau(suivant.id), principal: true },
        jeu.monde.compagnon && cible && !leadSuivi() && { texte: `${jeu.compagnon.reglage.nom}, montre-moi`, faire: ouAller, principal: true },
        type === 'monument' && cible && { texte: 'Voir sa page', faire: () => carnet({ onglet: 'monuments', depart: cible.monument }) },
        jeu.carte && cible && { texte: 'Voir sur la carte', faire: () => voirLaCarte({ centre: cible }) },
    ].filter(Boolean);
}

/** De quel côté est `but`, par le point `prochain` de son chemin : { cote, vers } (coteDuBut(), #783). */
const coteVers = (prochain, but) => coteDuBut({
    position: jeu.monde.etat, lacet: jeu.commandes.camera.etat().lacet, prochain, but, cache: ({ x, z }) => jeu.monde.cache({ x, y: jeu.monde.sol(x, z) + HAUTEUR_TETE, z }),
});

/** Où passe maintenant le chemin vers `but`, celui de la flèche : { prochain, but } ; null : la flèche montre autre chose, ou n'a pas de chemin. */
function surLeChemin(but) {
    const g = jeu.guidage;
    return but && g?.etat === 'chemin' && g.but.x === but.x && g.but.z === but.z ? { prochain: g.prochain, but } : null;
}

/** Point de l'écran où se voit un objet posé au sol. */
const aLEcran = ({ x, z }) => jeu.monde.projeter({ x, y: jeu.monde.sol(x, z) + 0.2, z });

/** Objet que la mission de l'objectif fait signaler, encore à prendre (ni moi ni l'équipe ne l'avons), ou null (#811). */
function objetASignaler({ mission }) {
    const objet = objetSignale(ici(), mission);
    return objet && ![...ramassesDe(carnetDuJeu(), ici()), ...recusDe(carnetDuJeu(), ici())].includes(objet.id) ? objet : null;
}

/**
 * Autre objectif, une fois l'écran libre (`libre`) : la ligne s'anime et le dit une seule fois aux lecteurs d'écran ; puis Lou le dit
 * d'elle-même, avant la carte d'avis suivante (après la notification d'un coéquipier), quand aucune autre bulle n'est à lire, tournée vers la cible. Son texte, visuel, répète la ligne.
 */
function annoncerObjectif(libre, conseil) {
    const { objectif: o, monde, guidage } = jeu;
    // Objet signalé (#811), pris ou laissé derrière : place à la phrase de l'objectif
    const signal = { objectif: o, objet: objetASignaler(o), position: monde.etat, maintenant: performance.now() };
    if (jeu.signal.pas(signal)) {
        if (jeu.compagnon.spontanee === 'signal') jeu.ecran.bulle.cacher();
        jeu.aDire = true;
    }
    // Le chemin d'abord : sa longueur et son côté sont dits (#779), et il dit parfois si le véhicule vaut la peine (#830)
    if (!libre || guidage?.patiente || jeu.conseilVehicule.attend) return;
    const metres = o.cible ? texteDistance(guidage?.metres ?? distance(monde.etat, o.cible)) : '';
    // Un coéquipier a fait avancer la mission (#691) ; si mon objectif n'en change pas, rien à en dire
    const { nouvelle } = jeu;
    jeu.nouvelle = null;
    if (o.cle !== jeu.objectifDit) {
        jeu.objectifDit = o.cle;
        jeu.aDire = true;
        // L'étape réussie est déjà annoncée par l'équipe (src/groupe.js)
        const apport = nouvelle ? apportDeLaNouvelle(nouvelle, o) : null;
        const fait = apport?.quoi ? `${nouvelle.joueur} a ${nouvelle.type === 'lieu' ? 'vu' : 'trouvé'} ${apport.quoi}. ` : '';
        jeu.ecran.nouvelObjectif(`${fait}À faire : ${o.texte}${metres ? `, à ${metres}` : ''}.`, { ouvrir: jeu.ouverture.pas(o) });
        if (jeu.compagnon.guide && jeu.compagnon.guideSur !== o.cle) arreterLeGuide(); // Lou menait à l'objectif d'avant
    }
    direLaDescente(conseil);
    // Pas pendant le tour de drone : « à gauche » ne vaudrait pas pour ce qu'on voit (#713)
    if (!jeu.aDire || monde.tour || !monde.compagnon || conseil || jeu.revoila || jeu.avisMontre || jeu.avis.premier?.joueur || jeu.ecran.bulle.visible || compagnonSeTait()) return;
    if (o.rang === undefined) jeu.compagnon.partage = null; // entre deux missions : la suivante, ou la même rejouée, aura sa proposition
    // À plusieurs, une fois par mission : se répartir la recherche (#767)
    const partage = enGroupe() ? paroleDuPartage(o, { presents: presentsDeLEquipe().length, monuments: Boolean(jeu.monument?.monument), propose: jeu.compagnon.partage }) : null;
    if (partage && jeu.ecran.aFaireOuvert) return; // sur un téléphone, le bloc déplié couvrirait la bulle : elle attend que le joueur marche
    const objet = jeu.signal.aDire(signal);
    if (objet && jeu.ecran.aFaireCouvre(aLEcran(objet))) return; // de même : on ne verrait pas l'objet
    // Ce qui est déjà fait pour cette étape (#708)
    const avant = paroleDuFait(o, { equipe: enGroupe() });
    jeu.aDire = null;
    const parole = partage ?? paroleDeLObjectif(o);
    if (!parole || jeu.compagnon.guide) return;
    if (objet) {
        const { vers, cote } = coteVers(objet, objet);
        const dite = direCompagnon('objectifSignale', { cote }, { spontanee: true, cadence: false, montre: () => ({ prochain: objet, but: objet }) });
        if (!dite) return;
        jeu.compagnon.spontanee = 'signal';
        jeu.signal.dit(signal);
        monde.compagnon.montrer(vers);
        annoncer(dite); // la ligne « À faire » ne le dit pas
        return;
    }
    const { vers, ...cote } = o.cible ? coteVers(guidage?.prochain ?? o.cible, o.cible) : {};
    const vehicule = !partage && o.vehicule;
    // Le véhicule (#830) : les mètres jusqu'à l'arrêt sont ceux de la flèche ; après « Tu as trouvé… », la phrase reste courte
    const plus = vehicule ? { ...valeursDeLArret(guidage?.metres ?? distance(monde.etat, o.cible)), ...(avant.situation ? { loin: '' } : {}) } : {};
    const dite = direCompagnon(parole.situation, { ...parole.valeurs, ...plus, ...cote }, { spontanee: true, cadence: false, avant, montre: () => surLeChemin(o.cible) });
    if (dite && o.cible) monde.compagnon.montrer(vers);
    if (dite && partage) {
        jeu.compagnon.partage = o.mission.id;
        annoncer(dite); // la ligne « À faire » ne le dit pas
    }
    if (jeu.compagnon.spontanee) jeu.compagnon.spontanee = partage ? 'partage' : 'objectif';
    jeu.compagnon.descente = dite && vehicule ? o.cle : null;
}

/** Seconde bulle du véhicule conseillé (#830), quand la première est lue et que rien d'autre n'est à lire : où descendre, et la marche en moins. */
function direLaDescente(conseil) {
    const { compagnon: c, objectif: o } = jeu;
    if (!c.descente) return;
    if (c.descente !== o.cle || !o.vehicule) c.descente = null; // monté à bord, ou parti à pied
    else if (!jeu.aDire && !conseil && !jeu.revoila && !jeu.avisMontre && !jeu.ecran.bulle.visible && !compagnonSeTait()) {
        const { situation, valeurs } = paroleDeLaDescente(o, jeu.mesure?.metres ?? null);
        c.descente = null;
        const dite = direCompagnon(situation, valeurs, { spontanee: true, cadence: false });
        if (dite) annoncer(dite); // la ligne « À faire », repliée, ne le dit pas
    }
}

/**
 * Tous les monuments de la destination découverts (#493, #557) : événement de la gamification, avec le niveau joué (#573 : une médaille par
 * niveau ; le serveur le borne aux niveaux proposés). Médaille annoncée si gagnée.
 */
async function signalerMonuments({ type, donnees }) {
    const gains = await api.gamification.evenement(type, { ...donnees, difficulte: niveauJoue() }).catch(() => null);
    const medailles = (Array.isArray(gains?.medailles) ? gains.medailles : []).map((m) => m?.libelle).filter(Boolean);
    if (!medailles.length) return;
    annoncer(`Médaille gagnée : ${medailles.join(', ')}.`);
    for (const m of medailles) montrerAvis({ titre: `Médaille gagnée : ${m}`, detail: 'Tous les monuments sont dans ton carnet', icone: 'xp', ouvrir: () => carnet({ onglet: 'monuments' }) });
}

/** Carte agrandie (M, la mini-carte, « Voir sur la carte ») ; `voyageDabord` : focus sur la liste « Voyage rapide ». */
function voirLaCarte({ voyageDabord = false, centre = null } = {}) {
    if (!jeu.carte || panneauOuvert() || enTraversee()) return;
    avantPanneau();
    const q = quartiersIci();
    ouvrirCarte(jeu.carte.carte, jeu.carte.url, {
        etat: etatDeLaCarte(),
        ligne: jeu.carte.ligne,
        destinations: leadSuivi() ? [] : destinationsRapides({
            lieux: jeu.carte.lieux, quartiers: q.quartiers, fermes: q.fermes, decouverts: decouvertsDe(jeu.carnet, ici()), position: jeu.monde.etat,
        }),
        titre: ici().titre,
        tactile: etatLocal.mobile,
        voyageDabord,
        centre,
        surFermer: apresPanneau,
        surVoyager: voyagerVers,
        equipe: leadSuivi() ? [] : equipePourRejoindre(),
        surRejoindre: rejoindre,
        actualiser: etatDeLaCarte,
    });
}

/** Coéquipiers de la destination pour « Aller près de <joueur> » (#529) : [{ nom, initiale, couleur, permis, raison }]. */
function equipePourRejoindre() {
    const vehicule = vehiculeIci();
    const fc = ferryDuGroupe(vehicule);
    const enRoute = phaseFerry(fc, horlogeCommune()) === 'route';
    // Un coéquipier parti (estompé) n'est plus là : on ne va pas à sa dernière position
    const partis = new Set(coequipiersVus().filter((v) => v.estompe).map((v) => v.nom));
    return pastillesCoequipiers(coequipiersVus()).filter((p) => !partis.has(p.nom)).map((p) => ({
        ...p,
        ...rejoindrePermis({
            enTraversee: enTraversee(), aBord: enRoute && fc.passagers.includes(p.nom), dernier: jeu.rejoint, maintenant: performance.now(),
            ...(vehicule ? { trajet: vehicule.mots.trajet, bord: duVehicule(vehicule) } : {}),
        }),
    }));
}

/**
 * « Aller près de <nom> » (#529) : téléportation sur un point marchable à côté de lui, avec un fondu court (aucun avec
 * les mouvements réduits) ; refusée pendant la traversée, quand il est à bord, ou moins de 5 s après la précédente.
 */
function rejoindre(nom) {
    const m = equipePourRejoindre().find((x) => x.nom === nom);
    if (!jeu.monde || !m) return;
    if (!m.permis) {
        avertir(`${nom} : ${m.raison.toLowerCase()}.`);
        return;
    }
    const aller = () => {
        // Pendant le fondu, on a pu quitter la destination ou monter à bord ; il a pu bouger
        if (!jeu.monde || enTraversee()) return;
        const cible = coequipiersVus().find((v) => v.nom === nom);
        if (!cible || !jeu.monde.teleporterPres(cible)) {
            avertir(`Pas de place près de ${nom} pour l’instant.`);
            return;
        }
        jeu.rejoint = performance.now();
        arreterLeGuide();
        jeu.aPortee = null;
        jeu.carrefour = null;
        annoncer(`Te voici près de ${nom}.`);
    };
    jeu.ecran.zone.focus({ preventScroll: true });
    fondu(aller);
}

/* Suivre un lead (#781, essai `?suivre`) : src/logique/suite.js */

/** Où est le lead que je suis : { x, z, angle, rang }, ou null (pas de lead, pas encore là, ou à bord sans moi) : je me déplace librement. */
function positionDuLead() {
    const lead = leadSuivi();
    if (!lead?.position) return null;
    const fc = ferryDuGroupe(vehiculeIci());
    if (phaseFerry(fc, horlogeCommune()) !== 'fini' && fc.passagers.includes(lead.nom)) return null;
    const { x, z, angle } = lead.position;
    return { x, z, angle, rang: lead.rang };
}

/** Marcher ne suffit pas (voyage rapide du lead, descente d'un véhicule, coincé) : posé près de lui, à sa place dans la file. */
function rejoindreLeLead() {
    const lead = positionDuLead();
    if (!lead || !jeu.monde.placePres(lead, ecartDuRang(lead.rang))) return;
    fondu(() => {
        const ici = jeu.monde && !enTraversee() && positionDuLead();
        if (!ici || !jeu.monde.teleporterPres(ici, ecartDuRang(ici.rang))) return;
        jeu.aPortee = null;
        jeu.carrefour = null;
    });
}

/** À chaque image : ce que voit celui qui suit un lead (« Tu suis Léa », sans joystick), dit une fois à chaque changement. Rend le lead, ou null. */
function majSuite() {
    const lead = leadSuivi();
    const mene = lead && jeu.monde.mene ? lead.nom : null;
    jeu.ecran.suite(mene ? `Tu suis ${mene}` : '');
    if (mene !== jeu.mene && !enTraversee()) {
        if (mene) annoncer(`Tu suis ${mene} : ton personnage marche avec le sien. Tourne la vue comme tu veux.`);
        else annoncer(`Tu ne suis plus ${jeu.mene} pour l’instant : tu te déplaces librement.`);
        jeu.mene = mene;
    }
    return lead;
}

/** Fondu au noir court autour de `faire()` (téléportation) ; immédiat avec les mouvements réduits. */
function fondu(faire) {
    if (mouvementsReduits(jeu.options, etatLocal.reduit)) {
        faire();
        return;
    }
    jeu.fondu ??= document.body.appendChild(el('div', { class: 'wt-fondu', 'aria-hidden': 'true' }));
    const voile = jeu.fondu;
    voile.classList.add('wt-fondu--noir');
    setTimeout(() => {
        try {
            faire();
        } finally {
            voile.classList.remove('wt-fondu--noir');
        }
    }, 200);
}

/** Voyage rapide vers `lieu` (découvert, quartier ouvert : la liste ne propose que ceux-là). */
function voyagerVers(lieu) {
    if (!jeu.monde || enTraversee()) return;
    arreterLeGuide();
    jeu.monde.teleporter(lieu);
    jeu.aPortee = null;
    jeu.carrefour = null;
    annoncer(`Voyage rapide : te voici à ${lieu.nom}.`);
    jeu.ecran.zone.focus({ preventScroll: true });
}

/** Plaques de rue des carrefours proches, au-dessus du sol ; le carrefour le plus proche est annoncé à l'arrivée. */
function placerPlaques(etat) {
    const plaques = ici().scene.plaques;
    if (!plaques?.length) return;
    const proches = panneauOuvert() ? [] : plaquesProches(plaques, etat).slice(0, 3);
    const { lacet } = jeu.commandes.camera.etat();
    jeu.ecran.plaques(proches.map((p) => ({
        cle: `${p.x},${p.z}`,
        noms: p.noms,
        fleches: p.noms.map((_, i) => flechesDeRue(p.vers?.[i] ?? [], lacet)),
        ecran: jeu.monde.projeter({ x: p.x, y: jeu.monde.sol(p.x, p.z) + 2.4, z: p.z }),
    })));
    const premier = proches[0] ?? null;
    const cle = premier ? `${premier.x},${premier.z}` : null;
    if (cle !== jeu.carrefour) {
        jeu.carrefour = cle;
        if (premier) annoncer(`Plaques : ${premier.noms.join(', ')}.`);
    }
}

/** Sons du jeu, coupés par le menu. */
const sons = creerSons({ actif: () => jeu.options.sons !== false });

/** Bouton des sons du jeu (#676) : le même réglage que la case du menu, gardé d'une visite à l'autre. */
function reglerSons(actifs) {
    jeu.options = { ...jeu.options, sons: actifs };
    appliquerSons();
    annoncer(actifs ? 'Sons du jeu activés.' : 'Sons du jeu coupés.');
    sauver();
}

/** Réglage des sons appliqué, y compris à un son en cours, et montré par le bouton. */
function appliquerSons() {
    sons.regler();
    jeu.ecran.sons(jeu.options.sons !== false);
}

/** Repères cachés par un bâtiment (src/logique/vue.js), gardés d'une image à l'autre. */
const vueDesReperes = suiviCaches();

/** Après chaque image : repères, bouton d'action, annonce du point qui arrive à portée. */
function miseAJourInterface() {
    const { etat } = jeu.monde;
    noterPosition();
    majTour();
    if (enGroupe()) suivreLeFerry();
    const lead = majSuite();
    const secondes = jeu.monde.traversee;
    activite(seJoueSeul({ traversee: secondes, enMarche: jeu.monde.enMarche, panneau: panneauOuvert(), sequence: jeu.sequence }), performance.now());
    if (secondes != null && !jeu.ferryCommun) jeu.ecran.traversee(barreDuTrajet(secondes));
    majNoir(secondes);
    // Quartiers fermés (#488) : une mission réussie en ouvre (obstacles et barrières), bulle à l'approche d'une entrée, ou
    // du bord de la zone du niveau joué (#574)
    const q = quartiersIci();
    if (q.barres !== jeu.fermesPoses) {
        if (jeu.fermesPoses) jeu.monde.fermerQuartiers(q.barres);
        jeu.fermesPoses = q.barres;
    }
    const ferme = quartierFermeProche(q.quartiers, q.barres, etat);
    const bulleFerme = ferme && !panneauOuvert() ? texteFerme(ferme) : null;
    const surCarte = Boolean(ferme?.mission);
    jeu.ecran.ferme(bulleFerme, surCarte);
    if (bulleFerme !== jeu.bulleFerme) {
        jeu.bulleFerme = bulleFerme;
        if (bulleFerme) annoncer(`${bulleFerme}${surCarte ? ' Bouton Voir sur la carte.' : ''}`);
    }
    // Carte (#492) : plaques de rue, lieux découverts en passant (leur annonce l'emporte sur celle des plaques), mini-carte
    placerPlaques(etat);
    majObjectif(q);
    jeu.ecran.marcher(etat);
    if (jeu.carte) {
        decouvrirAutour();
        jeu.carte.mini.poser(etatDeLaCarte());
    }
    const proche = pointIci(lead);
    const but = jeu.objectif.cible;
    // Endroit où chercher (#673) : à portée, les noms des objets prennent le relais
    const montres = [...pointsDuJeu(), ...(but && !pointsDuJeu().some((p) => p.id === but.id) && (but.monument || distance(etat, but) > PORTEE) ? [but] : [])];
    const reperes = autourDeMoi(etat, montres).map((p) => {
        const place = { x: p.x, y: altitudeRepere(p, jeu.monde.sol), z: p.z };
        return { ...p, place, ecran: jeu.monde.projeter(place) };
    });
    const caches = vueDesReperes.pas(reperes.filter((p) => p.ecran), performance.now(), (p) => jeu.monde.cache(p.place));
    jeu.ecran.reperes(reperes.map((p) => ({
        id: p.id,
        distance: p.distance,
        libelle: nomCourt(p),
        aPortee: p.id === proche?.id,
        mission: p.id === but?.id ? jeu.objectif.repere : jeu.marques.offres.has(p.id) ? 'offre' : null,
        principal: p.id === but?.id,
        ecran: p.ecran,
        cache: caches.has(p.id),
    })));
    jeu.ecran.action(proche && !panneauOuvert() ? actionPour(proche) : null);
    if (proche) jeu.compagnon.vus.add(proche.id);
    suivreLaBulle();
    const annonce = majAnnonces();
    const libre = !annonce && !panneauOuvert() && !enTraversee() && !jeu.bulleFerry && !bulleFerme && !jeu.ecran.lou.ouverte;
    // Une seule chose à lire à la fois : la carte d'avis attend la fin d'un panneau, d'un conseil et d'une bulle (#685), et celle du tour d'arrivée, qui la cache (#828)
    const conseil = majConseil(proche, libre && !jeu.avisMontre && !lead && !jeu.monde.tour);
    majDirection(!lead && !annonce && !panneauOuvert() && !enTraversee());
    annoncerObjectif(libre && !jeu.finEnCours, conseil);
    jeu.avisMontre = jeu.avis.pas({
        libre: !annonce && !panneauOuvert() && !jeu.ecran.lou.ouverte && !conseil && !(jeu.aDire && !jeu.avis.premier?.joueur && !jeu.monde.tour && !jeu.revoila && libre && jeu.monde.compagnon && !compagnonSeTait()) && !jeu.monde.tour && !jeu.ecran.bulle?.visible, maintenant: performance.now(),
    });
    jeu.ecran.avis(jeu.avisMontre);
    if (!jeu.avis.attend) jeu.revoila = false;
    placerCompagnon();
    proposerAide(etat);
    parlerDuChemin(etat, libre && !conseil && !lead);
    if (proche?.id !== jeu.aPortee) {
        jeu.aPortee = proche?.id ?? null;
        if (proche && !panneauOuvert()) {
            annoncer(`${libelle(proche)}, à portée. ${etatLocal.mobile ? `Bouton ${verbe(proche)}` : `E : ${verbe(proche).toLowerCase()}`}.`);
        }
    }
    // Voyage à plusieurs : ma position aux autres, leurs noms au-dessus de leurs personnages
    apresImage(jeu.monde, jeu.ecran);
}

/* ------------------------------------------------------------------------------------------------------------
 * Compagnon de voyage (#484)
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Le compagnon dit une phrase de `situation` (src/logique/repliques.js) dans sa bulle ; `spontanee` : parole de lui-même
 * (une toutes les 20 s au plus, sauf `cadence` faux), sinon réponse à une demande (toujours dite) ; `montre()` : { prochain, but } du côté qu'elle
 * dit (`valeurs.cote`), relu à chaque image (#828), ou null. Rend « Lou : phrase » pour l'annonce aux
 * lecteurs d'écran (faite par l'appelant), ou null s'il se tait.
 */
function direCompagnon(situation, valeurs = {}, options = {}) {
    if (!jeu.ecran?.bulle) return null;
    const phrase = phraseCompagnon(situation, valeurs, options);
    if (!phrase) return null;
    // Sa bulle de choix est ouverte (#709) : elle y parle
    if (jeu.ecran.lou.ouverte) jeu.ecran.lou.dire(phrase);
    else jeu.ecran.bulle.montrer(phrase, dureeBulle(phrase));
    jeu.compagnon.spontanee = options.spontanee ? 'autre' : null;
    jeu.compagnon.dit = valeurs.cote && options.montre ? { cote: valeurs.cote, montre: options.montre } : null;
    jeu.compagnon.sujet = parleDeLObjectif(situation) ? sujetDeLObjectif(jeu.objectif) : null;
    return `${jeu.compagnon.reglage.nom} : ${phrase}`;
}

/**
 * À plusieurs (#691), le compagnon ne parle pas de lui-même pendant qu'un message vocal joue ou s'enregistre, ni pendant un vote
 * (départ, mission proposée au leader) : ce qu'il avait à dire de l'objectif attend. Il répond toujours à une demande.
 */
const compagnonSeTait = () => enGroupe() && Boolean(jeu.voix?.micro || jeu.voix?.parle || voteEnCours());

/**
 * Phrase de `situation` si le compagnon est là et peut parler, sinon null. `spontanee` : coupée par le réglage du menu
 * (« Le compagnon parle de lui-même ») ; `cadence` faux : sans la limite d'une parole spontanée toutes les 20 s
 * (réactions dans un panneau de mission, à une action du joueur) ; `avant` : { situation, valeurs } dite juste avant, ou rien ;
 * `sobre` : ton de la mission en cours (#724).
 */
function phraseCompagnon(situation, valeurs = {}, { spontanee = false, cadence = true, avant = null, sobre = missionEnCours()?.sobre } = {}) {
    const c = jeu.compagnon;
    if (!jeu.monde?.compagnon || (spontanee && compagnonSeTait())) return null;
    const parleSeul = jeu.options.parleSeul !== false;
    const maintenant = performance.now();
    if (cadence ? !c.cadence.peutDire(maintenant, { spontanee, parleSeul }) : spontanee && !parleSeul) return null;
    const debut = avant?.situation ? c.phrases.dire(avant.situation, avant.valeurs, { sobre }) : null;
    const phrase = [debut, c.phrases.dire(situation, { nom: c.reglage.nom, ...valeurs }, { sobre })].filter(Boolean).join(' ');
    if (phrase) c.cadence.dite(maintenant, { spontanee });
    return phrase;
}

/** Comme direCompagnon(), et l'annonce aussitôt. */
function annoncerCompagnon(situation, valeurs, options) {
    const texte = direCompagnon(situation, valeurs, options);
    if (texte) annoncer(texte);
}

/** Le côté dit par la bulle n'est plus le bon (#828) : le virage est pris, ou la caméra a tourné. */
function bulleDepassee() {
    const { dit } = jeu.compagnon;
    const montre = dit?.montre();
    if (!montre) return false;
    return coteContraire(dit.cote, { position: jeu.monde.etat, lacet: jeu.commandes.camera.etat().lacet, vers: coteVers(montre.prochain, montre.but).vers });
}

/** Après chaque image : bulle au-dessus du compagnon. */
function placerCompagnon() {
    const lou = jeu.monde.compagnon;
    if (!lou) return;
    if (!jeu.ecran.bulle.visible) jeu.compagnon.dit = null;
    else if (bulleDepassee()) jeu.ecran.bulle.cacher();
    if (jeu.ecran.bulle.visible && jeu.compagnon.spontanee && compagnonSeTait()) {
        jeu.ecran.bulle.cacher();
        if (['objectif', 'partage', 'signal'].includes(jeu.compagnon.spontanee)) jeu.aDire = true; // il le redira après
        if (jeu.compagnon.spontanee === 'signal') jeu.signal.oublier();
        if (jeu.compagnon.spontanee === 'partage') jeu.compagnon.partage = null;
    }
    const montre = jeu.ecran.bulle.visible && jeu.compagnon.spontanee === 'signal' ? objetASignaler(jeu.objectif) : null;
    jeu.ecran.bulle.placer(lou.tete(), jeu.ecran.taille(), montre && aLEcran(montre));
}

/**
 * Joueur immobile 45 s hors d'un panneau (et sans guide en cours) : le compagnon propose de lui montrer le chemin, une fois par minute au
 * plus. À plusieurs, on s'arrête pour se parler : il ne dit rien (#691).
 */
function proposerAide(etat) {
    const lou = jeu.monde.compagnon;
    if (!lou) return;
    const { veille, aide } = jeu.compagnon;
    const maintenant = performance.now();
    const occupe = panneauOuvert() || enTraversee() || Boolean(jeu.monde.tour) || lou.etat.mode === 'guider' || jeu.ecran.lou.ouverte;
    if (!veille.pas(etat, maintenant, { occupe: occupe || enGroupe() }) || !aide.peut(maintenant)) return;
    const texte = direCompagnon('immobile', {}, { spontanee: true });
    if (!texte) return;
    aide.proposee(maintenant);
    annoncer(texte);
}

/**
 * Ce que le compagnon dit de la distance (#779), selon le vrai chemin : chaque phrase une fois par but, à sa cadence, quand il n'y a rien
 * d'autre à lire (`libre`) ; « On s'éloigne » suit aussi le rythme de l'aide, et se tait s'il guide.
 */
function parlerDuChemin(etat, libre) {
    const lou = jeu.monde.compagnon;
    if (!lou) return;
    const { paroles, aide } = jeu.compagnon;
    const situation = paroles.pas({ position: etat, objectif: jeu.objectif, guide: jeu.guidage, occupe: panneauOuvert() || enTraversee() || Boolean(jeu.monde.tour) });
    if (!situation || !libre || jeu.aDire || jeu.avisMontre || jeu.ecran.bulle.visible) return;
    const maintenant = performance.now();
    if (situation === 'detour' && (lou.etat.mode === 'guider' || !aide.peut(maintenant))) return;
    const texte = direCompagnon(situation, {}, { spontanee: true });
    if (!texte) return;
    paroles.dite(situation);
    if (situation === 'detour') aide.proposee(maintenant);
    if (situation !== 'devant') annoncer(texte); // devant : « …, à portée » est déjà annoncé
}

/** Événements du compagnon (src/logique/compagnon.js), à l'image où ils arrivent. */
function surCompagnon(evenements) {
    const point = jeu.compagnon.guide;
    for (const e of evenements) {
        if (e === 'attend') annoncerCompagnon('attente');
        if (e === 'tourne' && point) {
            const { regard } = jeu.monde.compagnon.etat;
            annoncerCompagnon('tourne', { cote: coteVers(regard, point).cote }, { montre: () => surLeChemin(point) });
        }
        if (e === 'arrive' && point) {
            annoncerCompagnon(point.type === 'recherche' ? 'arriveRecherche' : 'arrive', { pnj: dansLaPhrase(libelle(point)) });
            if (point.id === jeu.objectif?.cible?.id) jeu.compagnon.paroles.dite('devant');
        }
        if (e === 'fin') jeu.compagnon.guide = null;
        if (e === 'perdu') {
            jeu.compagnon.guide = null;
            annoncerCompagnon('pasDeChemin');
        }
    }
}

/** Bouton de Lou (#709), ou « Lou, montre-moi » de la ligne « À faire » : le compagnon marche devant jusqu'à l'objectif courant. */
function ouAller() {
    const lou = jeu.monde?.compagnon;
    if (!lou) return;
    jeu.compagnon.aide.acceptee();
    const choix = choisirCible({ position: jeu.monde.etat, points: pointsDuJeu(), objectif: jeu.objectif, vus: jeu.compagnon.vus });
    if (!choix) {
        arreterLeGuide();
        annoncerCompagnon('toutVu');
        return;
    }
    // L'objet demandé reste à trouver, et la mission ne dit pas où (#673)
    if (!choix.point) {
        arreterLeGuide();
        annoncerCompagnon('rechercheSansLieu');
        return;
    }
    const { point } = choix;
    if (!lou.guider(point)) {
        annoncerCompagnon('pasDeChemin');
        return;
    }
    Object.assign(jeu.compagnon, { guide: point, guideSur: jeu.objectif?.cle });
    const situation = { recherche: 'guideRecherche', etape: 'guideEtape', rapport: 'guideEtape', offre: 'guideOffre' }[choix.raison] ?? 'guideDecouverte';
    annoncerCompagnon(situation, { pnj: dansLaPhrase(libelle(point)) });
}

/** Indices restants de l'étape `rang` de la mission en cours, s'ils sont connus (réponse du serveur), sinon null. */
function resteIndices(rang) {
    const r = jeu.compagnon.reste;
    return r && r.id === jeu.missions.enCours?.id && r.rang === rang ? r.reste : null;
}

/** Le serveur a donné un indice (ou n'en a plus : `r` null) pour l'étape `rang` : on retient ce qu'il en reste. */
function retenirIndices(rang, r) {
    jeu.compagnon.reste = { id: jeu.missions.enCours?.id, rang, reste: r ? r.reste : 0 };
}

/** À plusieurs (#691) : l'indice de l'équipe, au même prix ; un indice qu'un coéquipier vient d'obtenir est dit sans en payer un autre. */
async function indiceDeLEquipeParLeCompagnon(demande) {
    const r = await indiceDeLEquipe(demande);
    if (r === undefined || !jeu.monde?.compagnon) return;
    if (!r) annoncerCompagnon('plusIndice');
    else {
        const texte = `Indice : ${r.texte}`;
        jeu.ecran.bulle.montrer(texte, dureeBulle(texte));
        Object.assign(jeu.compagnon, { spontanee: null, sujet: null, dit: null });
    }
}

/**
 * « Un indice · −5 XP » de la bulle de Lou (#709) : demandé au serveur pour l'étape en cours (comme le bouton du
 * panneau d'étape, au même prix), dit dans la bulle et annoncé, gardé dans le suivi de la mission.
 */
async function indiceParLeCompagnon() {
    const mission = missionEnCours();
    if (!mission || enGroupe()) return;
    const rang = jeu.missions.enCours.etape;
    let r;
    try {
        r = await demanderIndice(rang);
    } catch (e) {
        console.warn(e);
        avertir('Indice non reçu (connexion ?). Réessaie.');
        return;
    }
    retenirIndices(rang, r);
    if (!r) {
        annoncerCompagnon('plusIndice');
        return;
    }
    if (jeu.missions.enCours?.id === mission.id && jeu.missions.enCours.etape === rang) {
        jeu.missions = indiceRevele(jeu.missions, r.texte);
        sauver();
    }
    const texte = `Indice : ${r.texte}`;
    jeu.ecran?.bulle?.montrer(texte, dureeBulle(texte));
    Object.assign(jeu.compagnon, { spontanee: null, sujet: null, dit: null });
    annoncer(`${jeu.compagnon.reglage.nom} : ${texte}`);
}

/** Coût d'un indice : à plusieurs, chacun le paie (règle `indicesEquipe` de la mission). */
const coutIndice = () => (enGroupe() ? '−5 XP chacun' : '−5 XP');

/** La flèche montre un autre monument (#792) : Lou, qui menait à l'ancien, y va aussi, sans un mot ; `cible` null : ils sont tous dans un quartier fermé. */
function redirigerLeGuide(cible) {
    if (cible && jeu.monde.compagnon?.rediriger(cible)) {
        jeu.compagnon.guide = cible;
        return;
    }
    arreterLeGuide();
    if (cible) annoncerCompagnon('pasDeChemin');
}

/** Lou ne montre plus le chemin : elle revient près du joueur. */
function arreterLeGuide() {
    jeu.monde.compagnon?.arreterGuide();
    jeu.compagnon.guide = null;
}

/** Un lieu proche choisi dans la bulle : le personnage y marche seul (toute commande l'arrête) ; Lou l'accompagne au lieu de guider ailleurs. */
function allerAuLieu(point) {
    if (!pointsDuJeu().some((p) => p.id === point.id)) return; // ramassé entre-temps
    const etapes = jeu.monde.cheminVers(point, PORTEE);
    if (etapes === null) {
        avertir(`Impossible d’aller jusqu’à ${libelle(point)}.`);
        return;
    }
    arreterLeGuide();
    annoncer(`En route vers ${libelle(point)}.`);
    jeu.monde.allerVers(etapes, point, (arrive) => {
        if (arrive) annoncer(`Tu es devant ${libelle(point)}. ${etatLocal.mobile ? `Bouton ${verbe(point)}` : `E : ${verbe(point).toLowerCase()}`}.`);
    });
    // L'annonce « à portée » est remplacée par celle de l'arrivée
    jeu.aPortee = point.id;
}

/** « Un indice » de la bulle, pendant une étape de mission s'il en reste (« indice n sur N » quand N est connu) ; à plusieurs, celui de l'équipe. */
function indiceDeLaBulle() {
    const enCours = jeu.monde.compagnon && missionEnCours() ? jeu.missions.enCours : null;
    const equipe = indicesDeLEquipe();
    const reste = equipe ? equipe.reste : enCours ? resteIndices(enCours.etape) : null;
    if (!enCours || reste === 0) return null;
    const numero = (equipe ? equipe.vus : enCours.indices.length) + 1;
    return {
        texte: reste === null ? 'Un indice' : `Indice ${numero} sur ${numero - 1 + reste}`,
        detail: coutIndice(),
        demander: equipe ? () => indiceDeLEquipeParLeCompagnon(equipe) : indiceParLeCompagnon,
    };
}

/**
 * Bouton de Lou, touche C ou Tab (#709) : elle part aussitôt vers l'objectif courant, et sa bulle s'ouvre sans couper le jeu. Rappuyer la
 * ferme, le guide continue. `clavier` : le focus va à ses choix ; `tab` : pareil, et bulle déjà ouverte, il y va au lieu de la fermer.
 * Sans compagnon : les lieux proches seulement.
 */
function boutonDeLou({ clavier = false, tab = false } = {}) {
    const { lou, bulle } = jeu.ecran;
    if (lou.ouverte) {
        if (tab) lou.focus();
        else lou.fermer();
        return;
    }
    if (panneauOuvert() || enTraversee()) return;
    bulle?.cacher();
    const { marques } = jeu;
    const mention = ({ id }) => (marques.cible === id ? 'étape de mission' : marques.offres.has(id) ? 'mission à confier' : null);
    lou.ouvrir({
        titre: jeu.monde.compagnon ? jeu.compagnon.reglage.nom : 'Lieux proches',
        // À moins de RAYON_AUTOUR m (#488 : une grande scène en compte des dizaines, dans toute la ville)
        lieux: (leadSuivi() ? [] : autourDeMoi(jeu.monde.etat, pointsDuJeu(), RAYON_AUTOUR)).map((p) => ({
            id: p.id, nom: libelle(p), mention: mention(p), distance: p.distance, aller: () => allerAuLieu(p),
        })),
        arreter: () => {
            arreterLeGuide();
            jeu.compagnon.aide.refusee(performance.now());
            annoncerCompagnon('rien');
        },
        indice: indiceDeLaBulle(),
        notes: (jeu.monde.compagnon && indicesDeLEquipe()?.textes) || [],
    });
    jeu.bulleSur = jeu.objectif?.cle;
    if (leadSuivi()) annoncer(`${leadSuivi().nom} mène : rien à choisir ici.`);
    else if (jeu.monde.compagnon) ouAller();
    else annoncer('Lieux proches : choisis où aller.');
    suivreLaBulle();
    if (clavier || tab) lou.focus();
}

/** À chaque image : distances et « Ne me guide plus » de la bulle ouverte ; elle se ferme si le joueur se remet à marcher (#783) ou si l'objectif change (elle parlait de l'ancien). */
function suivreLaBulle() {
    const { lou } = jeu.ecran;
    lou.marcher(jeu.monde.etat);
    if (!lou.ouverte) return;
    if (panneauOuvert() || enTraversee() || jeu.objectif?.cle !== jeu.bulleSur) {
        lou.fermer();
        return;
    }
    lou.suivre(() => ({ guide: jeu.monde.compagnon?.etat.mode === 'guider', distances: distancesDes(jeu.monde.etat, pointsDuJeu()) }));
}

/** Un panneau s'ouvre : commandes relâchées, joystick masqué. Il se ferme : le personnage reprend sa marche libre. */
function avantPanneau() {
    jeu.ecran?.lou.fermer();
    jeu.commandes.relacher();
    if (jeu.ecran?.joystick) jeu.ecran.joystick.hidden = true;
}
function apresPanneau() {
    if (jeu.ecran?.joystick) jeu.ecran.joystick.hidden = false;
    jeu.monde?.occuper(null); // null : panneau refermé parce que le groupe part (monde déjà arrêté)
}

/* ------------------------------------------------------------------------------------------------------------
 * Missions (#392)
 * ---------------------------------------------------------------------------------------------------------- */

/** Mission en cours dans cette destination, ou null. */
const missionEnCours = () => (jeu.missions.enCours ? ici().missions.find((m) => m.id === jeu.missions.enCours.id) ?? null : null);
const pointDe = (id) => ici().points.find((p) => p.id === id);

/** Compteurs du bouton du carnet (#780) : objets de la destination, monuments et missions du voyage ; barre de progression. */
function majCompteurs() {
    const monuments = monumentsDuCarnet(jeu.voyage, jeu.carnet);
    const objets = objetsDe(carnetDuJeu(), ici());
    jeu.objetsRestants = objets.total - objets.faites;
    const progression = progressionDuVoyage(jeu.voyage, jeu.missions);
    jeu.ecran?.compteurs({ objets, monuments, missions: progression });
    jeu.restants = monumentsRestants(ici(), jeu.carnet);
    jeu.ecran?.nouvellesPages(monuments.pages.filter((p) => p.nouveau).length);
    jeu.ecran?.progression(progression);
}

/** Compteurs, repères de mission et niveau à proposer (à chaque changement des missions ou du carnet) ; la ligne « À faire » suit (majObjectif()). */
function majBandeau() {
    recevoirDeLEquipe();
    majCompteurs();
    preparerLaPhoto();
    majMarques();
    jeu.suivant = suivantAProposer();
}
function majMarques() {
    const [ramasses, decouverts] = [ramassesDe(carnetDuJeu(), ici()), decouvertsDe(carnetDuJeu(), ici())];
    if (enGroupe()) {
        const avance = signalesTrouves(ici(), suiviDesOffres(jeu.missions, faitesEnGroupe()), ramasses);
        partagerTrouvailles({ ...trouvaillesDuJoueur(ici(), jeu.missions, ramasses, decouverts), avance, ou: cleLieu(ici()) }).then(demanderLesBonus);
    }
    jeu.objetsAvant = objetsAvantLEtape(jeu.objetsAvant, jeu.missions, [...ramasses, ...recusDe(carnetDuJeu(), ici())]);
    jeu.marques = marquesDeMission(ici(), suiviDesOffres(jeu.missions, faitesEnGroupe()), ramasses, decouverts, equipeIci(), jeu.objetsAvant.ids);
    jeu.etapeOuverte?.vue.suivre(); // le bouton de la suite dit toujours ce qu'il fait (#712)
}

/* Carnet de l'équipe et bonus du premier qui trouve (#770, src/logique/trouvailles.js) */

/** Les objets de mission trouvés par l'équipe entrent dans mon carnet et dans celui de la partie, même si je suis arrivé après ; un objet refusé en ressort. */
function recevoirDeLEquipe() {
    if (!enGroupe()) return;
    const [trouves, { objets, refuses }] = [trouvesDeLEquipe(), trouvaillesDeLEquipe()];
    const retires = objets.filter((o) => refuses.includes(o.id)).map((o) => cleObjet(ici(), o.id)).filter((cle) => !trouves[cle]);
    const { carnet: sien, carnetPartie } = recevoirIci(jeu, idDuGroupe(), { cles: Object.keys(trouves), retires }, jeu.complet);
    if (sien === jeu.carnet && carnetPartie === jeu.carnetPartie) return;
    Object.assign(jeu, { carnet: sien, carnetPartie });
    sauver();
}

/** `equipe` (trouvaillesDeLEquipe(), ou null) avec les objets reçus : ils comptent comme ceux du carnet, sauf qu'ils sont encore dans la scène. */
function equipeIci(equipe = trouvaillesDeLEquipe()) {
    const recus = recusDe(carnetDuJeu(), ici());
    return recus.length ? { ...(equipe ?? RIEN_TROUVE), objets: [...(equipe?.objets ?? []), ...recus.map((id) => ({ id, par: '' }))] } : equipe;
}

/** { texte, joueur } de l'objet `cle` trouvé en équipe, ou null. */
function trouvePar(cle) {
    const par = trouvesDeLEquipe()[cle];
    const texte = mentionDe(par, { moi: monNom(), recu: Boolean(carnetDuJeu().recus?.includes(cle)) });
    return texte && { texte, joueur: par ? joueurDeLEquipe(par) : null };
}

/** L'objet `point`, encore dans la scène, est déjà dans mon carnet grâce à l'équipe : { texte, joueur } pour sa fiche, ou null. */
function dejaRecu(point) {
    const cle = cleObjet(ici(), point.id);
    if (!carnetDuJeu().recus?.includes(cle)) return null;
    const par = trouvesDeLEquipe()[cle];
    return { texte: dejaDansLeCarnet(par), joueur: par ? joueurDeLEquipe(par) : null };
}

/** L'endroit où l'étape en cours fait chercher l'objet `point` (« scène/emplacement »), ou null : ce n'est pas l'objet cherché. */
function endroitCherche(point) {
    if (!trouvaillesDuJoueur(ici(), jeu.missions, [point.id]).objets.length) return null;
    return `${ici().scene.id}/${missionEnCours().etapes[jeu.missions.enCours.etape].ouChercher.id}`;
}

/** Trouvailles écrites dans l'état de l'équipe : à mon nom, je demande le bonus au serveur ; au nom d'un autre, il a été plus rapide. */
function demanderLesBonus() {
    const trouves = trouvesDeLEquipe();
    for (const [cle, { lieu, dire }] of jeu.pris) {
        if (!trouves[cle]) continue; // pas encore écrit
        jeu.pris.delete(cle);
        if (trouves[cle] !== monNom()) dire(0);
        else signalerTrouvaille(lieu).then((gains) => {
            const xp = xpDesGains(gains) ?? 0;
            if (xp) {
                jeu.missions = bonusGagne(jeu.missions, xp);
                majCompteurs();
                sauver();
            }
            dire(xp);
        });
    }
}

/**
 * Action qui a besoin d'un joueur (#677) : faite tout de suite s'il y en a un, sinon après « Choisis un pseudo ». Panneau
 * refermé sans pseudo : rien n'est fait, la promenade continue, et la prochaine action le redemande. `raison` : pourquoi. `dans` (#712) :
 * panneau de la conversation, où le pseudo est demandé et où `action()` met la suite ; refermé pendant l'attente, rien n'est fait.
 */
async function avecJoueur(raison, action, dans = null) {
    if (jeu.garde || !pseudoPossible()) {
        action();
        return;
    }
    const { monde } = jeu;
    try {
        // Joueur illisible au chargement (réseau), ou connecté depuis dans un autre onglet
        const retrouve = await retrouverJoueur();
        if (retrouve && !await accueillir(retrouve)) return;
    } catch (e) {
        console.warn(`[${etatLocal.nom}] joueur non retrouvé :`, e);
    }
    // Pendant l'attente : ville quittée, ou autre panneau ouvert
    if (jeu.monde !== monde || (dans ? !dans.racine.open : panneauOuvert())) return;
    if (jeu.garde) {
        action();
        return;
    }
    if (!dans) avantPanneau();
    jeu.offreOuverte = null;
    ouvrirPseudo({
        dans,
        surPret: dans ? async () => { if (jeu.garde) await action(); } : null,
        propose: pseudoPropose(),
        raison,
        valider: async (pseudo) => accueillir(await choisirPseudo(pseudo)),
        dire: (e) => (e?.code ? erreurs.decrire(e).message : 'Vérifie la connexion, puis réessaie.'),
        surCompte: () => { jeu.versConnexion = performance.now(); allerAuCompte(voyageAGarder()); },
        surFermer: (pret) => {
            apresPanneau();
            if (pret && jeu.garde && !dans) action();
            else if (!pret) annoncer('Tu peux continuer à te promener.');
        },
    });
}

/**
 * Le joueur arrive en pleine promenade : le voyage continue, gardé pour lui. Rend faux s'il avait déjà un voyage : la page se
 * recharge, pour réunir les deux et retrouver sa mission.
 */
async function accueillir({ joueur, memoire }) {
    jeu.joueur = joueur;
    jeu.garde = true;
    if (memoire) {
        Object.assign(jeu, reunir(lireSaMemoire(memoire), jeu, jeu.complet, { memeVille: true }));
        sauver();
        await ecriture;
        window.location.reload();
        return false;
    }
    preparerPartie(etatLocal.interactif);
    brancherGroupe(branchements, etatLocal.interactif);
    sauver();
    api.memoire.oublierAttente();
    return true;
}

/** Mission `mission` proposée par le personnage `point`, dans un nouveau panneau ou à la suite de `dans` ; `erreur` : elle n'a pas pu commencer. */
function proposer(point, mission, { dans = null, erreur = null } = {}) {
    const bloque = missionBloquee();
    const vue = ouvrirMission(point, mission, {
        bloque,
        ...dejaFaitDeLOffre(mission),
        texteAccepter: !enGroupe() ? 'Accepter la mission' : suisLeader() ? 'Lancer pour l’équipe' : 'Proposer à l’équipe',
        erreur, dans,
        surAccepter: () => {
            vue.attendre('Un instant…');
            avecJoueur('Pour jouer cette mission et garder ta progression.', () => accepterMission(point, mission, vue), vue.panneau);
        },
        surFermer: () => {
            jeu.offreOuverte = null;
            apresPanneau();
        },
    });
    jeu.offreOuverte = { point, mission, vue, bloquee: Boolean(bloque), attend: false };
}

/** Le panneau de la mission proposée est refait : la réponse n'est pas venue, ou l'équipe a commencé une autre mission. */
function reproposer(erreur = null) {
    const { point, mission, vue } = jeu.offreOuverte;
    if (vue.panneau.racine.open) proposer(point, mission, { dans: vue.panneau, erreur });
}

/** La mission est acceptée : sa première étape à la suite, si elle se joue ici et maintenant ; sinon le panneau se ferme et Lou part devant. */
function commencerIci(point, panneau, { guider = true } = {}) {
    if (!panneau.racine.open) return;
    const premiere = etapeIci(ici(), point, jeu.missions, carnetIci());
    jeu.offreOuverte = null;
    if (premiere) {
        // Elle commence sous ses yeux : le bandeau n'arriverait qu'après la réponse
        if (jeu.annonces.premier?.mission?.id === premiere.mission.id) jeu.annonces.retirer(jeu.annonces.premier);
        jouerEtape(point, premiere.mission, premiere.etape, panneau);
    } else panneau.fermer(guider ? louDevant : null);
}

/** Ce que ce joueur et son équipe ont déjà trouvé ici, pour src/logique/conversation.js. */
const carnetIci = () => ({ ramasses: ramassesDe(carnetDuJeu(), ici()), decouverts: decouvertsDe(carnetDuJeu(), ici()), equipe: equipeIci(), recus: equipeIci(null) });

/** Consigne de l'étape `rang` de `mission`, en cours : l'objet demandé est peut-être déjà dans le carnet (#783). */
function consigneIci(mission, rang) {
    const equipe = equipeIci() ?? RIEN_TROUVE;
    return consigneDeLEtape(ici(), mission.etapes[rang], {
        avant: jeu.objetsAvant?.ids, ramasses: ramassesDe(carnetDuJeu(), ici()), equipe: equipe.objets.map((o) => o.id),
        essais: [...(jeu.missions.enCours?.essais ?? []), ...equipe.refuses.map((id) => `${ici().scene.id}/${id}`)],
    });
}

/** « J'y vais » : Lou part vers la suite de la mission ; sans elle, rien de plus. */
function louDevant() {
    if (!jeu.monde?.compagnon || !missionEnCours() || panneauOuvert()) return;
    majObjectif(quartiersIci());
    if (jeu.objectif.cible) ouAller(); // endroit inconnu : elle le dit d'elle-même avec le nouvel objectif
}

/** « Accepter » : la partie solo de la mission démarre (le serveur prend les étapes de la configuration). */
async function accepterMission(point, mission, { panneau }) {
    // À plusieurs : proposée au leader (lui la lance aussitôt) ; l'état de la partie fait le reste (suivreLOffre())
    if (enGroupe()) {
        const offre = jeu.offreOuverte;
        if (offre) offre.attend = true;
        const erreur = await proposerMission(mission);
        if (offre !== jeu.offreOuverte) { // refermée, ou déjà commencée
            if (erreur && !panneauOuvert()) branchements.message('Mission non lancée', erreur);
        } else if (erreur) reproposer(erreur);
        else if (!suisLeader()) offre.vue.attendre(`Mission proposée. ${nomDuLeader() ?? 'Le leader'} peut la lancer ; tu peux fermer en attendant.`);
        return;
    }
    try {
        preparerPartie(etatLocal.interactif);
        await commencerMission(mission, jeu.joueur?.pseudo, niveauJoue());
    } catch (e) {
        console.warn(e);
        await quitterPartie();
        if (jeu.sessionPerdue) panneau.fermer(); // la librairie dit déjà que la session a expiré
        else if (panneau.racine.open) proposer(point, mission, { dans: panneau, erreur: e?.code ? erreurs.decrire(e).message : 'Mission non commencée. Vérifie la connexion, puis réessaie.' });
        if (panneauOuvert() || jeu.sessionPerdue) return;
        avantPanneau();
        const message = e?.code ? erreurs.decrire(e).message : 'Vérifie la connexion, puis reparle au personnage.';
        ouvrirMessage('Mission non commencée', message, { surFermer: apresPanneau });
        return;
    }
    jeu.missions = missionAcceptee(jeu.missions, mission);
    sauver();
    majBandeau();
    jeu.annonces.ajouter({ mission }, performance.now());
    annoncer(`Mission acceptée : ${mission.titre}.`); // l'étape : ligne « À faire »
    commencerIci(point, panneau);
}

/** Ce que dit le compagnon à l'ouverture d'une étape (#708), d'après l'objectif courant, remis à jour s'il vient de changer. */
function paroleALOuverture() {
    majObjectif(quartiersIci());
    const { texte, situation, valeurs, avant } = paroleDeLEtape(jeu.objectif);
    return situation ? phraseCompagnon(situation, valeurs, { cadence: false, avant }) : texte;
}

/** Mission proposée : ce qui en est déjà fait (#708), et la phrase du compagnon qui le dit (pas à plusieurs, #691). */
function dejaFaitDeLOffre(mission) {
    const faites = dejaFaitPour(ici(), mission, { ramasses: [...ramassesDe(carnetDuJeu(), ici()), ...recusDe(carnetDuJeu(), ici())], decouverts: decouvertsDe(carnetDuJeu(), ici()) });
    const fait = faites.find(Boolean);
    const phrase = fait && !enGroupe() ? phraseCompagnon('suiteMission', {}, {
        cadence: false, sobre: mission.sobre, avant: { situation: fait.type === 'objet' ? 'faitObjet' : 'faitLieu', valeurs: { quoi: fait.quoi, avoir: 'tu as' } },
    }) : null;
    return { faites, compagnon: phrase ? { nom: jeu.compagnon.reglage.nom, phrase } : null };
}

/**
 * Étape en cours, jouée au point où elle se trouve ; la dernière réussie, la mission l'est (panneau de réussite). `dans` (#712) : à la suite
 * de ce panneau. Réussie, la suite y glisse si elle se passe ici (src/logique/conversation.js), sinon le joueur y va.
 */
function jouerEtape(point, mission, rang, dans = null) {
    const { essais, indices } = jeu.missions.enCours;
    const aPlusieurs = enGroupe();
    let reussie = false;
    const suite = () => suiteApresEtape(ici(), point, { mission, rang }, jeu.missions, { ...carnetIci(), fini: Boolean(jeu.finEnAttente) });
    const finir = (panneau = null) => {
        if (!aPlusieurs) finirMission(mission, { point, dans: panneau });
        else if (jeu.finEnAttente) terminerMissionDuGroupe({ point, dans: panneau });
        else panneau?.fermer(); // le groupe s'est arrêté entre-temps
    };
    const surFermer = () => {
        jeu.etapeOuverte = null;
        apresPanneau();
        // À plusieurs, mission de l'équipe finie pendant que le panneau était ouvert : sa réussite maintenant
        if (aPlusieurs ? jeu.finEnAttente : reussie && rang === mission.etapes.length - 1) finir();
    };
    const poursuivre = () => {
        const { panneau } = vue;
        // À plusieurs, l'état de la partie peut arriver après le verdict : suivreMissionDuGroupe() rappelle ici
        const enRetard = aPlusieurs && enGroupe() && !jeu.finEnAttente && jeu.missions.enCours?.id === mission.id && jeu.missions.enCours.etape <= rang;
        jeu.etapeOuverte.attend = enRetard ? poursuivre : null;
        if (enRetard) {
            vue.attendre();
            return;
        }
        const s = suite();
        if (s.type === 'fiche') {
            ouvrirFiche(point, { dans: panneau, deja: dejaRecu(point), surFermer, surPrendre: () => { mettreDansLeCarnet(point, { muet: true }); poursuivre(); } });
        } else if (s.type === 'etape') {
            jouerEtape(point, s.mission, s.etape, panneau);
        } else if (s.type === 'fin') {
            jeu.etapeOuverte = null;
            finir(panneau);
        } else panneau.fermer(louDevant);
    };
    // À plusieurs (#691) : l'objet trouvé par un coéquipier se donne aussi, et un objet refusé l'est pour toute l'équipe
    const equipe = equipeIci() ?? RIEN_TROUVE;
    const valeurDe = (id) => `${ici().scene.id}/${id}`;
    const { miniJeu } = mission.etapes[rang];
    const vue = ouvrirEtape(point, mission, rang, {
        dans,
        texteSuite: () => texteDeLaSuite(suite()),
        surSuite: poursuivre,
        surFermer,
        consigne: () => consigneIci(mission, rang),
        pnj: pointDe(personnageDeLEtape(mission, rang)),
        // Quiz, dialogue : les choix ; collecte : les objets de ce lieu déjà dans le carnet
        reponses: reponsesDeLEtape(mission.etapes[rang], ici(), [...ramassesDe(carnetDuJeu(), ici()), ...equipe.objets.map((o) => o.id)]),
        essais: mission.etapes[rang].type === 'collecte' ? [...essais, ...equipe.refuses.map(valeurDe)] : essais,
        indices,
        repondre: async (valeur) => {
            const r = await repondre(rang, valeur);
            if (r.juste) {
                reussie = true;
                // À plusieurs, l'étape réglée arrive par l'état de la partie (suivreMissionDuGroupe())
                if (!aPlusieurs) jeu.missions = etapeReussie(jeu.missions, r.explication);
            } else {
                jeu.missions = choixEssaye(jeu.missions, valeur);
                if (aPlusieurs && mission.etapes[rang].type === 'collecte') partagerTrouvailles({ refuses: [String(valeur).split('/').at(-1)], ou: cleLieu(ici()) });
            }
            sauver();
            majBandeau();
            return r;
        },
        miniJeu: miniJeu ? miniJeuDeLEtape(miniJeu, mission.id, rang, (r) => {
            reussie = true;
            if (!aPlusieurs) jeu.missions = etapeReussie(jeu.missions, r.explication);
            sauver();
            majBandeau();
            return r;
        }) : null,
        demanderIndice: async () => {
            const r = await demanderIndice(rang);
            if (!aPlusieurs) retenirIndices(rang, r);
            else if (!r || r.reste === 0) sansAutreIndice();
            if (r && !aPlusieurs) {
                jeu.missions = indiceRevele(jeu.missions, r.texte);
                sauver();
            }
            return r;
        },
        // Compagnon (#484) : il réagit au verdict (geste dans la scène, phrase dans le panneau) ; à plusieurs (#691), il ne dit que
        // l'indice et sa proposition d'en donner un
        compagnon: jeu.monde?.compagnon ? {
            nom: jeu.compagnon.reglage.nom,
            cout: coutIndice(),
            parole: aPlusieurs ? null : paroleALOuverture(),
            reagir: (juste) => {
                const { geste, situation } = reactionAuVerdict({
                    juste, erreurs: jeu.missions.enCours?.essais.length ?? 0, resteIndices: aPlusieurs ? indicesDeLEquipe()?.reste ?? null : resteIndices(rang),
                    sobre: mission.sobre,
                });
                jeu.monde?.compagnon?.geste(geste);
                if (aPlusieurs && situation !== 'proposeIndice') return null;
                return phraseCompagnon(situation, { pnj: pointDe(personnageDeLEtape(mission, rang))?.donnees.nom }, { spontanee: true, cadence: false, sobre: mission.sobre });
            },
        } : null,
    });
    jeu.etapeOuverte = { id: mission.id, rang, vue };
}

/**
 * Mini-jeu de l'étape `rang` de la mission `id` (#850), pour ouvrirEtape() : il s'ouvre par-dessus la ville, qui s'arrête. Chaque essai est dit au serveur ; un
 * essai perdu est gardé en mémoire (« Passer » reste proposé après un rechargement) ; gagné, le serveur est prévenu tout de suite, sans attendre
 * que l'écran se referme : `reglee(r)` met la mission à jour.
 */
function miniJeuDeLEtape(miniJeu, id, rang, reglee) {
    let ouvert = null;
    let envoi = null; // réussite en route
    let quitte = false; // le panneau s'est refermé pendant que le jeu se chargeait
    const reussir = () => {
        envoi ??= reussirActivite(rang).then(reglee).catch((e) => {
            envoi = null;
            throw e;
        });
        return envoi;
    };
    return {
        geste: gesteDuMiniJeu(miniJeu),
        perdus: () => jeu.missions.enCours?.essais.length ?? 0,
        reussir,
        passer: () => passerActivite(rang).then(reglee),
        arreter() {
            quitte = true;
            ouvert?.fermer();
        },
        async jouer() {
            const { monde } = jeu;
            monde?.suspendre(true);
            try {
                ouvert = await ouvrirMiniJeu(miniJeu, {
                    perdus: jeu.missions.enCours?.essais.length ?? 0,
                    reduit: sansMouvement(),
                    surDebut: () => { if (!envoi) commencerActivite(rang); },
                    surPerdu: () => {
                        if (envoi) return;
                        jeu.missions = miniJeuPerdu(jeu.missions, { id, etape: rang });
                        sauver();
                    },
                    surGagne: () => { reussir().catch(() => {}); }, // l'erreur est dite au retour dans le panneau
                });
                if (quitte) ouvert.fermer();
                jeu.miniJeu = ouvert;
                return await ouvert.fin;
            } finally {
                jeu.miniJeu = null;
                ouvert = null;
                monde?.suspendre(false);
            }
        },
    };
}

/**
 * Mission de l'équipe (`missionDuGroupe()` de src/logique/equipe.js, ou null) : l'étape en cours, les indices et les
 * explications viennent de la partie ; les choix déjà essayés restent ceux de ce joueur. Un panneau d'étape ouvert
 * montre l'étape réglée par un coéquipier (sa réponse, l'explication) et les indices révélés à l'équipe.
 */
function suivreMissionDuGroupe(m) {
    const avant = jeu.missions.enCours;
    // Étape suivante : la carte d'un indice qui attendait son tour ne sert plus
    if (avant?.id !== m?.mission.id || avant?.etape !== m?.etape) jeu.avisIndices.splice(0).forEach((a) => jeu.avis.retirer(a));
    jeu.missions = { ...jeu.missions, enCours: enCoursDeLEquipe(m, avant) };
    const ouverte = jeu.etapeOuverte;
    // Indices de l'équipe (#530) : celui d'un coéquipier dit qui l'a demandé
    if (ouverte && m?.mission.id === ouverte.id && m.etape === ouverte.rang) {
        ouverte.vue.indices(m.indicesPar.map((i) => ({ texte: i.texte, joueur: i.joueur === monNom() ? '' : i.joueur })));
    }
    if (ouverte) {
        const groupe = m ?? jeu.finEnAttente?.m;
        const resolu = groupe?.mission.id === ouverte.id ? groupe.resolus.get(ouverte.rang) : null;
        if (resolu) {
            const mission = groupe.mission;
            ouverte.vue.resolue({
                par: resolu.joueur || 'L’équipe',
                texte: texteDeLaReponse(mission.etapes[ouverte.rang], resolu.solution, ici()),
                explication: resolu.explication,
                passee: resolu.passee,
                moi: resolu.joueur === monNom(),
            });
            // Le mini-jeu ouvert continue : un coéquipier l'a réglé, le joueur finit sa partie s'il veut (#850)
            if (resolu.joueur && resolu.joueur !== monNom()) jeu.miniJeu?.ouvrirSuite(`${resolu.joueur} a ${resolu.passee ? 'passé l’étape' : 'réussi'} !`);
        }
    }
    if (jeu.ecran) majBandeau();
    ouverte?.attend?.();
    suivreLOffre(m);
}

/** Mission en cours du joueur, d'après celle de l'équipe `m` (ou null) ; `avant` : la sienne jusqu'ici, dont il garde les essais. */
const enCoursDeLEquipe = (m, avant) => (m ? {
    id: m.mission.id,
    etape: m.etape,
    essais: avant?.id === m.mission.id && avant.etape === m.etape ? avant.essais : [],
    indices: m.indices,
    e: m.explications,
    n: m.n,
} : null);

/** À plusieurs, mission proposée à l'écran : lancée par le leader, elle continue dans ce panneau ; une autre est lancée, il le dit (#712). */
function suivreLOffre(m) {
    const offre = jeu.offreOuverte;
    if (!m || !offre?.vue.panneau.racine.open) return;
    if (m.mission.id === offre.mission.id) commencerIci(offre.point, offre.vue.panneau, { guider: offre.attend });
    else if (!offre.bloquee) reproposer();
}

/**
 * Mission de l'équipe finie (fin de l'épreuve, vue par chacun) : réussie dans le carnet de chacun, événement
 * `mission.terminee` de chacun (XP pour chacun : le serveur reprend l'épreuve, ses étapes et MES indices). Sans
 * quitter la partie de voyage.
 */
function terminerMissionDuGroupe(suite = {}) {
    const attente = jeu.finEnAttente;
    jeu.finEnAttente = null;
    if (!attente) return;
    const { m, gains, refaite, derniere } = attente;
    jeu.missions = { ...jeu.missions, enCours: { id: m.mission.id, etape: m.mission.etapes.length, essais: [], indices: [], e: m.explications, n: m.n } };
    finirMission(m.mission, { passee: [...m.resolus.values()].some((r) => r.passee), gainsEnvoyes: gains, refaite, rang: m.rang, derniere, ...suite });
}

/**
 * Toutes les étapes réussies : le serveur a fini la partie ; la mission passe dans les réussies. Gamification : l'événement
 * `mission.terminee` (le serveur reprend étapes et indices de la partie, règles du manifeste), puis on quitte le groupe ;
 * XP et médailles gagnés s'affichent dans le panneau de réussite et les XP restent dans le carnet. `refaite` (#503) : déjà
 * réussie avant, refaite avec l'équipe ; le carnet garde la première fois. `rang` : celui de l'épreuve de l'équipe, ou null seul.
 * `derniere` (#684) : elle termine le niveau (celles de l'équipe à plusieurs, les miennes seul) ; alors seulement, la photo, puis le bilan.
 * `passee` (#854) : une étape a été passée ; le personnage conclut autrement si la mission le prévoit.
 * `point`, `dans` (#712) : où s'est jouée la dernière étape, et son panneau si la réussite y prend la suite.
 */
async function finirMission(mission, {
    passee = etapePassee(), gainsEnvoyes = null, refaite = false, rang = null, point = null, dans = null, derniere = derniereDuNiveau(ici(), reussiesSeul(), mission.id),
} = {}) {
    const { monde } = jeu;
    const present = pointDe(personnageDeLEtape(mission, mission.etapes.length - 1)); // il conclut, sans retour chez un autre (#760)
    jeu.finEnCours = derniere;
    const { e: explications, n: indices } = jeu.missions.enCours;
    // Gardée en mémoire après l'événement seulement : une page fermée avant le retrouve au rechargement
    // (retrouverMission() : partie finie, XP comptés à ce moment-là)
    jeu.missions = refaite ? missionRefaite(jeu.missions) : missionReussie(jeu.missions);
    // L'équipe a déjà commencé la suivante, pendant que ce joueur était occupé (#769)
    if (enGroupe()) jeu.missions = { ...jeu.missions, enCours: enCoursDeLEquipe(missionDeLEquipe(), null) };
    majBandeau();
    // Compagnon (#484) : il danse (un signe de tête avec les mouvements réduits) et le dit
    jeu.monde?.compagnon?.geste(mission.sobre ? 'oui' : 'danse');
    const lou = jeu.monde?.compagnon;
    const bravo = lou ? phraseCompagnon('missionReussie', { pnj: pointDe(mission.pnj)?.donnees.nom }, { spontanee: true, cadence: false, sobre: mission.sobre }) : null;
    annoncer([`Mission réussie : ${mission.titre}.`, bravo ? `${jeu.compagnon.reglage.nom} : ${bravo}` : ''].filter(Boolean).join(' '));
    let reussite = null;
    let lue = null; // panneau de réussite refermé
    let fermer = null;
    let recus = null; // montre les gains, arrivés avant l'ouverture
    if (jeu.monde) { // ville en chargement (l'équipe change de niveau) : la mission compte, sans fête
        lue = new Promise((r) => { fermer = r; });
        const fete = () => {
            if (!dans) avantPanneau();
            monde.occuper(present);
            majObjectif(quartiersIci());
            reussite = ouvrirReussite({ ...mission, conclusion: motDeLaFin(mission, passee) }, present, {
                dans, explications, indices, surFermer: () => { apresPanneau(); fermer(); }, compagnon: lou ? { nom: jeu.compagnon.reglage.nom, phrase: bravo } : null,
                equipe: presentsDeLEquipe(),
                suite: suiteDeLaMission(jeu.objectif, { derniere, photo: Boolean(ici().photo) }),
                bouton: derniere || !jeu.objectif.cible ? 'Continuer le voyage' : 'En route',
            });
            recus?.();
        };
        // Un autre panneau est ouvert, ou une annonce attend : à son tour
        if (dans || (!panneauOuvert() && !jeu.annonces.attend)) fete();
        else jeu.annonces.ajouter({ fete, perdue: fermer }, performance.now());
    }
    const photo = derniere ? prendreLaPhoto(mission) : null; // pendant que le joueur lit la réussite
    // À plusieurs, l'événement est déjà parti à la fin de l'épreuve (branchements.missionFinie)
    const gains = await (gainsEnvoyes ?? signalerFin(mission));
    if (!enGroupe()) await quitterPartie();
    const xp = xpDesGains(gains);
    // La partie de la mission quittée : le même personnage peut en confier une autre, dans ce panneau (jamais d'office)
    const autre = point && reussite && !derniere && !missionBloquee() ? autreMissionIci(ici(), point, suiviDesOffres(jeu.missions, faitesEnGroupe()), ramassesDe(carnetDuJeu(), ici())) : null;
    recus = () => reussite.gains(gains, xp, autre && (() => { fermer(); proposer(point, autre, { dans: reussite.panneau }); }));
    if (reussite) recus();
    if (!refaite) jeu.missions = xpDeMission(jeu.missions, mission.id, xp);
    majCompteurs();
    sauver();
    if (!derniere) return;
    // Fin du niveau : la photo, puis le bilan, une fois la réussite lue et la partie de la mission quittée
    try {
        await lue;
        await montrerPhoto(photo, enGroupe() ? rang : null);
    } finally {
        jeu.finEnCours = false;
    }
    if (jeu.monde !== monde || rattraperNiveau()) return;
    if (await ecranLibre(() => jeu.monde === monde)) finDuNiveau();
}

/** Attend que l'écran soit libre (ni panneau, ni trajet) ; faux si `encore()` ne l'est plus avant. */
async function ecranLibre(encore) {
    while (encore() && (panneauOuvert() || enTraversee())) await new Promise((r) => { setTimeout(r, 400); });
    return encore();
}

/* ------------------------------------------------------------------------------------------------------------
 * Photo souvenir de fin de niveau (#653, #684) : src/logique/photo.js, src/scene/photo.js, src/affichage/tirage.js ; séquence du
 * photographe (#655) : src/logique/sequence.js, src/scene/photographe.js, src/ecrans/sequence.js
 * ---------------------------------------------------------------------------------------------------------- */

/** Mouvements réduits : une image fixe par plan du photographe (#656). */
const sansMouvement = () => mouvementsReduits(jeu.options, etatLocal.reduit);

/** Attente la plus longue (ms) du profil : au-delà, la tenue par défaut. */
const ATTENTE_PROFIL = 3000;

/**
 * Promesse de ma tenue, d'après le genre du profil (#669), relu à chaque photo et jamais gardé. Genre vide, invité, profil
 * illisible ou trop lent : la tenue par défaut, sans rien dire.
 */
function maTenueDePhoto() {
    if (!jeu.joueur || jeu.joueur.mode === 'invite') return Promise.resolve(TENUE_PAR_DEFAUT);
    return Promise.race([
        api.auth.genre().then(tenueDuGenre),
        new Promise((r) => { setTimeout(r, ATTENTE_PROFIL, TENUE_PAR_DEFAUT); }),
    ]).catch(() => TENUE_PAR_DEFAUT);
}

/** Dernière étape de la dernière mission du niveau (#684) : les costumes et le photographe se téléchargent, une fois. */
function preparerLaPhoto() {
    const mission = missionEnCours();
    const derniere = mission && ici().photo && jeu.missions.enCours.etape >= mission.etapes.length - 1
        && derniereDuNiveau(ici(), dejaFaitesEnGroupe() ?? reussiesSeul(), mission.id) ? mission.id : null;
    if (!derniere || !jeu.monde || jeu.photo?.mission === derniere) return;
    const { monde } = jeu;
    const tenue = maTenueDePhoto();
    jeu.photo = { mission: derniere, tenue };
    const autres = [...(enGroupe() ? modelesDeLaPhoto().map((m) => lireTenue(m.tenue)) : []), ...(monde.compagnon ? [TENUE_COMPAGNON] : [])];
    tenue.then((t) => monde.photo.preparer([t, ...autres], { sequence: ici().photo.sequence }));
}

/**
 * Photo de la mission finie : promesse de { seance (src/scene/photo.js), preparer() (le tirage net, sans à-coup), developper({ moi, noms })
 * → promesse de { fichier, nom, texte } ou de null, ranger() }, de null (ratée), ou null (pas de photo dans cette ville). `moi` : j'ai bougé ; `noms` : ceux des
 * coéquipiers qui ont bougé. Ils sont flous.
 */
function prendreLaPhoto(mission) {
    const { photo: reglage, plan } = ici();
    const { monde, photo: prete } = jeu;
    jeu.photo = null;
    if (!reglage || !monde) return null;
    const point = pointDe(lieuDeLEtape(mission, mission.etapes.length - 1, ramassesDe(carnetDuJeu(), ici()))) ?? pointDe(personnageDeLEtape(mission, mission.etapes.length - 1)) ?? monde.etat;
    const fond = reglage.fonds?.[point.id];
    const { x, z } = fond?.depuis ?? point; // le fond voulu peut être trop loin de la fin de la mission (#869)
    const centre = { x, z };
    const personne = (tenue, reglages) => {
        const r = reglages && api.avatar ? api.avatar.reglagesDepuis(reglages) : null;
        return { tenue, reglages: r, apparence: apparenceDe(r) };
    };
    const prise = async () => {
        const tenue = await (prete?.mission === mission.id ? prete.tenue : maTenueDePhoto());
        const joueurs = enGroupe()
            ? modelesDeLaPhoto().map((m) => ({ ...(m.moi ? personne(tenue, mesReglages()) : personne(lireTenue(m.tenue), m.avatar)), moi: m.moi, nom: m.nom }))
            : [{ ...personne(tenue, mesReglages()), moi: true }];
        const personnes = avecCompagnon(joueurs, monde.compagnon ? { ...personne(TENUE_COMPAGNON, null), nom: jeu.compagnon.reglage.nom } : null);
        const seance = await monde.photo.photographier(personnes, centre, { sequence: reglage.sequence, fond });
        const textes = texteDuCarton(reglage, lireLieux(plan), seance.position, fond?.lieu);
        let rangee = false;
        const ranger = () => {
            rangee = true;
            seance.ranger();
        };
        const nette = tirageNet(seance.image, textes);
        const developper = async ({ moi, noms }) => {
            try {
                const vus = personnes.map((p) => ({ nom: p.nom, moi: p.moi, flou: estFlou(p, { moi, noms }) }));
                const rangs = vus.flatMap((p, i) => (p.flou ? [i] : []));
                let image = null;
                try {
                    if (rangs.length && !rangee && jeu.monde === monde) image = seance.refaire(rangs);
                } catch (e) {
                    ratee(e); // la photo nette, plutôt que rien
                }
                return {
                    fichier: await (image ? enFichier(tirer(image, textes)) : nette.obtenir()),
                    nom: nomDuFichier(reglage),
                    texte: texteDeLaPhoto(image ? vus : vus.map((p) => ({ ...p, flou: false })), textes),
                };
            } catch (e) {
                return ratee(e);
            }
        };
        return { seance, preparer: nette.preparer, developper, ranger };
    };
    return prise().catch(ratee);
}

function ratee(e) {
    console.warn(`[${etatLocal.nom}] photo souvenir ratée :`, e);
    return null;
}

/** Attente la plus longue (ms) du photographe une fois l'écran libre ; au-delà, la photo sans la séquence. */
const ATTENTE_PHOTOGRAPHE = 6000;
/** Séquence de l'équipe presque finie (s) : le retardataire va droit à la photo. */
const TROP_TARD = 1.5;
/** Après la séquence de l'équipe (ms) : le temps que le nom de celui qui a bougé à la fin arrive encore. */
const DERNIERS_FLOUS = 4000;

/**
 * Séquence du photographe (#655) : résolue avec { bouge, passee } : le joueur a bougé pendant la pose, il a passé (#809). Caméra et
 * écran sont alors rendus au jeu. `rang` : celui de la mission de l'équipe (#656, départ commun), ou null seul.
 */
function jouerLaSequence(seance, textes, rang) {
    return new Promise((r) => {
        let bouge = false;
        let ouvert = false;
        let fini = false;
        let arreter = null;
        const temps = rang === null ? null : creerTemps({ lire: () => photoDuGroupe(rang), commune: horlogeCommune, ici: () => performance.now() });
        const attente = () => (rang !== null && photoDuGroupe(rang)?.depart === null ? attendusSurPhoto(rang).filter((nom) => nom !== monNom()) : []);
        const arreterVeille = rang === null ? null : veillerAuDepart(rang);
        const ecran = ouvrirSequence({
            etat: sequenceA(temps?.() ?? 0, PHOTOGRAPHE.gestes),
            textes,
            attente: attente(),
            surGeste: () => {
                if (!ouvert || bouge) return;
                bouge = true;
                if (rang !== null) bougerSurPhoto(rang);
            },
            surFermer: (passee) => {
                arreter?.();
                arreterVeille?.();
                jeu.sequence = false;
                if (!fini) for (const nom of ['bouchon', 'tirette']) sons.couper(nom);
                r({ bouge, passee });
            },
        });
        jeu.sequence = true;
        arreter = seance.filmer({
            temps,
            fixe: sansMouvement(),
            surImage: (etat) => {
                ouvert = etat.ouvert;
                ecran.montrer(etat, { bouge, attente: etat.t < 0 ? attente() : [] });
            },
            surSon: (nom) => sons.jouer(nom),
            surFin: () => {
                fini = true;
                ecran.fermer();
            },
        });
    });
}

/**
 * Montre la photo (promesse de prendreLaPhoto()) dès que l'écran est libre, après la séquence du photographe ; résolue une fois
 * refermée. Ratée avant, ou séquence passée par ce joueur (#809) : rien. `rang` : celui de la mission de l'équipe (#656), ou null seul.
 */
async function montrerPhoto(photo, rang) {
    if (!photo) return;
    const { monde, joueur } = jeu;
    const { photo: reglage } = ici();
    const partage = appareilPartage();
    // Sans séquence ici (photo ratée, photographe absent) : les autres ne m'attendent pas
    const pret = () => { if (rang !== null) pretPourPhoto(rang); };
    const connue = await Promise.race([photo.then((p) => !p), new Promise((r) => { setTimeout(r, 0, false); })]);
    if (connue) { // déjà ratée
        pret();
        return;
    }
    // Le photographe et sa chambre arrivent peut-être encore : un court moment, la ville reste libre
    const prete = await Promise.race([
        photo.then(async (p) => (p && await p.seance.equipee ? p : null)),
        new Promise((r) => { setTimeout(r, ATTENTE_PHOTOGRAPHE, null); }),
    ]);
    // Le monde n'est plus là, ou (appareil partagé) la session de ce joueur est finie : sa photo n'est pas pour le suivant
    const encore = () => Boolean(monde) && jeu.monde === monde && !(partage && jeu.joueur !== joueur);
    // À plusieurs, un autre panneau peut être ouvert (carnet, menu), ou le joueur à bord : après
    const ranger = () => { photo.then((p) => p?.ranger()); };
    pret();
    if (!await ecranLibre(encore)) return ranger();
    avantPanneau();
    const depart = () => (rang === null ? null : photoDuGroupe(rang)?.depart ?? null);
    /** Secondes de la séquence commune encore à voir ; Infinity avant son départ. */
    const reste = () => (depart() === null ? Infinity : prete.seance.duree - (horlogeCommune() - depart()) / 1000);
    // La photo est prête quand la séquence finit (#848) ; elle n'est refaite que si quelqu'un a bougé
    prete?.preparer();
    const { bouge: moi, passee } = prete && reste() > TROP_TARD ? await jouerLaSequence(prete.seance, reglage?.textes, rang) : { bouge: false, passee: false };
    if (passee) { // droit au bilan ; à plusieurs, les autres gardent leur photo
        ranger();
        apresPanneau();
        return;
    }
    if (!await ecranLibre(encore)) return ranger(); // le groupe est parti pendant la séquence, ou un message l'a remplacée
    avantPanneau();
    annoncer('Photo souvenir.');
    const flous = () => ({ moi, noms: (rang === null ? null : photoDuGroupe(rang))?.bouges ?? [] });
    let connus = flous().noms.length;
    const developper = () => photo.then((p) => p?.developper(flous()) ?? null);
    const tirage = developper();
    let arreter = null;
    let minuteur = null;
    // Seul, plus rien ne change ; à plusieurs, un coéquipier peut encore bouger si l'on a passé la séquence
    if (rang === null) tirage.then(ranger);
    else if (depart() !== null && prete) minuteur = setTimeout(ranger, Math.max(0, reste()) * 1000 + DERNIERS_FLOUS);
    jeu.photoOuverte = true;
    await new Promise((r) => {
        const panneau = ouvrirPhoto(tirage, {
            telecharger: !partage || Boolean(reglage?.telechargerSurPoste),
            ephemere: partage,
            surFermer: () => {
                jeu.photoOuverte = false;
                arreter?.();
                clearTimeout(minuteur);
                tirage.then(ranger);
                apresPanneau();
                r();
            },
        });
        if (rang !== null) {
            arreter = suivrePhoto(() => {
                const { noms } = flous();
                if (noms.length <= connus) return;
                connus = noms.length;
                panneau.changer(developper());
            });
        }
    });
}

/* ------------------------------------------------------------------------------------------------------------
 * Fin du niveau (#684, src/logique/fin-niveau.js) ou du voyage (#503) : src/ecrans/fin.js
 * ---------------------------------------------------------------------------------------------------------- */

const reussiesSeul = () => jeu.missions.reussies.map((r) => r.id);
/** Missions qui comptent pour cette visite : celles de l'équipe dans cette partie, ou celles du joueur. */
const missionsFaites = () => faitesEnGroupe() ?? reussiesSeul();

/** Niveau à proposer ({ id, nom, verrou }), une fois celui-ci terminé ici (par l'équipe, à plusieurs) ; null sinon. */
function suivantAProposer() {
    if (!jeu.garde || jeu.missions.enCours || !niveauFini(ici(), missionsFaites())) return null;
    const suivant = niveauSuivant(jeu.niveaux, niveauJoue(), jeu.destination);
    return suivant && { ...suivant, verrou: verrouIci(suivant.id) };
}

/** À plusieurs, ce qui ferme le niveau suivant a pu changer (#697) : la ligne « À faire » (à l'image suivante) et le panneau de fin suivent. */
function majVerrou() {
    if (!jeu.monde || !jeu.suivant) return;
    jeu.suivant = suivantAProposer();
    if (jeu.suivant) jeu.bilanOuvert?.verrouiller(jeu.suivant.verrou);
}

/** Bouton du menu, ou null : à plusieurs, au leader seul. */
function menuNiveauSuivant() {
    const suivant = !enGroupe() || suisLeader() ? suivantAProposer() : null;
    return suivant && !suivant.verrou && { texte: texteNiveau(suivant.nom), passer: () => passerAuNiveau(suivant.id) };
}

/** Voyage fait seul et terminé (#503) ; « Rejouer avec d'autres » n'a pas de sens en mode borne (seul). */
const voyageTermine = () => !enGroupe() && jeu.garde && voyageFini(jeu.voyage, jeu.destination, jeu.missions);
const finAProposer = () => voyageTermine() && !etatLocal.config.modeBorne;

/** Dernière mission du niveau faite : le niveau suivant, ou la fin du voyage au dernier niveau. */
function finDuNiveau() {
    const suivant = suivantAProposer();
    if (!suivant) {
        finDuVoyage();
        return;
    }
    const nom = jeu.niveaux.declares.find((n) => n.id === niveauJoue()).nom;
    montrerFin({
        titre: `Niveau ${nom} terminé`,
        bilan: bilanDuNiveau(ici(), jeu.missions, jeu.carnet),
        suivant: { ...suivant, passer: !enGroupe() || suisLeader() ? () => passerAuNiveau(suivant.id) : null },
    });
}

/** Panneau « Voyage terminé » : bilan, et suite avec d'autres joueurs (librairie). Aussi ouvert par le menu. */
function finDuVoyage() {
    if (!voyageTermine()) return;
    montrerFin({
        titre: 'Voyage terminé',
        bilan: { missions: missionsDuVoyage(jeu.voyage).length, xp: xpDuVoyage(jeu.missions) },
        rejouer: finAProposer()
            ? (element) => api.multijoueur.rejouerAvecDautres({ partie: preparerPartie(etatLocal.interactif), element, rejointe: entrerEnSalle }) : null,
    });
}

function montrerFin(contenu) {
    if (!jeu.monde || panneauOuvert()) return;
    avantPanneau();
    annoncer(`${contenu.titre}.`);
    jeu.bilanVu = true;
    jeu.bilanOuvert = ouvrirFin({
        ...contenu,
        lieu: ici().titre || etatLocal.nom,
        ephemere: appareilPartage() && !contenu.rejouer, // pas pendant la saisie d'un code ; la fin de session, elle, le ferme
        surFermer: () => {
            jeu.bilanOuvert = null;
            apresPanneau();
        },
    });
}

/** « Passer au niveau … » : seul, tout de suite ; à plusieurs, le leader l'écrit pour l'équipe et chacun suit (rattraperNiveau()). */
async function passerAuNiveau(id) {
    if (!enGroupe()) {
        changerDeNiveau(id);
        return;
    }
    if (verrouIci(id)) return; // refermé pendant l'appui
    if (await passerAuNiveauEnGroupe(id) === 'echec') branchements.message('Niveau non changé', 'Vérifie la connexion, puis réessaie depuis le menu.');
}

/** L'équipe est passée à un autre niveau : on la suit, après la photo si elle est encore à l'écran. Rend vrai si la ville se recharge. */
function rattraperNiveau() {
    const id = niveauPropose();
    if (!id || id === niveauJoue() || !jeu.monde || jeu.finEnCours || jeu.finEnAttente) return false;
    annoncer(`L’équipe passe au niveau ${jeu.niveaux.declares.find((n) => n.id === id)?.nom ?? 'suivant'}.`);
    changerDeNiveau(id);
    return true;
}

/** Même ville, au niveau `id` : carnet, XP et joueur gardés ; pas de second tour de drone. */
function changerDeNiveau(id) {
    fermerPanneau();
    quitterLaScene();
    jouerAuNiveau(id);
    Object.assign(jeu, { niveauFixe: true, reprise: true });
    if (!enGroupe()) jeu.dernierNiveau = jeu.niveau;
    sauver();
    chargerDestination();
    relireMission();
}

/**
 * Entré dans une salle d'attente depuis le panneau de fin (#503), ou « Jouer à plusieurs » de l'écran d'entrée (#786) : la scène s'arrête, les
 * écrans communs prennent la page. Le niveau est à choisir de nouveau (par l'hôte) ; « Jouer seul » y ramène dans le voyage.
 */
function entrerEnSalle() {
    const depuisLeJeu = !jeu.monde;
    fermerPanneau();
    if (depuisLeJeu) quitterLeChargement();
    else quitterLaScene();
    jeu.repriseSeul = jeu.destination;
    Object.assign(jeu, { choix: null, choixHote: null, niveauFixe: false });
    afficherEntree({ depuisLeJeu });
}

/** Ce qui empêche d'accepter une mission, ou null. */
function missionBloquee() {
    if (!jeu.garde && !pseudoPossible()) return 'Les missions se jouent avec un joueur connecté : ouvre le voyage depuis le portail Navinum.';
    const equipe = missionDeLEquipe();
    if (equipe) return `L’équipe a déjà une mission en cours : « ${equipe.mission.titre} ».`;
    if (enGroupe()) return null;
    const autre = missionEnCours();
    return autre ? `Finis d’abord ta mission en cours : « ${autre.titre} ».` : null;
}

/** Attente (ms) de la réponse du serveur sur le bonus (#770) avant de dire l'objet trouvé sans lui. */
const ATTENTE_BONUS = 2500;

/**
 * « Mettre dans le carnet » : l'objet quitte la scène, le carnet est gardé. `muet` : la conversation continue (#712), le compagnon se tait.
 * À plusieurs (#770) : objet cherché, le premier à le trouver a un bonus ; déjà reçu d'un coéquipier, ni bonus ni annonce à l'équipe.
 */
function mettreDansLeCarnet(objet, { muet = false } = {}) {
    const { monde } = jeu;
    const deja = Boolean(dejaRecu(objet));
    const lieu = !deja && enGroupe() ? endroitCherche(objet) : null;
    const bonus = lieu ? new Promise((dire) => { jeu.pris.set(cleObjet(ici(), objet.id), { lieu, dire }); }) : null;
    Object.assign(jeu, ramasserIci(jeu, idDuGroupe(), ici(), objet.id, jeu.complet));
    jeu.monde.retirerObjets(ramassesDe(carnetDuJeu(), ici()));
    majBandeau(); // compteurs compris ; l'objet de l'étape en cours a pu quitter la scène (étape jouée avec le PNJ de la mission)
    sauver();
    jeu.aPortee = null;
    jeu.conseils.objet ??= libelle(objet);
    // Le premier objet a sa bulle de conseil, qui dit la même chose
    const avis = !texteConseil('objet') || jeu.options.conseils === false || jeu.conseils.suivi.connait('objet');
    const bravo = muet || enGroupe() ? null : direCompagnon('objet', {}, { spontanee: true });
    const compte = compteObjets(carnetDuJeu(), ici());
    const dire = (xp) => {
        if (avis || xp) {
            const detail = xp ? `+${xp} XP : tu l’as trouvé avant les autres` : `${deja ? 'Déjà dans' : 'Dans'} ton carnet · ${compte.replace('/', ' sur ')}`;
            montrerAvis({ titre: `Objet ${deja ? 'ramassé' : 'trouvé'} : ${libelle(objet)}`, detail, icone: xp ? 'xp' : 'objets', ouvrir: () => carnet({ onglet: 'objets' }) });
        }
        annoncer([`${libelle(objet)} : ${deja ? 'déjà ' : ''}dans ton carnet.`, xp ? `+${xp} XP : tu l’as trouvé avant les autres.` : null, `Objets trouvés : ${compte}.`, bravo].filter(Boolean).join(' '));
    };
    if (!bonus) dire(0);
    else Promise.race([bonus, new Promise((fin) => { setTimeout(fin, ATTENTE_BONUS, 0); })]).then((xp) => { if (jeu.monde === monde) dire(xp); });
}

/**
 * Point à portée du bouton d'action. Qui suit un lead (#781) écoute et lit aussi ce que son lead a devant lui, même du bout de la file ;
 * le véhicule et le départ sont au lead.
 */
function pointIci(lead = leadSuivi()) {
    const { etat } = jeu.monde;
    if (!lead) return aPortee(etat, pointsDuJeu());
    const points = pointsDuJeu().filter((p) => p.type !== 'ferry' && p.type !== 'sortie');
    const duLead = jeu.monde.mene && lead.position ? aPortee(lead.position, points) : null;
    return aPortee(etat, points) ?? (duLead && distance(etat, duLead) <= PORTEE + ecartDuRang(lead.rang) ? duLead : null);
}

function interagir() {
    // À bord du ferry-boat (#492), E ou Entrée passent la traversée (à plusieurs, #527 : « Partir » ou « Passer » du
    // lanceur seul)
    if (enTraversee()) {
        if (!panneauOuvert()) (jeu.ferryCommun ? jeu.ferryCommun.action?.() : passerLeTrajet());
        return;
    }
    const lead = leadSuivi();
    const point = pointIci(lead);
    if (!point || panneauOuvert()) return;
    avantPanneau();
    jeu.monde.occuper(point);
    if (point.type === 'pnj') conseilVu('personnage');
    // Il suit un lead (#781) : il écoute et lit ; missions et objets sont au lead
    if (lead) {
        if (point.type === 'pnj') ouvrirDialogue(point, { surFermer: apresPanneau });
        else ouvrirFiche(point, { lecture: `${lead.nom} peut le prendre pour l’équipe.`, deja: dejaRecu(point), surFermer: apresPanneau });
        return;
    }
    if (point.type === 'ferry') {
        parlerAuPasseur(point);
        return;
    }
    // Mission : l'étape en cours se joue ici, ou ce personnage en a une à confier
    const suite = point.type === 'sortie' ? null : missionAuPoint(ici(), point, suiviDesOffres(jeu.missions, faitesEnGroupe()), ramassesDe(carnetDuJeu(), ici()));
    if (suite?.mission) {
        jouerEtape(point, suite.mission, suite.etape);
        return;
    }
    if (suite?.offre) {
        proposer(point, suite.offre);
        return;
    }
    if (point.type === 'pnj') {
        ouvrirDialogue(point, { surFermer: apresPanneau });
        return;
    }
    if (point.type === 'sortie') {
        const mission = missionEnCours();
        // À plusieurs, l'équipe part ensemble : pas en pleine mission (elle se finit ici, à plusieurs)
        if (enGroupe() && mission) {
            ouvrirMessage(point.libelle, `La mission de l’équipe « ${mission.titre} » n’est pas finie : termine-la avec ton équipe avant de partir.`, { surFermer: apresPanneau });
            return;
        }
        ouvrirSortie(point, jeu.voyage[jeu.destination + 1], {
            avertissement: mission ? `Ta mission « ${mission.titre} » n’est pas finie : elle sera abandonnée.`
                : enGroupe() ? 'L’équipe part quand tous sont prêts (le leader peut la faire partir au bout de 30 s).' : null,
            texteBouton: enGroupe() ? 'Je suis prêt' : 'Partir',
            surPartir: partir,
            surFermer: apresPanneau,
        });
        return;
    }
    ouvrirFiche(point, {
        deja: dejaRecu(point),
        surRamasser: () => avecJoueur('Pour garder cet objet et ta progression.', () => mettreDansLeCarnet(point)),
        surFermer: apresPanneau,
    });
}

/* ------------------------------------------------------------------------------------------------------------
 * Ferry-boat (#492) ou ligne à plusieurs arrêts (#555) : le véhicule de la scène
 * ---------------------------------------------------------------------------------------------------------- */

const enTraversee = () => jeu.monde?.traversee != null;

/** Le passeur : « Monter à bord » vers l'autre quai, ou, si un quai est dans un quartier fermé, la mission qui l'ouvre. */
function parlerAuPasseur(point) {
    const ferry = vehiculeIci();
    const q = quartiersIci();
    const monter = (vers) => (enGroupe() ? monterEnGroupe(ferry, point.embarcadere, vers) : embarquer(ferry, point.embarcadere, vers));
    const communs = {
        surCarte: jeu.carte ? () => voirLaCarte() : null,
        surFermer: () => {
            jeu.panneauPasseur = null;
            apresPanneau();
        },
    };
    let ferme = null;
    let panneau = null;
    if (ferry.trace) {
        const arrets = destinationsDepuis(ferry, point.embarcadere, q);
        ferme = arrets.every((a) => a.ferme);
        const conseil = arretConseille({ depuis: point.embarcadere, objectif: jeu.aPied, vehicule: ferry, ...q });
        panneau = ouvrirLigne(point, { ligne: ferry, arrets, conseil, surMonter: monter, ...communs });
    } else {
        ferme = traverseePermise(ferry, point.embarcadere, q).ferme;
        const verrou = verrouDuVehicule(ferry, { missions: ici().missions ?? [], reussies: missionsFaites() });
        panneau = ouvrirFerry(point, {
            ferry, vers: ferry.embarcaderes.find((e) => e.id === point.vers), ferme, verrou, surMonter: () => monter(point.vers), ...communs,
        });
        ferme ??= verrou;
    }
    // À plusieurs (#535) : le panneau dit si le bateau de l'équipe attend à ce quai (suivreLeFerry() le met à jour)
    jeu.panneauPasseur = enGroupe() && !ferme ? { depuis: point.embarcadere, attente: panneau.attente } : null;
}

/**
 * « Passer », seul (#676) : le véhicule finit son tracé en accéléré, avec le son de la super course ; un second appui, ou les
 * mouvements réduits : on descend tout de suite.
 */
function passerLeTrajet() {
    const court = accelerer(jeu.traversee, jeu.monde.traversee, { reduit: mouvementsReduits(jeu.options, etatLocal.reduit) });
    if (!court) {
        jeu.monde.passerTraversee();
        return;
    }
    jeu.traversee = court;
    jeu.monde.raccourcirTraversee(court);
    sons.jouer('elan');
}

/**
 * Barre du trajet, seul : où l'on va, passer le trajet, et sur une ligne (#555) descendre au prochain arrêt tant que la
 * voiture peut encore y freiner : elle continue sans à-coup, le trajet est seulement plus court.
 */
function barreDuTrajet(secondes) {
    const vehicule = vehiculeIci();
    const court = raccourci(vehicule, jeu.traversee, secondes);
    return {
        texte: texteDuTrajet(vehicule, jeu.traversee.arrivee, { secondes, reste: resteTraversee(jeu.traversee, secondes) }),
        bouton: 'Passer',
        nom: vehicule.mots.passer,
        passer: passerLeTrajet,
        descendre: court ? {
            texte: `Descendre à ${court.arrivee.nom}`,
            action: () => {
                jeu.traversee = court;
                jeu.monde.raccourcirTraversee(court);
                annoncer(`Prochain arrêt : ${court.arrivee.nom}.`);
                jeu.ecran.boutonPasser.focus({ preventScroll: true });
            },
        } : null,
    };
}

/**
 * À chaque image : trajet dans le noir (#866, aller-retour.js), seul ou à plusieurs, `secondes` après le départ (null : pas à bord). L'écran
 * s'assombrit, le véhicule s'entend, le compagnon parle ; puis tout revient, et il a un mot de plus la première fois.
 */
function majNoir(secondes) {
    const { noir, parole } = dansLeNoir(jeu.traversee, secondes);
    const ferry = vehiculeIci();
    if (noir && !jeu.noir) {
        jeu.noir = { dit: false, son: ferry.son };
        jeu.ecran.noir(true);
        if (ferry.son) sons.jouer(ferry.son);
    }
    if (parole && !jeu.noir.dit) {
        jeu.noir.dit = true;
        const mots = direABord(ferry, jeu.traversee);
        if (mots) annoncer(mots.trim());
    }
    if (noir || !jeu.noir) return;
    if (jeu.noir.son) sons.couper(jeu.noir.son);
    jeu.noir = null;
    jeu.ecran.noir(false);
    const mots = direAuCompagnon(ferry?.louRetour.find((l) => !jeu.compagnon.aBord.includes(l)) ?? null);
    if (mots) annoncer(mots.trim());
}

/** Ce que dit le compagnon en montant à bord (#756, `lou` de la ligne), dans sa bulle et en texte à annoncer ; rien pendant une mission grave. */
const direABord = (ferry, tr) => direAuCompagnon(() => repliqueABord(ferry, { longueur: tr.longueur, deja: jeu.compagnon.aBord }));

/** `quoi` : la phrase, ou de quoi la choisir, seulement s'il peut parler. */
function direAuCompagnon(quoi) {
    const c = jeu.compagnon;
    if (!jeu.ecran.bulle || !jeu.monde.compagnon || jeu.options.parleSeul === false || compagnonSeTait() || missionEnCours()?.sobre) return '';
    const phrase = typeof quoi === 'function' ? quoi() : quoi;
    if (!phrase) return '';
    c.aBord.push(phrase);
    jeu.ecran.bulle.montrer(phrase, dureeBulle(phrase));
    c.spontanee = 'autre';
    c.sujet = null;
    c.dit = null;
    return ` ${c.reglage.nom} : ${phrase}`;
}

/**
 * Traversée depuis l'embarcadère `depuis` (jusqu'à `vers`, #555, ou en face) : le bateau avance (environ 30 s), « Passer »
 * (bouton, E ou Entrée) l'accélère. Avec les mouvements réduits, pas de traversée animée : on descend en face.
 */
function embarquer(ferry, depuis, vers, commun = null) {
    const tr = commun?.tr ?? traversee(ferry, depuis, vers);
    arreterLeGuide();
    const fin = () => {
        sons.couper('elan');
        jeu.ecran.traversee(null);
        if (jeu.ecran.joystick) jeu.ecran.joystick.hidden = false;
        jeu.aPortee = null;
        jeu.carrefour = null;
        annoncer(`Tu descends ${duVehicule(ferry)} : ${jeu.traversee.arrivee.nom}.`); // l'arrêt a pu changer en route
        jeu.ecran.zone.focus({ preventScroll: true });
    };
    jeu.traversee = tr;
    jeu.monde.traverser(tr, fin, commun ?? {});
    // Seul, avec les mouvements réduits, on descend tout de suite en face ; à plusieurs, on attend le départ à bord
    // (suivreLeFerry() fait descendre en face au départ)
    // (dans le noir, rien ne bouge : le trajet se fait, l'écran s'assombrit sans fondu, #866)
    if (!commun && !tr.noir && mouvementsReduits(jeu.options, etatLocal.reduit)) {
        jeu.monde.passerTraversee();
        return;
    }
    jeu.commandes.relacher();
    if (jeu.ecran.joystick) jeu.ecran.joystick.hidden = true;
    if (commun) {
        annoncer(`Tu montes à bord ${duVehicule(ferry)}, vers ${nomDuBut(ferry, tr.arrivee)}.${tr.noir ? '' : direABord(ferry, tr)}`);
        return;
    }
    jeu.ecran.traversee(barreDuTrajet(0));
    annoncer(`${ferry.nom} part vers ${nomDuBut(ferry, tr.arrivee)}, ${tr.noir ? 'aller et retour, ' : ''}environ ${Math.round(tr.duree)} secondes. ${etatLocal.mobile ? 'Bouton' : 'E ou bouton'} ${ferry.mots.passer}.${tr.noir ? '' : direABord(ferry, tr)}`);
    jeu.ecran.boutonPasser.focus({ preventScroll: true });
}

/*
 * Ferry-boat à plusieurs (#527) : un seul bateau pour l'équipe, dans l'état partagé (src/logique/ferry.js). Le premier
 * qui monte le lance (départ dans quelques secondes), les joueurs proches du passeur sont invités, « Partir » et
 * « Passer » (accéléré pour tous, #676) appartiennent au lanceur ; chacun anime le même bateau à l'horloge commune, avec tous ses
 * passagers à bord, et tous descendent ensemble en face.
 */

/**
 * « Monter à bord » à plusieurs : lance le bateau ou y prend place. Retour dans la bulle (#535, bulleFerry()) :
 * « Embarquement… » (bouton désactivé) jusqu'à la réponse de l'état partagé, puis « Départ dans N s », ou la raison
 * d'un refus (parti, complet), ou « Réessayer » si l'écriture a échoué.
 */
async function monterEnGroupe(ferry, depuis, vers) {
    if (jeu.embarquement?.etat === 'encours' && horlogeCommune() < jeu.embarquement.jusqua) return;
    jeu.ecran.zone.focus({ preventScroll: true });
    const choix = choixEmbarquement(ferryDuGroupe(ferry), { depuis, moi: monNom(), maintenant: horlogeCommune() });
    if (choix === 'deja') return;
    if (choix === 'parti' || choix === 'complet') {
        jeu.embarquement = embarquementRefuse(choix, depuis, horlogeCommune());
        annoncer(texteRefus(ferry, choix));
        return;
    }
    const envoi = { ...embarquementEnCours(depuis, horlogeCommune()), vers };
    jeu.embarquement = envoi;
    const issue = await monterAuFerry(ferry, depuis, vers);
    if (jeu.embarquement !== envoi) return; // destination changée entre-temps
    const apres = choixEmbarquement(ferryDuGroupe(ferry), { depuis, moi: monNom(), maintenant: horlogeCommune() });
    const suite = issueEmbarquement(issue, { choix: apres, depuis, maintenant: horlogeCommune() });
    jeu.embarquement = suite && { ...suite, vers }; // « Réessayer » repart vers le même arrêt
    if (jeu.embarquement?.etat === 'refus') annoncer(texteRefus(ferry, jeu.embarquement.raison));
    else if (jeu.embarquement?.etat === 'echec') annoncer('Embarquement non enregistré : bouton Réessayer.');
}

/**
 * À chaque image, à plusieurs : le bateau de l'équipe. Nouveau bateau : animé ici aussi (à bord si j'en suis, sinon
 * je le vois partir avec ses passagers) ; « Partir » du lanceur : départ recalé ; fini (accosté ou passé) : chacun
 * descend en face. Panneau : départ, route, ou invitation à monter près du passeur.
 */
function suivreLeFerry() {
    const ferry = vehiculeIci();
    if (!ferry) return;
    const fc = ferryDuGroupe(ferry);
    const maintenant = horlogeCommune();
    const phase = phaseFerry(fc, maintenant);
    const suivi = jeu.ferryCommun;
    if (jeu.panneauPasseur) jeu.panneauPasseur.attente(attenteAuPasseur(fc, { ferry, depuis: jeu.panneauPasseur.depuis, moi: monNom(), maintenant }));
    if (phase === 'fini') {
        if (suivi) {
            jeu.ferryCommun = null;
            if (jeu.monde.bateauOccupe) jeu.monde.passerTraversee();
        }
        // Bateau lancé depuis le passeur pas encore reçu, refus ou échec : la bulle le dit quand même (#535)
        montrerBulleFerry(ferry, null, null, maintenant);
        return;
    }
    const place = fc.passagers.indexOf(monNom());
    // Mon lead est monté (#781) : je monte avec lui ; écriture perdue, nouvel essai toutes les 2 s tant qu'il attend
    if (place < 0 && phase === 'quai' && fc.passagers.includes(leadSuivi()?.nom) && performance.now() - (jeu.monteeSuivie ?? -Infinity) > 2000) {
        jeu.monteeSuivie = performance.now();
        fermerPanneau();
        monterEnGroupe(ferry, fc.depuis, fc.vers);
    }
    if (place >= 0) jeu.embarquement = null; // à bord : la bulle du passager prend le relais
    const debut = performance.now() + (fc.depart - maintenant);
    const cle = `${fc.par}:${fc.lance}`;
    const tr = trajetCommun(ferry, fc);
    let etat = suivi;
    if (!suivi || suivi.cle !== cle || (place >= 0 && !suivi.passager)) {
        if (jeu.bulleFerry) {
            jeu.ecran.traversee(null);
            jeu.bulleFerry = false;
        }
        if (place >= 0) embarquer(ferry, fc.depuis, fc.vers, { tr, debut, place, passager: true, equipe: true });
        else jeu.monde.traverser(tr, null, { debut, passager: false });
        etat = { cle, passager: place >= 0, depart: fc.depart, passe: fc.passe, invite: false, action: null };
        jeu.ferryCommun = etat;
    } else if (suivi.depart !== fc.depart) {
        jeu.monde.recalerTraversee(debut);
        suivi.depart = fc.depart;
        if (phase === 'route' && place >= 0) annoncer(`${ferry.nom} part vers ${nomDuBut(ferry, tr.arrivee)}.`);
    }
    // « Passer » du lanceur (#676) : le même trajet accéléré chez tous, à l'horloge commune
    if (etat.passe !== fc.passe) {
        etat.passe = fc.passe;
        jeu.monde.raccourcirTraversee(tr);
        if (place >= 0) sons.jouer('elan');
    }
    // Mouvements réduits : pas de traversée animée, on descend en face au départ
    if (place >= 0 && !tr.noir && phase === 'route' && enTraversee() && mouvementsReduits(jeu.options, etatLocal.reduit)) jeu.monde.passerTraversee();
    const vue = enTraversee() || place < 0
        ? vueFerry(fc, { ferry, moi: monNom(), maintenant, position: jeu.monde.etat }) : null;
    const bulle = montrerBulleFerry(ferry, fc, vue && (vue.role === 'invite' || enTraversee()) ? vue : null, maintenant);
    etat.action = bulle?.passer ?? null;
    if (bulle?.role === 'invite' && !etat.invite) annoncer(`${bulle.texte} : ${etatLocal.mobile ? 'bouton' : 'bouton ou passeur'} ${ferry.mots.monter}.`);
    etat.invite = bulle?.role === 'invite';
}

/**
 * Bulle du ferry-boat à plusieurs (#527, #535) : la vue `vue` corrigée par l'embarquement en cours et par le panneau
 * ouvert (bulleFerry()), affichée ou cachée. Rend ce qui est affiché ({ role, texte, passer… }) ou null.
 */
function montrerBulleFerry(ferry, fc, vue, maintenant) {
    const bulle = bulleFerry(vue, { ferry, embarquement: jeu.embarquement, panneauOuvert: panneauOuvert(), maintenant });
    const actions = {
        partir: () => partirAuFerry(ferry),
        passer: () => passerAuFerry(ferry).then((r) => { if (r === 'echec') avertir('Pas de réseau : le trajet continue normalement.'); }),
        monter: () => monterEnGroupe(ferry, jeu.embarquement?.depuis ?? fc?.depuis, jeu.embarquement?.vers ?? fc?.vers),
    };
    if (bulle) {
        const passer = bulle.action ? actions[bulle.action] : null;
        jeu.ecran.traversee({ ...bulle, passer });
        jeu.bulleFerry = true;
        return { ...bulle, passer };
    }
    // Rien à montrer : cachée, sauf pendant une traversée affichée par embarquer() (la mienne, seul, ou passager)
    if (jeu.bulleFerry && !enTraversee()) jeu.ecran.traversee(null);
    jeu.bulleFerry = false;
    return null;
}

/** Autres joueurs à bord du bateau de l'équipe (#527) : montrés à leur place sur le pont, pas sur l'eau. */
function passagersABord(vus) {
    const fc = jeu.ferryCommun && jeu.monde?.bateauOccupe ? ferryDuGroupe(vehiculeIci()) : null;
    if (!fc) return vus;
    // Aller-retour (#866) : partis dans le noir, ils ne sont plus sur le trottoir
    if (vehiculeIci().allerRetour) {
        const route = phaseFerry(fc, horlogeCommune()) === 'route';
        for (const v of vus) v.parti = route && fc.passagers.includes(v.nom);
        return vus.filter((v) => !v.parti);
    }
    for (const v of vus) {
        const i = fc.passagers.indexOf(v.nom);
        const p = i >= 0 ? jeu.monde.placeABord(i) : null;
        if (p) Object.assign(v, p, { allure: 'repos' });
    }
    return vus;
}

/** Carnet ; `onglet` et `depart` (identifiant d'un monument) : où l'ouvrir. Sinon, à la page de monument pas encore lue (#685). */
function carnet({ onglet = null, depart = null } = {}) {
    if (panneauOuvert()) return;
    const objet = jeu.conseils.objet;
    if (objet) conseilVu('objet');
    avantPanneau();
    const monuments = monumentsDuCarnet(jeu.voyage, jeu.carnet);
    for (const p of monuments.pages) if (p.decouvert) p.obtenu = lieuObtenu(jeu.voyage.find((d) => d.rang === p.destination), jeu.carnet, p.monument);
    ouvrirCarnet(carnetDuJeu(), jeu.voyage, {
        garde: jeu.garde,
        pseudoPossible: pseudoPossible(),
        missions: missionsDuCarnet(jeu.voyage, jeu.missions, { ...jeu.niveaux, actuel: niveauJoue() }, missionEnCours()?.etapes[jeu.missions.enCours.etape] ? consigneIci(missionEnCours(), jeu.missions.enCours.etape) : null),
        monuments,
        trouvePar,
        onglet: onglet ?? (!objet && monuments.pages.some((p) => p.nouveau) ? 'monuments' : 'objets'),
        page: { depart, position: jeu.monde.etat, ville: jeu.destination },
        surLue: (page) => {
            const lu = marquerLus(jeu.carnet, page.destination, lieuxDuMonument(page.monument));
            if (lu === jeu.carnet) return;
            jeu.carnet = lu;
            majCompteurs();
            sauver();
        },
        // « Voir sur la carte » d'une page de monument : seulement dans sa destination, sur une scène qui a une carte
        voirSurLaCarte: (page) => (jeu.carte && page.destination === jeu.destination ? () => voirLaCarte({ centre: page.monument }) : null),
        surFermer: apresPanneau,
    });
}

/* ------------------------------------------------------------------------------------------------------------
 * « Recommencer cette ville » (#696)
 * ---------------------------------------------------------------------------------------------------------- */

/**
 * Bouton du menu, ou null : à plusieurs, le voyage est celui de l'équipe ; sur un appareil partagé, rien n'est gardé. Un voyage de
 * plusieurs destinations est une seule progression : il recommence en entier.
 */
function villeARecommencer() {
    if (enGroupe() || appareilPartage() || jeu.finEnCours) return null;
    return { texte: jeu.voyage.length > 1 ? 'Recommencer ce voyage' : 'Recommencer cette ville', ouvrir: recommencerVille };
}

function demanderARecommencer(surFermer) {
    const mission = missionEnCours()?.titre ?? null;
    ouvrirRecommencer({
        nom: jeu.voyage.map((d) => d.titre).filter(Boolean).join(', ') || etatLocal.nom,
        mission,
        joueur: jeu.garde,
        effacer: effacerLaVille,
        dire: (e) => [
            'La ville n’a pas été effacée.', e?.code ? erreurs.decrire(e).message : e.message,
            mission && !jeu.missions.enCours ? `La mission « ${mission} » est à reprendre au début.` : '',
        ].filter(Boolean).join(' '),
        surFermer,
    });
}

function recommencerVille() {
    avantPanneau();
    demanderARecommencer((fait) => {
        apresPanneau();
        if (fait) villeRecommencee();
        else if (jeu.monde && !jeu.sessionPerdue) menu({ retour: 'ville' });
    });
}

/** Le joueur peut-il jouer à plusieurs ? Connecté, et pas sur une borne ni un appareil partagé. */
const plusieursPossible = () => jeu.garde && !etatLocal.config.modeBorne && !appareilPartage();

/** « Nouvelle partie » de l'écran d'entrée : seul ou à plusieurs (#786), si le joueur a le choix. */
function nouvellePartie() {
    if (!plusieursPossible()) {
        recommencerSeul();
        return;
    }
    const { choix } = jeu;
    const encore = (action) => () => { if (jeu.choix === choix) action(); };
    ouvrirNouvellePartie({
        mission: titreEnCours(),
        seul: encore(recommencerSeul),
        plusieurs: encore(() => { if (plusieursPossible()) entrerEnSalle(); }),
    });
}

/** Seul : la ville est effacée comme depuis le menu, puis on y entre aussitôt. */
function recommencerSeul() {
    const { choix } = jeu;
    demanderARecommencer((fait) => {
        if (!fait || jeu.choix !== choix) return;
        if (choix.fige) { // aucun niveau à choisir : le décor est déjà préparé sans les objets ramassés
            window.location.reload();
            return;
        }
        const { niveau } = jeu;
        remettreANeuf();
        jouerAuNiveau(verrouIci(niveau) ? niveauALArrivee(jeu.niveaux, null, 0, []) : niveau);
        majNiveau();
        entrerAuNiveau();
    });
}

/** Efface la ville de ce qui est gardé. Rejette si elle ne l'est pas : elle est alors encore entière, dans le jeu et en mémoire. */
async function effacerLaVille() {
    jeu.remise = true;
    try {
        await ecriture;
        await remplacerVoyage(memoireSansLaVille(jeu), {
            garde: jeu.garde,
            quitter: async () => {
                if (!jeu.missions.enCours) return;
                await quitterPartie();
                jeu.missions = { ...jeu.missions, enCours: null }; // sa partie n'existe plus, même si l'écriture échoue
            },
        });
    } catch (e) {
        jeu.remise = false;
        sauver(); // réponse perdue en route : la ville a pu être effacée quand même
        majBandeau();
        throw e;
    }
    // Réussi : sauver() attend encore, jusqu'à villeRecommencee() (le panneau se ferme après une image, qui la réécrirait)
}

/** Ville effacée : écran de chargement et choix du niveau, comme à la première visite. */
function villeRecommencee() {
    quitterLaScene();
    remettreANeuf();
    jouerAuNiveau(niveauALArrivee(jeu.niveaux, null, 0, []));
    annoncer('Ville effacée. Ton voyage recommence.');
    chargerDestination();
}

/** Plus rien de la ville effacée dans le jeu ; sauver() écrit de nouveau. */
function remettreANeuf() {
    Object.assign(jeu, villeNeuve(jeu), {
        remise: false, repriseSeul: 0, reprise: false, interrompue: null, niveauFixe: false, bilanVu: false, photo: null, suivant: null, tourVu: null,
    });
    jeu.conseils.objet = null;
    // Le choix de marcher, ou l'objet déjà signalé, était celui de la partie effacée (#811)
    jeu.conseilVehicule = suiviVehicule();
    jeu.signal = suiviSignal();
    Object.assign(jeu.compagnon, { reste: null, paroles: suiviParoles(), aide: suiviAide() });
}

/** Menu ; `retour` : bouton d'où l'on revient ('tutoriel' ou 'ville'), ou null. */
function menu({ retour = null } = {}) {
    if (panneauOuvert()) return;
    avantPanneau();
    const avant = jeu.options;
    ouvrirMenu(jeu.options, {
        titre: ici().titre || etatLocal.nom, // le titre de la destination n'est en grand qu'à l'arrivée (#513)
        // Rappel seulement (#574) ; rien si le niveau ne change rien à ce voyage, comme sur l'écran de chargement
        niveau: (jeu.niveaux.differents && jeu.niveaux.declares.find((n) => n.id === niveauJoue())?.nom) || '',
        couleurLibre: !enGroupe(), // à plusieurs, la couleur est celle du rang dans la partie
        compagnon: Boolean(jeu.monde?.compagnon),
        suivant: menuNiveauSuivant(), // #684 : niveau terminé, le suivant reste à portée
        codePartie: plusieursPossible() ? codeDuGroupe() : null, // #842 : pas sur un écran du musée, on n'y revient pas
        surRejouer: finAProposer() ? finDuVoyage : null, // #503 : voyage fini seul, le panneau de fin y revient
        surQuitterGroupe: enGroupe() ? quitterGroupe : null, // #532 : sortie du groupe pendant le voyage
        surRevoir: ecransIci(ici())[monAppareil()].length ? revoirTutoriel : null,
        recommencer: villeARecommencer(),
        conseils: Object.keys(MOMENTS).some(texteConseil),
        joystick: etatLocal.mobile,
        recul: etatLocal.mobile ? jeu.commandes.recul : null, // plus de boutons + / − au doigt (#765)
        retour,
        surChanger: (options) => {
            const ancien = jeu.options;
            jeu.options = options;
            if (options.qualite !== ancien.qualite) jeu.monde.reglerQualite(options.qualite);
            if (options.couleur !== ancien.couleur && !enGroupe()) jeu.monde.teindre(couleurTheme(`--nv-joueur-${options.couleur}`));
            if (options.sons !== ancien.sons) appliquerSons();
            if (options.reduit !== ancien.reduit) appliquerMouvementsReduits();
        },
        surFermer: () => {
            apresPanneau();
            if (JSON.stringify(avant) !== JSON.stringify(jeu.options)) sauver();
        },
    });
}

/** Mouvements réduits (appareil ou menu) : recul de caméra sans transition, eau immobile, repères sans flottement. */
function appliquerMouvementsReduits() {
    const reduit = mouvementsReduits(jeu.options, etatLocal.reduit);
    jeu.monde.reduireMouvements(reduit);
    jeu.ecran.racine.classList.toggle('wt-jeu--reduit', reduit);
    document.getElementById('app').classList.toggle('wt-app--reduit', reduit); // panneaux (bulle du compagnon)
}

demarrer();
