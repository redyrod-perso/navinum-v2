/*
 * « Cartons percés » (#867) : le jeu (règles, dessin, cartes) et sa page Navinum sont dans @navinum/mini-jeux ; ici, ce qui lui est propre.
 */
import { cartonsPerces } from '@navinum/mini-jeux/cartons-perces';
import { ouvrirLaPage } from '@navinum/mini-jeux/page';

ouvrirLaPage({ jeu: cartonsPerces, reglages: (config) => config, evenement: 'etoffe.tissee', champ: 'dessin' });
