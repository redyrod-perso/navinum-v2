/*
 * Modèle d'interactif Navinum (#101) : le jeu « Énigmes », en JavaScript sans framework.
 *
 * Organisation à garder dans un nouveau jeu (#370) :
 * - src/logique/ : les règles du jeu, en fonctions pures (sans DOM ni librairie), testées par `npm test` (tests/) ;
 * - src/etat.js : l'état de la page, à un seul endroit, et la librairie @navinum/api créée une fois ;
 * - src/ecrans/ : un fichier par écran (accueil, salon, jeu, fin), `commun.js` pour ce qu'ils partagent, `rendre.js`
 *   qui choisit l'écran ;
 * - src/jeu/ : ce que fait le jeu en réponse au joueur et à la partie (actions, déroulement) ;
 * - src/affichage/ : les outils d'affichage (DOM, annonces aux lecteurs d'écran) ;
 * - src/main.js (ce fichier) : le démarrage et le branchement sur Navinum.
 *
 * Il montre tout ce dont un jeu a besoin, toujours par la librairie @navinum/api (SEUL accès à Navinum : aucun fetch,
 * EventSource ou localStorage direct, vérifié par la CI) :
 * - la configuration (réglée dans l'admin, sans les champs secrets) : api.configuration.charger() ;
 * - le joueur : connecté par le portail (api.auth.exigerJoueur), ou pseudo saisi sur place en mode borne ;
 * - les coins Navinum (portail, plein écran, profil) : api.bandeau.afficher() ; score arcade : api.arcade ;
 * - la mémoire du joueur d'une partie à l'autre (dernier groupe, record) : api.memoire ;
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
        if (config.bandeau !== false) api.bandeau.afficher();
        if (!config.modeBorne) {
            etatLocal.pseudo = (await api.auth.exigerJoueur()).pseudo;
            // Mémoire du joueur : dernier groupe et record (null au premier passage)
            etatLocal.memoire = memoireDepart(await api.memoire.lire().catch(() => null));
        }
        api.multijoueur.groupes.lister().then((liste) => { etatLocal.groupes = liste.map((g) => g.nom); rendre(); }).catch(() => {});
        rendre();
    } catch (e) {
        afficher(el('p', { class: 'nv-alerte nv-alerte--erreur', role: 'alert' }, erreurs.decrire(e).message));
    }
}

demarrer();
