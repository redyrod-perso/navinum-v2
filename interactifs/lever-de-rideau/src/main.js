/*
 * « Lever de rideau » (#746) : le jeu (règles, dessin, cartes) et sa page Navinum sont dans @navinum/mini-jeux ; ici, ce qui lui est propre.
 */
import { ouvrirLaPage } from '@navinum/mini-jeux/page';
import { leverDeRideau } from '@navinum/mini-jeux/lever-de-rideau';
import { reglagesDuJeu } from './reglages.js';

ouvrirLaPage({ jeu: leverDeRideau, reglages: reglagesDuJeu, evenement: 'spectacle.reussi', champ: 'spectacle' });
