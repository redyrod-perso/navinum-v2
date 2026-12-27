/*
 * Écran de chargement : titre et texte d'accueil de la destination (configuration), vraie barre de progression,
 * niveau de difficulté (#574, src/ecrans/niveaux.js), rappel des commandes, puis « Entrer » une fois tout prêt. Textes
 * de la configuration : textContent, jamais du HTML.
 */
import { el } from '../affichage/dom.js';
import { annoncer } from '../affichage/annonce.js';
import { icone } from '../affichage/icones.js';
import { api, etatLocal } from '../etat.js';
import { choixDuNiveau } from './niveaux.js';

const COMMANDES_CLAVIER = [
    ['ZQSD, WASD ou flèches', 'se déplacer'],
    ['Maj', 'courir'],
    ['Souris, bouton enfoncé', 'tourner la caméra'],
    ['Molette, pincer au pavé tactile, + et −', 'zoomer (de tout près à la vue de dessus)'],
    ['E', 'parler, examiner'],
    ['J, Tab, Échap', 'carnet, lieux proches, menu'],
];
const COMMANDES_TACTILES = [
    ['Joystick en bas à droite', 'se déplacer (à fond : courir)'],
    ['Glisser sur la scène', 'tourner la caméra'],
    ['Pincer, ou boutons + et − à droite', 'zoomer (même joystick tenu)'],
    ['Bouton « Parler », en bas', 'parler ; « Examiner » ou « Monter » selon l’endroit'],
];

/**
 * Construit l'écran de `destination` ({ titre, accueil }, src/logique/voyage.js). `actions` : { choisir(id) (niveau
 * coché), entrer(), duDebut() (#687), revoir() (tutoriel) }. Rend { racine, progres(fraction, etape), niveau(vue, note), decor(), pret(), occuper(debut),
 * liberer(), reprise(possible), refuser(message), erreur(message), lecture(suivre), tutoriel({ lu }), equipe(texte) }.
 *
 * « Entrer » s'ouvre quand le décor est chargé (decor()) si le joueur a un niveau à choisir : l'entrée finit alors de
 * préparer la destination ; sinon quand la destination est prête (pret()). Jamais tant que l'hôte n'a pas choisi.
 */
