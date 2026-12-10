/** Choix de l'écran d'après l'état de la partie (`ecranDe()`, logique pure testée). */
import { ecranDe } from '../logique/enigmes.js';
import { etatLocal } from '../etat.js';
import { ecranAccueil } from './accueil.js';
import { ecranFin } from './fin.js';
import { ecranJeu } from './jeu.js';
import { ecranLobby } from './salon.js';

export function rendre() {
    const { config, partie } = etatLocal;
    if (!config || !partie) return;
    const etat = partie.etat();
    const ecrans = { accueil: ecranAccueil, lobby: ecranLobby, jeu: ecranJeu, fin: ecranFin };
    return ecrans[ecranDe(etat)](etat);
}
