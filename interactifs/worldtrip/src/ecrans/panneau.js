/*
 * Fenêtres par-dessus la scène (dialogue, fiche, carnet, menu) : un <dialog> modal du navigateur, qui garde le focus à
 * l'intérieur et le rend à l'élément d'avant. Une seule à la fois. Volet à trait doré (#710) : en bas quand l'écran est debout,
 * à droite quand il est couché ; `wt-panneau--grand` : au milieu et en grand (carte, photo, tutoriel).
 * À l'écran, une seule façon de fermer : la croix (Échap aussi). Pas de bouton « Fermer » ou « Plus tard » dans le contenu.
 *
 * Suite au même endroit (#712) : `dans`, le panneau déjà ouvert, reçoit le nouveau contenu, qui glisse à la place de l'ancien.
 */
import { annoncer } from '../affichage/annonce.js';
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';

let ouvert = null;

/** Après un changement de contenu, un second toucher ne compte pas pendant ce temps (ms) : il répondrait sans lire. */
export const GARDE = 500;

/** Un panneau est-il ouvert ? (les commandes du jeu sont alors coupées) */
export const panneauOuvert = () => Boolean(ouvert?.racine.open); // `open` tombe dès close(), l'événement « close » vient après

const textesDuTitre = (titre, surtitre) => (surtitre
    ? [el('span', { class: 'wt-panneau__surtitre' }, surtitre, el('span', { class: 'sr-only' }, ' : ')), el('span', {}, titre)] : [el('span', {}, titre)]);

/** Ferme le panneau ouvert, s'il y en a un (le groupe part vers la destination suivante, #406). */
export function fermerPanneau() {
    ouvert?.fermer();
}

/**
 * Ouvre un panneau : `titre` (h2), `surtitre` (au-dessus, en petit, lu avec lui), `contenu` (nœuds), `classe` (variante), `surFermer()` après la fermeture.
 * Rend { racine, corps, fermer(apres), garder() } : `apres()` est appelé après `surFermer()` ; `garder()` : les touchers du contenu ne
 * comptent plus pendant GARDE ms. `surQuitter()` : ce contenu s'en va (fermé ou remplacé), pour arrêter ses minuteries. `dans` : panneau encore
 * ouvert à continuer (sinon un nouveau s'ouvre) ; son `surFermer` d'avant n'est pas appelé, le focus va au titre et `annonce` est lue. `focus` : l'élément qui prend le focus (sinon le premier bouton du contenu ; la croix
 * seulement s'il n'y en a pas), ou 'titre' : rien à presser encore ; `titreActif()` dit s'il y est resté. `croix` faux : le contenu a déjà son bouton pour sortir, en haut (« Passer » du tutoriel). `modal` faux (aperçu de
 * l'admin, #580) : simplement affiché, sans prendre le focus, qui est dans le formulaire de l'admin.
 */
export function ouvrirPanneau({ titre, surtitre = '', contenu = [], classe = '', surFermer, surQuitter, focus, decrit, croix = true, modal = true, dans = null, annonce = '' }) {
    if (dans && dans === ouvert && dans.racine.open) {
        dans.remplacer({ titre, surtitre, contenu, classe, surFermer, surQuitter, decrit });
        annoncer(annonce);
        return dans;
    }
    ouvert?.fermer();
    const idTitre = `wt-panneau-titre-${Date.now()}`;
    const corps = el('div', { class: 'wt-panneau__corps' }, contenu);
    const fermeture = croix ? el('button', {
        type: 'button', class: 'nv-bouton wt-panneau__croix', 'aria-label': 'Fermer', title: 'Fermer', onclick: () => panneau.fermer(),
    }, icone('croix')) : null;
    const entete = el('h2', { id: idTitre, class: 'wt-panneau__titre', tabindex: '-1' }, textesDuTitre(titre, surtitre));
    const classes = (variante) => `wt-panneau nv-panneau ${variante}`.trim();
    const racine = el('dialog', { class: classes(classe), 'aria-labelledby': idTitre }, el('div', { class: 'wt-panneau__tete' }, entete, fermeture), corps);
    if (decrit) racine.setAttribute('aria-describedby', decrit);
    let gardeJusqua = 0;
    let suite = null; // à faire après la fermeture
    let fin = { surFermer, surQuitter };
    const panneau = {
        racine,
        corps,
        fermer(apres = null) {
            if (!racine.open) return;
            suite = apres;
            racine.close();
        },
        titreActif: () => document.activeElement === entete,
        garder() { gardeJusqua = performance.now() + GARDE; },
        remplacer(nouveau) {
            fin.surQuitter?.();
            fin = nouveau;
            entete.replaceChildren(...textesDuTitre(nouveau.titre, nouveau.surtitre));
            racine.className = classes(nouveau.classe);
            if (nouveau.decrit) racine.setAttribute('aria-describedby', nouveau.decrit);
            else racine.removeAttribute('aria-describedby');
            // Un corps neuf : son défilement repart du haut, son animation aussi
            panneau.corps.remove();
            panneau.corps = el('div', { class: 'wt-panneau__corps wt-panneau__corps--suite' }, nouveau.contenu);
            racine.append(panneau.corps);
            panneau.garder();
            entete.focus();
        },
    };
    racine.addEventListener('click', (e) => {
        if (performance.now() >= gardeJusqua || !panneau.corps.contains(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
    }, true);
    racine.addEventListener('close', () => {
        racine.remove();
        if (ouvert === panneau) ouvert = null;
        fin.surQuitter?.();
        fin.surFermer?.();
        suite?.();
    }, { once: true });
    document.getElementById('app').append(racine);
    ouvert = panneau;
    if (!modal) {
        racine.setAttribute('open', '');
        return panneau;
    }
    racine.showModal();
    (focus === 'titre' ? entete : focus ?? corps.querySelector('button, input') ?? fermeture)?.focus();
    return panneau;
}
