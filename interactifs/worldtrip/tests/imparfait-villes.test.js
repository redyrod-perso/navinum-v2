/* Joueur imparfait (#828), voir aide-imparfait.js : Bordeaux, et toute ville ajoutée. */
import { imparfaitDansLesVilles } from './aide-imparfait.js';

imparfaitDansLesVilles((id) => !['la-rochelle', 'marseille', 'nantes'].includes(id));
