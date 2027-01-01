/*
 * « Rayon de soleil » (#851) : le jeu (règles, dessin, cartes) et sa page Navinum sont dans @navinum/mini-jeux ; ici, ce qui lui est propre.
 */
import { ouvrirLaPage } from '@navinum/mini-jeux/page';
import { rayonDeSoleil } from '@navinum/mini-jeux/rayon-de-soleil';
import { reglagesDuJeu } from './reglages.js';

ouvrirLaPage({ jeu: rayonDeSoleil, reglages: reglagesDuJeu, evenement: 'vitraux.allumes', champ: 'lieu' });
