/*
 * Point d'entrée de l'admin (#224) : Bootstrap, ses icônes et la police servis par Navinum (AssetMapper), sans CDN, pour
 * que l'admin garde sa mise en page sur un réseau sans Internet. `bootstrap` reste global pour les scripts des pages
 * (déclarés en `type="module"` : ils s'exécutent après ce module). Habillage et outils communs (#776) : styles/admin.css,
 * recherche rapide, thème, page « Programmation ».
 */
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.min.css';
import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import './styles/admin.css';
import * as bootstrap from 'bootstrap';
import { brancherAller } from './admin/aller.js';
import { monterMusee } from './admin/musee.js';

window.bootstrap = bootstrap;

const palette = document.getElementById('aller');
const boutonAller = document.querySelector('[data-aller]');
if (palette && boutonAller) brancherAller(palette, boutonAller);

const musee = document.querySelector('[data-musee]');
// Glisser-déposer (#777) : sans lui, les boutons et les listes du panneau suffisent
if (musee) import('sortablejs').then((m) => m.default, () => null).then((Sortable) => monterMusee(musee, { Sortable }));

const parcours = document.querySelector('[data-parcours]');
// Page d'un parcours (#819) : sans SortableJS, les flèches et « Avancer » / « Reculer » suffisent
if (parcours) {
    Promise.all([import('./admin/parcours.js'), import('sortablejs').then((m) => m.default, () => null)])
        .then(([{ monterParcours }, Sortable]) => monterParcours(parcours, { Sortable }))
        .catch(() => document.documentElement.classList.remove('js')); // module perdu : la liste et ses formulaires reviennent
}

const portail = document.querySelector('[data-portail]');
// Page du portail (#820) : sans SortableJS, les flèches suffisent
if (portail) {
    Promise.all([import('./admin/portail.js'), import('sortablejs').then((m) => m.default, () => null)])
        .then(([{ monterPortail }, Sortable]) => monterPortail(portail, { Sortable }))
        .catch(() => document.documentElement.classList.remove('js')); // module perdu : le formulaire revient
}

const reglages = document.querySelector('[data-reglages]');
// Réglages d'un jeu (#822) : sans ce module, un lien mène à la page habituelle ; sans SortableJS, les flèches suffisent
if (reglages) {
    Promise.all([import('./admin/reglages.js'), import('sortablejs').then((m) => m.default, () => null)])
        .then(([{ monterReglages }, Sortable]) => monterReglages(reglages, JSON.parse(document.getElementById('reglages-donnees').textContent), { Sortable }))
        .catch((erreur) => { console.error(erreur); document.querySelector('[data-reglages-secours]').hidden = false; });
}

const theme = document.querySelector('[data-theme]');
if (theme) {
    const racine = document.documentElement;
    const montrer = () => theme.setAttribute('aria-pressed', 'dark' === racine.dataset.bsTheme ? 'true' : 'false');
    theme.hidden = false;
    montrer();
    theme.addEventListener('click', () => {
        racine.dataset.bsTheme = 'dark' === racine.dataset.bsTheme ? 'light' : 'dark';
        try { localStorage.setItem('navinum-admin-theme', racine.dataset.bsTheme); } catch { /* stockage refusé : thème de la page seulement */ }
        montrer();
    });
}
