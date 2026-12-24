/*
 * Point d'entrée de l'admin (#224) : Bootstrap, ses icônes et la police servis par Navinum (AssetMapper), sans CDN, pour
 * que l'admin garde sa mise en page sur un réseau sans Internet. `bootstrap` reste global pour les scripts des pages
 * (déclarés en `type="module"` : ils s'exécutent après ce module). Habillage et outils communs (#621) : styles/admin.css,
 * barre « Enregistrer », recherche rapide, thème.
 */
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.min.css';
import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import './styles/admin.css';
import * as bootstrap from 'bootstrap';
import { brancherAller } from './admin/aller.js';
import { surveiller } from './admin/enregistrement.js';

window.bootstrap = bootstrap;

const racine = document.documentElement;

document.querySelectorAll('form[data-enregistrer]').forEach(surveiller);

const palette = document.getElementById('aller');
const boutonAller = document.querySelector('[data-aller]');
if (palette && boutonAller) brancherAller(palette, boutonAller);

const theme = document.querySelector('[data-theme]');
if (theme) {
    const montrer = () => theme.setAttribute('aria-pressed', 'dark' === racine.dataset.bsTheme ? 'true' : 'false');
    theme.hidden = false;
    montrer();
    theme.addEventListener('click', () => {
        racine.dataset.bsTheme = 'dark' === racine.dataset.bsTheme ? 'light' : 'dark';
        try { localStorage.setItem('navinum-admin-theme', racine.dataset.bsTheme); } catch { /* stockage refusé : thème de la page seulement */ }
        montrer();
    });
}

// Le lieu courant est visible dans un menu plus haut que l'écran
document.querySelector('.adm-menu [aria-current="page"], .adm-menu [aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
