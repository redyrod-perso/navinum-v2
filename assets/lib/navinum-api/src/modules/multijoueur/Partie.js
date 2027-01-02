import { ValidationError } from '../../core/Errors.js';
import { NotFoundError } from '../../core/Errors.js';
import { erreurs } from '../erreurs/Erreurs.js';
import { REPRISE_PERDUE } from './Code.js';
import { Entree } from './Entree.js';
import { PartiesOuvertes } from './PartiesOuvertes.js';
import { Rejouer } from './Rejouer.js';
import { Invitations } from './Invitations.js';
import { arbitre, equipe, Positions, presentsDe } from './Equipe.js';
import { Stockage, PARTIE_STORAGE_KEY } from '../auth/Stockage.js';
import { nomDuVerrou, prendreOnglet } from './Onglet.js';

/**
 * Joueur d'une partie.
 * @typedef {Object} JoueurPartie
 * @property {string} nom - Nom du joueur (libellé, unique dans le groupe ; le joueur est reconnu par son jeton visiteur)
 * @property {number} score - Score
 * @property {boolean} leader - Leader du groupe (choisit la variante, démarre)
 * @property {boolean} moi - C'est le joueur de cette page
 * @property {boolean} [ouverte] - Arrivé par la liste des parties ouvertes (#499), sans code
 * @property {number} erreurs - Réponses fausses (épreuve)
 * @property {number} indices - Indices demandés (épreuve)
 * @property {number[]} verrouilles - Épreuve avec dépendances (#256) : rangs des éléments encore verrouillés pour ce
 *           joueur (vide sans dépendances)
 * @property {boolean} parti - Partie en cours (#276) : le joueur a fermé ou rechargé sa page ; il garde sa place (rang,
 *           libellé, score) et peut revenir pendant le délai de retour ({@link Partie#reprendre})
 * @property {number} cooperation - Indice de coopération (#283), compté par le serveur sur des actions vérifiables :
 *           +1 par élément réparti partagé qui a servi à résoudre un élément, +1 par élément conjoint résolu avec un
 *           autre joueur (0 seul, ou sans épreuve)
 * @property {boolean} bot - Bot (#332) : ajouté par le serveur au départ d'une partie d'un seul joueur, si l'interactif
 *           en déclare un (`x-navinum.bot`) ; il suit les joueurs humains dans `etat.joueurs`. Jamais crédité (XP,
 *           médailles, mémoire)
 * @property {string} [id] - Bot : identifiant, à passer à `marquerPoint({ bot })` et `signaler(…, { bot })`
 * @property {string|null} [niveau] - Bot : niveau de jeu réglé par le placement (un des `x-navinum.bot.niveaux`)
 * @property {boolean} [pilote] - Bot : animé par l'appareil de cette page (voir {@link Partie#bots})
 */

/**
 * Bot à animer par cette page (#332), donné par {@link Partie#bots}.
 * @typedef {Object} BotPartie
 * @property {string} id - Identifiant (option `bot` de `marquerPoint` et `signaler`)
 * @property {string} nom - Libellé du bot (un des `x-navinum.bot.noms`, jamais celui d'un joueur)
 * @property {string|null} niveau - Niveau de jeu réglé par le placement
 * @property {number} score - Score du bot
 */

/**
 * Élément trouvé par le groupe (épreuve partagée).
 * @typedef {Object} ElementTrouve
 * @property {number} index - Rang de l'élément dans l'épreuve
 * @property {string} joueur - Qui l'a trouvé
 * @property {number} a - Quand (heure du serveur, ms)
 * @property {Object} revele - Champs publics de l'élément (`x-navinum.revele`, ex. `{ x, y, r, anecdote }`)
 */

/**
 * Épreuve de la partie : des éléments secrets de la configuration, que seul le serveur connaît et vérifie (même
 * mécanique pour tous les jeux, réglée par `x-navinum.epreuve` dans le `configSchema` de l'interactif).
 * @typedef {Object} EpreuvePartie
 * @property {string} cle - Éléments à trouver (pointeur dans la configuration, ex. `/scenes/0/zones`)
 * @property {number} total - Nombre d'éléments joués (avec un tirage, #345 : la somme des lots)
 * @property {('course'|'cooperatif')} mode
 * @property {boolean} partage - Un élément trouvé l'est pour tout le groupe ; sinon chaque joueur joue chaque élément
 * @property {number|null} essais - Réponses permises par joueur et par élément visé (null : illimité)
 * @property {number|null} echeance - Fin du chrono, heure absolue du serveur (ms) : `api.horloge.restant(epreuve.echeance)`
 * @property {number|null} limite - Temps par élément (secondes, #586, `x-navinum.epreuve.limite`), fixé au démarrage : la
 *           durée à donner au minuteur du jeu ({@link Partie#commencerElement}) ; null sans limite
 * @property {ElementTrouve[]} resolus - Éléments trouvés par le groupe, dans l'ordre (épreuve partagée)
 * @property {number|null} fin - Fin de l'épreuve (ms), null pendant la partie
 * @property {('gagne'|'perdu'|'termine'|null)} resultat
 * @property {Object<string, number[]>} requiert - Dépendances (#256, `x-navinum.epreuve.requiert`) : rang → rangs
 *           requis (`{}` sans dépendances)
 * @property {number[]} verrouilles - Rangs des éléments encore verrouillés pour le joueur de cette page : un élément
 *           s'ouvre quand ceux qu'il requiert sont réglés (comparer avec l'état précédent dans `onChange` pour
 *           annoncer un déblocage)
 * @property {Object<string, IndiceEquipe[]>} indices - Indices d'équipe déjà révélés (#259, épreuve partagée avec
 *           `x-navinum.epreuve.indices.equipe`) : rang de l'élément → textes dans l'ordre (`{}` sinon)
 * @property {LotEpreuve[]} lots - Éléments tirés par le serveur au démarrage (#345, `x-navinum.epreuve.tirage`), par
 *           lot ; seuls eux sont joués (`total` = leur nombre). `[]` sans tirage : tous les éléments sont joués
 * @property {number[]} activites - Rangs des activités (#850, `x-navinum.epreuve.activite`) : éléments réussis en jouant, voir
 *           {@link Partie#reussirActivite} ; `[]` sans activité
 * @property {boolean} passer - Les éléments peuvent être passés ({@link Partie#passer}, `x-navinum.epreuve.passer`)
 * @property {ElementTrouve[]} passes - Éléments passés (#345), dans l'ordre : par le groupe (épreuve partagée, avec
 *           `joueur`, `a` et `revele`), sinon par le joueur de cette page (`joueur` et `a` nuls, `revele` vide)
 * @property {number} rang - Rang de l'épreuve dans la partie (#467, épreuves enchaînées) : 1 pour la première
 * @property {number|null} debut - Début de cette épreuve, heure du serveur (ms) : celui de la partie pour la première
 */

/**
 * Épreuve déjà jouée dans la partie (#467, épreuves enchaînées), dans `etat.epreuves`.
 * @typedef {Object} EpreuveJouee
 * @property {number} rang - Rang de l'épreuve (1 pour la première)
 * @property {string} cle - Éléments joués (pointeur dans la configuration)
 * @property {('gagne'|'perdu'|'termine'|null)} resultat
 * @property {string|null} gagnant - Gagnant (course), ou null
 * @property {number|null} fin - Fin de l'épreuve, heure du serveur (ms)
 * @property {Object<string, number>} scores - Score de chaque joueur dans cette épreuve (libellé → score)
 */

/**
 * Lot d'éléments tirés (#345).
 * @typedef {Object} LotEpreuve
 * @property {number[]} elements - Rangs des éléments du lot (dans la liste de la configuration), dans un ordre tiré
 * @property {Array<string|number|boolean>|null} propositions - Bonnes réponses des éléments du lot, mélangées à part
 *           (sans dire laquelle va avec quel élément), avec `tirage.propositions` ; null sinon
 */

/**
 * Indice texte révélé à toute l'équipe (#259).
 * @typedef {Object} IndiceEquipe
 * @property {string} texte - Texte de l'indice
 * @property {string|null} joueur - Joueur qui l'a demandé
 * @property {number|null} a - Heure de la demande (serveur, ms)
 */

/**
 * Attente d'un élément conjoint (#258, `x-navinum.epreuve.conjoint`), reçue par {@link Partie#onAttente} et rendue par
 * {@link Partie#verifier} : combien de joueurs ont activé l'élément dans la fenêtre.
 * @typedef {Object} AttenteEpreuve
 * @property {number} index - Rang de l'élément
 * @property {string} joueur - Joueur de cette activation
 * @property {number} prets - Activations comptées dans la fenêtre (égal à `requis` : l'élément est trouvé)
 * @property {number} requis - Activations nécessaires
 * @property {string[]} joueurs - Joueurs qui l'ont activé dans la fenêtre
 * @property {boolean} compte - La dernière activation a compté (false : même joueur déjà compté, ou trop tôt en
 *           petit groupe)
 * @property {(number|null)} expire - Heure absolue du serveur (ms) où la plus ancienne activation sort de la fenêtre
 *           (null : élément trouvé)
 * @property {boolean} moi - Activation du joueur de cette page
 */

/**
 * État partagé de la partie (#256), reçu par {@link Partie#onEtatPartage}.
 * @typedef {Object} EtatPartage
 * @property {*} etat - JSON libre du jeu (null tant que personne n'a écrit)
 * @property {number} version - Numéro de version (0 au départ) : à renvoyer à l'écriture
 * @property {string|null} joueur - Qui l'a écrit (null pour une relecture)
 * @property {boolean} moi - C'est le joueur de cette page

/**
 * État d'une partie multijoueur, transmis à chaque changement.
 * @typedef {Object} EtatPartie
 * @property {('hors'|'lobby'|'en_cours'|'terminee')} etape
 * @property {string|null} groupe - Identifiant du groupe (session) : son nom pour un groupe public, `#<code>` pour un
 *           groupe privé. À transmettre tel quel (événements de gamification `groupe`) ; à l'écran, `nomGroupe`
 * @property {string|null} nomGroupe - Nom affiché du groupe (généré s'il n'a pas été choisi ; l'hôte d'un groupe privé
 *           peut le changer)
 * @property {string|null} code - Code d'invitation (4 caractères, #426) : à partager à l'oral, ou par {@link Partie#lienInvitation}
 * @property {boolean} prive - Groupe privé : rejoint par son code seulement
 * @property {number|null} places - Places restantes (joueursMax − joueurs − invitations en attente), null si inconnu
 * @property {Array<{pseudo: string, expire: number}>} invitations - Invitations nominatives en attente (#426) : pseudo
 *           de l'invité et fin de validité (horloge de l'appareil, en ms) ; chacune réserve une place
 * @property {boolean} ouverte - Partie ouverte aux autres visiteurs (#499) : les comptes qui se montrent aux autres la
 *           voient dans le portail et la rejoignent sans code, tant qu'elle est au lobby et a une place libre
 *           (`regler({ ouverte })`, éteint par défaut)
 * @property {Object} options - Options réglées par l'hôte dans le lobby ({@link Partie#regler}), `{}` sans réglage
 * @property {{id: string, figee: boolean}|null} difficulte - Niveau de difficulté de la partie (#572) : `id` du niveau,
 *           `figee` vrai quand il ne change plus ; null si le jeu ne déclare pas de niveaux (`x-navinum.difficultes`)
 * @property {boolean} exclu - Le joueur de cette page vient d'être exclu par l'hôte (étape `hors`)
 * @property {boolean} fermee - La partie s'est arrêtée sans le joueur (#609, étape `hors`) : plus personne n'y était depuis le
 *           délai de retour (téléphone en veille…), elle n'existe plus sur le serveur. Les écrans communs le disent
 * @property {boolean} ailleurs - Le jeu est ouvert pour ce joueur dans un autre onglet de ce navigateur (#540, étape `hors`) :
 *           entrée refusée (`JEU_OUVERT_AILLEURS`), ou un autre onglet a pris la main ({@link Partie#jouerIci})
 * @property {boolean} enReserve - Partie mise de côté pendant que le joueur en choisit une autre (0.117.0,
 *           {@link Partie#mettreEnReserve}) : les écrans communs montrent le choix
 * @property {string|null} moi - Nom du joueur de cette page
 * @property {JoueurPartie[]} joueurs - Joueurs (après la fin : figés, y compris ceux partis)
 * @property {boolean} leader - Le joueur de cette page est le leader (l'hôte)
 * @property {number|null} joueursMax - Joueurs maximum imposés par le serveur
 * @property {number} joueursMin - Joueurs nécessaires pour lancer la partie (#426, `x-navinum.joueurs.min`, 1 par défaut)
 * @property {boolean} seul - Le jeu se joue aussi seul (#426, `x-navinum.joueurs.seul`) : une partie d'un seul joueur
 *           se lance même sous `joueursMin`
 * @property {string|null} variante - Variante choisie par le leader au démarrage (thème, scène, niveau…)
 * @property {number|null} objectif - Score qui fait gagner (partie sans épreuve, option `objectif`)
 * @property {number} score - Score du joueur de cette page
 * @property {string|null} gagnant - Nom du gagnant, ou null
 * @property {boolean} victoire - Le joueur de cette page a gagné
 * @property {number|null} debut - Démarrage, heure absolue du serveur (ms) : `api.horloge.ecoule(etat.debut)`
 * @property {string[]} presents - Joueurs connectés en ce moment (présence temps réel), sans doublon ; un joueur marqué
 *           `parti` n'y est jamais (#357), même si la présence le garde encore quelques secondes : il y revient quand
 *           il revient dans la partie et dans la présence
 * @property {boolean} autreAppareil - Le joueur de cette page est aussi connecté à cette partie sur un autre appareil,
 *           depuis au moins {@link Partie.DELAI_AUTRE_APPAREIL} (#838) : il n'y compte que pour un seul joueur. Les écrans
 *           communs le disent dans la salle d'attente
 * @property {EpreuvePartie|null} epreuve - Épreuve vérifiée par le serveur (null : partie « premier à l'objectif »)
 * @property {boolean} enchainement - La partie enchaîne ses épreuves (#467, `x-navinum.partie.enchainement`) : la fin
 *           d'une épreuve (`epreuve.fin`) ne termine pas la partie (étape `en_cours`) ; le leader lance la suivante
 *           ({@link Partie#epreuveSuivante}) ou termine la partie ({@link Partie#terminer})
 * @property {boolean} reprise - Le joueur est revenu dans une partie déjà lancée (#566 : page rechargée, « Reprendre »,
 *           code retapé) : reprendre où il en était, sans rejouer le départ. Vrai jusqu'à sa sortie de la partie
 * @property {EpreuveJouee[]} epreuves - Épreuves déjà jouées dans la partie (#467), de la plus ancienne à la plus
 *           récente, sans l'épreuve en cours ; `[]` sans enchaînement
 * @property {ElementPartage[]} partages - Informations réparties (#257) rendues publiques par leur détenteur
 *           ({@link Partie#partager}), dans l'ordre ; `[]` sans répartition
 */

/**
 * Élément d'une part (#257), reçu par {@link Partie#part} et {@link Partie#onPart}.
 * @typedef {Object} ElementPart
 * @property {string} element - Identifiant de l'élément (à passer à {@link Partie#partager})
 * @property {*} valeur - Contenu (texte, image, donnée du jeu…)
 */

/**
 * Élément partagé avec le groupe (#257).
 * @typedef {Object} ElementPartage
 * @property {string} element - Identifiant de l'élément
 * @property {string} joueur - Qui l'a partagé
 * @property {*} valeur - Contenu
 * @property {number} a - Quand (heure du serveur, ms)
 */

/**
 * Signal éphémère reçu d'un joueur du groupe (#255).
 * @typedef {Object} SignalPartie
 * @property {string} joueur - Nom du joueur qui l'a envoyé
 * @property {string} type - Type choisi par le jeu (ex. `position`, `viens-ici`, `reaction.bravo`)
 * @property {*} donnees - Données du jeu (512 octets au plus en JSON), ou null
 * @property {boolean} moi - C'est le joueur de cette page (le hub renvoie aussi nos propres signaux)
 * @property {string|null} bot - Signal envoyé au nom d'un bot (#332) : son identifiant (`joueur` est alors son libellé)
 * @property {boolean} pilote - Signal d'un bot animé par cette page (à ignorer comme `moi`)
 * @property {number|null} a - Heure du serveur à la publication (ms) : `api.horloge.ecoule(signal.a)`
 */

/** Type d'un signal : comme le serveur. */
const MOTIF_TYPE_SIGNAL = /^[a-z][a-z0-9._-]{0,31}$/;
/** Taille maximale des données d'un signal (JSON, octets). */
export const TAILLE_MAX_SIGNAL = 512;
/** Intervalle entre deux signaux si le serveur n'en donne pas (ms). */
export const INTERVALLE_SIGNAUX_DEFAUT = 250;
/** Temps laissé au serveur pour répondre à un signal (ms, #609) : au-delà, l'envoi est abandonné et le suivant part. */
export const DELAI_SIGNAL = 5000;
/** Pause après un signal refusé (débit) ou perdu (réseau), ms (#609). */
export const PAUSE_SIGNAUX = 1000;
/** Âge au-delà duquel un signal perdu n'est plus renvoyé, même si rien ne l'a remplacé (ms, #609). */
export const PEREMPTION_SIGNAL = 5000;
// Refus normal quand la partie est finie, ou qu'on la relance (#628) : jamais remonté comme incident
const PARTIE_FINIE = ['SESSION_INTROUVABLE'];
// Échecs passagers d'un signal : il peut repartir. Tout autre refus est définitif.
const SIGNAL_A_REPRENDRE = ['RESEAU', 'TROP_DE_REQUETES', 'TROP_DE_TENTATIVES', 'SERVEUR'];

/** Taille maximale de l'état partagé (JSON, octets), comme le serveur (#256). */
export const TAILLE_MAX_ETAT_PARTAGE = 16384;
/** Durée maximale d'un message vocal (s) quand le serveur ne la donne pas (#265). */
export const DUREE_VOCAL_DEFAUT = 20;

/** Délai de retour supposé (s) quand la reprise n'en porte pas (celui du serveur par défaut, #276). */
export const DELAI_RETOUR_DEFAUT = 120;

/** Intervalle maximal (ms) entre deux notes de la dernière activité dans la reprise (#532). */
export const ACTIVITE_REPRISE = 30000;
/**
 * Délai d'inactivité (s) par défaut (#540) : au-delà, {@link Partie#reprendre} ne revient plus en silence dans la partie
 * gardée ; les écrans communs proposent « Reprendre » ou « Nouvelle partie » (`x-navinum.retour.inactivite`).
 */
export const INACTIVITE_DEFAUT = 15;
/** Paramètre d'adresse « Nouvelle partie » (#540) : `?nvnouvelle=1`, posé par le portail ; la partie gardée est quittée. */
export const PARAM_NOUVELLE = 'nvnouvelle';
/**
 * Essais de `etatPartage.modifier()` quand d'autres joueurs écrivent en même temps : à chaque tour, une seule écriture passe (#698 : cinq
 * essais ne suffisaient pas à six joueurs). Attente au hasard entre deux (ms, au plus) : ils ne se recroisent pas tous.
 */
const ESSAIS_MODIFIER = 12;
const ATTENTE_MODIFIER = 60;

/** Paramètre d'adresse du lien d'invitation (#105) : `?nvgroupe=<code>`. */
export const PARAM_INVITATION = 'nvgroupe';
/**
 * Paramètre d'adresse de l'entrée à terminer dans l'étape de la partie (#591) : `?nventree=<chemin>[:<valeur>]`, posé par
 * la librairie quand elle y conduit la page, lu une fois puis retiré de l'adresse.
 */
export const PARAM_ENTREE = 'nventree';
/** Paramètre d'adresse d'une partie ouverte aux autres visiteurs (#499) : `?nvouverte=<id>`, posé par le portail. */
export const PARAM_OUVERTE = 'nvouverte';
/** Identifiant opaque d'une partie ouverte, comme le serveur (#498). */
const MOTIF_OUVERTE = /^[0-9a-f]{24}$/;
/** Au-delà (ms), une page qui n'a pas pu s'ouvrir dans l'étape de la partie rend la main au joueur (`RESEAU`, #591). */
export const DELAI_CONDUITE = 15000;

const ETAT_INITIAL = Object.freeze({
    etape: 'hors', groupe: null, nomGroupe: null, code: null, prive: false, places: null, invitations: [], ouverte: false, options: {}, difficulte: null, exclu: false, fermee: false,
    ailleurs: false, enReserve: false, moi: null, joueurs: [], leader: false, joueursMax: null, joueursMin: 1, seul: false,
    variante: null, objectif: null, score: 0, gagnant: null, victoire: false, debut: null, presents: [], epreuve: null,
    partages: [], enchainement: false, epreuves: [], reprise: false, autreAppareil: false,
});

