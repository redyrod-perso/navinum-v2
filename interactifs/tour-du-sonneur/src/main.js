/*
 * « La tour du sonneur » (#644) : le jeu (règles, dessin, cartes) et sa page Navinum sont dans @navinum/mini-jeux ; ici, ce qui lui est propre.
 */
import { ouvrirLaPage } from '@navinum/mini-jeux/page';
import { tourDuSonneur } from '@navinum/mini-jeux/tour-du-sonneur';

ouvrirLaPage({ jeu: tourDuSonneur, reglages: (config) => config, evenement: 'cloche.sonnee', champ: 'tour' });
