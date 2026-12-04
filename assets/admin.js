/*
 * Point d'entrée de l'admin (#224) : Bootstrap et ses icônes servis par Navinum (AssetMapper), sans CDN, pour que
 * l'admin garde sa mise en page sur un réseau sans Internet. `bootstrap` reste global pour les scripts des pages
 * (déclarés en `type="module"` : ils s'exécutent après ce module).
 */
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.min.css';
import * as bootstrap from 'bootstrap';

window.bootstrap = bootstrap;
