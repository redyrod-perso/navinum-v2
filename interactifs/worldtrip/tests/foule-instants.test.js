/* La foule qu'on contourne, à plusieurs instants, dans toutes les villes (#837) : trois fichiers, pour aller plus vite. */
import { fouleAPlusieursInstants } from './aide-foule.js';

fouleAPlusieursInstants((id) => !['bordeaux', 'nantes'].includes(id));