export function ecranChargement(destination, actions) {
    const { mobile } = etatLocal;
    const barre = el('progress', { class: 'wt-chargement__barre', max: '100', value: '0', 'aria-label': 'Chargement de la destination' });
    // Pas de zone aria-live ici : chaque pourcentage serait lu ; la barre porte la valeur, « prêt » est annoncé
    const etape = el('p', { class: 'nv-doux wt-chargement__etape' }, 'Chargement du moteur 3D…');
    const entrer = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal wt-chargement__entrer', disabled: true, onclick: () => { if (!etat.occupe) actions.entrer(); } }, 'Entrer');
    // Position gardée (#687) : « Entrer » y ramène, et ce bouton repart du début
    const duDebut = el('button', { type: 'button', class: 'nv-bouton wt-chargement__debut', disabled: true, hidden: true, onclick: () => { if (!etat.occupe) actions.duDebut(); } },
        el('span', {}, 'Repartir du début', el('span', { class: 'wt-chargement__ville' }, ' de la ville')));
    const commandes = (mobile ? COMMANDES_TACTILES : COMMANDES_CLAVIER)
        .map(([touche, action]) => el('li', {}, el('strong', {}, touche), ` : ${action}`));
    const niveaux = choixDuNiveau({ surChoisir: (id) => actions.choisir(id) });
    // Commandes dépliées, sauf avec les cartes des niveaux : « Entrer » resterait hors de l'écran d'un téléphone
    const aide = el('details', { class: 'wt-chargement__aide', open: true },
        el('summary', { class: 'wt-chargement__sous-titre' }, 'Commandes'),
        el('ul', { class: 'wt-chargement__commandes' }, commandes));
    const lu = el('span', { class: 'wt-chargement__lu', hidden: true }, icone('coche'), 'Tutoriel lu');
    const tutoriel = el('div', { class: 'wt-chargement__tutoriel', hidden: true }, lu,
        el('button', { type: 'button', class: 'wt-tutoriel__lien', onclick: () => actions.revoir() }, 'Revoir le tutoriel'));
    const equipe = el('p', { class: 'nv-doux wt-chargement__equipe', hidden: true });
    const racine = el('section', { class: 'wt-chargement nv-panneau', 'aria-labelledby': 'wt-titre' },
        el('p', { class: 'nv-doux wt-chargement__jeu' }, etatLocal.nom),
        el('h1', { id: 'wt-titre' }, destination.titre || etatLocal.nom),
        destination.accueil ? el('p', { class: 'wt-chargement__accueil' }, destination.accueil) : null,
        barre,
        etape,
        equipe,
        niveaux.racine,
        tutoriel,
        aide,
        el('div', { class: 'wt-chargement__pied' }, entrer, duDebut));
    const etat = { mode: 'aucun', decor: false, pret: false, occupe: false, erreur: false, lecture: null };
    /** Tutoriel ouvert par-dessus (#581) : il montre l'avancement à sa place. */
    const informer = () => etat.lecture?.({ fraction: Number(barre.value) / 100, texte: etape.textContent, equipe: equipe.textContent, erreur: etat.erreur });
    /** « Entrer » vient de s'ouvrir, ou le tutoriel de se fermer : le bouton prend le focus, l'état est annoncé. */
    const annoncerPret = () => {
        // Un joueur qui parcourt les cartes au clavier garde sa place
        if (!niveaux.racine.contains(document.activeElement)) entrer.focus({ preventScroll: true });
        annoncer(`La destination est prête. ${etat.mode === 'choix' ? 'Choisis ton niveau, puis bouton' : 'Bouton'} ${entrer.textContent}.`);
    };
    const maj = () => {
        if (etat.erreur || etat.occupe) return;
        const ouvert = etat.pret || (etat.decor && etat.mode === 'choix');
        const ouvre = ouvert && entrer.disabled;
        entrer.disabled = !ouvert;
        duDebut.disabled = !ouvert;
        if (!(etat.decor || etat.pret)) return;
        etape.textContent = ouvert ? 'Prêt.' : etat.mode === 'attente' ? 'Décor prêt. En attente du choix de l’hôte…' : 'Préparation de la destination…';
        informer();
        if (ouvre && !etat.lecture) annoncerPret();
    };
    /** L'appui n'a pas abouti : les boutons reviennent, « Entrer » reprend le focus. */
    const rendre = () => {
        etat.occupe = false;
        for (const b of [entrer, duDebut]) {
            api.boutons.liberer(b);
            b.disabled = true;
        }
        maj();
    };
    return {
        racine,
        /** `fraction` de 0 à 1, `texte` : l'étape en cours. */
        progres(fraction, texte) {
            barre.value = String(Math.round(Math.max(0, Math.min(1, fraction)) * 100));
            if (texte) etape.textContent = texte;
            informer();
        },
        /** Niveau à montrer (src/logique/choix-niveau.js vueDuNiveau()) ; `note` : avertissement sous les cartes. */
        niveau(vue, note) {
            if (etat.erreur) return; // le message d'erreur reste seul
            const cartes = vue.mode === 'choix' || vue.mode === 'attente';
            if (cartes !== racine.classList.contains('wt-chargement--niveaux')) aide.open = !cartes;
            racine.classList.toggle('wt-chargement--niveaux', cartes);
            etat.mode = vue.mode;
            niveaux.montrer(vue, note);
            maj();
        },
        /** Modèles et terrains chargés. */
        decor() {
            barre.value = '100';
            etat.decor = true;
            maj();
        },
        /** Destination prête : il ne reste qu'à entrer. */
        pret() {
            etat.pret = true;
            maj();
        },
        /** Appui pris en compte (#689) : « On y va… » sur le bouton touché (`debut` : « Repartir du début »), l'autre inactif. */
        occuper(debut) {
            etat.occupe = true;
            (debut ? entrer : duDebut).disabled = true;
            api.boutons.marquer(debut ? duDebut : entrer, { texte: 'On y va…' });
            etape.textContent = 'Préparation de la destination…';
            annoncer('On y va…');
        },
        /** Une position gardée vaut-elle au niveau montré (#687) ? « Reprendre où j'en étais » et « Repartir du début » à la place d'« Entrer ». */
        reprise(possible) {
            entrer.textContent = possible ? 'Reprendre où j’en étais' : 'Entrer';
            duDebut.hidden = !possible;
        },
        /** « Entrer » annulé (le niveau de la partie n'est pas celui coché) : le bouton revient quand tout est prêt. */
        liberer() {
            rendre();
        },
        /** L'entrée n'a pas pu se faire (niveau non enregistré) : `message`, et « Entrer » à nouveau. */
        refuser(message) {
            rendre();
            etape.textContent = message;
            annoncer(message);
        },
        erreur(message) {
            etat.erreur = true;
            etape.textContent = message;
            etape.classList.add('nv-alerte', 'nv-alerte--erreur');
            etape.setAttribute('role', 'alert');
            barre.hidden = true;
            niveaux.racine.hidden = true;
            entrer.disabled = true;
            duDebut.disabled = true;
            informer();
        },
        /** Il y a un tutoriel à revoir ; `lu` : ce joueur vient de le lire jusqu'au bout. */
        tutoriel({ lu: fini }) {
            tutoriel.hidden = false;
            lu.hidden = !fini;
        },
        /** À plusieurs : où en sont les coéquipiers (src/logique/lecture.js), ou ''. */
        equipe(texte) {
            if (equipe.textContent === texte) return;
            equipe.textContent = texte;
            equipe.hidden = !texte;
            informer();
        },
        /**
         * Tutoriel ouvert (#581) : `suivre({ fraction, texte, equipe, erreur })` reçoit l'avancement, et cet écran ne prend plus le
         * focus. Tutoriel fermé : `lecture(null)`, « Entrer » le prend s'il est déjà ouvert.
         */
        lecture(suivre) {
            etat.lecture = suivre;
            if (suivre) informer();
            else if (etat.erreur) annoncer(etape.textContent); // écrite pendant que l'écran était derrière le dialogue
            else if (!entrer.disabled) annoncerPret();
        },
    };
}