/**
 * Partie multijoueur dans un groupe, sans affichage : rejoindre ou créer le groupe, lobby et leader,
 * démarrage synchronisé, scores en direct, gagnant, départs (y compris à la fermeture de la page).
 *
 * Entrer dans un groupe (#105) :
 * - {@link Partie#creer} : l'hôte crée un nouveau groupe, **privé par défaut** (rejoint par son code seulement, jamais
 *   listé), au nom généré s'il n'en choisit pas ; il partage le code (`etat.code`) ou le lien
 *   ({@link Partie#lienInvitation}) ;
 * - {@link Partie#rejoindreParCode} : les invités entrent avec ce code (lien : {@link Multijoueur#codeInvitation}) ;
 * - {@link Partie#rejoindreOuverte} : partie que son hôte a **ouverte aux autres visiteurs** (#499,
 *   `regler({ ouverte: true })`), sans code ; réservé aux comptes qui se montrent aux autres ;
 * - {@link Partie#rejoindre} : groupe **public** désigné par son nom, créé s'il n'existe pas (borne, classe au musée).
 *
 * Règles communes à tous les jeux :
 * - le premier joueur du groupe est leader (l'hôte) ; s'il part, le suivant le devient (serveur) ;
 * - dans le lobby, l'hôte règle le groupe ({@link Partie#regler} : nom d'un groupe privé, options) et peut exclure un
 *   joueur ({@link Partie#exclure}) ; `places` dit combien de joueurs peuvent encore arriver ;
 * - si le jeu déclare des niveaux de difficulté (#572), l'hôte choisit celui de la partie, dans le lobby ou après le
 *   départ, tant qu'il n'est pas figé ({@link Partie#regler}, {@link Partie#figerDifficulte}, `etat.difficulte`) ;
 * - le leader démarre, avec une variante libre (thème, scène…) ; tous les joueurs passent à `en_cours` en même temps
 *   (canal privé Mercure, voir {@link TempsReel}) ; `debut` est l'heure absolue du démarrage côté serveur ;
 * - `presents` : joueurs connectés en ce moment (présence), sans ceux qui ont quitté leur page (`parti`, #357) : un
 *   jeu peut y choisir son arbitre ou compter ses votants sans relire `joueurs` ;
 * - **avec une épreuve** (`demarrer(variante, { epreuve })`) : le serveur vérifie chaque réponse
 *   ({@link Partie#verifier}), tient les scores et décide de la fin et du gagnant ; l'état reçu fait foi ;
 * - **sans épreuve** : chaque bonne réponse est `marquerPoint()` (+1, contrôlé par le serveur) ; le premier à atteindre
 *   `objectif` gagne, la partie se termine pour tout le groupe ;
 * - `terminer()` quand le joueur a fini sa part (le reste du groupe peut continuer) ;
 * - **épreuves enchaînées** (#467, `x-navinum.partie.enchainement` dans le `configSchema`) : la fin d'une épreuve ne
 *   termine pas la partie (`etat.epreuve.fin` est posé, l'étape reste `en_cours`) ; le leader lance la suivante
 *   ({@link Partie#epreuveSuivante}, signalée à tous par {@link Partie#onEpreuve}) ou termine la partie
 *   ({@link Partie#terminer}).
 *
 * Signaux éphémères (#255) : {@link Partie#signaler} envoie un message court au groupe (position du joueur, signal
 * prédéfini, réaction), jamais gardé ; {@link Partie#onSignal} reçoit ceux des joueurs. Les envois trop rapprochés
 * sont regroupés (seul le dernier de chaque type part), au rythme permis par le serveur (`x-navinum.signaux`).
 *
 * Dépendances (#256) : dans une épreuve dont les éléments en requièrent d'autres, `epreuve.verrouilles` liste ceux
 * encore fermés pour le joueur ; {@link Partie#verifier} les refuse (`VERROUILLE`) et rend `debloques`.
 *
 * Éléments conjoints (#258) : un élément déclaré `x-navinum.epreuve.conjoint` n'est trouvé que quand plusieurs joueurs
 * distincts donnent la bonne réponse dans une courte fenêtre (horloge du serveur). Rien de nouveau à appeler :
 * {@link Partie#verifier} rend `attente` tant qu'il manque des joueurs, et {@link Partie#onAttente} prévient tout le
 * groupe à chaque activation.
 *
 * Tirage par lots (#345) : avec `x-navinum.epreuve.tirage`, le serveur tire au démarrage les éléments joués, au hasard et
 * par lots (`etat().epreuve.lots`, avec les bonnes réponses du lot mélangées si `propositions`) ; les autres éléments
 * ne sont pas de la partie (`VALIDATION`). Avec `x-navinum.epreuve.passer`, {@link Partie#passer} règle des éléments
 * sans point.
 *
 * État partagé (#256) : {@link Partie#etatPartage} lit et écrit un petit JSON commun au groupe (objets ramassés,
 * mécanisme actionné, plateau), avec un numéro de version ; {@link Partie#onEtatPartage} reçoit chaque changement et
 * la relecture faite à chaque (re)connexion. Il ne compte ni pour le score ni pour la victoire.
 *
 * Retour après un rechargement (#276) : fermer ou recharger la page ne fait pas perdre sa place dans une partie en
 * cours. Le joueur reste dans la partie (`parti: true` pour les autres), avec son rang, son libellé et son score,
 * pendant le délai de retour réglé par l'interactif (`x-navinum.retour.delai`, 120 s par défaut). Au démarrage de la
 * page, {@link Partie#reprendre} l'y fait revenir ; une page restaurée par le navigateur (retour arrière) revient seule.
 * Pas de retour en mode borne (`memoriser: false`) : rien n'est gardé sur l'appareil. {@link Partie#quitter} reste un
 * départ définitif.
 *
 * Délai d'inactivité (#540) : le retour n'est silencieux que si la page a été quittée depuis peu (rechargement, retour
 * arrière : `x-navinum.retour.inactivite`, 15 s par défaut). Au-delà, {@link Partie#reprendre} renvoie null et garde la
 * partie : les écrans communs ({@link Entree}) proposent « Reprendre » ou « Nouvelle partie »
 * ({@link Partie#repriseEnAttente}, {@link Partie#abandonnerReprise}). Ouvert avec `?nvnouvelle=1` (« Nouvelle partie »
 * du portail), le jeu quitte la partie gardée au lieu de la reprendre.
   *
 * Partie lancée par un seul joueur (#809) : avec `x-navinum.retour.seul` (secondes, 47 h au plus), le serveur la garde tout ce
 * temps ; {@link Partie#repriseEnAttente} le dit (`seul: true`), et un jeu à un joueur y revient sans rien demander, à l'élément
 * où il en était : `partie.reprendre({ forcer: true })`.
 *
 * Partie fermée sans le joueur (#609) : quand plus personne n'est là depuis le délai de retour, le serveur ferme la partie.
 * Un joueur qui sort de veille l'apprend à la relecture de l'état (ou à son action suivante) : il passe à l'étape `hors` avec
 * `fermee: true`, et les écrans communs affichent « Ta partie s'est arrêtée pendant ton absence ». Un jeu qui dessine ses
 * propres écrans revient à son accueil dès l'étape `hors`, quelle que soit l'étape d'avant.
 *
 * Étape de la partie (#591) : un joueur joue toujours avec la configuration de la partie, celle de l'étape d'où l'hôte l'a
 * lancée. S'il arrive d'une autre étape du même jeu, ou par un lien sans lancement, la librairie conduit sa page dans la
 * bonne étape (un seul chargement, avec un lancement à son nom), puis {@link Partie#reprendre}, appelé par le jeu à son
 * démarrage, termine l'entrée. Étape inaccessible : `ETAPE_INACCESSIBLE`, sans entrer. Rien à faire dans le jeu.
 *
 * Informations réparties (#257) : avec des listes `x-navinum.repartition` dans la configuration, chaque joueur reçoit
 * sa part au démarrage ({@link Partie#part}, {@link Partie#onPart}), jamais celle d'un autre, et peut en partager un
 * élément ({@link Partie#partager} → `etat.partages`). La part d'un joueur parti ou absent est redistribuée par le
 * serveur ; la librairie relit la part quand le serveur la change ou quand un joueur disparaît de la présence.
 *
 * Joueur (#58) : le joueur est le **visiteur connecté** (`api.auth`), dont le jeton est joint à chaque appel ; le nom
 * n'est qu'un libellé, unique dans le groupe (`NOM_DEJA_PRIS` sinon). Sans visiteur connecté : `NON_IDENTIFIE`.
 * L'état d'une partie n'est lu que par ses joueurs.
 *
 * @class
 * @example
 * const partie = api.multijoueur.partie();
 * partie.onChange((etat, avant) => {
 *     if (avant.etape === 'lobby' && etat.etape === 'en_cours') afficher(etat.variante);
 *     if (etat.etape === 'terminee') afficherPodium(etat.joueurs, etat.gagnant);
 * });
 * await partie.rejoindre('Classe 4B', 'Léa');   // lobby
 * if (partie.etat().leader) await partie.demarrer('niveau-1', { epreuve: '/niveaux/0/elements' });
 * const { juste, revele } = await partie.verifier(reponse);   // vérifiée par le serveur
 * await partie.quitter();
 */
export class Partie {
    /**
     * @param {NavinumAPI} api
     * @param {Object} [options={}]
     * @param {number|function(string): number} [options.objectif] - Partie sans épreuve : score gagnant, ou fonction de
     *        la variante
     * @param {(string|function(): (string|undefined))} [options.interactif] - Identifiant de l'interactif, ou fonction
     *        qui le renvoie à l'entrée dans le groupe (mode autonome : le serveur y lit la configuration secrète et en fait
     *        la clé de la partie ; lancé par Navinum, le jeton de lancement suffit)
     * @param {number} [options.inactivite] - Délai d'inactivité (s, #540) au-delà duquel {@link Partie#reprendre} ne revient
     *        plus en silence (par défaut, `x-navinum.retour.inactivite` du manifeste, sinon 15 ; 0 : jamais en silence)
     * @param {string} [options.retrait='recharger'] - Page retirée de la partie par un autre onglet du même joueur
     *        (« Jouer dans cet onglet », #540) : `recharger` (par défaut) recharge la page, qui affiche alors l'écran
     *        `ailleurs` des écrans communs, quel que soit l'écran où le jeu en était ; `etat` : le jeu s'en charge lui-même,
     *        à l'étape `hors` avec `ailleurs: true`
     */
    constructor(api, options = {}) {
        this.api = api;
        this.options = options;
        this.ecouteurs = [];
        this.courant = { ...ETAT_INITIAL };
        /** Présence telle que le hub la donne (noms) : `presents` en retire les joueurs partis (#357). @private */
        this.presenceBrute = [];
        this.arrets = [];
        this.ecouteursSignaux = [];
        /** Dernières données en attente, par type de signal (ordre d'arrivée des types). @private */
        // Signaux en attente, par émetteur ('' : le joueur ; sinon l'identifiant d'un bot animé ici, #332) : chacun
        // a son propre intervalle, comme côté serveur
        this.filesSignaux = new Map();
        this.intervalleSignaux = INTERVALLE_SIGNAUX_DEFAUT;
        /** Départ qui attend le dernier lot du journal ({@link Partie#quitter}, #637). @private */
        this.departRetenu = null;
        /** Réglages des envois de signaux (#609), des attributs pour les tests. @private */
        this.delaiSignal = DELAI_SIGNAL;
        this.pauseSignaux = PAUSE_SIGNAUX;
        this.peremptionSignal = PEREMPTION_SIGNAL;
        this.ecouteursEtatPartage = [];
        /** Scores en train d'être recalés sur le serveur (#628) : '' pour le joueur, sinon l'identifiant d'un bot. @private */
        this.recalages = new Set();
        /** Messages vocaux reçus (#265), pour `api.voix`. @private */
        this.ecouteursVocaux = [];
        /** Réglages des messages vocaux donnés par le serveur (#265). @private */
        this.reglagesVocalConnus = { actif: true, duree: DUREE_VOCAL_DEFAUT };
        /** Dernière partie, gardée sur l'appareil pour y revenir après un rechargement (#276). @private */
        this.reprise = new Stockage(api.config, PARTIE_STORAGE_KEY);
        /** Reprise laissée au choix du joueur (délai d'inactivité passé, #540). @private */
        this.repriseProposee = false;
        /** Entrée en train d'être terminée dans l'étape de la partie (#591) : la page n'est pas conduite deux fois. @private */
        this.conduite = false;
        /** Refus de cette entrée, à montrer au joueur ({@link Partie#refusEntree}). @private */
        this.refus = null;
        /** Partie ouverte que ce refus concerne (#499), ou null. @private */
        this.refusOuverte = null;
        /** Entrée refusée sur cette page (#790) : plus de retour en silence dans la partie gardée. @private */
        this.entreeRefusee = false;
        /** La partie gardée est proposée au joueur : autre étape, ou après un refus ({@link Partie#partieGardee}). @private */
        this.retourPropose = false;
        /** Délai de retour de la partie (s), donné par le serveur (#276). @private */
        this.delaiRetour = null;
        /** Délai (s) de la place gardée tant qu'un coéquipier est là (#842), donné par le serveur ; null sinon. @private */
        this.delaiEquipe = null;
        /** Coéquipier encore en jeu dans la partie que le joueur veut quitter (#842), tant qu'il n'a pas choisi. @private */
        this.equipierPrevenu = null;
        /** Partie lancée par un seul joueur et gardée plus longtemps (#809), dit par le serveur. @private */
        this.gardeeSeul = false;
        /** Clé des réglages gardés par le serveur pour cette partie (#821), null dans le lobby. @private */
        this.reglagesPartie = null;
        /** Entrée en train de se faire dans une partie déjà lancée (#821). @private */
        this.revientEnPartie = false;
        /** Écrit la partie sur l'appareil ({@link Partie#garderPourRevenir}) ; null hors partie. @private */
        this.noterReprise = null;
        this.ecouteursPart = [];
        this.ecouteursAttente = [];
        /** Écouteurs des nouvelles épreuves (#467, {@link Partie#onEpreuve}). @private */
        this.ecouteursEpreuve = [];
        /** Verrou « un seul onglet » tenu pendant la partie (#506) : fonction qui le libère, ou null. @private */
        this.liberationOnglet = null;
        /** Demande du verrou en cours (#506), partagée par les entrées simultanées. @private */
        this.priseOnglet = null;
        /** Dernière part reçue (null : jamais lue). @private */
        this.partConnue = null;
        this.minuteursPart = [];
        /** Démarrage local de l'hôte en cours (la part se lit après la réponse du serveur, #257). @private */
        this.demarrageLocal = false;
        /** Dernier état partagé connu (null : jamais lu). @private */
        this.etatPartageConnu = null;
        /** Attentes garanties en cours ({@link Partie#attendre}) : fonction d'abandon de chacune. @private */
        this.attentes = new Set();
        /** Relecture de la session et de l'état partagé de la partie suivie (null hors partie). @private */
        this.relecture = null;
        /**
         * Numéro (`session.revision`) du dernier état de la session appliqué (#624), null s'il n'en portait pas : un état
         * plus ancien, arrivé en retard, est ignoré ({@link Partie#estPerime}). @private
         */
        this.revision = null;
        /**
         * États de la session (`partie.etat`) reçus par le temps réel : une relecture d'un état sans numéro, partie avant le
         * dernier reçu, est périmée et ignorée (#507). @private
         */
        this.etatsRecus = 0;
        /**
         * Page en retrait (#441) : cachée pendant la partie, elle a quitté la présence et cédé l'arbitrage ; revenue, elle
         * ne le reprend qu'une fois l'état relu (voir {@link Partie#relireAuRetour}). @private
         */
        this.retrait = false;
        /**
         * État partagé de la partie (#256) : petit JSON libre commun au groupe (16 Ko au plus), versionné.
         * - `lire()` → `{ etat, version }` (relu au serveur) ;
         * - `ecrire(etat, version)` : `version` = celle lue ; si un autre joueur a écrit entre-temps, `CONFLIT` (relire,
         *   puis réécrire) ;
         * - `modifier(fn)` : lit, applique `fn(etat)` (qui renvoie le nouvel état) et écrit, en recommençant sur
         *   `CONFLIT` (12 essais) : le plus simple pour ajouter un objet ramassé sans écraser celui d'un autre ;
         * - `actuel()` : dernier état connu, sans appel (null si jamais lu).
         * @type {{lire: function(): Promise<{etat: *, version: number}>, ecrire: function(*, number): Promise<{etat: *, version: number}>, modifier: function(function(*): *): Promise<{etat: *, version: number}>, actuel: function(): ({etat: *, version: number}|null)}}
         * @example
         * partie.onEtatPartage(({ etat }) => afficherObjets(etat?.objets ?? {}));
         * await partie.etatPartage.modifier((etat) => ({ ...etat, objets: { ...etat?.objets, 'cle-bronze': moi } }));
         */
        this.etatPartage = {
            lire: () => this.lireEtatPartage(),
            ecrire: (etat, version) => this.ecrireEtatPartage(etat, version),
            modifier: (fn) => this.modifierEtatPartage(fn),
            actuel: () => (this.etatPartageConnu ? { ...this.etatPartageConnu } : null),
        };
    }

    /** État courant (copie). @returns {EtatPartie} */
    etat() {
        const e = this.courant.epreuve;
        const epreuve = e ? { ...e, resolus: e.resolus.map(t => ({ ...t })), activites: [...e.activites], requiert: { ...e.requiert }, verrouilles: [...e.verrouilles], lots: e.lots.map(l => ({ elements: [...l.elements], propositions: l.propositions ? [...l.propositions] : null })), passes: e.passes.map(t => ({ ...t })) } : null;
        return { ...this.courant, epreuves: this.courant.epreuves.map(x => ({ ...x, scores: { ...x.scores } })), partages: this.courant.partages.map(p => ({ ...p })), joueurs: this.courant.joueurs.map(j => ({ ...j, ...(j.verrouilles ? { verrouilles: [...j.verrouilles] } : {}) })), presents: [...this.courant.presents], options: { ...this.courant.options }, difficulte: this.courant.difficulte ? { ...this.courant.difficulte } : null, epreuve };
    }

    /**
     * Suit les changements d'état.
     * @param {function(EtatPartie, EtatPartie): void} callback - Reçoit le nouvel état et le précédent
     * @returns {function(): void} Fonction de désabonnement
     */
    onChange(callback) {
        this.ecouteurs.push(callback);
        return () => { this.ecouteurs = this.ecouteurs.filter(c => c !== callback); };
    }

    /**
     * Rejoint le groupe public de ce nom (sa partie est ouverte s'il n'y en a pas) et entre dans le lobby. Le jeton de lancement éventuel
     * (`api.launch()`) est transmis : le serveur impose le nombre maximum de joueurs du parcours. Le joueur doit être
     * connecté (`api.auth.connecter()`, `exigerJoueur()`…) : c'est son visiteur qui entre dans le groupe.
     *
     * @param {string} groupe - Nom du groupe
     * @param {string} nom - Nom du joueur
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `VALIDATION`, `NON_IDENTIFIE`, `NOM_DEJA_PRIS`, `GROUPE_COMPLET`, `PARTIE_EN_COURS`,
     *         `JEU_OUVERT_AILLEURS` (#506 : ce joueur joue déjà à ce jeu dans un autre onglet), `RESEAU`… (module d'erreurs)
     */
    async rejoindre(groupe, nom) {
        const g = typeof groupe === 'string' ? groupe.trim() : '';
        const n = typeof nom === 'string' ? nom.trim() : '';
        if (!n) throw erreurs.creer('VALIDATION', 'Entre ton nom.');
        if (!g) throw erreurs.creer('VALIDATION', 'Choisis ou crée un groupe.');
        if (!this.jeton()) throw erreurs.creer('NON_IDENTIFIE', 'Identifie-toi pour jouer.');
        await this.quitterPour({ garderFinie: false });

        return this.dansCetOnglet(async () => {
            const entree = this.entree(n);
            let data;
            try {
                data = await this.versSonEtape(`groupe:${g}`, () => this.api.sessions.join(g, entree, this.joueur(PARTIE_FINIE))); // 404 : personne n'y joue, on l'ouvre
            } catch (error) {
                if (!(error instanceof NotFoundError)) throw error;
                data = await this.versSonEtape(`groupe:${g}`, () => this.api.sessions.create({ ...entree, sessionId: g, rfidGroupeName: g }, this.joueur()));
            }
            return this.entrer(data, n, g);
        });
    }

    /**
     * Crée un nouveau groupe dont le joueur est l'hôte (#105), et entre dans son lobby. Le serveur donne un code court
     * (`etat.code`) à partager, et un nom (`etat.nomGroupe`) s'il n'est pas choisi.
     *
     * - **privé** (par défaut) : rejoint par son code seulement ({@link Partie#rejoindreParCode}), jamais listé ni annoncé ;
     *   son nom, simple libellé, est modifiable par l'hôte ({@link Partie#regler}) ;
     * - **public** (`prive: false`) : son nom est aussi son identifiant (rejoint par son nom ou son code) ; un groupe
     *   public de ce nom déjà ouvert est rejoint.
     *
     * @param {string} nom - Nom du joueur (l'hôte)
     * @param {Object} [options={}]
     * @param {boolean} [options.prive=true] - Groupe privé
     * @param {string} [options.nomGroupe] - Nom du groupe (généré sinon, ex. « Les Castors curieux »)
     * @param {Object} [options.options] - Options du groupe, réglées tout de suite (voir {@link Partie#regler})
     * @param {boolean} [options.ouverte=false] - Ouverte aux autres visiteurs dès la création (#499) ; le joueur doit
     *        avoir un compte et se montrer aux autres
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `VALIDATION`, `NON_IDENTIFIE`, `SESSION_INVALIDE` (nom de groupe), `JEU_OUVERT_AILLEURS`,
     *         `PROFIL_CACHE` (`ouverte`), `RESEAU`…
     *
     * @example
     * const etat = await partie.creer('Léa');               // groupe privé, nom généré
     * afficher(etat.nomGroupe, etat.code, partie.lienInvitation());
     */
    async creer(nom, options = {}) {
        const n = typeof nom === 'string' ? nom.trim() : '';
        if (!n) throw erreurs.creer('VALIDATION', 'Entre ton nom.');
        if (!this.jeton()) throw erreurs.creer('NON_IDENTIFIE', 'Identifie-toi pour jouer.');
        const prive = options.prive !== false;
        await this.quitterPour({ garderFinie: prive });

        const nomGroupe = typeof options.nomGroupe === 'string' && options.nomGroupe.trim() ? options.nomGroupe.trim() : undefined;
        const etat = await this.dansCetOnglet(async () => {
            const data = await this.versSonEtape(`groupe:${nomGroupe}`, () => this.api.sessions.create({
                ...this.entree(n), prive, ...(options.ouverte === true ? { ouverte: true } : {}), ...(nomGroupe ? { nom: nomGroupe } : {}), ...(!prive && nomGroupe ? { rfidGroupeName: nomGroupe } : {}),
            }, this.joueur())); // groupe public de ce nom déjà ouvert dans une autre étape (#591)
            return this.entrer(data, n, data && data.sessionId);
        });
        if (options.options && typeof options.options === 'object') return this.regler({ options: options.options });
        return etat;
    }

    /**
     * Entre dans un groupe (public ou privé) par son code d'invitation (#105), saisi ou lu dans le lien
     * ({@link Multijoueur#codeInvitation}). Espaces, tirets et minuscules sont tolérés. Depuis une partie finie, elle n'est
     * quittée qu'une fois entré dans la nouvelle (0.88.0) : refusé, l'étape reste `terminee`.
     *
     * @param {string} code - Code du groupe
     * @param {string} nom - Nom du joueur
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `SESSION_INTROUVABLE` (code inconnu), `EXCLU`, `GROUPE_COMPLET`, `PARTIE_EN_COURS`,
     *         `ETAPE_INACCESSIBLE` (#591 : partie d'une autre étape, qui ne s'ouvre pas depuis cet appareil),
     *         `JEU_OUVERT_AILLEURS`, `NOM_DEJA_PRIS`, `TROP_DE_TENTATIVES`, `NON_IDENTIFIE`, `VALIDATION`…
     */
    async rejoindreParCode(code, nom) {
        const c = typeof code === 'string' ? code.trim() : '';
        const n = typeof nom === 'string' ? nom.trim() : '';
        if (!n) throw erreurs.creer('VALIDATION', 'Entre ton nom.');
        if (!c) throw erreurs.creer('VALIDATION', 'Entre le code du groupe.');
        if (!this.jeton()) throw erreurs.creer('NON_IDENTIFIE', 'Identifie-toi pour jouer.');
        await this.quitterPour({ garderFinie: true });

        return this.dansCetOnglet(async () => {
            const data = await this.versSonEtape(`code:${c}`, () => this.api.sessions.rejoindreParCode(c, this.entree(n), this.joueur()));
            return this.entrer(data, n, data && data.sessionId);
        });
    }

    /**
     * Entre dans une partie ouverte aux autres visiteurs (#499), sans code : `id` vient de la liste
     * ({@link PartiesOuvertes#lister}) ou de l'adresse (`?nvouverte=`, lue par {@link Partie#reprendre}). Réservé à un
     * compte qui se montre aux autres.
     *
     * @param {string} id - Identifiant de la partie ouverte (jamais son code)
     * @param {string} nom - Nom du joueur
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `PROFIL_CACHE` (invité, ou compte qui ne se montre pas), `SESSION_INTROUVABLE` (plus
     *         ouverte : commencée, refermée, hôte parti), `GROUPE_COMPLET`, `NOM_DEJA_PRIS`, `EXCLU`,
     *         `ETAPE_INACCESSIBLE`, `JEU_OUVERT_AILLEURS`, `NON_IDENTIFIE`, `VALIDATION`…
     */
    async rejoindreOuverte(id, nom) {
        const n = typeof nom === 'string' ? nom.trim() : '';
        if (!n) throw erreurs.creer('VALIDATION', 'Entre ton nom.');
        if (typeof id !== 'string' || !MOTIF_OUVERTE.test(id)) throw erreurs.creer('SESSION_INTROUVABLE', 'Cette partie n\'est plus ouverte.');
        if (!this.jeton()) throw erreurs.creer('NON_IDENTIFIE', 'Identifie-toi pour jouer.');
        await this.quitterPour({ garderFinie: true });

        return this.dansCetOnglet(async () => {
            const data = await this.versSonEtape(`ouverte:${id}`, () => this.api.sessions.rejoindreOuverte(id, this.entree(n), { visiteurToken: this.jeton() }));
            return this.entrer(data, n, data && data.sessionId);
        });
    }

