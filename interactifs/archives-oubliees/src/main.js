/*
 * « Les Archives oubliées » : salle isométrique avec Phaser 3, en solo (phase 1, #260, mode entraînement) ou en
 * équipe de 2 à 8 joueurs qui se voient bouger (phase 2, #261), avec les énigmes de la mission (phase 3, #262).
 *
 * Organisation (#370) :
 * - src/monde/ : la logique du monde (projection, carte Tiled, collisions, profondeur, objets, caméra), en
 *   fonctions pures sans DOM ni Phaser, testées par `npm test` ;
 * - src/reseau/ : la logique du multijoueur (interpolation des autres joueurs, forme des positions, signaux
 *   prédéfinis, équipe, chronomètre commun), en fonctions pures testées par `npm test` ;
 * - src/enigmes/ : les énigmes, pilotées par la configuration (un affichage par type générique : code, choix, ordre,
 *   association, zone), logique testée par `npm test` ;
 * - src/scenes/ : Phaser (dessin de la salle et du personnage), chargé à la demande ;
 * - src/interface/ : attention, étapes du tutoriel ;
 * - src/etat.js : l'état de la page, à un seul endroit, et la librairie `api` ;
 * - src/ecrans/ : les écrans HTML (accueil, salon, salle, énigmes, tutoriel, fin, orientation) ;
 * - src/jeu/ : le déroulement (partie, signaux, chronomètre), la salle (portes, examen), les messages vocaux ;
 * - src/main.js (ce fichier) : le démarrage et le branchement sur Navinum.
 *
 * Navinum, uniquement par la librairie @navinum/api (aucun fetch ni stockage direct, vérifié par la CI) :
 * configuration (fiches des objets, énigmes sans leurs secrets, vitesse, durée), joueur, en-tête commun (`api.bandeau`),
 * commandes communes (`api.commandes` : clavier et joystick, #427), événements de jeu
 * (XP), équipe (`api.multijoueur` : l'hôte crée un groupe privé et partage son code ou son lien, puis lance la
 * partie), positions (`partie.positions`) et signaux (`partie.signaler`), présence, chronomètre commun
 * (`api.horloge`, échéance de l'épreuve), énigmes vérifiées par le serveur (`partie.verifier`, dépendances, validation
 * à deux, indices progressifs `partie.indice`, indices répartis `partie.onPart` / `partager`). Pas de pause : le jeu
 * se joue en direct à plusieurs (décision du porteur) ; aucune action n'est donc déclarée aux coins.
 */
import './styles.css';
import { apresIdentification, ecranPseudo } from './ecrans/accueil.js';
import { erreurBloquante } from './ecrans/commun.js';
import { surAttente, surPart } from './ecrans/enigmes.js';
import { lireEnigmes, lireMission } from './enigmes/mission.js';
import { api, etat } from './etat.js';
import { lireTutoriel } from './interface/tutoriel.js';
import { surPartie, surSignal } from './jeu/partie.js';
import { lireSalles } from './monde/salles.js';
import { dureeMission } from './reseau/equipe.js';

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
        if (config.bandeau !== false) api.bandeau.afficher({ entete: true });
        // Pas de pause dans ce jeu (le jeu final est en direct, #253)
        etat.joueur = await api.auth.joueurDeBorne(); // écran du musée (#5) ; null ailleurs
        etat.joueurDuPoste = Boolean(etat.joueur);
        if (config.modeBorne && !etat.joueur) return ecranPseudo();
        etat.joueur ??= await api.auth.exigerJoueur();
        // Page rechargée ou fermée en pleine partie : le joueur reprend sa place (#276) ; surPartie montre la salle
        if (await etat.partie.reprendre()) return undefined;
        return apresIdentification();
    } catch (e) {
        return erreurBloquante(e);
    }
}

demarrer();
