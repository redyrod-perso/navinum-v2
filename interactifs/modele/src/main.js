/*
 * Modèle d'interactif Navinum (#101) : le jeu « Énigmes », en JavaScript sans framework.
 *
 * Organisation à garder dans un nouveau jeu (#370) :
 * - src/logique/ : les règles du jeu, en fonctions pures (sans DOM ni librairie), testées par `npm test` (tests/) ;
 * - src/etat.js : l'état de la page, à un seul endroit, et la librairie @navinum/api créée une fois ;
 * - src/ecrans/ : un fichier par écran (accueil, jeu, fin), `commun.js` pour ce qu'ils partagent, `rendre.js`
 *   qui choisit l'écran ;
 * - src/jeu/ : ce que fait le jeu en réponse au joueur et à la partie (actions, déroulement) ;
 * - src/affichage/ : les outils d'affichage (DOM, annonces aux lecteurs d'écran) ;
 * - src/main.js (ce fichier) : le démarrage et le branchement sur Navinum.
 *
 * Il montre tout ce dont un jeu a besoin, toujours par la librairie @navinum/api (SEUL accès à Navinum : aucun fetch,
 * EventSource ou localStorage direct, vérifié par la CI) :
 * - la configuration (réglée dans l'admin, sans les champs secrets) : api.configuration.charger() ;
 * - le joueur : connecté par le portail (api.auth.exigerJoueur), en place sur un écran du musée (api.auth.joueurDeBorne),
 *   ou pseudo saisi sur place en mode borne ;
 * - l'en-tête commun (accueil, retour, nom, XP, profil) : api.bandeau.afficher({ entete: true }) ; score arcade : api.arcade ;
 * - la mémoire du joueur d'une partie à l'autre (son record) : api.memoire ;
 * - l'entrée en partie par les écrans communs à tous les jeux (créer, code à 4 caractères, lien partagé, jouer seul,
 *   salle d'attente) : api.multijoueur.entree (src/ecrans/accueil.js) ; retour après un rechargement : partie.reprendre() ;
 * - une partie de groupe dont l'épreuve est vérifiée par le serveur (api.multijoueur.partie, partie.verifier) : les
 *   solutions ne quittent jamais le serveur, qui tient les scores, la fin et le gagnant ;
 * - un événement de fin de partie pour la gamification (XP, médailles), dont le serveur reprend le résultat.
 * - des repères du journal temps réel (logique/reperes.js) aux moments clés, pour lire la chronologie d'une partie.
 *
 * Pour démarrer un nouveau jeu : bin/nouvel-interactif <nom> "<Libellé>" (copie ce modèle avec un nouvel identifiant).
 */
import './styles.css';
import { el } from './affichage/dom.js';
import { memoireDepart } from './logique/enigmes.js';
import { api, erreurs, etatLocal } from './etat.js';
import { afficher } from './ecrans/commun.js';
import { rendre } from './ecrans/rendre.js';
import { entrerParLien } from './ecrans/accueil.js';
import { surChangement } from './jeu/partie.js';

api.onError((info) => console.warn(`[${etatLocal.nom}] ${info.code} :`, info.message));

async function demarrer() {
    try {
        api.horloge.synchroniser(); // heure du serveur, pour un chrono commun
        const { config, manifest, interactif } = await api.configuration.charger();
        etatLocal.config = config;
        // Nom du jeu : celui saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste ; jamais en dur
        etatLocal.nom = interactif.libelle || manifest?.libelle || etatLocal.nom;
        document.title = `${etatLocal.nom} — Navinum`;
        etatLocal.partie = api.multijoueur.partie({ interactif: manifest?.id });
        etatLocal.partie.onChange(surChangement);
        if (config.bandeau !== false) api.bandeau.afficher({ entete: true });
        // Écran du musée : le joueur qui y est en place (badge…), sinon null ; sur une borne, le jeu demande alors le nom
        const surPlace = await api.auth.joueurDeBorne();
        etatLocal.joueurDuPoste = Boolean(surPlace);
        const joueur = surPlace ?? (config.modeBorne ? null : await api.auth.exigerJoueur());
        if (joueur) {
            etatLocal.pseudo = joueur.pseudo;
            // Mémoire du joueur : son record (null au premier passage)
            etatLocal.memoire = memoireDepart(await api.memoire.lire().catch(() => null));
        }
        // Page rechargée en pleine partie ou en salle d'attente : le joueur reprend sa place (onChange l'affiche)
        if (!config.modeBorne && await etatLocal.partie.reprendre()) return;
        rendre();
        // Lien partagé (`?nvgroupe=<code>`) : directement dans la salle d'attente (pas sur une borne, appareil partagé)
        if (!config.modeBorne) await entrerParLien();
    } catch (e) {
        afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message));
    }
}

demarrer();
