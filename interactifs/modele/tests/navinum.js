// Chargé avant les tests (`npm test`) : les briques d'équipe de la librairie (#369), que la page reçoit de Navinum
// (`NavinumAPI.equipe`), prises dans ses sources.
import { equipe } from '../../../assets/lib/navinum-api/src/modules/multijoueur/Equipe.js';

globalThis.NavinumAPI = { ...globalThis.NavinumAPI, equipe };
