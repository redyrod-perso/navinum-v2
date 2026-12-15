/**
 * Choix de l'écran d'après l'état de la partie (`ecranDe()`, logique pure testée). Accueil et salle d'attente (`lobby`) :
 * les écrans communs d'entrée en partie (`accueil.js`), qui suivent seuls la partie jusqu'au lancement.
 */
import { ecranDe } from '../logique/enigmes.js';
import { etatLocal } from '../etat.js';
import { ecranAccueil } from './accueil.js';
import { ecranFin } from './fin.js';
import { ecranJeu } from './jeu.js';

export function rendre() {
    const { config, partie } = etatLocal;
    if (!config || !partie) return;
    const etat = partie.etat();
    const ecrans = { accueil: ecranAccueil, lobby: ecranAccueil, jeu: ecranJeu, fin: ecranFin };
    return ecrans[ecranDe(etat)](etat);
}
