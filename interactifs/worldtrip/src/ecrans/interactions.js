/*
 * Panneaux des interactions : dialogue avec un PNJ, fiche d'un objet, départ vers la destination suivante, carnet de
 * voyage, « Autour de moi ». Textes de la configuration (nom, métier, répliques, fiches), déjà revérifiés par
 * src/logique/voyage.js (`point.donnees`) : textContent, jamais du HTML (voir affichage/dom.js).
 */
import { el } from '../affichage/dom.js';
import { cleLieu, cleObjet, compteObjets } from '../logique/carnet.js';
import { texteDistance } from '../logique/proximite.js';
import { ouvrirPanneau } from './panneau.js';

/** Nom affiché d'un point d'intérêt : « Rosa, marchande de poissons », « Les citrons de Menton », « Prendre le bateau ». */
export function libelle(point) {
    if (point.type === 'sortie') return point.libelle;
    if (point.type === 'pnj') return [point.donnees.nom, point.donnees.metier].filter(Boolean).join(', ');
    return point.donnees.nom;
}

/** Verbe du bouton d'action : « Parler », « Examiner » ou « Partir ». */
export const verbe = (point) => ({ pnj: 'Parler', sortie: 'Partir' }[point.type] ?? 'Examiner');

/** Image d'un objet : celle de la médiathèque, sinon le dessin de sa forme (public/images/<forme>.svg). */
const imageObjet = (objet) => objet.image ?? `images/${objet.forme}.svg`;

/**
 * Dialogue : la réplique du PNJ, deux réponses au choix, puis sa réplique à la réponse choisie. Bulle en bas en
 * portrait, panneau à droite en paysage (styles.css).
 */
export function ouvrirDialogue(point, { surFermer }) {
    const { nom, replique, dialogue } = point.donnees;
    const idReplique = 'wt-replique';
    const bulle = el('p', { id: idReplique, class: 'wt-dialogue__replique' }, replique);
    const choix = el('div', { class: 'wt-dialogue__choix' });
    // La zone `#annonce` de la page est inerte tant que le panneau modal est ouvert : la réponse est lue ici
    const suite = el('div', { class: 'wt-dialogue__suite', 'aria-live': 'polite' });
    const panneau = ouvrirPanneau({
        titre: libelle(point),
        classe: 'wt-panneau--dialogue',
        contenu: [bulle, suite, choix],
        decrit: idReplique,
        surFermer,
    });
    const auRevoir = () => {
        const bouton = el('button', {
            type: 'button', class: 'nv-bouton nv-bouton--principal', 'aria-describedby': 'wt-reponse', onclick: () => panneau.fermer(),
        }, 'Au revoir');
        choix.replaceChildren(bouton);
        return bouton;
    };
    const repondre = ({ choix: texte, reponse }) => {
        const bouton = auRevoir();
        suite.replaceChildren(
            el('p', { class: 'wt-dialogue__joueur' }, el('span', { class: 'nv-doux' }, 'Vous : '), texte),
            el('p', { id: 'wt-reponse', class: 'wt-dialogue__replique' }, el('strong', {}, `${nom} : `), reponse));
        bouton.focus();
    };
    // Sans choix configuré (textes vides), seulement « Au revoir »
    if (dialogue.length) choix.append(...dialogue.map((d) => el('button', { type: 'button', class: 'nv-bouton', onclick: () => repondre(d) }, d.choix)));
    else auRevoir();
    choix.querySelector('button').focus();
    return panneau;
}

/** Fiche d'un objet : nom, dessin, texte ; « Mettre dans le carnet » ou « Laisser ». */
export function ouvrirFiche(point, { surRamasser, surFermer }) {
    const { nom, texte } = point.donnees;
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
            el('img', { class: 'wt-fiche__dessin', src: imageObjet(point.donnees), alt: '', width: '160', height: '120' }),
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

/**
 * Point de sortie : partir vers la destination `suivante` (son titre), ou rester. `surPartir()` après la fermeture du
 * panneau. `avertissement` : ce qui sera perdu en partant (mission en cours, #392), ou null.
 */
export function ouvrirSortie(point, suivante, { avertissement = null, surPartir, surFermer }) {
    let partir = false;
    let panneau = null;
    const bouton = el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => { partir = true; panneau.fermer(); },
    }, 'Partir');
    panneau = ouvrirPanneau({
        titre: point.libelle,
        classe: 'wt-panneau--sortie',
        decrit: 'wt-sortie-texte',
        contenu: [
            el('p', { id: 'wt-sortie-texte' }, `Prochaine destination : ${suivante.titre}.`),
            avertissement ? el('p', { class: 'nv-alerte' }, avertissement) : null,
            el('div', { class: 'wt-panneau__actions' },
                bouton,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Rester ici')),
        ],
        focus: bouton,
        surFermer: () => {
            surFermer();
            if (partir) surPartir();
        },
    });
    return panneau;
}

/** Carnet de voyage : par destination, le lieu (visité ou non), les objets ramassés et des cases « à trouver ». */
export function ouvrirCarnet(carnet, voyage, { garde, surFermer }) {
    const sections = voyage.map((destination) => {
        const visite = carnet.lieux.includes(cleLieu(destination));
        const objets = destination.points.filter((p) => p.type === 'objet');
        const idTitre = `wt-carnet-${destination.rang}`;
        return el('section', { class: 'wt-carnet__destination', 'aria-labelledby': idTitre },
            el('h3', { id: idTitre, class: 'wt-panneau__sous-titre' },
                destination.titre, el('span', { class: 'nv-doux nv-petit' }, ` · ${visite ? 'visité' : 'à visiter'}`)),
            objets.length
                ? el('ul', { class: 'wt-carnet__objets', 'aria-label': `Objets (${compteObjets(carnet, destination)})` }, objets.map((p) => {
                    if (!carnet.objets.includes(cleObjet(destination, p.id))) {
                        return el('li', { class: 'wt-carnet__objet wt-carnet__objet--a-trouver' },
                            el('span', { class: 'wt-carnet__case', 'aria-hidden': 'true' }, '?'), 'À trouver');
                    }
                    return el('li', { class: 'wt-carnet__objet' },
                        el('img', { src: imageObjet(p.donnees), alt: '', width: '80', height: '60' }), p.donnees.nom);
                }))
                : el('p', { class: 'nv-petit nv-doux' }, 'Aucun objet à trouver ici.'));
    });
    let panneau = null;
    panneau = ouvrirPanneau({
        titre: 'Carnet de voyage',
        classe: 'wt-panneau--carnet',
        contenu: [
            // Seule la liste défile (3 destinations de 6 objets) : le titre et « Fermer » restent visibles
            el('div', { class: 'wt-carnet__liste' }, sections),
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
