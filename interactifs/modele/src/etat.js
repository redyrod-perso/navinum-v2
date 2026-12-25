/*
 * État de la page : le seul endroit où il vit. Les écrans (`src/ecrans/`) et le jeu (`src/jeu/`) le lisent et
 * l'écrivent ici. La librairie @navinum/api (`api`, SEUL accès à Navinum) est créée ici une fois pour toute la page.
 */
import { memoireDepart } from './logique/enigmes.js';

const { NavinumAPI } = window;
export const api = new NavinumAPI({
    debug: /[?&]debug\b/.test(window.location.search),
    mercureHub: window.APP_CONFIG?.MERCURE_PUBLIC_URL,
});
export const { erreurs } = NavinumAPI;
/** Racine de la page : chaque écran la remplace (`afficher()` de `ecrans/commun.js`). */
export const app = document.getElementById('app');
export const etatLocal = {
    nom: document.title.split(' — ')[0], config: null, partie: null, pseudo: '',
    /** Joueur en place sur l'écran du musée, venu du portail (badge, compte ou pseudo) : à ne pas déconnecter en fin de partie. */
    joueurDuPoste: false,
    entree: null, zoneEntree: null, retirerEntree: null, erreur: null, occupe: false,
    enigme: 0, retour: null, finEnvoyee: false, memoire: memoireDepart(null), recordBattu: false, regles: false,
    enigmeFocalisee: null, nfcOuvert: false,
    /** Le serveur garde le résultat du joueur jusqu'à la fin de l'épreuve : ses XP arriveront (jamais vrai sans joueur identifié). */
    gainsEnAttente: false,
    /** Attentes garanties en cours (#428, `logique/attente.js`) : nom → AbortController. */
    attentes: new Map(),
};