    /**
     * Revient dans la dernière partie de ce joueur sur cet appareil (#276), après un rechargement ou une fermeture de
     * la page : à appeler au démarrage, une fois le joueur connecté. Le serveur rend sa place au même visiteur (rang,
     * libellé, score) si la partie est encore en cours et le délai de retour pas écoulé (`x-navinum.retour.delai`) ;
     * l'état partagé et les informations du joueur sont relus comme à toute (re)connexion.
     *
     * Renvoie null, sans erreur, quand il n'y a rien à reprendre : aucune partie gardée, mode borne (`memoriser: false`),
     * autre interactif, délai passé, partie finie ou commencée sans ce joueur. Une erreur réseau est levée.
     *
     * La reprise est liée au visiteur qui l'a gardée (#532) : celle d'un autre joueur connecté sur l'appareil est
     * ignorée et effacée, comme celle dont le délai de retour est écoulé depuis le départ (`pagehide`) **ou depuis la
     * dernière activité notée** (toutes les 30 s au plus tant que la page est ouverte : un téléphone qui tue la page
     * sans `pagehide` n'empêche plus l'expiration). `api.auth.deconnecter()` et `oublier()` l'effacent aussi.
     *
     * Un seul onglet par jeu et par joueur (#506) : si la partie est déjà jouée dans un autre onglet de ce navigateur,
     * la reprise est gardée pour cet onglet-là ; null, et l'état passe à `ailleurs: true` (#540) : le jeu affiche son
     * accueil comme sans partie, et les écrans communs y montrent « Le jeu est ouvert dans un autre onglet » avec
     * « Jouer dans cet onglet » ({@link Partie#jouerIci}).
     *
     * Délai d'inactivité (#540) : si la page a été quittée (ou sans activité notée) depuis plus de
     * `x-navinum.retour.inactivite` secondes (15 par défaut, option `inactivite`), le retour n'est plus silencieux :
     * null, et la partie reste gardée ({@link Partie#repriseEnAttente}) ; les écrans communs proposent alors
     * « Reprendre » (`reprendre({ forcer: true })`) ou « Nouvelle partie » ({@link Partie#abandonnerReprise}). Page ouverte
     * avec `?nvnouvelle=1` (« Nouvelle partie » du portail) : la partie gardée est quittée, null ; si un coéquipier y joue
     * encore (#842), elle ne l'est pas, et les écrans communs préviennent d'abord ({@link Partie#repriseEnAttente}, `coequipier`).
     *
     * Place gardée par l'équipe (#842, `x-navinum.retour.equipe`) : la partie reste reprenable plus longtemps que le délai de
     * retour, tant qu'un coéquipier est là. Fermée entre-temps : null, et l'état porte `fermee: true` (hors de toute partie).
     *
     * Étape de la partie (#591) : la page conduite ici pour entrer dans une partie (invitation, code, lien…) termine cette
     * entrée. Refusée entre-temps (partie commencée, groupe complet…) : null, et {@link Partie#refusEntree} dit pourquoi
     * (les écrans communs l'affichent).
     *
     * Partie gardée d'une autre étape (0.126.1) : le joueur vient d'ouvrir celle-ci, la page y reste. Null, la partie reste gardée,
     * et c'est lui qui choisit d'y revenir ({@link Partie#partieGardee}, puis `{ forcer: true }`, qui l'y conduit).
     *
     * Partie ouverte aux autres visiteurs (#499) : page ouverte avec `?nvouverte=<id>` (« Rejoindre » du portail), le
     * joueur entre dans cette partie, avant toute partie gardée. L'identifiant est lu une fois, joueur connecté, puis
     * retiré de l'adresse. Refus (commencée, complète, profil caché…) : null, et {@link Partie#refusEntree}.
     *
     * @param {Object} [options]
     * @param {boolean} [options.forcer=false] - Reprendre même après le délai d'inactivité (choix du joueur)
     * @param {boolean} [options.conduire=options.forcer] - Partie d'une autre étape : y conduire la page. `false` avec `forcer` : le
     *        jeu force le retour de lui-même, sans que le joueur ait demandé cette partie
     * @returns {Promise<EtatPartie|null>} L'état de la partie retrouvée (lobby ou en cours), ou null
     * @throws {NavinumAPIError} `RESEAU`, `TROP_DE_TENTATIVES`…
     *
     * @example
     * await api.auth.exigerJoueur();
     * if (!(await partie.reprendre())) afficherAccueil();   // sinon onChange montre la partie retrouvée
     */
    async reprendre(options = {}) {
        if (this.courant.etape !== 'hors') return this.etat();
        if (this.nouvelleDemandee()) {
            // Partie jouée dans un autre onglet : pas quittée, l'état le dit (`ailleurs`, #540)
            // et un coéquipier joue encore (#842) : pas quittée non plus, le joueur est prévenu et choisit
            await this.abandonnerReprise({ prevenir: true }).catch((error) => { if (!erreurs.est(error, 'JEU_OUVERT_AILLEURS')) throw error; });
            return null;
        }
        const demandee = this.jeton() && this.api.multijoueur ? this.api.multijoueur.entreeDemandee() : null;
        if (demandee) return this.terminerEntree(demandee);
        const ouverte = this.jeton() && this.api.multijoueur ? this.api.multijoueur.ouverteDemandee() : null;
        if (ouverte) return this.entrerDansOuverte(ouverte);
        // Entrée refusée sur cette page : repartir en silence vers la partie gardée cacherait le refus (#790)
        if (this.entreeRefusee && options.forcer !== true) return null;
        const gardee = this.reprise.lire();
        const r = this.repriseLisible();
        if (!r) {
            if (options.forcer !== true && this.perdueEnEquipe(gardee)) this.changer({ ...ETAT_INITIAL, fermee: true });
            return null;
        }
        // « Nouvelle partie » demandée alors qu'un coéquipier joue encore (#842) : au joueur de choisir
        if (this.equipierPrevenu && options.forcer !== true) return null;
        // Partie déjà jouée dans un autre onglet (#506) : la reprise y reste ; null et `ailleurs: true` (#540), les écrans
        // communs le disent. Vérifié avant le délai d'inactivité : sinon l'onglet de trop proposerait « Nouvelle
        // partie », qui la quitterait.
        const etat = await this.dansCetOnglet(async () => {
            // Page quittée depuis plus que le délai d'inactivité (#540) : pas de retour en silence, la partie reste
            // gardée pour « Reprendre » ou « Nouvelle partie » (écrans communs)
            const inactive = Partie.inactiveDepuis(r, Date.now());
            if (options.forcer !== true && inactive > this.delaiInactivite() * 1000) {
                // Délai de retour passé : gardée seulement tant qu'un coéquipier est là (#842), le serveur dit si elle existe encore
                if (inactive > Partie.delaiDe(r) * 1000 && (await this.lireGardee(r)) === null) {
                    this.oublierReprise();
                    this.changer({ ...ETAT_INITIAL, fermee: true });
                    return null;
                }
                this.repriseProposee = true;
                return null;
            }
            this.repriseProposee = false;
            const revenir = () => this.api.sessions.rejoindreParCode(r.code, { ...this.entree(r.nom), reprendre: true }, this.joueur(PARTIE_FINIE));
            const conduire = options.conduire ?? options.forcer === true;
            let data;
            try {
                data = await (conduire ? this.versSonEtape('reprise', revenir) : revenir());
            } catch (error) {
                if (!conduire && erreurs.est(error, 'AUTRE_ETAPE')) {
                    // Le joueur a ouvert cette étape-ci : il y reste, et la partie gardée lui est proposée (sans message d'erreur)
                    Object.assign(this, { entreeRefusee: true, retourPropose: true });
                    return null;
                }
                if (erreurs.est(error, 'AUTRE_ETAPE', 'ETAPE_INACCESSIBLE')) {
                    this.refus = error; // la partie reste gardée : elle se reprend depuis son étape
                    this.retourPropose = false; // pas depuis cette page : ne pas la reproposer (#790)
                    return null;
                }
                if (!erreurs.est(error, 'SESSION_INTROUVABLE', 'PARTIE_EN_COURS', 'EXCLU', 'GROUPE_COMPLET', 'NOM_DEJA_PRIS', 'NON_IDENTIFIE')) throw error;
                this.oublierReprise();
                // Partie à plusieurs fermée pendant l'absence (#842) : dit au joueur ; « Reprendre » a son propre message
                if (options.forcer !== true && this.perdueEnEquipe(r)) this.changer({ ...ETAT_INITIAL, fermee: true });
                return null;
            }
            return this.entrer(data, r.nom, data && data.sessionId);
        }).catch((error) => {
            if (erreurs.est(error, 'JEU_OUVERT_AILLEURS')) return null;
            throw error;
        });
        return etat;
    }

    /**
     * Partie gardée sur l'appareil que {@link Partie#reprendre} n'a pas reprise en silence (délai d'inactivité passé,
     * #540) : les écrans communs proposent « Reprendre » ou « Nouvelle partie ». Sans appel au serveur.
     * `seul` (#809) : partie lancée par ce seul joueur et gardée plus longtemps (`x-navinum.retour.seul`).
     * `coequipier` (#842) : « Nouvelle partie » a été demandée ({@link Partie#abandonnerReprise} avec `prevenir`, ou
     * `?nvnouvelle=1`) alors que ce joueur joue encore dans la partie ; elle n'est pas quittée, null sinon.
     * @returns {{code: string, nom: string, depuis: number, seul: boolean, coequipier: (string|null)}|null} Code de la partie, libellé du joueur, inactivité (ms)
     *
     * @example
     * // Jeu à un joueur, sans écrans d'entrée : revenir à l'élément où il en était, même des heures après
     * let etat = await partie.reprendre();
     * if (!etat && partie.repriseEnAttente()?.seul) etat = await partie.reprendre({ forcer: true, conduire: false });
     */
    repriseEnAttente() {
        if (!this.repriseProposee || this.courant.etape !== 'hors') return null;
        const gardee = this.resumeReprise();
        if (!gardee) {
            Object.assign(this, { repriseProposee: false, equipierPrevenu: null });
            return null;
        }
        return { ...gardee, coequipier: this.equipierPrevenu };
    }

    /**
     * Partie gardée sur l'appareil où le joueur peut revenir alors qu'elle se joue dans une autre étape que celle qu'il a ouverte
     * (0.126.1), ou après une entrée refusée sur cette page (#790) : parti d'une
     * partie mise en réserve ({@link Partie#mettreEnReserve}) vers celle d'une autre étape, il n'a pas pu y entrer. Y revenir :
     * `reprendre({ forcer: true })`, qui conduit la page dans l'étape de la partie s'il le faut. Les écrans communs le proposent
     * à côté du choix. Sans appel au serveur ; null sans l'un de ces deux cas, sans partie gardée ou une fois son délai de retour passé.
     * @returns {{code: string, nom: string, depuis: number}|null} Code de la partie, libellé du joueur, inactivité (ms)
     */
    partieGardee() {
        return this.retourPropose && this.courant.etape === 'hors' ? this.resumeReprise() : null;
    }

    /** Partie gardée, telle que la voient les écrans : code, libellé, inactivité (ms) ; ou null. @private */
    resumeReprise() {
        const r = this.repriseLisible();
        return r ? { code: r.code, nom: r.nom, depuis: Math.max(0, Partie.inactiveDepuis(r, Date.now())), seul: r.seul === true } : null;
    }

    /** Entrée refusée sur cette page (#790). @private */
    noterRefus(error, ouverte = null) {
        Object.assign(this, { refus: error, refusOuverte: ouverte, entreeRefusee: true, retourPropose: true });
    }

    /**
     * « Nouvelle partie » (#540) : quitte proprement la partie gardée sur l'appareil, sans y entrer côté page (aucun
     * écouteur prévenu) : le serveur rend la place puis enregistre le départ, comme {@link Partie#quitter}. Jamais
     * bloquant : partie déjà finie ou délai passé, la reprise est simplement oubliée. Partie jouée dans un autre onglet
     * de ce navigateur : elle n'est pas quittée, `JEU_OUVERT_AILLEURS` (#540).
     *
     * Avec `prevenir: true` (#842), une partie où un coéquipier joue encore n'est pas quittée : la promesse rend son nom, et
     * {@link Partie#repriseEnAttente} le donne (`coequipier`). Le jeu prévient le joueur, puis rappelle sans l'option (il
     * quitte l'équipe) ou `reprendre({ forcer: true })`. Les écrans communs le font.
     * @param {Object} [options]
     * @param {boolean} [options.prevenir=false] - Ne pas quitter une partie où un coéquipier joue encore
     * @returns {Promise<string|null>} Nom du coéquipier encore en jeu (partie pas quittée), sinon null
     * @throws {NavinumAPIError} `JEU_OUVERT_AILLEURS`
     */
    async abandonnerReprise({ prevenir = false } = {}) {
        this.repriseProposee = false;
        const r = this.repriseLisible();
        if (!r || this.courant.etape !== 'hors') return null; // celle d'un autre interactif reste gardée pour lui
        // Partie jouée dans un autre onglet (#540) : on ne l'y quitte pas, JEU_OUVERT_AILLEURS
        return this.dansCetOnglet(async () => {
            this.equipierPrevenu = prevenir ? Partie.coequipierEnJeu(await this.lireGardee(r), r.nom) : null;
            if (this.equipierPrevenu) {
                this.repriseProposee = true;
                return this.equipierPrevenu;
            }
            this.oublierReprise();
            try {
                const data = await this.api.sessions.rejoindreParCode(r.code, { ...this.entree(r.nom), reprendre: true }, this.joueur(PARTIE_FINIE))
                    .catch((error) => {
                        // Partie d'une autre étape (#591) : on n'y va pas pour la quitter, le serveur dit laquelle c'est
                        if (erreurs.est(error, 'AUTRE_ETAPE', 'ETAPE_INACCESSIBLE') && error.body && error.body.sessionId) return error.body;
                        throw error;
                    });
                const groupe = (data && (data.sessionId || (data.session && data.session.id))) || null;
                // Partie = interactif + groupe (#146) : cette page n'y est pas entrée, l'interactif vient de la reprise
                if (groupe) await this.api.sessions.leave(groupe, { playerName: r.nom }, { visiteurToken: this.jeton(), interactif: r.interactif || undefined });
            } catch (error) {
                this.api.config.log('Ancienne partie non quittée', error);
            }
            return null;
        });
    }

    /**
     * Lit la partie gardée sans y entrer (#842) : le serveur ne la donne qu'à ses joueurs, partis compris.
     * @param {Object} r - Reprise lue sur l'appareil
     * @returns {Promise<Object|null|undefined>} La partie en cours ; null : finie, fermée, ou plus la sienne ; undefined : on
     *          ne sait pas (réseau, reprise gardée avant la 0.123.0)
     * @private
     */
    async lireGardee(r) {
        if (typeof r.groupe !== 'string') return undefined;
        try {
            const { session } = await this.api.sessions.get(r.groupe, { visiteurToken: this.jeton(), interactif: r.interactif || undefined });
            return session && session.status === 'playing' ? session : null;
        } catch (error) {
            return erreurs.est(error, 'SESSION_INTROUVABLE', 'NON_AUTORISE') ? null : undefined;
        }
    }

    /** Premier autre joueur encore dans la partie lue (#842) : son nom, ou null. @private */
    static coequipierEnJeu(session, nom) {
        const autre = ((session && session.players) || []).find((j) => j.name !== nom && !j.parti);
        return autre ? autre.name : null;
    }

    /**
     * Cette reprise, qui ne vaut plus rien, était-elle celle d'une partie de ce jeu à plusieurs, en cours et gardée par l'équipe
     * (#842) ? Le joueur apprend alors qu'elle s'est arrêtée (`etat.fermee`). @private
     */
    perdueEnEquipe(r) {
        return Boolean(r && Number.isFinite(r.equipe) && r.visiteur === this.visiteurId() && this.memeInteractif(r));
    }

    /**
     * Appel d'entrée dans une partie (#591), commun à tous les chemins : si la partie se joue dans une autre étape
     * (`AUTRE_ETAPE`), le serveur donne un lancement pour elle et la page y est conduite ; `demande` (`code:K7P2`,
     * `invitation:<id>`, `groupe:<nom>`, `ouverte:<id>`, `reprise`) y sera terminée par {@link Partie#reprendre}. La promesse reste alors en
     * attente jusqu'au départ de la page : le jeu ne montre pas d'écran entre les deux.
     * @param {string} demande
     * @param {function(): Promise<*>} appel
     * @returns {Promise<*>}
     * @private
     */
    async versSonEtape(demande, appel) {
        try {
            return await appel();
        } catch (error) {
            const adresse = erreurs.est(error, 'AUTRE_ETAPE') && error.body && error.body.lancement && error.body.lancement.url;
            const page = typeof window !== 'undefined' ? window.location : null;
            // Déjà conduite ici : jamais deux fois de suite (pas de boucle), le joueur voit le message
            if (!adresse || this.conduite || !page || typeof page.replace !== 'function') throw error;
            const url = new URL(adresse);
            if (url.protocol !== 'https:' && url.protocol !== 'http:') throw error;
            url.searchParams.set(PARAM_ENTREE, demande);
            return new Promise((_, refuser) => {
                const minuterie = setTimeout(() => refuser(erreurs.creer('RESEAU')), Partie.DELAI_CONDUITE);
                if (minuterie && typeof minuterie.unref === 'function') minuterie.unref(); // Node (tests)
                page.replace(url.href); // à la place de cette page : le retour arrière mène où il menait
            });
        }
    }

    /**
     * Termine l'entrée pour laquelle la page a été conduite dans l'étape de la partie (#591). Prend la main sur le verrou
     * « un seul onglet » : c'est la page d'avant qui le tenait. Refus : null, gardé pour {@link Partie#refusEntree}.
     * @param {string} demande - `code:<code>`, `invitation:<id>`, `groupe:<nom>`, `ouverte:<id>` ou `reprise`
     * @returns {Promise<EtatPartie|null>}
     * @private
     */
    async terminerEntree(demande) {
        const [, chemin, valeur = ''] = /^([a-z]+)(?::(.*))?$/s.exec(demande) || [];
        const joueur = this.api.auth.joueur();
        const nom = (joueur && joueur.pseudo) || '';
        const entrer = {
            code: () => this.rejoindreParCode(valeur, nom),
            invitation: () => this.accepterInvitation(valeur, nom),
            groupe: () => this.rejoindre(valeur, nom),
            ouverte: () => this.rejoindreOuverte(valeur, nom),
            reprise: () => this.reprendre({ forcer: true }),
        }[chemin];
        if (!entrer) return null;
        this.conduite = true;
        try {
            const etat = await this.dansCetOnglet(entrer, { prendreLaMain: true });
            if (!etat && chemin === 'reprise') {
                // Retour demandé par le joueur (#790) : dit pourquoi il échoue, sans repartir ni le reproposer
                this.noterRefus(this.refus || erreurs.creer('SESSION_INTROUVABLE', REPRISE_PERDUE));
                this.retourPropose = false;
            }
            return etat;
        } catch (error) {
            this.noterRefus(error, chemin === 'ouverte' ? valeur : null);
            this.api.config.log('Entrée dans la partie refusée', error);
            return null;
        } finally {
            this.conduite = false;
        }
    }

    /**
     * Entrée par `?nvouverte=<id>` (#499). Contrairement à {@link Partie#terminerEntree}, la page n'a pas encore été
     * conduite : elle peut l'être, et le verrou « un seul onglet » n'est pas pris à un autre onglet.
     * @param {string} id
     * @returns {Promise<EtatPartie|null>}
     * @private
     */
    async entrerDansOuverte(id) {
        const joueur = this.api.auth.joueur();
        try {
            return await this.rejoindreOuverte(id, (joueur && joueur.pseudo) || '');
        } catch (error) {
            // Jeu ouvert dans un autre onglet : l'état le dit (`ailleurs`, #540)
            if (!erreurs.est(error, 'JEU_OUVERT_AILLEURS')) this.noterRefus(error, id);
            this.api.config.log('Entrée dans la partie ouverte refusée', error);
            return null;
        }
    }

    /**
     * Pourquoi {@link Partie#reprendre} n'a pas fait entrer le joueur dans la partie pour laquelle sa page a été ouverte
     * (#591) : partie commencée ou complète entre-temps, étape inaccessible, profil caché (#499)… Donné une seule fois,
     * null sinon. Les écrans communs l'affichent ; un jeu qui a ses propres écrans le montre lui-même. Partie ouverte aux
     * autres visiteurs : `ouverte` porte son identifiant ({@link Partie#rejoindreOuverte}).
     * @returns {(ErreurDecrite|null)}
     */
    refusEntree() {
        const { refus, refusOuverte } = this;
        Object.assign(this, { refus: null, refusOuverte: null });
        if (!refus) return null;
        return { ...erreurs.decrire(refus), ...(refusOuverte ? { ouverte: refusOuverte } : {}) };
    }

    /**
     * Reprise gardée utilisable ici : même visiteur, délai de retour pas écoulé (sinon effacée), même interactif, joueur
     * connecté. @returns {Object|null} @private
     */
    repriseLisible() {
        const r = this.reprise.lire();
        if (!r || typeof r.code !== 'string' || typeof r.nom !== 'string' || !this.jeton()) return null;
        // Reprise d'un autre visiteur (autre compte sur l'appareil, #532) ou expirée : effacée sans appel
        if (r.visiteur !== this.visiteurId() || Partie.repriseExpiree(r, Date.now())) {
            this.oublierReprise();
            return null;
        }
        return this.memeInteractif(r) ? r : null;
    }

    /** Partie gardée de cet interactif : celui de l'option `interactif`, sinon celui du lancement. @private */
    memeInteractif(r) {
        const contexte = this.api.contexte && this.api.contexte.interactif;
        return (this.entree(r.nom).interactif || (contexte && contexte.id) || null) === (r.interactif || null);
    }

    /**
     * Délai d'inactivité (s, #540) : option `inactivite`, sinon `x-navinum.retour.inactivite` du manifeste, sinon
     * {@link INACTIVITE_DEFAUT}. @returns {number} @private
     */
    delaiInactivite() {
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        const xn = manifeste && manifeste.configSchema && manifeste.configSchema['x-navinum'];
        const declare = this.options.inactivite ?? (xn && xn.retour && xn.retour.inactivite);
        const n = Number(declare);
        return declare !== null && declare !== undefined && declare !== '' && Number.isFinite(n) && n >= 0 ? n : INACTIVITE_DEFAUT;
    }

    /**
     * `?nvnouvelle=1` dans l'adresse (#540), pris en compte une seule fois pour la page (une autre partie de la page ne
     * quitte pas celle qui vient d'être créée). @private
     */
    nouvelleDemandee() {
        const m = this.api.multijoueur;
        if (!m || typeof m.nouvellePartieDemandee !== 'function' || m.nouvelleTraitee) return false;
        m.nouvelleTraitee = true;
        return m.nouvellePartieDemandee();
    }

