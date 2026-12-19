/*
 * Écran de chargement : titre et texte d'accueil de la destination (configuration), vraie barre de progression,
 * rappel des commandes, puis « Entrer » une fois tout prêt. Textes de la configuration : textContent, jamais du HTML.
 */
import { el } from '../affichage/dom.js';
import { annoncer } from '../affichage/annonce.js';
import { etatLocal } from '../etat.js';

const COMMANDES_CLAVIER = [
    ['ZQSD, WASD ou flèches', 'se déplacer'],
    ['Maj', 'courir'],
    ['Souris, bouton enfoncé', 'tourner la caméra'],
    ['Molette, pincer au pavé tactile, + et −', 'zoomer (de tout près à la vue d’ensemble)'],
    ['E', 'parler, examiner'],
    ['J, Tab, Échap', 'carnet, autour de moi, menu'],
];
const COMMANDES_TACTILES = [
    ['Joystick en bas à droite', 'se déplacer (à fond : courir)'],
    ['Glisser sur la scène', 'tourner la caméra'],
    ['Pincer, ou boutons + et − à droite', 'zoomer (même joystick tenu)'],
    ['Bouton en bas à gauche', 'parler, examiner'],
];

/**
 * Construit l'écran de `destination` ({ titre, accueil }, src/logique/voyage.js) ; rend { racine,
 * progres(fraction, etape), pret(onEntrer), erreur(message) }.
 */
export function ecranChargement(destination) {
    const { mobile } = etatLocal;
    const barre = el('progress', { class: 'wt-chargement__barre', max: '100', value: '0', 'aria-label': 'Chargement de la destination' });
    // Pas de zone aria-live ici : chaque pourcentage serait lu ; la barre porte la valeur, « prêt » est annoncé
    const etape = el('p', { class: 'nv-doux wt-chargement__etape' }, 'Chargement du moteur 3D…');
    const entrer = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal wt-chargement__entrer', disabled: true }, 'Entrer');
    const commandes = (mobile ? COMMANDES_TACTILES : COMMANDES_CLAVIER)
        .map(([touche, action]) => el('li', {}, el('strong', {}, touche), ` : ${action}`));
    const racine = el('section', { class: 'wt-chargement nv-panneau', 'aria-labelledby': 'wt-titre' },
        el('p', { class: 'nv-doux wt-chargement__jeu' }, etatLocal.nom),
        el('h1', { id: 'wt-titre' }, destination.titre || etatLocal.nom),
        destination.accueil ? el('p', { class: 'wt-chargement__accueil' }, destination.accueil) : null,
        barre,
        etape,
        el('h2', { class: 'wt-chargement__sous-titre' }, 'Commandes'),
        el('ul', { class: 'wt-chargement__commandes' }, commandes),
        entrer);
    return {
        racine,
        /** `fraction` de 0 à 1, `texte` : l'étape en cours. */
        progres(fraction, texte) {
            barre.value = String(Math.round(Math.max(0, Math.min(1, fraction)) * 100));
            if (texte) etape.textContent = texte;
        },
        pret(onEntrer) {
            barre.value = '100';
            etape.textContent = 'Prêt.';
            entrer.disabled = false;
            entrer.addEventListener('click', onEntrer, { once: true });
            entrer.focus();
            annoncer('La destination est prête. Bouton Entrer.');
        },
        erreur(message) {
            etape.textContent = message;
            etape.classList.add('nv-alerte', 'nv-alerte--erreur');
            etape.setAttribute('role', 'alert');
            barre.hidden = true;
        },
    };
}
