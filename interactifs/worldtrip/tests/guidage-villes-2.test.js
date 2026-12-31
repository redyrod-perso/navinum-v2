/* L'autre partie de guidage-villes.test.js ; Paris, la plus grande, est dans guidage-villes-3.test.js (#759). */
import { guiderDansLesVilles } from './aide-guidage-villes.js';

guiderDansLesVilles((ville) => ville >= 'm' && ville !== 'paris');