    /**
     * Créateur seulement, dans le lobby (#426) : invite des joueurs présents, désignés par la clé que donne
     * `api.presence.visibles({ interactif })`. Chacun reçoit une invitation valable 10 minutes, qui lui réserve une
     * place (`etat.invitations`) ; celles qui attendent encore sont annulées au lancement.
     *
     * @param {string[]} cles - Clés des joueurs (`joueur.cle`), 20 au plus
     * @returns {Promise<{invites: number, indisponibles: number}>} Invitations envoyées, joueurs qui ne sont plus disponibles
     * @throws {NavinumAPIError} `NON_LEADER`, `PARTIE_DEMARREE`, `GROUPE_COMPLET` (pas assez de places),
     *         `JOUEUR_INDISPONIBLE` (aucun n'est encore là), `TROP_DE_REQUETES`
     */
    async inviter(cles) {
        if (this.courant.etape !== 'lobby') throw erreurs.creer('PARTIE_DEMARREE');
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const liste = (Array.isArray(cles) ? cles : []).filter(c => typeof c === 'string' && c);
        if (liste.length === 0) throw erreurs.creer('VALIDATION', 'Choisis au moins un joueur.');
        const res = await this.surveiller(this.api.sessions.inviter(this.courant.groupe, { cles: liste }, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return { invites: Number(res && res.invites) || 0, indisponibles: Number(res && res.indisponibles) || 0 };
    }

    /**
     * Créateur seulement, dans le lobby (#649) : QR code du lien d'invitation, à montrer à quelqu'un à côté, qui le
     * scanne et entre dans la partie. Les écrans communs ({@link Entree}) le proposent déjà.
     *
     * @returns {Promise<{lien: string, image: string}>} `image` : à donner au `src` d'une image
     * @throws {NavinumAPIError} `NON_LEADER`, `PARTIE_DEMARREE`, `ETAPE_INACCESSIBLE` (partie injouable depuis un autre
     *         appareil : borne, exposition terminée), `TROP_DE_REQUETES`
     * @example
     * const { image } = await partie.qrInvitation();
     * document.querySelector('#qr').src = image;
     */
    async qrInvitation() {
        if (this.courant.etape !== 'lobby') throw erreurs.creer('PARTIE_DEMARREE');
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        return this.surveiller(this.api.sessions.invitationQr(this.courant.groupe, this.joueur()));
    }

    /**
     * Accepte une invitation nominative reçue (#426, {@link Invitations}) : le joueur entre dans la partie, à la place
     * qui lui était réservée (comme {@link Partie#rejoindreParCode}).
     *
     * @param {string} id - Identifiant de l'invitation (`invitation.id`)
     * @param {string} nom - Nom du joueur
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `INVITATION_INTROUVABLE` (expirée, annulée au lancement), `NOM_DEJA_PRIS`, `EXCLU`,
     *         `JEU_OUVERT_AILLEURS`…
     */
    async accepterInvitation(id, nom) {
        const n = typeof nom === 'string' ? nom.trim() : '';
        if (!n) throw erreurs.creer('VALIDATION', 'Entre ton nom.');
        if (!id) throw erreurs.creer('INVITATION_INTROUVABLE');
        if (!this.jeton()) throw erreurs.creer('NON_IDENTIFIE', 'Identifie-toi pour jouer.');
        await this.quitterPour({ garderFinie: false });

        return this.dansCetOnglet(async () => {
            const data = await this.versSonEtape(`invitation:${id}`, () => this.api.sessions.accepterInvitation(id, this.entree(n), { visiteurToken: this.jeton() }));
            return this.entrer(data, n, data && data.sessionId);
        });
    }

    /**
     * Hôte seulement, dans le lobby (#105) : renomme un groupe privé et/ou règle les options du groupe (durée,
     * thème… libres : objet JSON de 4 000 caractères au plus), publiées à tous les joueurs (`etat.options`).
     *
     * Niveau de difficulté (#572, jeu qui déclare `x-navinum.difficultes`) : `difficulte` et `figer` règlent le niveau de
     * la partie (`etat.difficulte`), **aussi une fois la partie démarrée**, tant qu'il n'est pas figé ; après le départ,
     * ils s'envoient sans autre réglage. Le lancement de la première épreuve fige le niveau de lui-même.
     *
     * @param {Object} reglages
     * @param {string} [reglages.nomGroupe] - Nouveau nom (groupe privé ; celui d'un groupe public ne change pas)
     * @param {(Object|null)} [reglages.options] - Options du groupe (remplacent les précédentes ; null les efface)
     * @param {boolean} [reglages.ouverte] - Partie ouverte aux autres visiteurs (#499), ou refermée ; l'hôte doit avoir un
     *        compte et se montrer aux autres (`PROFIL_CACHE` sinon)
     * @param {string} [reglages.difficulte] - `id` d'un niveau proposé (`api.difficultes.proposes()`)
     * @param {boolean} [reglages.figer] - true : le niveau ne change plus (sans effet s'il est déjà figé)
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `PARTIE_DEMARREE`, `VALIDATION`, `SESSION_INVALIDE`, `PROFIL_CACHE` ; niveau :
     *         `DIFFICULTE_INVALIDE` (non proposé, ou jeu sans niveaux), `DIFFICULTE_FIGEE`, `PARTIE_TERMINEE`
     * @example
     * await partie.regler({ difficulte: 'niveau-2' });               // chaque joueur le voit dans etat.difficulte
     * await partie.regler({ difficulte: 'niveau-2', figer: true });  // choisi et fixé
     */
    async regler(reglages = {}) {
        const groupe = {
            ...(typeof reglages.nomGroupe === 'string' ? { nom: reglages.nomGroupe } : {}),
            ...('options' in reglages ? { options: reglages.options } : {}),
            ...(reglages.ouverte !== undefined ? { ouverte: reglages.ouverte === true } : {}),
        };
        const niveau = {
            ...(reglages.difficulte !== undefined ? { difficulte: reglages.difficulte } : {}),
            ...(reglages.figer !== undefined ? { figer: reglages.figer } : {}),
        };
        if (this.courant.etape !== 'lobby') {
            // Après le départ, seul le niveau de difficulté se règle encore (#572)
            const niveauSeul = Object.keys(niveau).length > 0 && Object.keys(groupe).length === 0;
            if (niveauSeul && this.courant.etape === 'terminee') throw erreurs.creer('PARTIE_TERMINEE');
            if (!niveauSeul || this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_DEMARREE');
        }
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const data = { ...groupe, ...niveau };
        const res = await this.surveiller(this.api.sessions.reglages(this.courant.groupe, data, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return this.etat();
    }

    /**
     * Hôte seulement (#572) : fige le niveau de difficulté de la partie, par exemple quand il clique « Entrer » ; plus
     * personne ne le change ensuite. Raccourci de `regler({ figer: true })`, sans effet si le niveau est déjà figé. Inutile
     * avant une épreuve vérifiée par le serveur : son lancement fige le niveau.
     *
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `DIFFICULTE_INVALIDE` (jeu sans niveaux), `PARTIE_TERMINEE`
     */
    async figerDifficulte() {
        return this.regler({ figer: true });
    }

    /**
     * Hôte seulement, dans le lobby (#105) : exclut un joueur du groupe. Il ne peut plus y revenir ; de son côté, sa
     * partie passe à `hors` avec `exclu: true`.
     *
     * @param {string} joueur - Nom du joueur à exclure
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `PARTIE_DEMARREE`, `VALIDATION` (joueur inconnu, ou l'hôte lui-même)
     */
    async exclure(joueur) {
        if (this.courant.etape !== 'lobby') throw erreurs.creer('PARTIE_DEMARREE');
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const res = await this.surveiller(this.api.sessions.exclure(this.courant.groupe, { joueur }, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return this.etat();
    }

    /**
     * Lien d'invitation dans le groupe (#105) : l'adresse de la page avec le code (`?nvgroupe=<code>`), sans le jeton de
     * lancement (propre à ce joueur). L'invité qui l'ouvre lit le code par {@link Multijoueur#codeInvitation}. À
     * afficher, copier ou montrer en QR code.
     *
     * @param {string} [adresse] - Adresse de base (par défaut, celle de la page)
     * @returns {string|null} null hors d'un groupe ou sans adresse connue
     */
    lienInvitation(adresse) {
        const base = adresse || (typeof window !== 'undefined' && window.location ? window.location.href : null);
        if (!this.courant.code || !base) return null;
        const url = new URL(base);
        ['nv', PARAM_ENTREE, PARAM_NOUVELLE, PARAM_OUVERTE].forEach(p => url.searchParams.delete(p));
        url.searchParams.set(PARAM_INVITATION, this.courant.code);
        url.hash = '';
        return url.toString();
    }

    /**
     * Un seul onglet par jeu et par joueur (#506, module `Onglet`) : prend le verrou de ce jeu et de ce visiteur, puis
     * fait l'entrée `action`. Le verrou reste pris tant que la page est dans la partie (libéré par la sortie, ou par la
     * fermeture de la page) ; il est rendu tout de suite si l'entrée échoue ou ne mène à aucune partie.
     * Refus : l'état passe à `ailleurs: true` (#540, écran `ailleurs` des écrans communs). Avec `prendreLaMain`
     * (« Jouer dans cet onglet », {@link Partie#jouerIci}), le verrou est pris à l'autre onglet, qui se retire de la
     * partie ({@link Partie#ongletPerdu}).
     * @param {function(): Promise<*>} action
     * @param {{prendreLaMain?: boolean}} [options]
     * @returns {Promise<*>}
     * @throws {NavinumAPIError} `JEU_OUVERT_AILLEURS` : le même joueur est déjà dans une partie de ce jeu, dans un autre
     *         onglet de ce navigateur
     * @private
     */
    async dansCetOnglet(action, options = {}) {
        if (!this.liberationOnglet) {
            // Deux entrées en même temps dans cette page (double appui) : une seule demande du verrou, partagée
            if (!this.priseOnglet) {
                const contexte = this.api.contexte && this.api.contexte.interactif;
                const interactif = this.entree('').interactif || (contexte && contexte.id) || null;
                let liberation = null;
                const perdu = () => { if (liberation && this.liberationOnglet === liberation) this.ongletPerdu(); };
                this.priseOnglet = prendreOnglet(nomDuVerrou(interactif, this.visiteurId()), this.api.config.verrous, { prendreLaMain: options.prendreLaMain === true, perdu })
                    .then((l) => { liberation = l; return l; })
                    .finally(() => { this.priseOnglet = null; });
            }
            const liberer = await this.priseOnglet;
            if (!liberer) {
                // Ouvert dans un autre onglet (#540) : les écrans communs le disent et proposent d'y jouer ici
                if (this.courant.etape === 'hors' && !this.courant.ailleurs) this.changer({ ...this.courant, ailleurs: true });
                throw erreurs.creer('JEU_OUVERT_AILLEURS');
            }
            if (this.liberationOnglet !== liberer) {
                if (this.liberationOnglet) this.liberationOnglet();
                this.liberationOnglet = liberer;
            }
        }
        try {
            await this.departRetenu; // départ précédent pas encore envoyé (#637) : après l'entrée, il en retirerait le joueur
            return await action();
        } finally {
            if (this.courant.etape === 'hors') this.libererOnglet();
        }
    }

    /**
     * Un autre onglet a pris la main sur la partie (« Jouer dans cet onglet », #540) : cette page se retire sans quitter
     * la partie côté serveur (le joueur y continue ailleurs) ni effacer la reprise ; état initial avec `ailleurs: true`,
     * puis rechargement de la page (sauf option `retrait: 'etat'`).
     * @private
     */
    ongletPerdu() {
        this.liberationOnglet = null;
        if (this.courant.etape === 'hors') {
            if (!this.courant.ailleurs) this.changer({ ...this.courant, ailleurs: true });
            return;
        }
        this.api.tempsReel.journal.noter('partie.ailleurs', {});
        this.sortir({ ailleurs: true });
        // Le jeu en était peut-être en pleine partie, sur ses propres écrans : rechargée, la page n'entre plus dans la
        // partie (JEU_OUVERT_AILLEURS) et les écrans communs affichent `ailleurs`
        if (this.options.retrait !== 'etat' && typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
            window.location.reload();
        }
    }

    /**
     * Le jeu est-il ouvert dans un autre onglet de ce navigateur pour ce joueur (#540) ? Vrai après une entrée refusée
     * (`JEU_OUVERT_AILLEURS`) ou quand un autre onglet a pris la main ; faux de nouveau à l'entrée dans une partie.
     * Équivaut à `etat().ailleurs`.
     * @returns {boolean}
     */
    ouverteAilleurs() {
        return this.courant.ailleurs === true;
    }

    /**
     * « Jouer dans cet onglet » (#540) : prend la main sur la partie jouée par ce joueur dans un autre onglet de ce
     * navigateur. L'autre onglet se retire (état `ailleurs: true`, sans quitter la partie côté serveur, puis page
     * rechargée sauf option `retrait: 'etat'`) et cette page y
     * revient, comme {@link Partie#reprendre} avec `forcer` ; partie d'une autre étape : la page reste ici (0.126.1). Sans partie à reprendre, l'autre onglet se retire quand
     * même et null est renvoyé (le joueur choisit alors une partie ici).
     * @returns {Promise<EtatPartie|null>}
     * @throws {NavinumAPIError} `RESEAU`, `TROP_DE_TENTATIVES`…
     */
    async jouerIci() {
        if (this.courant.etape !== 'hors') return this.etat();
        const etat = await this.dansCetOnglet(() => this.reprendre({ forcer: true, conduire: false }), { prendreLaMain: true });
        if (!etat && this.courant.ailleurs) this.changer({ ...this.courant, ailleurs: false });
        return etat;
    }

    /** Rend le verrou « un seul onglet » (#506), s'il est tenu. @private */
    libererOnglet() {
        const liberer = this.liberationOnglet;
        this.liberationOnglet = null;
        if (liberer) liberer();
    }

    /**
     * Corps commun de l'entrée dans un groupe : nom, jeton de lancement éventuel (`api.launch()`, le serveur impose
     * le nombre maximum de joueurs du parcours), interactif en mode autonome (le serveur y lit la configuration). La page
     * dit toujours d'où elle vient (#591) : sans lancement ni option `interactif`, celui de son manifeste.
     * @private
     */
    entree(nom) {
        const launchToken = this.api.contexte ? this.api.contexte.token : undefined;
        const manifeste = this.api.configuration && this.api.configuration.manifest;
        const interactif = (typeof this.options.interactif === 'function' ? this.options.interactif() : this.options.interactif)
            || (!launchToken && manifeste && manifeste.id) || undefined;
        return { playerName: nom, launchToken, interactif };
    }

    /**
     * Entrée dans le lobby après la réponse du serveur : état, canal privé, départ à la fermeture de la page.
     * @private
     */
    entrer(data, nom, groupe) {
        if (!data || !data.session || !Array.isArray(data.session.players)) {
            throw erreurs.creer('SERVEUR', 'Réponse inattendue du serveur.');
        }
        Object.assign(this, { refus: null, refusOuverte: null, entreeRefusee: false, retourPropose: false, equipierPrevenu: null });
        const g = data.sessionId || data.session.id || groupe;
        this.quitterFinie(g);
        this.revision = Partie.revisionDe(data.session); // les états suivants de ce groupe se comparent à celui-ci (#624)
        // Partie = interactif + groupe (#146) : l'interactif retenu par le serveur est repassé aux appels suivants
        this.interactifPartie = data.session.interactif || null;
        // Signaux (#255) : rythme permis par le serveur pour ce groupe
        const intervalle = data.session.signaux && data.session.signaux.intervalle;
        this.intervalleSignaux = Number.isInteger(intervalle) && intervalle > 0 ? intervalle : INTERVALLE_SIGNAUX_DEFAUT;
        this.reglagesPartie = data.session.reglages || null;
        this.lireRetour(data.session);
        // Messages vocaux (#265) : permis ou non, durée maximale (le serveur les recontrôle à chaque envoi)
        const vocal = data.session.vocal;
        this.reglagesVocalConnus = {
            actif: !(vocal && vocal.actif === false),
            duree: vocal && Number.isInteger(vocal.duree) && vocal.duree > 0 ? vocal.duree : DUREE_VOCAL_DEFAUT,
        };
        this.revientEnPartie = data.session.status === 'playing';
        this.changer({ ...ETAT_INITIAL, etape: 'lobby', groupe: g, moi: nom, reprise: data.session.status === 'playing', ...this.depuisSession(data.session, nom) });
        // Retour dans une partie déjà lancée (#276) : tout de suite en cours, sans attendre la relecture
        if (data.session.status && data.session.status !== 'lobby') this.recevoir(data.session);
        this.revientEnPartie = false;
        // Journal temps réel du navigateur (#425) : envoyé à cette partie tant qu'on y est
        const journal = this.api.tempsReel.journal;
        this.arrets.push(journal.suivrePartie({ groupe: g, interactif: this.interactifPartie, visiteurToken: () => this.jeton() }));
        journal.noter('partie.entree', { statut: data.session.status || null, temps_reel: Boolean(data.mercure) });
        this.arrets.push(this.suivre(g, nom, data.mercure));
        // Page fermée ou rechargée : départ « pour revenir » (le joueur d'une partie en cours garde sa place, #276)
        this.arrets.push(this.api.sessions.quitterEnPartant(g, { playerName: nom, revenir: true }, { visiteurToken: () => this.jeton(), interactif: this.interactifPartie }));
        this.arrets.push(this.garderPourRevenir());
        return this.etat();
    }

    /**
     * Délai de retour donné par le serveur (#276) : celui du groupe, puis, au lancement par un seul joueur, celui de sa partie
     * (#809) ; à plusieurs, dans une partie en cours, celui de la place gardée tant qu'un coéquipier est là (#842). Changé en cours de route : noté tout de suite sur l'appareil, une page tuée sans prévenir ne le ferait plus.
     * @private
     */
    lireRetour(session) {
        const retour = session && session.retour;
        if (!retour || typeof retour !== 'object') return;
        const delai = Number.isInteger(retour.delai) && retour.delai >= 0 ? retour.delai : null;
        const seul = retour.seul === true;
        const equipe = session.status === 'playing' && delai !== 0 && Number.isInteger(retour.equipe) && retour.equipe > 0 ? retour.equipe : null;
        if (delai === this.delaiRetour && seul === this.gardeeSeul && equipe === this.delaiEquipe) return;
        this.delaiRetour = delai;
        this.delaiEquipe = equipe;
        this.gardeeSeul = seul;
        if (this.noterReprise) this.noterReprise();
    }

    /**
     * Réglages gardés par le serveur au lancement (#821) : leur clé est notée tout de suite sur l'appareil, pour qu'une page
     * rechargée en pleine partie les retrouve. @private
     */
    lireReglages(session) {
        const cle = (session && session.reglages) || null;
        if (cle === this.reglagesPartie) return;
        this.reglagesPartie = cle;
        if (this.noterReprise) this.noterReprise();
    }

    /** Efface la partie gardée : elle ne sera pas reprise, la page repasse aux réglages du moment (#821). @private */
    oublierReprise() {
        this.reprise.effacer();
        if (this.courant.etape === 'hors') this.api.configuration?.noterPartie(false);
    }

    /**
     * Retour (#276) : garde la partie sur l'appareil (groupe, libellé, interactif ; jamais en mode borne), note l'heure
     * du départ quand la page se ferme, et revient seul quand le navigateur restaure la page (retour arrière).
     * @returns {function(): void} Arrêt (sortie du groupe)
     * @private
     */
    garderPourRevenir() {
        const memoriser = !this.api.auth || this.api.auth.memoriser !== false;
        const noter = (parti) => {
            if (!memoriser || !this.courant.code || !this.courant.moi || this.courant.etape === 'hors') return;
            // Session perdue (#671) : la reprise déjà notée reste celle de son joueur, qui la retrouve en se reconnectant
            if (this.api.auth && !this.visiteurId()) return;
            const maintenant = Date.now();
            this.reprise.ecrire({
                code: this.courant.code, groupe: this.courant.groupe, nom: this.courant.moi, interactif: this.interactifPartie || null,
                visiteur: this.visiteurId(), delai: this.delaiRetour, ...(this.gardeeSeul ? { seul: true } : {}),
                ...(this.delaiEquipe ? { equipe: this.delaiEquipe } : {}),
                ...(this.reglagesPartie ? { reglages: this.reglagesPartie } : {}), vu: maintenant, ...(parti ? { parti: maintenant } : {}),
            });
        };
        noter(false);
        this.noterReprise = () => noter(false);
        // Dernière activité (#532) : notée régulièrement tant que la page vit (minuteries gelées page cachée ou tuée)
        const delai = Number.isFinite(this.delaiRetour) ? this.delaiRetour : DELAI_RETOUR_DEFAUT;
        const minuterie = setInterval(() => noter(false), Math.max(5000, Math.min(ACTIVITE_REPRISE, delai * 500)));
        if (minuterie && typeof minuterie.unref === 'function') minuterie.unref(); // Node (tests) : ne retient pas le processus
        if (typeof window === 'undefined' || !window.addEventListener) return () => clearInterval(minuterie);
        const surDepart = () => noter(true);
        const surRetour = (ev) => { if (ev && ev.persisted) this.revenirSurPlace(); };
        window.addEventListener('pagehide', surDepart);
        window.addEventListener('pageshow', surRetour);
        return () => {
            clearInterval(minuterie);
            window.removeEventListener('pagehide', surDepart);
            window.removeEventListener('pageshow', surRetour);
        };
    }

    /** Identifiant du visiteur connecté (lien de la reprise, #532), ou null. @private */
    visiteurId() {
        const joueur = this.api.auth && this.api.auth.joueur();
        return (joueur && joueur.id) || null;
    }

    /**
     * Reprise expirée (#532) : délai de retour écoulé depuis le départ noté, sinon depuis la dernière activité notée ;
     * une reprise sans aucune date (gardée avant #532) l'est toujours. Place gardée par l'équipe (#842) : son délai, plus long.
     * @param {Object} r - Reprise lue sur l'appareil
     * @param {number} maintenant - Heure (ms)
     * @returns {boolean}
     * @private
     */
    static repriseExpiree(r, maintenant) {
        return Partie.inactiveDepuis(r, maintenant) > Math.max(Partie.delaiDe(r), Number.isFinite(r.equipe) ? r.equipe : 0) * 1000;
    }

    /** Délai de retour (s) d'une partie gardée sur l'appareil. @private */
    static delaiDe(r) {
        return Number.isFinite(r.delai) ? r.delai : DELAI_RETOUR_DEFAUT;
    }

    /**
     * Temps (ms) depuis le départ noté, sinon depuis la dernière activité notée ; infini sans aucune date.
     * @private
     */
    static inactiveDepuis(r, maintenant) {
        const depuis = Number.isFinite(r.parti) ? r.parti : r.vu;
        return Number.isFinite(depuis) ? maintenant - depuis : Infinity;
    }

    /**
     * Page restaurée par le navigateur après un départ « pour revenir » (#276) : le joueur reprend sa place sans quitter
     * la partie côté page. Jamais bloquant.
     * @private
     */
    revenirSurPlace() {
        const { code, moi, groupe } = this.courant;
        if (!code || !moi || this.courant.etape === 'hors') return;
        this.api.sessions.rejoindreParCode(code, { ...this.entree(moi), reprendre: true }, this.joueur())
            .then(res => { if (res && res.session && this.courant.groupe === groupe) this.recevoir(res.session); })
            .catch(error => {
                this.api.config.log('Retour dans la partie impossible', error);
                this.constaterFermeture(error, groupe);
            });
    }

    /**
     * Démarre la partie (leader seulement). Le leader passe tout de suite à `en_cours` ; si le serveur
     * refuse, il revient au lobby et l'erreur est levée.
     * @param {string} [variante] - Variante choisie (thème, scène, niveau…), reprise par tous les joueurs
     * @param {Object} [options={}]
     * @param {string} [options.epreuve] - Éléments secrets à trouver (pointeur dans la configuration, ex.
     *        `/scenes/0/zones` ou `/niveaux/2/elements`) ; le serveur fixe le total, le mode, les essais et l'échéance
     *        d'après la configuration et vérifie les réponses ({@link Partie#verifier})
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `VALIDATION`…
     */
    async demarrer(variante, options = {}) {
        if (this.courant.etape !== 'lobby') throw erreurs.creer('PARTIE_DEMARREE');
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const v = variante ?? null;
        // Démarrage local (optimiste) : la part (#257) n'existe qu'une fois la partie démarrée par le serveur
        this.demarrageLocal = true;
        this.lancer(v);
        this.demarrageLocal = false;
        try {
            const res = await this.surveiller(this.api.sessions.start(this.courant.groupe, { variante: v, ...(options.epreuve ? { epreuve: options.epreuve } : {}) }, this.joueur()));
            if (res && res.session) this.recevoir(res.session);
            this.relirePart();
        } catch (error) {
            if (!erreurs.est(error, 'PARTIE_DEMARREE')) {
                this.changer({ ...this.courant, etape: 'lobby', variante: null, objectif: null, debut: null });
                throw error;
            }
        }
        return this.etat();
    }

    /**
     * Partie sans épreuve : bonne réponse, +1 point (envoyé au serveur). Atteindre l'objectif fait gagner la partie.
     * Avec une épreuve, utiliser {@link Partie#verifier} (le serveur refuse les points déclarés, `SCORE_REFUSE`).
     *
     * Avec `options.bot` (#332) : le point va au bot de cet identifiant, animé par cette page ({@link Partie#bots}) ;
     * s'il atteint l'objectif, il gagne la partie.
     *
     * Le serveur n'accepte que le score suivant. Si un envoi s'est perdu (réseau), il refuse le point d'après : la librairie
     * relit alors son score et lui renvoie les points manquants, un par un (#628). S'il les refuse encore, c'est son score
     * qui vaut, et `etat.score` peut redescendre.
     * @param {Object} [options={}]
     * @param {string} [options.bot] - Identifiant du bot qui marque
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_AUTORISE` : bot inconnu ou animé par un autre appareil
     */
    async marquerPoint(options = {}) {
        if (this.courant.etape !== 'en_cours') return this.etat();
        if (options.bot !== undefined) return this.marquerPointBot(options.bot);
        const score = this.courant.score + 1;
        const joueurs = this.courant.joueurs.map(j => (j.moi ? { ...j, score } : j));
        const gagne = this.courant.objectif !== null && score >= this.courant.objectif;
        this.changer({
            ...this.courant, score, joueurs,
            ...(gagne ? { etape: 'terminee', gagnant: this.courant.moi, victoire: true } : {}),
        });
        this.surveiller(this.api.sessions.updateScore(this.courant.groupe, { score }, this.joueur()))
            .catch(error => this.scoreNonEnregistre(error));
        return this.etat();
    }

    /**
     * Point refusé par le serveur : un envoi précédent s'est perdu, ou est arrivé après celui-ci. Un seul recalage à la
     * fois par joueur ou bot : il tient compte des points marqués pendant qu'il travaille.
     * @private
     */
    scoreNonEnregistre(error, bot) {
        this.api.config.log('Score non enregistré', error);
        const cle = bot ?? '';
        if (!erreurs.est(error, 'SCORE_REFUSE') || this.recalages.has(cle)) return;
        this.recalages.add(cle);
        this.recalerScore(bot)
            .catch(e => this.api.config.log('Score non recalé', e)) // réseau : le prochain point refusé recommence
            .then(() => this.recalages.delete(cle));
    }

    /**
     * Recale le score sur celui du serveur (#628), seul juge : chaque point manquant lui est proposé à son tour. Un point
     * refusé alors que son score n'a pas bougé depuis la lecture l'est pour de bon : le score local redescend.
     * @private
     */
    async recalerScore(bot) {
        const { groupe, moi } = this.courant;
        const local = () => (bot === undefined ? this.courant.score : (this.courant.joueurs.find(j => j.bot && j.id === bot) || { score: 0 }).score);
        const lire = async () => {
            const { session } = await this.surveiller(this.api.sessions.get(groupe, this.joueur()));
            const joueur = ((bot === undefined ? session.players : session.bots) || []).find(j => (bot === undefined ? j.name === moi : j.id === bot));
            return joueur && session.status === 'playing' && !session.epreuve ? joueur.score || 0 : null;
        };
        let score = await lire();
        while (score !== null && this.courant.groupe === groupe && score < local()) {
            try {
                await this.surveiller(this.api.sessions.updateScore(groupe, { score: score + 1, ...(bot === undefined ? {} : { bot }) }, this.joueur()));
                score += 1;
            } catch (error) {
                if (!erreurs.est(error, 'SCORE_REFUSE')) throw error;
                const relu = await lire();
                if (relu === score && this.courant.groupe === groupe) this.fixerScore(relu, bot);
                score = relu;
            }
        }
    }

    /** Score du joueur (ou d'un bot) remplacé par celui du serveur, même plus bas (#628). @private */
    fixerScore(score, bot) {
        const joueurs = this.courant.joueurs.map(j => ((bot === undefined ? j.moi : j.bot && j.id === bot) ? { ...j, score } : j));
        this.changer({ ...this.courant, joueurs, ...(bot === undefined ? { score } : {}) });
    }

    /** @private */
    marquerPointBot(id) {
        const bot = this.courant.joueurs.find(j => j.bot && j.pilote && j.id === id);
        if (!bot) throw erreurs.creer('NON_AUTORISE', 'Ce robot n’est pas animé par cet appareil.');
        const score = bot.score + 1;
        const joueurs = this.courant.joueurs.map(j => (j === bot ? { ...j, score } : j));
        const gagne = this.courant.objectif !== null && score >= this.courant.objectif;
        this.changer({
            ...this.courant, joueurs,
            ...(gagne ? { etape: 'terminee', gagnant: bot.nom, victoire: false } : {}),
        });
        this.surveiller(this.api.sessions.updateScore(this.courant.groupe, { score, bot: id }, this.joueur()))
            .catch(error => this.scoreNonEnregistre(error, id));
        return this.etat();
    }

    /**
     * Bots que cette page doit animer (#332) : le serveur en ajoute un au départ d'une partie d'un seul joueur quand
     * l'interactif le déclare (`x-navinum.bot`, mode `navigateur`) ; l'appareil de ce joueur le fait jouer (le
     * « cerveau » du bot est dans l'interactif) et seul lui peut marquer ou signaler en son nom. Vide sans bot.
     * Tous les bots de la partie sont aussi dans `etat.joueurs` (`bot: true`).
     * @returns {BotPartie[]}
     * @example
     * partie.onChange(etat => {
     *     for (const bot of partie.bots()) cerveau.animer(bot.id, bot.nom, bot.niveau);
     * });
     * // Le bot a capturé une zone : un point à son nom, et sa position aux autres pages
     * partie.marquerPoint({ bot: bot.id });
     * partie.signaler('position', { x, y }, { bot: bot.id });
     */
    bots() {
        return this.courant.joueurs.filter(j => j.bot && j.pilote)
            .map(j => ({ id: j.id, nom: j.nom, niveau: j.niveau, score: j.score }));
    }

    /**
     * Arbitre de l'équipe (#369) : le joueur dont l'appareil fait les tâches communes (départ, fin du temps, clôture
     * d'un vote…), pour qu'elles ne soient faites qu'une fois. Premier joueur humain présent dans l'ordre de la partie
     * (jamais un bot, jamais un joueur parti ; le joueur de cette page compte toujours comme présent) : le même sur tous
     * les appareils. À relire à chaque `onChange` : quand l'arbitre ferme sa page, le suivant prend la main.
     * Page cachée pendant la partie (veille, autre application, #441) : elle quitte la présence et n'est plus l'arbitre,
     * ni pour les autres ni pour elle-même ; revenue, elle ne le redevient qu'une fois l'état de la session et l'état
     * partagé relus (sinon elle referait une tâche déjà faite par son remplaçant). Le jeu doit donc passer par cette
     * méthode, pas par le calcul pur `NavinumAPI.equipe.arbitre(joueurs, presents, moi)`, qui ignore ce retrait.
     * @returns {string|null} Nom de l'arbitre, null hors d'un groupe
     * @example
     * partie.onChange(etat => {
     *     if (partie.arbitre() === etat.moi && tempsEcoule()) terminerPourTous();
     * });
     */
    arbitre() {
        if (this.courant.etape === 'hors') return null;
        const { joueurs, presents, moi } = this.courant;
        if (this.retrait) return presentsDe(joueurs, presents, moi).find(nom => nom !== moi) ?? null;
        return arbitre(joueurs, presents, moi);
    }

    /**
     * Envoi et réception des positions des joueurs (#369, voir {@link Positions}) : n'envoie que ce qui change, un
     * battement à l'arrêt, tout de nouveau quand un joueur arrive. Une par type de signal ; `arreter()` quand le jeu
     * n'en a plus besoin.
     * @param {Object} [options]
     * @param {string} [options.type='position'] - Type du signal
     * @param {number} [options.battement=5000] - Renvoi à l'arrêt (ms), 0 : jamais
     * @returns {Positions}
     * @example
     * const positions = partie.positions({ battement: 3000 });
     * positions.onPosition(({ joueur, donnees }) => placer(joueur, donnees));
     * positions.envoyer({ x: perso.x, y: perso.y });              // à chaque image : ne part que si ça change
     * positions.envoyer({ x: bot.x, y: bot.y }, { bot: bot.id }); // bot animé par cette page
     */
    positions(options = {}) {
        return new Positions(this, options);
    }

    /**
     * Épreuve : propose une réponse, vérifiée par le serveur (le navigateur ne connaît jamais le secret). Juste : +1 au
     * score tenu par le serveur. Les réponses fausses sont comptées (`erreurs`).
     *
     * - sans `element` : la réponse vaut pour n'importe quel élément (ex. un point `{ x, y }` dans une image) ;
     * - avec `element` : elle vise cet élément (ex. la réponse à l'élément de rang 2) ; une fois les essais épuisés,
     *   l'élément est réglé pour le joueur.
     *
     * `element` est obligatoire quand chaque joueur a ses propres essais ou son propre temps par élément (`partage: false`
     * avec `essais` ou `limite`, #590) : sans lui, `VALIDATION`, et la réponse ne compte ni erreur ni essai.
     *
     * `revele` : champs publics de l'élément (`x-navinum.revele`), donnés une fois l'élément réglé pour le joueur
     * (trouvé, ou essais épuisés) ; dans une épreuve partagée, ils sont aussi révélés à tout le groupe (`epreuve.resolus`).
     *
     * @param {*} reponse - Réponse du joueur (null : pas de réponse, ex. temps écoulé)
     * @param {Object} [options={}]
     * @param {number} [options.element] - Rang de l'élément visé
     * `debloques` (#256) : rangs des éléments que cette réponse ouvre pour le joueur (dépendances de l'épreuve).
     * `attente` (#258) : pour un élément conjoint, état des activations ({@link AttenteEpreuve}) ; tant que
     * `attente.prets < attente.requis`, la réponse est juste mais l'élément n'est pas encore trouvé (`revele: null`).
     * Null pour un élément ordinaire.
     *
     * Temps limité par élément (#586, `x-navinum.epreuve.limite`) : une réponse arrivée après le
     * temps et la tolérance est refusée (`TEMPS_ECOULE`) et l'élément est réglé sans point, comme avec
     * `verifier(null, { element })` ; ce que le verdict aurait révélé est dans `erreurs.decrire(err).details.revele`.
     * Élément dont le serveur ne connaît pas le début (appel à {@link Partie#commencerElement} perdu ou encore en route) :
     * la librairie le commence, puis renvoie la réponse.
     *
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null), debloques: number[], attente: (AttenteEpreuve|null)}>}
     * @throws {NavinumAPIError} `PARTIE_TERMINEE` (temps écoulé), `VALIDATION` (élément hors partie, ou absent alors qu'il est obligatoire), `VERROUILLE`
     *         (élément visé encore verrouillé), `TEMPS_ECOULE` (réponse trop tard pour cet élément), `CONFLIT`…
     */
    async verifier(reponse, options = {}) {
        if (this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_TERMINEE');
        const data = { reponse: reponse ?? null, ...(Number.isInteger(options.element) ? { element: options.element } : {}) };
        const envoyer = () => this.surveiller(this.api.sessions.verifier(this.courant.groupe, data, this.joueur()));
        let res;
        try {
            res = await envoyer().catch(async (err) => {
                if (!Number.isInteger(data.element) || !erreurs.est(err, 'ELEMENT_NON_COMMENCE')) throw err;
                await this.commencerElement(data.element);
                return envoyer();
            });
        } catch (err) {
            // Réponse trop tardive (#586) : l'élément est réglé, l'état de la partie a avancé
            if (erreurs.est(err, 'TEMPS_ECOULE') && err.body && err.body.session) this.recevoir(err.body.session);
            throw err;
        }
        if (res && res.session) this.recevoir(res.session);
        return { juste: Boolean(res && res.juste), deja: Boolean(res && res.deja), index: res ? res.index ?? null : null, revele: res ? res.revele ?? null : null, debloques: res && Array.isArray(res.debloques) ? res.debloques : [], attente: res && res.attente ? this.attente(res.attente) : null };
    }

    /**
     * Suit les activations des éléments conjoints (#258) : appelé à chaque activation d'un joueur du groupe (la nôtre
     * comprise, `moi: true`), publiée par le serveur (`epreuve.attente`). L'élément est trouvé quand `prets` atteint
     * `requis` (l'état de la partie suit, comme pour toute réponse juste).
     * @param {function(AttenteEpreuve): void} callback
     * @returns {function(): void} Fonction de désabonnement
     * @example
     * partie.onAttente(({ index, prets, requis, expire }) => {
     *     if (prets < requis) levier(index).clignoter(api.horloge.restant(expire));   // « Il faut actionner l'autre ! »
     * });
     */
    onAttente(callback) {
        this.ecouteursAttente.push(callback);
        return () => { this.ecouteursAttente = this.ecouteursAttente.filter(c => c !== callback); };
    }

    /** Attente reçue du serveur, normalisée (null si mal formée). @private */
    attente(d) {
        if (!d || !Number.isInteger(d.index) || !Number.isInteger(d.prets) || !Number.isInteger(d.requis)) return null;
        const joueur = typeof d.joueur === 'string' ? d.joueur : null;
        const joueurs = Array.isArray(d.joueurs) ? d.joueurs.filter(j => typeof j === 'string') : [];
        return { index: d.index, joueur, prets: d.prets, requis: d.requis, joueurs, compte: d.compte !== false, expire: Number.isFinite(d.expire) ? d.expire : null, moi: joueur !== null && joueur === this.courant.moi };
    }

    /** @private */
    recevoirAttente(d) {
        const attente = this.attente(d);
        if (!attente) return;
        for (const ecouteur of this.ecouteursAttente) {
            try { ecouteur(attente); } catch (e) { /* un écouteur ne bloque pas la partie */ }
        }
    }

    /**
     * Épreuve : demande un indice, compté par le serveur (`indices` du joueur). Deux formes :
     * - **texte** (#259) : l'élément porte une liste secrète d'indices (`indices`), révélés un par un, jamais avant
     *   la demande → `{ texte, rang, reste, index }` (`rang` : 1 pour le premier ; `reste` : combien il en reste).
     *   Indices d'équipe (`x-navinum.epreuve.indices.equipe`, épreuve partagée) : progression commune, textes révélés
     *   dans `etat.epreuve.indices` (rang de l'élément → `[{ texte, joueur, a, reste }]`, `reste` : indices encore
     *   disponibles après celui-ci, 0 : plus d'indice pour toute l'équipe) ;
     * - **zone** (comparateur `zone`) : zone élargie autour d'un élément pas encore trouvé → `{ x, y, r, index }`.
     *
     * Sans `element` : zone élargie si possible, sinon l'indice texte suivant du premier élément non réglé qui en a.
     * @param {number} [element] - Rang de l'élément visé
     * @returns {Promise<({texte: string, rang: number, reste: number, index: number}|{x: number, y: number, r: number, index: number})>}
     * @throws {NavinumAPIError} `CONFLIT` (plus d'indice, élément déjà réglé ou sans indice), `VERROUILLE`,
     *         `VALIDATION` (élément hors partie), `PARTIE_TERMINEE`
     * @example
     * const { texte, rang, reste } = await partie.indice(2);
     * bulle.afficher(`Indice ${rang} : ${texte}`); boutonIndice.disabled = reste === 0;
     */
    async indice(element) {
        const res = await this.surveiller(this.api.sessions.indice(this.courant.groupe, Number.isInteger(element) ? { element } : {}, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return res.indice;
    }

    /**
     * Épreuve : **passe** des éléments (#345, `x-navinum.epreuve.passer`) : ils sont réglés sans point, pour tout le
     * groupe dans une épreuve partagée (`etat().epreuve.passes`), sinon pour ce joueur seul. Un élément passé n'est
     * jamais trouvé (épreuve coopérative : le groupe ne gagne pas s'il en a passé). L'épreuve se termine quand tous les
     * éléments joués sont trouvés ou passés. Une activité (#850) se passe toujours, même sans cette option, dès que les
     * éléments d'avant sont réglés. Ex. : à la fin du temps d'une manche, passer les éléments restants du lot.
     *
     * @param {number[]} rangs - Rangs des éléments à passer (ceux déjà réglés sont ignorés)
     * @returns {Promise<{passes: number[], revele: Object<string, Object>}>} `passes` : éléments réglés par cet appel ;
     *          `revele` : rang → champs publics de chaque élément passé (`x-navinum.revele`)
     * @throws {NavinumAPIError} `VALIDATION` (liste vide ou mal formée, élément hors partie), `CONFLIT` (option
     *         absente), `VERROUILLE`, `PARTIE_TERMINEE`
     * @example
     * // Temps écoulé pour ce lot : les éléments non trouvés sont passés, on montre leurs fiches
     * const restants = etat.epreuve.lots[manche].elements.filter(i => !trouves.includes(i));
     * const { revele } = await partie.passer(restants);
     */
    async passer(rangs) {
        if (!Array.isArray(rangs) || !rangs.length || !rangs.every(Number.isInteger)) throw erreurs.creer('VALIDATION', 'Éléments à passer : une liste de rangs est attendue.');
        if (this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_TERMINEE');
        const res = await this.surveiller(this.api.sessions.passer(this.courant.groupe, { elements: rangs }, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return { passes: res && Array.isArray(res.passes) ? res.passes : [], revele: res && res.revele && typeof res.revele === 'object' ? res.revele : {} };
    }

    /**
     * Épreuve : le joueur a **réussi une activité** (#850, `x-navinum.epreuve.activite`) : un élément qui se joue dans le
     * navigateur (jeu d'adresse, manipulation…), sans réponse à trouver. Le serveur ne juge pas la partie ; il contrôle que
     * les éléments d'avant sont réglés, qu'un essai a commencé ({@link Partie#commencerElement}, au début de chaque essai) et
     * qu'il a duré au moins `dureeMin`. Réussite plus rapide, ou début perdu en route : la promesse attend le temps qui
     * manque, puis renvoie la réussite. Essai perdu : rien à envoyer. Abandon : {@link Partie#passer}, toujours permis.
     *
     * @param {number} element - Rang de l'activité
     * @returns {Promise<{juste: boolean, deja: boolean, index: (number|null), revele: (Object|null), debloques: number[], attente: null}>}
     *          comme {@link Partie#verifier} ; `deja` : un coéquipier l'avait déjà réussie, ou passée
     * @throws {NavinumAPIError} `VERROUILLE` (un élément d'avant n'est pas réglé), `PARTIE_TERMINEE`, `VALIDATION`
     * @example
     * jeu.surDebut(() => partie.commencerElement(2).catch(() => {}));   // chaque essai
     * jeu.surReussite(async () => montrer((await partie.reussirActivite(2)).revele));
     */
    async reussirActivite(element) {
        if (!Number.isInteger(element)) throw erreurs.creer('VALIDATION', 'Activité réussie : un rang est attendu.');
        for (let essai = 1; ; essai += 1) {
            try {
                return await this.verifier(true, { element });
            } catch (err) {
                const reste = err && err.body ? err.body.attendre : null;
                if (essai >= 3 || !erreurs.est(err, 'TROP_TOT') || !Number.isFinite(reste)) throw err;
                await new Promise((suite) => { setTimeout(suite, Math.max(0, reste) + 50); });
            }
        }
    }

    /**
     * Épreuve : le joueur **commence** un élément (#566), à appeler au moment où le jeu le lui montre. Le serveur garde
     * l'heure du premier appel, par joueur et par élément ; un nouvel appel la rend inchangée : après un rechargement
     * ({@link Partie#reprendre}), un temps limité par élément reprend où il en était au lieu de repartir de zéro.
     *
     * Durée limite : déclarée dans le manifeste (`x-navinum.epreuve.limite`, #586), elle est dans `etat.epreuve.limite`
     * (secondes) et vaut aussi pour le serveur, avec une tolérance pour les réseaux lents ; sans déclaration, elle reste
     * l'affaire du jeu. Temps écoulé : `verifier(null, { element })`. `ecoule` est mesuré par le serveur : pas besoin
     * d'horloge synchronisée.
     *
     * Activité (#850) : à appeler au début de **chaque** essai, le temps repart de zéro ({@link Partie#reussirActivite}).
     *
     * @param {number} element - Rang de l'élément
     * @returns {Promise<{element: number, debut: number, ecoule: number}>} `debut` : heure du serveur (ms) ; `ecoule` :
     *          temps passé depuis (ms)
     * @throws {NavinumAPIError} `VALIDATION` (rang mal formé, élément hors partie), `VERROUILLE`, `PARTIE_TERMINEE`
     * @example
     * const { ecoule } = await partie.commencerElement(3);
     * chrono.demarrer(Math.max(0, 1000 * partie.etat().epreuve.limite - ecoule));   // même après un rechargement
     */
    async commencerElement(element) {
        if (!Number.isInteger(element)) throw erreurs.creer('VALIDATION', 'Élément à commencer : un rang est attendu.');
        if (this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_TERMINEE');
        const res = await this.surveiller(this.api.sessions.commencer(this.courant.groupe, { element }, this.joueur()));
        const debut = res && Number.isFinite(res.debut) ? res.debut : this.api.horloge.maintenant();
        return { element, debut, ecoule: res && Number.isFinite(res.ecoule) ? Math.max(0, res.ecoule) : 0 };
    }

    /**
     * Le joueur a fini sa part (ex. tous les éléments joués) ; le reste du groupe peut continuer.
     *
     * Partie aux **épreuves enchaînées** (#467, `etat.enchainement`) : réservé au leader, termine la partie pour tout le
     * groupe (le serveur termine d'abord l'épreuve en cours et décide de son résultat) ; tous passent à `terminee`.
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} épreuves enchaînées : `NON_LEADER`, `PARTIE_TERMINEE`
     */
    async terminer() {
        if (this.courant.etape !== 'en_cours') return this.etat();
        if (!this.courant.enchainement) {
            this.changer({ ...this.courant, etape: 'terminee' });
            return this.etat();
        }
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const res = await this.surveiller(this.api.sessions.terminer(this.courant.groupe, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return this.etat();
    }

    /**
     * Épreuves enchaînées (#467) : le leader lance l'épreuve suivante, dans la même partie. Les joueurs, la présence, les
     * signaux et l'état partagé restent ; trouvés, essais, indices, tirage et répartition repartent de zéro ; le rang
     * (`etat.epreuve.rang`) monte de 1 et l'épreuve terminée rejoint `etat.epreuves`. Tous les joueurs en sont prévenus
     * ({@link Partie#onEpreuve}).
     *
     * Gamification : chaque épreuve compte à part. Envoyez l'événement de fin d'épreuve (règle `scoreSession`) **avant**
     * de lancer la suivante : le serveur le juge sur l'épreuve en cours ou juste terminée.
     * @param {string} cle - Éléments de la nouvelle épreuve (pointeur dans la configuration, comme au démarrage)
     * @param {Object} [options={}]
     * @param {(string|number|null)} [options.variante] - Variante libre de la nouvelle épreuve (mission, manche…)
     * @returns {Promise<EtatPartie>}
     * @throws {NavinumAPIError} `NON_LEADER`, `EPREUVE_EN_COURS` (la précédente n'est pas finie),
     *         `ENCHAINEMENT_NON_DECLARE`, `PARTIE_TERMINEE`, `VALIDATION` (pointeur invalide)
     * @example
     * await api.gamification.evenement('epreuve.terminee', { groupe: etat.groupe });  // d'abord : score de cette épreuve
     * await partie.epreuveSuivante('/niveaux/1/elements', { variante: 'niveau-2' });
     */
    async epreuveSuivante(cle, options = {}) {
        if (typeof cle !== 'string' || !cle) throw erreurs.creer('VALIDATION', 'Épreuve suivante : pointeur des éléments attendu.');
        if (!this.courant.enchainement) throw erreurs.creer('ENCHAINEMENT_NON_DECLARE');
        if (this.courant.etape !== 'en_cours') throw erreurs.creer('PARTIE_TERMINEE');
        if (!this.courant.leader) throw erreurs.creer('NON_LEADER');
        const data = { epreuve: cle, ...(options.variante !== undefined ? { variante: options.variante } : {}) };
        const res = await this.surveiller(this.api.sessions.epreuve(this.courant.groupe, data, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return this.etat();
    }

    /**
     * Épreuves enchaînées (#467) : appelé à chaque nouvelle épreuve de la partie (rang différent du dernier connu, y
     * compris la première au démarrage et celle retrouvée après une reprise), avec l'état à jour.
     * @param {function(EtatPartie): void} callback
     * @returns {function(): void} Fonction de désabonnement
     * @example
     * partie.onEpreuve((etat) => ouvrirMission(etat.variante, etat.epreuve.rang));
     */
    onEpreuve(callback) {
        this.ecouteursEpreuve.push(callback);
        return () => { this.ecouteursEpreuve = this.ecouteursEpreuve.filter(c => c !== callback); };
    }

    /**
     * Envoie un signal éphémère au groupe (#255) : position du joueur dans un jeu en temps réel, signal prédéfini
     * (« Viens ici »), repère posé, réaction. Rien n'est gardé : les joueurs connectés le reçoivent
     * ({@link Partie#onSignal}), les autres jamais.
     *
     * Jamais bloquant : un signal part tout de suite si l'intervalle du groupe est écoulé (`x-navinum.signaux.intervalle`
     * de l'interactif, 250 ms par défaut, borné par le serveur) ; sinon il attend son tour, et un nouveau signal du même
     * type **remplace** celui qui attend (seul le dernier part : appeler `signaler('position', …)` à chaque image ne
     * coûte rien). Les types en attente partent chacun leur tour. **Un seul envoi à la fois** (#609) : si le serveur met
     * plus d'un intervalle à répondre, la suite attend sa réponse (5 s au plus). Un signal perdu (réseau,
     * `TROP_DE_REQUETES`) est suivi d'une seconde de pause ; il ne repart que si aucun signal plus récent du même type ne
     * l'a remplacé, et pas au-delà de 5 s. Erreurs journalisées, jamais levées. Des signaux qui se complètent (chemin,
     * annonces) : voir {@link Partie#signalEnCours}.
     *
     * @param {string} type - Libre côté jeu, court : `^[a-z][a-z0-9._-]{0,31}$` (ex. `position`, `viens-ici`)
     * @param {*} [donnees=null] - Données JSON, 512 octets au plus (ex. `{ x, y, dir }`)
     * @param {Object} [options={}]
     * @param {string} [options.bot] - Au nom de ce bot animé par cette page (#332) : il a son propre intervalle
     * @returns {boolean} false hors d'un groupe (rien n'est envoyé)
     * @throws {NavinumAPIError} `VALIDATION` : type invalide ou données trop volumineuses ; `NON_AUTORISE` : bot
     *         inconnu ou animé par un autre appareil
     * @example
     * // À chaque changement de direction du personnage : au plus 4 par seconde partent
     * partie.signaler('position', { x: Math.round(perso.x), y: Math.round(perso.y), dir: perso.direction });
     * partie.signaler('viens-ici', { x: 12, y: 40 });
     */
    signaler(type, donnees = null, options = {}) {
        if (typeof type !== 'string' || !MOTIF_TYPE_SIGNAL.test(type)) {
            throw erreurs.creer('VALIDATION', 'Type de signal invalide (lettres minuscules, chiffres, « . », « _ », « - », 32 caractères au plus).');
        }
        const valeur = donnees === undefined ? null : donnees;
        const json = JSON.stringify(valeur);
        if (json === undefined || new TextEncoder().encode(json).length > TAILLE_MAX_SIGNAL) {
            throw erreurs.creer('VALIDATION', `Signal trop volumineux (${TAILLE_MAX_SIGNAL} octets au plus).`);
        }
        if (this.courant.etape === 'hors' || !this.courant.groupe) return false;
        const emetteur = options.bot === undefined ? '' : options.bot;
        if (emetteur !== '' && !this.courant.joueurs.some(j => j.bot && j.pilote && j.id === emetteur)) {
            throw erreurs.creer('NON_AUTORISE', 'Ce robot n’est pas animé par cet appareil.');
        }
        if (!this.filesSignaux.has(emetteur)) this.filesSignaux.set(emetteur, { attente: new Map(), minuteur: null, dernier: -Infinity, enCours: null, pause: -Infinity });
        this.filesSignaux.get(emetteur).attente.set(type, { donnees: valeur, depuis: Date.now() });
        this.envoyerSignaux(emetteur);
        return true;
    }

    /**
     * Reçoit les signaux éphémères des joueurs du groupe (#255), dans l'ordre de publication. Le hub renvoie aussi nos
     * propres signaux (`moi: true`) : les ignorer au besoin.
     * @param {function(SignalPartie): void} callback
     * @returns {function(): void} Fonction de désabonnement
     * @example
     * partie.onSignal(({ joueur, type, donnees, moi }) => {
     *     if (moi) return;
     *     if (type === 'position') autres.get(joueur)?.allerVers(donnees.x, donnees.y);   // interpolé
     * });
     */
    onSignal(callback) {
        this.ecouteursSignaux.push(callback);
        return () => { this.ecouteursSignaux = this.ecouteursSignaux.filter(c => c !== callback); };
    }

    /**
     * Un signal de ce type n'est pas encore arrivé au serveur (#609) : il attend son tour, ou il est parti et la réponse
     * manque encore. Pour un jeu dont les signaux **se complètent** (un chemin, des annonces) au lieu de se remplacer :
     * tant que c'est vrai, il garde ses nouvelles données et les met toutes dans le signal suivant. Inutile pour des
     * positions, où seule la dernière compte.
     * @param {string} type
     * @param {Object} [options={}]
     * @param {string} [options.bot] - Pour ce bot animé par cette page
     * @returns {boolean}
     * @example
     * if (!partie.signalEnCours('chemin')) partie.signaler('chemin', points.splice(0));
     */
    signalEnCours(type, options = {}) {
        const file = this.filesSignaux.get(options.bot ?? '');
        return Boolean(file && (file.enCours === type || file.attente.has(type)));
    }

    /**
     * Envoie le plus ancien type en attente de cet émetteur, sinon programme l'envoi. Un seul envoi en cours par émetteur
     * (#609) : quand le serveur ralentit, les données qui attendent se remplacent au lieu de s'accumuler chez lui.
     * @private
     */
    envoyerSignaux(emetteur = '') {
        const file = this.filesSignaux.get(emetteur);
        if (!file || file.minuteur || file.enCours !== null || file.attente.size === 0) return;
        const attente = Math.max(file.dernier + this.intervalleSignaux, file.pause) - Date.now();
        if (attente > 0) {
            file.minuteur = setTimeout(() => { file.minuteur = null; this.envoyerSignaux(emetteur); }, attente);
            return;
        }
        const [type, signal] = file.attente.entries().next().value;
        file.attente.delete(type);
        file.dernier = Date.now();
        file.enCours = type;
        this.surveiller(this.api.sessions.signal(this.courant.groupe, { type, donnees: signal.donnees, ...(emetteur === '' ? {} : { bot: emetteur }) },
            { ...this.joueur(), delai: this.delaiSignal }))
            .catch(error => this.signalEnEchec(file, type, signal, error))
            .then(() => {
                file.enCours = null;
                if (this.filesSignaux.get(emetteur) === file) this.envoyerSignaux(emetteur); // sinon : sorti du groupe entre-temps
            });
    }

    /**
     * Envoi raté (#609) : une pause, pour ne pas insister auprès d'un serveur chargé ou d'un réseau coupé. Le signal n'est
     * remis en attente que s'il vaut encore quelque chose : rien de plus récent du même type, pas trop vieux, et un échec
     * passager (réseau, débit, serveur en panne).
     * @private
     */
    signalEnEchec(file, type, signal, error) {
        this.api.config.log('Signal non envoyé', error);
        if (!erreurs.est(error, ...SIGNAL_A_REPRENDRE)) return;
        file.pause = Date.now() + this.pauseSignaux;
        if (!file.attente.has(type) && file.pause - signal.depuis <= this.peremptionSignal) file.attente.set(type, signal);
    }

    /** @private */
    recevoirSignal(ev) {
        const d = ev.donnees || {};
        if (typeof d.joueur !== 'string' || typeof d.type !== 'string') return;
        const a = Date.parse(ev.date);
        const bot = typeof d.bot === 'string' ? d.bot : null;
        const pilote = bot !== null && this.courant.joueurs.some(j => j.bot && j.pilote && j.id === bot);
        const signal = { joueur: d.joueur, type: d.type, donnees: d.donnees ?? null, moi: bot === null && d.joueur === this.courant.moi, bot, pilote, a: Number.isFinite(a) ? a : null };
        for (const ecouteur of this.ecouteursSignaux) {
            try { ecouteur(signal); } catch (e) { /* un écouteur ne bloque pas la partie */ }
        }
    }

    /**
     * Réglages des messages vocaux de la partie (#265), donnés par le serveur à l'entrée dans le groupe : `actif` (le
     * jeu et le musée les permettent) et `duree` maximale d'un message (s). Le module `api.voix` s'en sert.
     * @returns {{actif: boolean, duree: number}}
     */
    reglagesVocal() {
        return { ...this.reglagesVocalConnus };
    }

    /**
     * Reçoit les messages vocaux publiés au groupe (#265), y compris les siens (`moi: true`). Bas niveau : préférer
     * `api.voix.pour(partie).onMessageVocal()`, qui les lit à la suite.
     * @param {function({joueur: string, url: string, duree: number, moi: boolean, a: (number|null)}): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onVocal(callback) {
        this.ecouteursVocaux.push(callback);
        return () => { this.ecouteursVocaux = this.ecouteursVocaux.filter(c => c !== callback); };
    }

    /** @private */
    recevoirVocal(ev) {
        const d = ev.donnees || {};
        if (typeof d.joueur !== 'string' || typeof d.url !== 'string') return;
        const a = Date.parse(ev.date);
        const message = { joueur: d.joueur, url: d.url, duree: Number.isFinite(d.duree) ? d.duree : null, moi: d.joueur === this.courant.moi, a: Number.isFinite(a) ? a : null };
        for (const ecouteur of this.ecouteursVocaux) {
            try { ecouteur(message); } catch (e) { /* un écouteur ne bloque pas la partie */ }
        }
    }

    /**
     * Part du joueur (#257) : ses éléments des listes réparties de la configuration (`x-navinum.repartition`), lus au
     * serveur, qui ne les envoie qu'à lui. Vide sans répartition. Avant de répondre, le serveur redistribue la part des
     * joueurs absents depuis le délai réglé.
     * @returns {Promise<ElementPart[]>}
     * @throws {NavinumAPIError} `CONFLIT` hors d'un groupe, `NON_AUTORISE`, `RESEAU`…
     */
    async part() {
        if (!this.courant.groupe) throw erreurs.creer('CONFLIT');
        const groupe = this.courant.groupe;
        const res = await this.surveiller(this.api.sessions.part(groupe, this.joueur()));
        const part = Array.isArray(res && res.part) ? res.part.map(e => ({ element: e.element, valeur: e.valeur ?? null })) : [];
        if (this.courant.groupe === groupe) {
            const change = JSON.stringify(part) !== JSON.stringify(this.partConnue);
            this.partConnue = part;
            if (change) {
                for (const ecouteur of this.ecouteursPart) {
                    try { ecouteur(part.map(e => ({ ...e }))); } catch (e) { /* un écouteur ne bloque pas la partie */ }
                }
            }
        }
        return part.map(e => ({ ...e }));
    }

    /**
     * Partage un élément de sa part avec le groupe (#257, « Partager cet indice ») : il devient public, tous les joueurs
     * le voient dans `etat.partages`.
     * @param {string} element - `element` d'un {@link ElementPart}
     * @returns {Promise<ElementPartage>}
     * @throws {NavinumAPIError} `NON_AUTORISE` (pas dans sa part), `PARTIE_TERMINEE`, `VALIDATION`…
     */
    async partager(element) {
        if (typeof element !== 'string' || element === '') throw new ValidationError('Élément à partager attendu (celui reçu dans la part).');
        const res = await this.surveiller(this.api.sessions.partager(this.courant.groupe, { element }, this.joueur()));
        if (res && res.session) this.recevoir(res.session);
        return res.partage;
    }

    /**
     * Suit sa part (#257) : appelé avec la part complète au démarrage de la partie et à chaque changement
     * (redistribution après un départ ou une absence). La librairie la lit elle-même.
     * @param {function(ElementPart[]): void} callback
     * @returns {function(): void} Fonction de désabonnement
     * @example
     * partie.onPart((part) => panneauIndices.afficher(part.map(e => e.valeur)));
     */
    onPart(callback) {
        this.ecouteursPart.push(callback);
        if (this.courant.etape === 'en_cours') this.relirePart();
        return () => { this.ecouteursPart = this.ecouteursPart.filter(c => c !== callback); };
    }

    /** Relit la part si le jeu la suit (jamais bloquant). @private */
    relirePart() {
        if (this.ecouteursPart.length === 0 || !this.courant.groupe) return;
        this.part().catch(error => this.api.config.log('Part non relue', error));
    }

    /**
     * Reçoit l'état partagé de la partie (#256) à chaque écriture d'un joueur (y compris la nôtre) et à chaque
     * relecture (connexion, reconnexion). Les versions plus anciennes que celle déjà connue sont ignorées.
     * @param {function(EtatPartage): void} callback
     * @returns {function(): void} Fonction de désabonnement
     */
    onEtatPartage(callback) {
        this.ecouteursEtatPartage.push(callback);
        return () => { this.ecouteursEtatPartage = this.ecouteursEtatPartage.filter(c => c !== callback); };
    }

    /**
     * Attente garantie (#428) : attend qu'une information soit connue (départ de la partie, annonce dans l'état
     * partagé…), **sans jamais dépendre d'une seule publication**. La condition est vérifiée tout de suite, à chaque
     * changement de l'état de la partie et de l'état partagé ; tant qu'elle n'est pas remplie, la librairie relit
     * elle-même l'état de la session et l'état partagé à intervalle croissant ({@link Partie.INTERVALLES_ATTENTE} :
     * 2 s, 4 s, puis toutes les 8 s). Une publication manquée (téléphone en veille, flux muet, réseau coupé) est donc
     * rattrapée.
     *
     * L'attente s'arrête dès que la condition rend une valeur vraie (la promesse la rend), ou quand le jeu abandonne :
     * `delaiMax` dépassé, `signal` abandonné, partie quittée ; la promesse rend alors `null` (jamais d'erreur, sauf si
     * la condition elle-même lève une exception). Hors d'une partie, elle rend `null` tout de suite si la condition
     * n'est pas déjà remplie.
     *
     * Journal temps réel (#425) : `attente.debut`, puis `attente.satisfaite` ou `attente.abandonnee` (`cause` :
     * `delai`, `signal`, `sortie`, `erreur`), avec `nom`, `duree` (ms) et le nombre de `relectures` ; chaque relecture est un
     * `etat.relu` de cause `attente`.
     * @param {function(EtatPartie, *): *} condition - Reçoit l'état de la partie ({@link Partie#etat}) et le contenu
     *        de l'état partagé connu (`etat` seul, null s'il n'a jamais été lu) ; une valeur vraie termine l'attente
     * @param {Object} [options={}]
     * @param {number} [options.delaiMax] - Délai maximal (ms) ; passé ce délai, la promesse rend `null`
     * @param {AbortSignal} [options.signal] - Abandon par le jeu (`AbortController`)
     * @param {string} [options.nom] - Repère de l'attente dans le journal (ex. `manche-3`) : jamais de donnée personnelle
     * @returns {Promise<*>} Valeur rendue par la condition, ou `null` si l'attente a été abandonnée
     * @example
     * // Salon : le départ peut avoir été publié pendant la veille du téléphone
     * await partie.attendre((etat) => etat.etape === 'en_cours', { nom: 'depart' });
     * // Annonce de l'hôte dans l'état partagé, abandonnée au bout d'une minute
     * const manche = await partie.attendre((etat, partage) => partage?.manches?.[3], { nom: 'manche-3', delaiMax: 60000 });
     * if (manche === null) afficherAttenteTropLongue();
     */
    attendre(condition, options = {}) {
        if (typeof condition !== 'function') throw new ValidationError('attendre() : condition obligatoire (fonction).');
        const evaluer = () => condition(this.etat(), this.etatPartageConnu ? this.etatPartageConnu.etat : null);
        let deja;
        try { deja = evaluer(); } catch (e) { return Promise.reject(e); }
        if (deja) return Promise.resolve(deja);
        if (this.courant.etape === 'hors' || (options.signal && options.signal.aborted)) return Promise.resolve(null);
        const journal = this.api.tempsReel.journal;
        const nom = typeof options.nom === 'string' && options.nom ? options.nom.slice(0, 64) : null;
        const debut = Date.now();
        let relectures = 0;
        journal.noter('attente.debut', { nom });
        return new Promise((resolve, reject) => {
            let minuteurRelecture = null;
            let minuteurMax = null;
            let finie = false;
            const arrets = [];
            const finir = (valeur, cause, erreur) => {
                if (finie) return;
                finie = true;
                clearTimeout(minuteurRelecture);
                clearTimeout(minuteurMax);
                arrets.forEach(arret => arret());
                this.attentes.delete(abandonner);
                journal.noter(valeur ? 'attente.satisfaite' : 'attente.abandonnee', { nom, duree: Date.now() - debut, relectures, ...(cause ? { cause } : {}) });
                if (erreur) reject(erreur); else resolve(valeur || null);
            };
            const verifier = () => {
                if (finie) return;
                try {
                    const valeur = evaluer();
                    if (valeur) finir(valeur, null);
                } catch (e) {
                    finir(null, 'erreur', e);
                }
            };
            const abandonner = (cause) => finir(null, cause);
            const programmer = () => {
                const intervalles = Partie.INTERVALLES_ATTENTE;
                const delai = intervalles[Math.min(relectures, intervalles.length - 1)];
                minuteurRelecture = setTimeout(() => {
                    if (finie) return;
                    relectures++;
                    if (this.relecture) this.relecture('attente');
                    programmer();
                }, delai);
            };
            this.attentes.add(abandonner);
            // Écouteur de l'état partagé : il fait aussi relire l'état partagé à chaque relecture
            arrets.push(this.onChange(verifier), this.onEtatPartage(verifier));
            if (options.signal) {
                const surSignal = () => abandonner('signal');
                options.signal.addEventListener('abort', surSignal);
                arrets.push(() => options.signal.removeEventListener('abort', surSignal));
            }
            if (Number.isFinite(options.delaiMax) && options.delaiMax >= 0) minuteurMax = setTimeout(() => abandonner('delai'), options.delaiMax);
            programmer();
        });
    }

    /** @private */
    async lireEtatPartage() {
        if (!this.courant.groupe) throw erreurs.creer('CONFLIT');
        const groupe = this.courant.groupe;
        const res = await this.surveiller(this.api.sessions.lireEtat(groupe, this.joueur()));
        if (this.courant.groupe === groupe) this.recevoirEtatPartage(res, null);
        return { etat: res.etat ?? null, version: res.version };
    }

    /** @private */
    async ecrireEtatPartage(etat, version) {
        if (!this.courant.groupe) throw erreurs.creer('CONFLIT');
        if (!Number.isInteger(version) || version < 0) throw new ValidationError('Version de l’état partagé obligatoire (celle lue, 0 au départ).');
        const json = JSON.stringify(etat ?? null);
        if (new TextEncoder().encode(json).length > TAILLE_MAX_ETAT_PARTAGE) {
            throw new ValidationError(`État partagé trop volumineux (${TAILLE_MAX_ETAT_PARTAGE} octets au plus).`);
        }
        const groupe = this.courant.groupe;
        const res = await this.surveiller(this.api.sessions.ecrireEtat(groupe, { etat: etat ?? null, version }, this.joueur()));
        if (this.courant.groupe === groupe) this.recevoirEtatPartage(res, this.courant.moi);
        return { etat: res.etat ?? null, version: res.version };
    }

    /** @private */
    async modifierEtatPartage(fn) {
        for (let essai = 1; ; essai++) {
            const { etat, version } = await this.lireEtatPartage();
            try {
                return await this.ecrireEtatPartage(fn(etat), version);
            } catch (e) {
                if (essai >= ESSAIS_MODIFIER || !erreurs.est(e, 'CONFLIT')) throw e;
                await new Promise((suite) => { setTimeout(suite, Math.random() * ATTENTE_MODIFIER); });
            }
        }
    }

    /**
     * État partagé reçu (publication, réponse ou relecture) : seulement s'il est plus récent que celui connu.
     * @private
     */
    recevoirEtatPartage(donnees, joueur) {
        if (!donnees || !Number.isInteger(donnees.version)) return;
        const connu = this.etatPartageConnu;
        if (connu && donnees.version < connu.version) return;
        if (connu && donnees.version === connu.version && joueur === null) return;   // relecture sans changement
        this.etatPartageConnu = { etat: donnees.etat ?? null, version: donnees.version };
        const recu = { etat: donnees.etat ?? null, version: donnees.version, joueur: joueur ?? null, moi: joueur !== null && joueur === this.courant.moi };
        for (const ecouteur of this.ecouteursEtatPartage) {
            try { ecouteur(recu); } catch (e) { /* un écouteur ne bloque pas la partie */ }
        }
    }

    /**
     * Quitte le groupe (abonnements arrêtés, départ envoyé au serveur). Jamais bloquant : l'état passe à `hors` tout de
     * suite ; le départ suit le dernier lot du journal temps réel, attendu 1 s au plus (#637).
     * @returns {Promise<void>}
     */
    async quitter() {
        const { groupe, moi, etape } = this.courant;
        // Lus maintenant : pendant l'attente du journal, la page peut changer de joueur ou entrer dans une autre partie
        // Écran du musée (#5) : la session a pu être reprise sur un autre écran ; le lancement prouve alors qui jouait ici
        const launchToken = this.api.poste?.actif ? this.api.contexte.token : undefined;
        const joueur = this.joueur(etape === 'terminee' ? PARTIE_FINIE : null);
        this.reprise.effacer(); // départ voulu : rien à reprendre (#276)
        this.sortir();
        if (etape !== 'hors' && groupe && moi) {
            try {
                // Un lot du journal arrivé après le départ trouverait une partie supprimée (#637)
                this.departRetenu = this.api.tempsReel.journal.finirEnvois(groupe);
                const { pageQuittee } = await this.departRetenu;
                await this.api.sessions.leave(groupe, { playerName: moi, ...(launchToken ? { launchToken } : {}) }, { ...joueur, keepalive: pageQuittee });
            } catch (error) {
                this.api.config.log('Départ non enregistré', error);
            }
        }
    }

    /**
     * Met de côté la partie en cours pendant que le joueur en choisit une autre (0.117.0), par exemple une mission jouée seul
     * quand il demande à jouer à plusieurs. Elle continue sur le serveur, page rechargée comprise ({@link Partie#reprendre}) ;
     * les écrans communs ({@link Entree}) montrent le choix comme sans partie. Elle n'est quittée qu'une fois le joueur entré
     * dans une autre : une création refusée, un code faux ou un groupe complet ne la font pas perdre.
     * Sans effet hors d'une partie. `etat.enReserve` le dit.
     * @param {boolean} [oui=true] - false : le joueur y revient
     * @returns {boolean} Une partie est-elle en réserve ?
     *
     * @example
     * partie.mettreEnReserve();
     * const entree = api.multijoueur.entree(partie, {
     *     seulChoisi: () => {
     *         partie.mettreEnReserve(false);
     *         if (partie.etat().etape === 'en_cours') reprendreLaMission();
     *         else commencer(); // entré dans une autre partie, puis ressorti : la mission est perdue
     *     },
     * });
     * entree.afficher(element);
     */
    mettreEnReserve(oui = true) {
        const enReserve = oui && this.courant.etape !== 'hors';
        if (enReserve !== this.courant.enReserve) this.changer({ ...this.courant, enReserve });
        return enReserve;
    }

    /**
     * Avant d'entrer dans une autre partie : quitte celle où l'on est. Une partie **finie** peut n'être quittée qu'une
     * fois l'entrée réussie ({@link Partie#quitterFinie}) : refusée (partie complète, réseau…), le jeu reste sur son
     * écran de fin, où le joueur lit pourquoi et choisit autre chose (#503). De même pour une partie mise en réserve
     * ({@link Partie#mettreEnReserve}).
     * @param {{garderFinie: boolean}} options
     * @returns {Promise<void>}
     * @private
     */
    async quitterPour({ garderFinie }) {
        const { etape, enReserve } = this.courant;
        if (etape === 'hors' || enReserve || (garderFinie && etape === 'terminee')) return;
        await this.quitter();
    }

    /**
     * Entrée réussie dans le groupe `suivant` depuis une partie finie ou en réserve : elle est quittée (étape `hors`, puis `lobby` sans
     * attente entre les deux). Le verrou « un seul onglet » reste pris : la page ne quitte pas le jeu.
     * @param {string} suivant
     * @private
     */
    quitterFinie(suivant) {
        if (this.courant.etape !== 'terminee' && !this.courant.enReserve) return;
        const verrou = this.liberationOnglet;
        this.liberationOnglet = null;
        if (suivant === this.courant.groupe) this.sortir(); // même groupe : le joueur vient d'y reprendre sa place
        else this.quitter(); // jamais bloquant : le départ part sans être attendu
        this.liberationOnglet = verrou;
    }

    /**
     * Joint à un appel de la partie en cours (#609) : si le serveur répond que la partie n'existe plus, la page en sort
     * ({@link Partie#constaterFermeture}). Rend la même promesse : l'appelant reçoit l'erreur comme d'habitude.
     * @private
     */
    surveiller(promesse) {
        const { groupe } = this.courant;
        Promise.resolve(promesse).catch(error => this.constaterFermeture(error, groupe));
        return promesse;
    }

    /**
     * La partie `groupe` n'existe plus sur le serveur (#609, fermée faute de joueurs : téléphone en veille plus longtemps que
     * le délai de retour) : sortie propre, étape `hors` avec `fermee: true`, rien à reprendre. Avec `lecture`, le refus de
     * lire une partie en cours vaut aussi sortie : un autre groupe a repris ce nom. Une partie finie reste à l'écran de fin.
     * Fait juste après l'erreur reçue par l'appelant, qui peut encore toucher à l'état (démarrage refusé).
     * @private
     */
    constaterFermeture(error, groupe, { lecture = false } = {}) {
        const fermee = erreurs.est(error, 'SESSION_INTROUVABLE') || (lecture && this.courant.etape === 'en_cours' && erreurs.est(error, 'NON_AUTORISE'));
        if (!fermee || !groupe) return;
        setTimeout(() => {
            if (this.courant.groupe !== groupe || !['lobby', 'en_cours'].includes(this.courant.etape)) return;
            this.reprise.effacer();
            this.sortir({ fermee: true });
        }, 0);
    }

    /**
     * Sortie du groupe côté page : minuteur et abonnements arrêtés, état initial (avec `exclu` si l'hôte nous a exclu,
     * `fermee` si la partie n'existe plus).
     * @private
     */
    sortir(suite = {}) {
        this.programmerEcheance(null);
        for (const file of this.filesSignaux.values()) clearTimeout(file.minuteur);
        this.filesSignaux.clear();
        this.etatPartageConnu = null;
        this.partConnue = null;
        this.minuteursPart.splice(0).forEach(clearTimeout);
        [...this.attentes].forEach(abandonner => abandonner('sortie'));
        // Partie fermée par le serveur (#637) : il refuserait le dernier lot
        if (suite.fermee) this.api.tempsReel.journal.abandonner();
        else if (this.courant.etape !== 'hors') this.api.tempsReel.journal.noter('partie.sortie', { exclu: Boolean(suite.exclu) });
        Object.assign(this, { noterReprise: null, delaiRetour: null, delaiEquipe: null, gardeeSeul: false, reglagesPartie: null });
        this.arrets.splice(0).forEach(arret => { try { arret(); } catch (e) { /* déjà arrêté */ } });
        this.retrait = false;
        this.changer({ ...ETAT_INITIAL, ...suite });
        this.libererOnglet();
    }

    /**
     * Le joueur `moi` a-t-il été exclu par l'hôte ? Son nom est dans `exclusions` et plus parmi les joueurs.
     * @private
     */
    static estExclu(session, moi) {
        return Boolean(session && moi && Array.isArray(session.exclusions) && session.exclusions.includes(moi)
            && !(session.players || []).some(p => p.name === moi));
    }

    /**
     * Canal privé de la partie (#95) : état publié par le serveur, relu à chaque (re)connexion, présence des
     * joueurs ; jeton renouvelé s'il a expiré. Retour de la page (#428) : voir {@link Partie#relireAuRetour}.
     * @private
     */
    suivre(groupe, nom, abonnement) {
        const log = (...args) => this.api.config.log(...args);
        const journal = this.api.tempsReel.journal;
        const relire = (cause = 'connexion') => {
            const lectures = [];
            // Réseau lent (#507) : la réponse peut arriver après un état plus récent reçu par le flux (un point marqué
            // pendant la relecture) ; elle est alors périmée et ne doit pas l'écraser. Le numéro de l'état le dit (#624) ;
            // sans numéro, tout état reçu entre-temps suffit : le flux étant ouvert quand la relecture part, ce
            // qu'elle aurait apporté de plus arrive aussi par lui.
            const recusAvant = this.etatsRecus;
            lectures.push(this.api.sessions.get(groupe, this.joueur())
                .then(res => {
                    const session = res && res.session;
                    const perimee = Partie.revisionDe(session) === null ? this.etatsRecus !== recusAvant : this.courant.groupe === groupe && this.estPerime(session);
                    journal.noter('etat.relu', { statut: (res && res.session && res.session.status) || null, cause, ...(perimee ? { perimee: true } : {}) });
                    if (res && res.session && this.courant.groupe === groupe && !perimee) this.recevoir(res.session);
                })
                .catch(error => {
                    journal.noter('etat.echec', { code: (error && error.code) || null, statut: (error && error.status) || null });
                    log('Relecture de la session impossible', error);
                    this.constaterFermeture(error, groupe, { lecture: true });
                }));
            // État partagé (#256) : relu seulement si le jeu s'en sert (écouteur, ou déjà lu)
            if (this.ecouteursEtatPartage.length > 0 || this.etatPartageConnu) {
                const avant = this.etatPartageConnu ? this.etatPartageConnu.version : null;
                lectures.push(this.lireEtatPartage()
                    .then(({ version }) => journal.noter('etat-partage.relu', { version, avant, cause }))
                    .catch(error => {
                        journal.noter('etat-partage.echec', { code: (error && error.code) || null, statut: (error && error.status) || null });
                        log('Relecture de l’état partagé impossible', error);
                    }));
            }
            // Résolue quand tout est relu (ou a échoué) : le retour de la page attend ce moment (#441)
            return Promise.all(lectures);
        };
        this.relecture = relire;
        const oublier = () => { if (this.relecture === relire) this.relecture = null; };
        if (!abonnement) {
            log('Pas d’autorisation temps réel : état relu une fois');
            relire();
            const arret = this.relireAuRetour(relire, null);
            return () => { oublier(); arret(); };
        }
        const autreAppareil = this.guetterAutreAppareil();
        const flux = this.api.tempsReel.suivre(abonnement, {
            presence: true,
            onOpen: () => {
                autreAppareil.connexion();
                relire('connexion');
            },
            onEvenement: (ev) => {
                if (ev.type === 'partie.etat' && ev.donnees.session && this.courant.groupe === groupe) {
                    this.etatsRecus++;
                    this.recevoir(ev.donnees.session);
                }
                if (ev.type === 'partie.signal' && this.courant.groupe === groupe) this.recevoirSignal(ev);
                if (ev.type === 'partie.vocal' && this.courant.groupe === groupe) this.recevoirVocal(ev);
                if (ev.type === 'partie.part' && this.courant.groupe === groupe && Array.isArray(ev.donnees.joueurs) && ev.donnees.joueurs.includes(this.courant.moi)) this.relirePart();
                if (ev.type === 'epreuve.attente' && this.courant.groupe === groupe) this.recevoirAttente(ev.donnees);
                if (ev.type === 'partie.etat-partage' && this.courant.groupe === groupe) this.recevoirEtatPartage(ev.donnees, typeof ev.donnees.joueur === 'string' ? ev.donnees.joueur : null);
            },
            onPresence: (liste) => {
                if (this.courant.etape === 'hors') return;
                const presents = [...new Set(liste.map(p => p.payload && p.payload.joueur).filter(Boolean))];
                // Comparé à la présence brute : un joueur déjà marqué parti qui la quitte relance aussi la part
                const partis = this.presenceBrute.filter(j => !presents.includes(j));
                this.presenceBrute = presents;
                this.changer({ ...this.courant, presents });
                if (partis.length > 0) this.surveillerAbsence();
                autreAppareil.presence(liste);
            },
            onError: error => log('Temps réel de la partie', error),
            renouveler: async () => (await this.api.auth.session.auRetourDuJoueur(() => this.api.sessions.abonnement(groupe, {}, this.joueur()))).mercure,
        });
        const arretRetour = this.relireAuRetour(relire, flux);
        return () => {
            oublier();
            arretRetour();
            autreAppareil.arreter();
            flux();
        };
    }

    /**
     * Même joueur sur deux appareils (#838) : la présence donne un abonné par connexion. Deux abonnés de ce joueur pendant
     * {@link Partie.DELAI_AUTRE_APPAREIL} → `etat.autreAppareil`, remis à faux dès qu'il n'en reste qu'un.
     *
     * Le hub peut garder plusieurs minutes l'abonné d'une connexion coupée (#441), plus que tout délai utile ici : celui
     * que cette page avait avant de se reconnecter est reconnu (seul abonné du joueur, une fois connectée) et ne compte plus.
     * @returns {{connexion: function(): void, presence: function(Object[]): void, arreter: function(): void}}
     * @private
     */
    guetterAutreAppareil() {
        const anciens = new Set();
        let connectee = false;
        let mien = null;
        let minuteur = null;
        const arreter = () => {
            clearTimeout(minuteur);
            minuteur = null;
        };
        return {
            connexion: () => {
                connectee = true;
                if (mien) anciens.add(mien);
                mien = null;
            },
            presence: (liste) => {
                const abonnes = liste.filter(p => p.payload && p.payload.joueur === this.courant.moi && !anciens.has(p.abonne));
                if (abonnes.length < 2) {
                    if (connectee && abonnes.length === 1) mien = abonnes[0].abonne;
                    arreter();
                    if (this.courant.autreAppareil) this.changer({ ...this.courant, autreAppareil: false });
                } else if (!minuteur && !this.courant.autreAppareil) {
                    minuteur = setTimeout(() => {
                        minuteur = null;
                        this.changer({ ...this.courant, autreAppareil: true });
                    }, Partie.DELAI_AUTRE_APPAREIL);
                }
            },
            arreter,
        };
    }

    /**
     * Retour de la page (#428) : un téléphone qui sort de veille garde souvent un flux à moitié mort (aucune erreur,
     * plus rien ne passe) et manque les publications faites pendant la veille. Quand la page redevient visible
     * (`visibilitychange`), est restaurée (`pageshow`) ou retrouve le réseau (`online`), l'état de la session et
     * l'état partagé sont relus tout de suite (journal : `etat.relu`, cause `retour`, `restauree` ou `en-ligne`) ;
     * si le flux n'a toujours rien reçu {@link Partie.VERIFICATION_RETOUR} ms plus tard, il est relancé
     * (`connexion.relancee`), avec `Last-Event-ID`.
     *
     * Retrait (#441) : une page cachée pendant la partie ({@link Partie.RETRAIT_CACHEE}) ou gelée par le navigateur
     * (`freeze`) ferme son flux. Le hub la sort aussitôt de la présence : les autres appareils ne la comptent plus et
     * l'arbitre suivant prend la main, sans attendre que le hub constate la coupure (plusieurs minutes pour un
     * téléphone en veille). Elle-même ne se compte plus comme arbitre ({@link Partie#arbitre}). Au retour, le flux se
     * rouvre (avec `Last-Event-ID`) et l'état est relu ; l'arbitrage ne revient qu'après cette relecture. Journal :
     * `presence.retrait` (`cause` : `cachee` ou `gelee`), `presence.reprise` (`duree` du retrait en ms).
     * @param {function(string): Promise<*>} relire - Relecture complète, avec sa cause ; résolue quand tout est relu
     * @param {?function(): void} flux - Arrêt du flux temps réel (avec `relancer`, `suspendre` et `derniereReception`),
     *        ou `null`
     * @returns {function(): void} Arrêt
     * @private
     */
    relireAuRetour(relire, flux) {
        if (typeof window === 'undefined' || !window.addEventListener) return () => {};
        const doc = typeof document !== 'undefined' ? document : null;
        const journal = this.api.tempsReel.journal;
        let dernierRetour = 0;
        let minuteur = null;
        let minuteurRetrait = null;
        let retraitLe = 0;
        /** Flux fermé par le retrait, pas encore rouvert. */
        let suspendu = false;
        /** Numéro du retrait : une relecture d'un retour précédent ne met pas fin à un nouveau retrait. */
        let tour = 0;
        const seRetirer = (cause) => {
            clearTimeout(minuteurRetrait);
            minuteurRetrait = null;
            if (suspendu || this.courant.etape !== 'en_cours') return;
            tour += 1;
            suspendu = true;
            if (flux && typeof flux.suspendre === 'function') flux.suspendre();
            if (this.retrait) return;   // revenue puis recachée avant la fin de la relecture : toujours en retrait
            this.retrait = true;
            retraitLe = Date.now();
            journal.noter('presence.retrait', { cause });
            this.changer({ ...this.courant });   // les jeux relisent arbitre() : cette page ne l'est plus
        };
        const revenir = (cause) => {
            clearTimeout(minuteurRetrait);
            minuteurRetrait = null;
            // Réseau retrouvé pendant la veille : la page reste en retrait jusqu'à son retour à l'écran
            if (suspendu && doc && doc.visibilityState === 'hidden') return;
            const maintenant = Date.now();
            const enRetrait = this.retrait;
            // Flux fermé par le retrait : rouvert tout de suite (le hub rejoue ce qui a été manqué)
            const rouvert = suspendu;
            if (suspendu) {
                suspendu = false;
                if (flux && typeof flux.relancer === 'function') flux.relancer();
            }
            // visibilitychange et pageshow arrivent souvent ensemble : une seule relecture (toujours une après un retrait)
            if (!rouvert && maintenant - dernierRetour < 1000) return;
            dernierRetour = maintenant;
            const relu = Promise.resolve(relire(cause));
            if (enRetrait) {
                // L'arbitrage revient après la relecture (réussie ou non : une page qui ne s'en remet plus jamais
                // laisserait les autres l'attendre, puisqu'elle est de nouveau présente)
                const numero = tour;
                const reprendre = () => {
                    if (!this.retrait || numero !== tour || suspendu) return;
                    this.retrait = false;
                    journal.noter('presence.reprise', { duree: Date.now() - retraitLe });
                    this.changer({ ...this.courant });
                };
                relu.then(reprendre, reprendre);
            }
            if (!flux || typeof flux.relancer !== 'function' || enRetrait) return;
            clearTimeout(minuteur);
            minuteur = setTimeout(() => {
                minuteur = null;
                const recu = flux.derniereReception();
                if (recu !== null && recu >= maintenant) return;   // le flux vit : rien à faire
                journal.noter('connexion.relancee', { cause });
                flux.relancer();
            }, Partie.VERIFICATION_RETOUR);
        };
        const visibilite = () => {
            if (!doc) return;
            if (doc.visibilityState === 'visible') {
                revenir('retour');
                return;
            }
            if (doc.visibilityState !== 'hidden' || suspendu || minuteurRetrait) return;
            // Pas de minuteur par défaut : un téléphone mis en veille suspend la page aussitôt, il ne partirait jamais
            if (Partie.RETRAIT_CACHEE > 0) minuteurRetrait = setTimeout(() => seRetirer('cachee'), Partie.RETRAIT_CACHEE);
            else seRetirer('cachee');
        };
        const gelee = () => seRetirer('gelee');
        const restauree = (ev) => { if (ev && ev.persisted) revenir('restauree'); };
        const enLigne = () => revenir('en-ligne');
        if (doc && doc.addEventListener) {
            doc.addEventListener('visibilitychange', visibilite);
            doc.addEventListener('freeze', gelee);
        }
        window.addEventListener('pageshow', restauree);
        window.addEventListener('online', enLigne);
        return () => {
            clearTimeout(minuteur);
            clearTimeout(minuteurRetrait);
            if (doc && doc.removeEventListener) {
                doc.removeEventListener('visibilitychange', visibilite);
                doc.removeEventListener('freeze', gelee);
            }
            window.removeEventListener('pageshow', restauree);
            window.removeEventListener('online', enLigne);
        };
    }

    /**
     * Un joueur a disparu de la présence (#257) : le serveur note son absence à la prochaine lecture de part, puis
     * redistribue sa part passé le délai (`session.repartition.absence`) ; la librairie relit donc la part maintenant et
     * juste après le délai.
     * @private
     */
    surveillerAbsence() {
        if (this.courant.etape !== 'en_cours' || !Number.isInteger(this.absenceRepartition) || this.ecouteursPart.length === 0) return;
        this.relirePart();
        this.minuteursPart.push(setTimeout(() => this.relirePart(), this.absenceRepartition * 1000 + 500));
    }

    /**
     * Jeton visiteur du joueur connecté (relu à chaque appel : il est prolongé par l'activité).
     * @returns {string|undefined}
     * @private
     */
    jeton() {
        const joueur = this.api.auth ? this.api.auth.joueur() : null;
        return joueur && joueur.token ? joueur.token : undefined;
    }

    /**
     * Options d'un appel de session : le joueur connecté, l'interactif de la partie (#146), et les refus normaux pour cet
     * appel (#628). Une partie finie peut disparaître du serveur pendant l'écran de fin : normal aussi.
     * @param {string[]|null} [attendus]
     * @private
     */
    joueur(attendus = this.courant.etape === 'terminee' ? PARTIE_FINIE : null) {
        return { visiteurToken: this.jeton(), interactif: this.interactifPartie || undefined, ...(attendus ? { attendus } : {}) };
    }

    /** @private */
    lancer(variante, debut) {
        const objectif = typeof this.options.objectif === 'function' ? this.options.objectif(variante) : (this.options.objectif ?? null);
        this.changer({
            ...this.courant, etape: 'en_cours', variante, objectif: Number.isFinite(objectif) ? objectif : null,
            score: 0, joueurs: this.courant.joueurs.map(j => ({ ...j, score: 0 })), gagnant: null, victoire: false,
            debut: Number.isFinite(debut) ? debut : this.api.horloge.maintenant(),
        });
    }

    /** Numéro d'un état de la session (#624), ou null s'il n'en porte pas. @private */
    static revisionDe(session) {
        return session && Number.isInteger(session.revision) ? session.revision : null;
    }

    /** Cet état est-il plus ancien que le dernier appliqué (#624) ? @private */
    estPerime(session) {
        const revision = Partie.revisionDe(session);
        return revision !== null && this.revision !== null && revision < this.revision;
    }

    /**
     * État reçu du serveur : publication du flux, réponse à une action ou relecture. Sur un réseau lent, ils n'arrivent pas
     * dans l'ordre où le serveur les a faits : un état plus ancien que le dernier appliqué est ignoré (#624), sinon la
     * réponse à une action effacerait ce qu'un autre joueur a fait depuis.
     * @private
     */
    recevoir(session) {
        const c = this.courant;
        if (c.etape === 'hors' || this.estPerime(session)) return;
        this.revision = Partie.revisionDe(session) ?? this.revision;
        this.lireRetour(session);
        this.lireReglages(session);
        if (c.etape === 'lobby' && Partie.estExclu(session, c.moi)) {
            this.reprise.effacer();
            this.sortir({ exclu: true });
            return;
        }
        if (session && session.epreuve) {
            this.recevoirEpreuve(session);
            return;
        }
        if (c.etape === 'lobby') {
            this.changer({ ...c, ...this.depuisSession(session, c.moi) });
            if (session.status === 'playing') this.lancer(session.variante ?? null, session.debut);
            return;
        }

        // En cours ou terminée : scores fusionnés ; notre score ne descend jamais sous le score local
        // (l'état relu peut précéder l'enregistrement de notre dernier point) ; après la fin, les joueurs
        // partis restent affichés.
        const recus = new Map((session.players || []).map(p => [p.name, p]));
        const joueurs = c.joueurs.filter(j => !j.bot).map(j => {
            const p = recus.get(j.nom);
            if (!p) return j;
            return { ...j, score: j.moi ? Math.max(c.score, p.score || 0) : (p.score || 0), leader: Boolean(p.isLeader), parti: p.parti === true };
        });
        if (c.etape === 'en_cours') {
            (session.players || []).filter(p => !c.joueurs.some(j => j.nom === p.name))
                .forEach(p => joueurs.push({ nom: p.name, score: p.score || 0, leader: Boolean(p.isLeader), moi: false, parti: p.parti === true, bot: false }));
        }
        joueurs.push(...Partie.botsDe(session, c.moi, c.joueurs));
        const commun = { partages: Partie.partagesDe(session, c.partages), joueurs };
        if (c.etape === 'en_cours') {
            // Niveau de difficulté (#572), et hôte à jour : si l'hôte part avant de l'avoir figé, son relais le règle.
            // Après la fin, le niveau joué reste affiché, même si le groupe ouvre une nouvelle partie
            commun.difficulte = Partie.difficulteDe(session);
            commun.leader = joueurs.some(j => j.moi && j.leader);
        }
        const premier = c.objectif !== null ? joueurs.find(j => j.score >= c.objectif) : null;
        if (c.etape === 'en_cours' && premier && !premier.moi) {
            // Un autre joueur a atteint l'objectif : la partie se termine pour tout le groupe
            this.changer({ ...c, ...commun, etape: 'terminee', gagnant: premier.nom, victoire: false });
        } else if (c.etape === 'terminee' && !c.gagnant && premier) {
            this.changer({ ...c, ...commun, gagnant: premier.nom, victoire: premier.moi });
        } else {
            this.changer({ ...c, ...commun });
        }
    }

    /**
     * Épreuve : le serveur décide de tout (éléments trouvés, scores, fin, gagnant) ; l'état reçu fait foi. Un joueur qui
     * a fini sa part (`terminer()`) reste `terminee` en attendant la fin du groupe.
     * @private
     */
    recevoirEpreuve(session) {
        const c = this.courant;
        const e = session.epreuve;
        const resolus = Object.entries(e.resolus || {})
            .map(([index, t]) => ({ index: Number(index), joueur: t.joueur, a: t.a, revele: t.revele || {} }))
            .sort((a, b) => a.a - b.a);
        const epreuve = {
            cle: e.cle, total: e.total, mode: e.mode, partage: e.partage !== false, essais: e.essais ?? null,
            echeance: e.echeance ?? null, limite: Number.isFinite(e.limite) ? e.limite : null, resolus, fin: e.fin ?? null, resultat: e.resultat ?? null,
            requiert: e.requiert && typeof e.requiert === 'object' ? { ...e.requiert } : {},
            verrouilles: [],
            indices: Partie.indicesEquipeDe(e),
            lots: Partie.lotsDe(e),
            activites: e.activites && typeof e.activites === 'object' ? Object.keys(e.activites).map(Number) : [],
            passer: e.passer === true,
            passes: [],
            rang: Number.isInteger(e.rang) ? e.rang : 1,
            debut: Number.isFinite(e.debut) ? e.debut : (Number.isFinite(session.debut) ? session.debut : null),
        };
        const base = this.depuisSession(session, c.moi);
        const miens = (session.players || []).find(p => p.name === c.moi);
        epreuve.passes = e.passes && typeof e.passes === 'object' && Object.keys(e.passes).length
            ? Object.entries(e.passes).filter(([index, t]) => /^\d+$/.test(index) && t && typeof t === 'object')
                .map(([index, t]) => ({ index: Number(index), joueur: typeof t.joueur === 'string' ? t.joueur : null, a: Number.isFinite(t.a) ? t.a : null, revele: t.revele || {} })).sort((a, b) => a.a - b.a)
            : (miens && Array.isArray(miens.passes) ? miens.passes.filter(Number.isInteger).map(index => ({ index, joueur: null, a: null, revele: {} })) : []);
        const termine = epreuve.fin !== null;
        const moi = base.joueurs.find(p => p.moi);
        epreuve.verrouilles = moi ? [...moi.verrouilles] : [];
        const victoire = termine && (epreuve.mode === 'cooperatif' ? epreuve.resultat === 'gagne' : e.gagnant === c.moi);
        let etape;
        if (session.enchainement === true) {
            // Épreuves enchaînées (#467) : la partie ne se termine que lorsque le serveur la termine
            etape = session.status === 'finished' ? 'terminee' : (session.status === 'playing' ? 'en_cours' : c.etape);
        } else {
            const enCours = session.status === 'playing' || termine;
            etape = termine || c.etape === 'terminee' ? 'terminee' : (enCours ? 'en_cours' : c.etape);
        }
        const nouvelle = !c.epreuve || c.epreuve.rang !== epreuve.rang || c.epreuve.cle !== epreuve.cle;
        this.changer({
            ...c, ...base,
            etape,
            variante: session.variante ?? c.variante,
            debut: Number.isFinite(session.debut) ? session.debut : c.debut,
            objectif: null,
            score: moi ? moi.score : c.score,
            gagnant: e.gagnant ?? null,
            victoire,
            epreuve,
        });
        this.programmerEcheance(termine ? null : epreuve.echeance);
        if (nouvelle && etape === 'en_cours') {
            // Épreuve suivante : la répartition (#257) a été refaite par le serveur
            if (c.epreuve && c.etape === 'en_cours') this.relirePart();
            const etat = this.etat();
            for (const ecouteur of this.ecouteursEpreuve) {
                try { ecouteur(etat); } catch (err) { /* un écouteur ne bloque pas la partie */ }
            }
        }
    }

    /**
     * À l'échéance, demande la fin au serveur (qui décide du résultat). Un seul minuteur à la fois.
     * @private
     */
    programmerEcheance(echeance) {
        if (this.minuteur) clearTimeout(this.minuteur);
        this.minuteur = null;
        if (!Number.isFinite(echeance)) return;
        const groupe = this.courant.groupe;
        this.minuteur = setTimeout(() => {
            this.minuteur = null;
            this.surveiller(this.api.sessions.fin(groupe, this.joueur()))
                .then(res => { if (res && res.session && this.courant.groupe === groupe) this.recevoir(res.session); })
                .catch(error => this.api.config.log('Fin de partie non obtenue', error));
        }, this.api.horloge.restant(echeance) + 300);
    }

    /** @private */
    depuisSession(session, moi) {
        const r = session.repartition && typeof session.repartition === 'object' ? session.repartition : null;
        this.absenceRepartition = r && Number.isInteger(r.absence) ? r.absence : null;
        const partages = Partie.partagesDe(session, []);
        const humains = (session.players || []).map(p => ({ nom: p.name, score: p.score || 0, leader: Boolean(p.isLeader), moi: p.name === moi, erreurs: p.erreurs || 0, indices: p.indices || 0, verrouilles: Array.isArray(p.verrouilles) ? p.verrouilles : [], parti: p.parti === true, ouverte: p.ouverte === true, cooperation: Number.isInteger(p.cooperation) ? p.cooperation : 0, bot: false }));
        const joueurs = [...humains, ...Partie.botsDe(session, moi, this.courant.joueurs)];
        const joueursMax = Number.isInteger(session.maxPlayers) ? session.maxPlayers : this.courant.joueursMax;
        // Invitations nominatives (#426) : temps restant donné par le serveur, ramené à l'horloge de l'appareil
        const invitations = (Array.isArray(session.invitations) ? session.invitations : [])
            .filter(i => i && typeof i.pseudo === 'string' && Number.isFinite(i.expireDans) && i.expireDans > 0)
            .map(i => ({ pseudo: i.pseudo, expire: Date.now() + i.expireDans * 1000 }));
        const options = session.options && typeof session.options === 'object' && !Array.isArray(session.options) ? { ...session.options } : {};
        return {
            joueurs,
            leader: joueurs.some(j => j.moi && j.leader),
            joueursMax,
            joueursMin: Number.isInteger(session.minPlayers) ? session.minPlayers : this.courant.joueursMin,
            seul: typeof session.seul === 'boolean' ? session.seul : this.courant.seul,
            places: Number.isInteger(joueursMax) ? Math.max(0, joueursMax - humains.length - invitations.length) : null,
            invitations,
            ouverte: Boolean(session.ouverte),
            nomGroupe: session.nom || session.id || this.courant.nomGroupe,
            code: session.code || this.courant.code,
            prive: session.prive === undefined ? this.courant.prive : Boolean(session.prive),
            options,
            difficulte: Partie.difficulteDe(session),
            partages,
            enchainement: session.enchainement === true,
            epreuves: Partie.epreuvesDe(session),
        };
    }

    /** Niveau de difficulté d'un état reçu (#572), ou null (jeu sans niveaux). @private */
    static difficulteDe(session) {
        const d = session && session.difficulte;
        return d && typeof d.id === 'string' ? { id: d.id, figee: d.figee === true } : null;
    }

    /** Épreuves déjà jouées d'un état reçu (#467), entrées mal formées ignorées ; `[]` sans enchaînement. @private */
    static epreuvesDe(session) {
        const liste = session && Array.isArray(session.epreuves) ? session.epreuves : [];
        return liste.filter(x => x && Number.isInteger(x.rang) && typeof x.cle === 'string').map(x => ({
            rang: x.rang, cle: x.cle, resultat: x.resultat ?? null, gagnant: typeof x.gagnant === 'string' ? x.gagnant : null,
            fin: Number.isFinite(x.fin) ? x.fin : null,
            scores: Object.fromEntries(Object.entries(x.scores && typeof x.scores === 'object' ? x.scores : {}).filter(([, v]) => Number.isFinite(v))),
        }));
    }

    /**
     * Bots de la partie reçue (#332), à mettre à la suite des joueurs. Un bot animé ici garde son score local s'il est
     * plus haut (l'état reçu peut précéder l'enregistrement de son dernier point).
     * @private
     */
    static botsDe(session, moi, avant = []) {
        const recus = session && Array.isArray(session.bots) ? session.bots : [];
        return recus.filter(b => b && typeof b.id === 'string' && typeof b.name === 'string').map(b => {
            const pilote = moi !== null && b.pilotePar === moi;
            const local = avant.find(j => j.bot && j.id === b.id);
            const score = Math.max(b.score || 0, pilote && local ? local.score : 0);
            return { nom: b.name, score, leader: false, moi: false, erreurs: 0, indices: 0, verrouilles: [], parti: false, cooperation: 0, bot: true, id: b.id, niveau: typeof b.niveau === 'string' ? b.niveau : null, pilote };
        });
    }

    /** Lots tirés d'une épreuve reçue (#345), entrées mal formées ignorées ; `[]` sans tirage. @private */
    static lotsDe(epreuve) {
        if (!epreuve || !Array.isArray(epreuve.lots)) return [];
        return epreuve.lots.filter(l => l && Array.isArray(l.elements)).map(l => ({
            elements: l.elements.filter(Number.isInteger),
            propositions: Array.isArray(l.propositions) ? [...l.propositions] : null,
        }));
    }

    /**
     * Indices d'équipe révélés d'une épreuve reçue (#259) : rang → `[{ texte, joueur, a, reste }]` (`reste` : indices encore
     * disponibles après celui-ci, null si le serveur ne le dit pas), entrées mal formées ignorées. @private
     */
    static indicesEquipeDe(epreuve) {
        const indices = {};
        const recus = epreuve && epreuve.indices && typeof epreuve.indices === 'object' ? epreuve.indices : {};
        for (const [rang, liste] of Object.entries(recus)) {
            if (!/^\d+$/.test(rang) || !Array.isArray(liste)) continue;
            const textes = liste.filter(i => i && typeof i.texte === 'string')
                .map(i => ({ texte: i.texte, joueur: typeof i.joueur === 'string' ? i.joueur : null, a: Number.isFinite(i.a) ? i.a : null,
                    reste: Number.isInteger(i.reste) && i.reste >= 0 ? i.reste : null }));
            if (textes.length) indices[rang] = textes;
        }
        return indices;
    }

    /** Éléments partagés d'un état reçu (#257), ou `defaut`. @private */
    static partagesDe(session, defaut) {
        const r = session && session.repartition;
        return r && Array.isArray(r.partages) ? r.partages.map(p => ({ ...p })) : defaut;
    }

    /**
     * Présents (#357) : la présence brute sans les joueurs marqués `parti` (le serveur le sait dès la fermeture de la
     * page, la présence quelques secondes plus tard).
     * @private
     */
    static presentsDe(presence, joueurs) {
        const partis = new Set((joueurs || []).filter(j => j.parti).map(j => j.nom));
        return presence.filter(n => !partis.has(n));
    }

    /**
     * Repère générique du journal temps réel (#440) : `partie.etape` à chaque changement d'étape (salon, départ,
     * fin), pour tous les jeux. Au départ (`en_cours`), `retard` = écart (ms) entre l'heure commune et le `debut`
     * fixé par le serveur : grand après un rechargement en pleine partie (`avant` vaut alors `lobby` juste après
     * `partie.entree`). À la fin (`terminee`), `duree` de la partie (ms). Hors partie suivie, rien n'est noté.
     * @private
     */
    noterEtape(avant, courant) {
        const donnees = { etape: courant.etape, avant };
        const ecart = Number.isFinite(courant.debut) ? Math.round(this.api.horloge.maintenant() - courant.debut) : null;
        if (courant.etape === 'en_cours' && ecart !== null) donnees.retard = ecart;
        if (courant.etape === 'terminee' && ecart !== null) donnees.duree = ecart;
        this.api.tempsReel?.journal?.noter('partie.etape', donnees);
    }

    /** @private */
    changer(suivant) {
        const avant = this.etat();
        // Autre groupe, ou hors de tout groupe : la présence repart de celle de l'état suivant (vide en général)
        if (suivant.groupe !== this.courant.groupe || suivant.etape === 'hors') this.presenceBrute = [...(suivant.presents || [])];
        this.courant = { ...suivant, presents: Partie.presentsDe(this.presenceBrute, suivant.joueurs) };
        // Part reçue au démarrage (#257) ; pas au démarrage local de l'hôte : demarrer() la lit après la réponse du serveur
        if (avant.etape !== 'en_cours' && suivant.etape === 'en_cours' && !this.demarrageLocal) this.relirePart();
        if (avant.etape !== suivant.etape && suivant.etape !== 'hors') this.noterEtape(avant.etape, this.courant);
        const apres = this.etat();
        // Réglages gardés du début à la fin (#821) ; retour dans une partie lancée : `lobby` un instant
        // et partie ouverte dans un autre onglet : elle continue, « Jouer dans cet onglet » peut y ramener
        if (!suivant.ailleurs) this.api.configuration?.noterPartie(suivant.etape === 'en_cours' || (suivant.etape === 'lobby' && this.revientEnPartie));
        for (const ecouteur of this.ecouteurs) {
            try { ecouteur(apres, avant); } catch (e) { /* un écouteur ne bloque pas la partie */ }
        }
    }
}

/**
 * Délai (ms) après le retour de la page au bout duquel un flux temps réel resté muet est relancé (#428). Réglable par
 * les tests (`partie.constructor.VERIFICATION_RETOUR`).
 * @type {number}
 */
Partie.VERIFICATION_RETOUR = 4000;

/**
 * Délai (ms) au bout duquel une page cachée pendant la partie se retire de la présence et cède l'arbitrage (#441,
 * {@link Partie#relireAuRetour}). 0 par défaut : retrait immédiat, car un téléphone mis en veille suspend la page
 * presque aussitôt et un minuteur ne se déclencherait qu'au réveil. Réglable par les tests.
 * @type {number}
 */
Partie.RETRAIT_CACHEE = 0;

/**
 * Délai (ms) au bout duquel un deuxième abonné du même joueur est un autre appareil, et non la page d'avant un
 * rechargement (#838, `etat.autreAppareil`). Réglable par les tests.
 * @type {number}
 */
Partie.DELAI_AUTRE_APPAREIL = 10000;

/**
 * Intervalles (ms) entre les relectures d'une attente garantie ({@link Partie#attendre}, #428) : le dernier se répète.
 * Réglables par les tests (`partie.constructor.INTERVALLES_ATTENTE`).
 * @type {number[]}
 */
Partie.INTERVALLES_ATTENTE = [2000, 4000, 8000];

/** Délai de {@link DELAI_CONDUITE}, réglable par les tests. @type {number} */
Partie.DELAI_CONDUITE = DELAI_CONDUITE;

/**
 * Module multijoueur : crée des parties, invitations nominatives et briques d'équipe.
 * @class
 */
export class Multijoueur {
    /** @param {NavinumAPI} api */
    constructor(api) {
        this.api = api;
        /** Briques d'équipe en fonctions pures (#369) : écran, arbitre, vote (voir `NavinumAPI.equipe`). */
        this.equipe = equipe;
        /** Invitations nominatives reçues (#426) : lister, suivre en direct, refuser (voir {@link Invitations}). */
        this.invitations = new Invitations(api);
        /** Parties ouvertes aux autres visiteurs (#499) : lister, suivre en direct (voir {@link PartiesOuvertes}). */
        this.ouvertes = new PartiesOuvertes(api);
    }

    /**
     * Code d'invitation présent dans l'adresse de la page (lien de {@link Partie#lienInvitation}, `?nvgroupe=`), ou
     * null : l'interactif propose alors d'entrer dans ce groupe ({@link Partie#rejoindreParCode}).
     * @param {string} [adresse] - Adresse à lire (par défaut, celle de la page)
     * @returns {string|null}
     */
    codeInvitation(adresse) {
        const base = adresse || (typeof window !== 'undefined' && window.location ? window.location.href : null);
        if (!base) return null;
        try {
            const code = new URL(base).searchParams.get(PARAM_INVITATION);
            return code && code.trim() ? code.trim().toUpperCase() : null;
        } catch (e) {
            return null;
        }
    }

    /**
     * « Nouvelle partie » demandée à l'ouverture (#540) : `?nvnouvelle=1` dans l'adresse (bouton « Nouvelle partie » de
     * la présentation du jeu sur le portail). Lu une fois, puis retiré de l'adresse (un rechargement ne le relit pas). {@link Partie#reprendre}
     * quitte alors la partie gardée au lieu d'y revenir ; un jeu peut aussi s'en servir pour sa propre mémoire.
     * @param {string} [adresse] - Adresse à lire (par défaut, celle de la page, qui est alors nettoyée)
     * @returns {boolean}
     */
    nouvellePartieDemandee(adresse) {
        if (!adresse && this.nouvelle !== undefined) return this.nouvelle;
        const page = typeof window !== 'undefined' && window.location ? window.location.href : null;
        const base = adresse || page;
        let oui = false;
        try {
            const url = new URL(base);
            oui = url.searchParams.get(PARAM_NOUVELLE) === '1';
            if (!adresse && oui && typeof history !== 'undefined' && history.replaceState) {
                url.searchParams.delete(PARAM_NOUVELLE);
                history.replaceState(history.state, '', url.href);
            }
        } catch (e) {
            oui = false;
        }
        if (!adresse) this.nouvelle = oui;
        return oui;
    }

    /**
     * Entrée à terminer dans l'étape de la partie (#591), lue une seule fois pour la page puis retirée de l'adresse (un
     * rechargement ne la refait pas). Réservé à {@link Partie#reprendre}.
     * @returns {string|null}
     * @private
     */
    entreeDemandee() {
        if (this.entreeLue || typeof window === 'undefined' || !window.location) return null;
        this.entreeLue = true;
        try {
            const url = new URL(window.location.href);
            const demande = url.searchParams.get(PARAM_ENTREE);
            if (demande && typeof history !== 'undefined' && history.replaceState) {
                url.searchParams.delete(PARAM_ENTREE);
                history.replaceState(history.state, '', url.href);
            }
            return demande || null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Partie ouverte aux autres visiteurs désignée par l'adresse de la page (#499, `?nvouverte=<id>`), ou null.
     * {@link Partie#reprendre} y entre de lui-même, une fois le joueur connecté ; un jeu qui laisse jouer sans joueur s'en
     * sert pour demander la connexion (`api.auth.exigerJoueur()`), comme avec {@link Multijoueur#codeInvitation}.
     * @param {string} [adresse] - Adresse à lire (par défaut, celle de la page)
     * @returns {string|null}
     */
    idPartieOuverte(adresse) {
        const base = adresse || (typeof window !== 'undefined' && window.location ? window.location.href : null);
        try {
            const id = new URL(base).searchParams.get(PARAM_OUVERTE);
            return id && MOTIF_OUVERTE.test(id) ? id : null;
        } catch (e) {
            return null;
        }
    }

    /**
     * {@link Multijoueur#idPartieOuverte}, lu une seule fois puis retiré de l'adresse (un rechargement revient dans la
     * partie par la reprise). Réservé à {@link Partie#reprendre}.
     * @returns {string|null}
     * @private
     */
    ouverteDemandee() {
        const id = this.idPartieOuverte();
        if (!id || this.ouverteLue) return null;
        this.ouverteLue = true;
        if (typeof history !== 'undefined' && history.replaceState) {
            const url = new URL(window.location.href);
            url.searchParams.delete(PARAM_OUVERTE);
            history.replaceState(history.state, '', url.href);
        }
        return id;
    }

    /**
     * Panneau « Rejouer avec d'autres » (#499), à afficher par le jeu après une partie jouée seul : parties ouvertes du
     * même interactif, « Rejoindre » ou « Créer une partie ouverte ». Voir {@link Rejouer}. La partie rejointe ou créée est
     * `options.partie` : elle passe au lobby, le panneau se retire et le jeu montre sa salle d'attente (écrans communs,
     * {@link Multijoueur#entree}).
     * @param {Object} options - Voir {@link Rejouer}
     * @param {Partie} options.partie - Partie de la page
     * @param {HTMLElement} [options.element] - Où afficher le panneau (sinon, {@link Rejouer#afficher})
     * @returns {Rejouer} À libérer par `detruire()` quand le jeu quitte son écran de fin
     * @example
     * const panneau = api.multijoueur.rejouerAvecDautres({ partie, element: document.querySelector('#suite'), seul: () => rejouer() });
     */
    rejouerAvecDautres(options = {}) {
        const panneau = new Rejouer(this.api, options);
        if (options.element) panneau.afficher(options.element);
        return panneau;
    }

    /**
     * Écrans communs d'entrée en partie (#426) : créer, rejoindre par le code ou le lien, salle d'attente, lancer.
     * Voir {@link Entree} ; `entree.afficher(element)` les affiche.
     * @param {Partie} partie - Partie de la page ({@link Multijoueur#partie})
     * @param {Object} [options] - Voir {@link Entree}
     * @returns {Entree}
     */
    entree(partie, options = {}) {
        return new Entree(this.api, partie, options);
    }

    /**
     * Nouvelle partie (une par joueur et par page).
     * @param {Object} [options] - Voir {@link Partie}
     * @returns {Partie}
     */
    partie(options = {}) {
        const partie = new Partie(this.api, options);
        // Bandeau Navinum (#150) : score et notifications des autres joueurs, sans code dans l'interactif
        if (this.api.bandeau) this.api.bandeau.suivrePartie(partie);
        return partie;
    }
}

export default Multijoueur;
