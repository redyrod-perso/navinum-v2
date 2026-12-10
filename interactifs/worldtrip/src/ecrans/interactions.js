/*
 * Panneaux des interactions : dialogue avec le PNJ, fiche d'un objet, carnet de voyage, « Autour de moi ».
 * Textes de la configuration (nom, métier, répliques, fiches) : textContent, jamais du HTML (voir affichage/dom.js).
 */
import { el } from '../affichage/dom.js';
import { etatLocal } from '../etat.js';
import { LIEUX, OBJETS, compteObjets } from '../logique/carnet.js';
import { texteDistance } from '../logique/proximite.js';
import { ouvrirPanneau } from './panneau.js';

/** Textes du PNJ et des objets : la configuration (valeurs par défaut du manifeste comprises). */
const pnj = () => etatLocal.config.pnj ?? {};
const objet = (id) => etatLocal.config[id] ?? {};

/** Nom affiché d'un point d'intérêt : « Rosa, marchande de poissons », « Les citrons de Menton ». */
export function libelle(point) {
    if (point.type === 'pnj') return [pnj().nom, pnj().metier].filter(Boolean).join(', ');
    return objet(point.id).nom ?? point.id;
}

/** Verbe du bouton d'action : « Parler » ou « Examiner ». */
export const verbe = (point) => (point.type === 'pnj' ? 'Parler' : 'Examiner');

/**
 * Dialogue : la réplique du PNJ, deux réponses au choix, puis sa réplique à la réponse choisie. Bulle en bas en
 * portrait, panneau à droite en paysage (styles.css).
 */
export function ouvrirDialogue({ surFermer }) {
    const { nom, replique } = pnj();
    const idReplique = 'wt-replique';
    const bulle = el('p', { id: idReplique, class: 'wt-dialogue__replique' }, replique);
    const choix = el('div', { class: 'wt-dialogue__choix' });
    // La zone `#annonce` de la page est inerte tant que le panneau modal est ouvert : la réponse est lue ici
    const suite = el('div', { class: 'wt-dialogue__suite', 'aria-live': 'polite' });
    const panneau = ouvrirPanneau({
        titre: libelle({ type: 'pnj' }),
        classe: 'wt-panneau--dialogue',
        contenu: [bulle, suite, choix],
        decrit: idReplique,
        surFermer,
    });
    const repondre = (n) => {
        const reponse = pnj()[`reponse${n}`];
        const auRevoir = el('button', {
            type: 'button', class: 'nv-bouton nv-bouton--principal', 'aria-describedby': 'wt-reponse', onclick: () => panneau.fermer(),
        }, 'Au revoir');
        choix.replaceChildren(auRevoir);
        suite.replaceChildren(
            el('p', { class: 'wt-dialogue__joueur' }, el('span', { class: 'nv-doux' }, 'Vous : '), pnj()[`choix${n}`]),
            el('p', { id: 'wt-reponse', class: 'wt-dialogue__replique' }, el('strong', {}, `${nom} : `), reponse));
        auRevoir.focus();
    };
    choix.append(...[1, 2].map((n) => el('button', { type: 'button', class: 'nv-bouton', onclick: () => repondre(n) }, pnj()[`choix${n}`])));
    choix.querySelector('button').focus();
    return panneau;
}

/** Fiche d'un objet : nom, dessin, texte ; « Mettre dans le carnet » ou « Laisser ». */
export function ouvrirFiche(point, { surRamasser, surFermer }) {
    const { nom, texte } = objet(point.id);
    let panneau = null;
    const mettre = el('button', {
        type: 'button',
        class: 'nv-bouton nv-bouton--principal',
        onclick: () => { surRamasser(point); panneau.fermer(); },
    }, 'Mettre dans le carnet');
    panneau = ouvrirPanneau({
        titre: nom,
        classe: 'wt-panneau--fiche',
        decrit: 'wt-fiche-texte',
        contenu: [
            el('img', { class: 'wt-fiche__dessin', src: `images/${point.id}.svg`, alt: '', width: '160', height: '120' }),
            el('p', { id: 'wt-fiche-texte' }, texte),
            el('div', { class: 'wt-panneau__actions' },
                mettre,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Laisser')),
        ],
        focus: mettre,
        surFermer,
    });
    return panneau;
}

/** Carnet de voyage : lieux visités, objets ramassés, cases « à trouver » pour les autres. */
export function ouvrirCarnet(carnet, { garde, surFermer }) {
    const titreLieu = etatLocal.config.titre || etatLocal.nom;
    const lieux = el('ul', { class: 'wt-carnet__lieux' },
        LIEUX.map((id) => el('li', {}, carnet.lieux.includes(id) ? `${titreLieu} : visité` : `${titreLieu} : à visiter`)));
    const objets = el('ul', { class: 'wt-carnet__objets' }, OBJETS.map((id) => {
        if (!carnet.objets.includes(id)) {
            return el('li', { class: 'wt-carnet__objet wt-carnet__objet--a-trouver' },
                el('span', { class: 'wt-carnet__case', 'aria-hidden': 'true' }, '?'), 'À trouver');
        }
        return el('li', { class: 'wt-carnet__objet' },
            el('img', { src: `images/${id}.svg`, alt: '', width: '80', height: '60' }), objet(id).nom);
    }));
    let panneau = null;
    panneau = ouvrirPanneau({
        titre: 'Carnet de voyage',
        classe: 'wt-panneau--carnet',
        contenu: [
            el('h3', { class: 'wt-panneau__sous-titre' }, 'Lieux'),
            lieux,
            el('h3', { class: 'wt-panneau__sous-titre' }, `Objets (${compteObjets(carnet)})`),
            objets,
            garde ? null : el('p', { class: 'nv-petit nv-doux' }, 'Sans joueur connecté, le carnet n’est pas gardé après cette visite.'),
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer() }, 'Fermer')),
        ],
        surFermer,
    });
    return panneau;
}

/**
 * « Autour de moi » : les points d'intérêt et leur distance, du plus proche au plus loin ; en choisir un fait marcher
 * le personnage jusqu'à lui (`surChoisir(point)`).
 */
export function ouvrirAutour(proches, { surChoisir, surFermer }) {
    let panneau = null;
    const liste = el('ul', { class: 'wt-autour' }, proches.map((point) => el('li', {},
        el('button', {
            type: 'button',
            class: 'nv-bouton wt-autour__point',
            onclick: () => { panneau.fermer(); surChoisir(point); },
        }, el('span', {}, libelle(point)), el('span', { class: 'nv-doux' }, texteDistance(point.distance))))));
    panneau = ouvrirPanneau({
        titre: 'Autour de moi',
        classe: 'wt-panneau--autour',
        contenu: [
            el('p', { class: 'nv-petit nv-doux' }, 'Choisissez un lieu : votre personnage y marche seul.'),
            liste,
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Fermer')),
        ],
        surFermer,
    });
    return panneau;
}
