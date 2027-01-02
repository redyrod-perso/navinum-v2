/*
 * « Rouages » (#892) : le jeu (règles, dessin, cartes) et sa page Navinum sont dans @navinum/mini-jeux ; ici, ce qui lui est propre.
 */
import { ouvrirLaPage } from '@navinum/mini-jeux/page';
import { rouages } from '@navinum/mini-jeux/rouages';

ouvrirLaPage({ jeu: rouages, reglages: (config) => config, evenement: 'mecanisme.repare', champ: 'mecanique' });
