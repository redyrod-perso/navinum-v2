/* Encart « Le savais-tu ? » : explication d'une étape de mission, fait donné sous un dialogue (#828). */
import { el } from '../affichage/dom.js';

/** `contenu` : texte, ou nœud. */
export const savaisTu = (contenu) => el('div', { class: 'wt-etape__savais' },
    el('p', { class: 'wt-etape__encart-titre nv-petit' }, 'Le savais-tu ?'), typeof contenu === 'string' ? el('p', {}, contenu) : contenu);
