/*
 * Menu (Échap ou bouton « Menu ») : qualité, vitesse de la caméra, axe vertical, mouvements réduits, sons, couleur du
 * personnage, « Le compagnon parle de lui-même » (avec compagnon, #484), aide (« Revoir le tutoriel », « Conseils
 * dans le jeu », #582, toutes les commandes), « Recommencer cette ville » (#696), « Reprendre ». Chaque réglage s'applique aussitôt (`surChanger(options)`) ; il est gardé à la
 * fermeture du menu (api.memoire, voir main.js).
 */
import { el } from '../affichage/dom.js';
import { etatLocal } from '../etat.js';
import { SENSIBILITES, mouvementsReduits } from '../logique/carnet.js';
import { ouvrirPanneau } from './panneau.js';

const QUALITES = [['auto', 'Auto'], ['basse', 'Basse'], ['haute', 'Haute']];

export const AIDE_CLAVIER = [
    ['ZQSD, WASD ou flèches', 'se déplacer'],
    ['Maj', 'courir (très vite au bout de 5 s, si la voie est libre)'],
    ['Souris, bouton enfoncé', 'tourner la caméra'],
    ['Molette, pincer au pavé tactile, + et −', 'zoomer (de tout près à la vue de dessus)'],
    ['E ou Entrée', 'parler, examiner'],
    ['J', 'carnet de voyage'],
    ['C', 'être guidé, voir les lieux proches'],
    ['Tab', 'pareil, et choisir au clavier'],
    ['Échap', 'menu'],
];
export const AIDE_TACTILE = [
    ['Joystick en bas à droite', 'se déplacer (à fond : courir, puis très vite au bout de 5 s si la voie est libre)'],
    ['Glisser sur la scène', 'tourner la caméra'],
    ['Pincer, ou boutons + et − à droite', 'zoomer (même joystick tenu)'],
    ['Bouton « Parler », en bas', 'parler ; « Examiner » ou « Monter » selon l’endroit'],
];

export const listeAide = (lignes) => el('ul', { class: 'wt-aide' },
    lignes.map(([touche, action]) => el('li', {}, el('strong', {}, touche), ` : ${action}`)));

/**
 * `compagnon` : vrai quand le compagnon de voyage est là (sa case n'est montrée qu'alors). `titre` : destination en
 * cours, rappelée en tête du menu (elle n'est en grand qu'à l'arrivée, #513), avec le `niveau` de difficulté joué (son
 * nom, ou '' ; il se choisit sur l'écran de chargement, #574). `surQuitterGroupe` : à plusieurs, le
 * bouton « Quitter le groupe » (#532) l'appelle après avoir fermé le menu. `surRejouer` (#503) : de même pour « Rejouer avec
 * d'autres », quand le voyage fait seul est terminé. `suivant` (#684) : { texte, passer() }, bouton du niveau suivant une fois
 * celui-ci terminé, ou null. `surRevoir` (#582) : rouvre le tutoriel, qui
 * ramène ici ; null : pas d'écran à revoir. `recommencer` (#696) : { texte, ouvrir() }, ou null. `retour` : 'tutoriel' ou 'ville', on revient
 * d'un de ces deux boutons, qui reprend le focus. `conseils` : le jeu a des bulles.
 */
export function ouvrirMenu(options, { surChanger, surFermer, couleurLibre = true, compagnon = false, titre = '', niveau = '', surQuitterGroupe = null, surRejouer = null, suivant = null, surRevoir = null, recommencer = null, conseils = false, retour = null }) {
    const changer = (cle, valeur) => {
        options = { ...options, [cle]: valeur };
        surChanger(options);
    };
    const radios = (nom, legende, valeurs, actuelle, cle, convertir = (v) => v) => el('fieldset', { class: 'wt-menu__groupe' },
        el('legend', {}, legende),
        el('div', { class: 'wt-menu__choix' }, valeurs.map(([valeur, texte, style]) => el('label', { class: 'wt-menu__option', style },
            el('input', {
                type: 'radio', name: nom, value: String(valeur), checked: valeur === actuelle,
                onchange: (e) => changer(cle, convertir(e.target.value)),
            }),
            el('span', {}, texte)))));

    const revoir = surRevoir ? el('button', {
        type: 'button', class: 'nv-bouton', onclick: () => { panneau.fermer(); surRevoir(); },
    }, 'Revoir le tutoriel') : null;
    const effacer = recommencer ? el('button', {
        type: 'button', class: 'nv-bouton', onclick: () => { panneau.fermer(); recommencer.ouvrir(); },
    }, recommencer.texte) : null;
    let panneau = null;
    panneau = ouvrirPanneau({
        titre: 'Menu',
        classe: 'wt-panneau--menu',
        contenu: [
            titre ? el('p', { class: 'wt-menu__voyage' }, el('span', { class: 'nv-doux' }, 'Tu es à : '), el('strong', {}, titre)) : null,
            niveau ? el('p', { class: 'wt-menu__voyage' }, el('span', { class: 'nv-doux' }, 'Niveau : '), el('strong', {}, niveau)) : null,
            radios('qualite', 'Qualité de l’image', QUALITES, options.qualite, 'qualite'),
            el('label', { class: 'nv-champ wt-menu__groupe' },
                el('span', {}, 'Vitesse de la caméra'),
                el('input', {
                    type: 'range', class: 'wt-menu__curseur', min: String(SENSIBILITES[0]), max: String(SENSIBILITES.at(-1)), step: '1',
                    value: String(options.sensibilite), 'aria-valuetext': `${options.sensibilite} sur 5`,
                    oninput: (e) => {
                        e.target.setAttribute('aria-valuetext', `${e.target.value} sur 5`);
                        changer('sensibilite', Number(e.target.value));
                    },
                })),
            el('label', { class: 'wt-menu__case' },
                el('input', { type: 'checkbox', checked: options.inverser, onchange: (e) => changer('inverser', e.target.checked) }),
                el('span', {}, 'Inverser l’axe vertical de la caméra')),
            el('label', { class: 'wt-menu__case' },
                el('input', {
                    type: 'checkbox', checked: mouvementsReduits(options, etatLocal.reduit),
                    onchange: (e) => changer('reduit', e.target.checked),
                }),
                el('span', {}, 'Réduire les mouvements')),
            el('label', { class: 'wt-menu__case' },
                el('input', { type: 'checkbox', checked: options.sons !== false, onchange: (e) => changer('sons', e.target.checked) }),
                el('span', {}, 'Sons du jeu')),
            // Décoché : il ne parle que quand on le lui demande (réponses, indices, répliques d'étape)
            compagnon ? el('label', { class: 'wt-menu__case' },
                el('input', { type: 'checkbox', checked: options.parleSeul !== false, onchange: (e) => changer('parleSeul', e.target.checked) }),
                el('span', {}, 'Le compagnon parle de lui-même')) : null,
            // À plusieurs (#406), chaque joueur a la couleur de son rang dans la partie : pas de choix
            couleurLibre ? radios('couleur', 'Couleur de ton personnage',
                [1, 2, 3, 4, 5, 6].map((n) => [n, `Couleur ${n}`, `--wt-pastille: var(--nv-joueur-${n})`]),
                options.couleur, 'couleur', Number) : null,
            el('h3', { class: 'wt-panneau__sous-titre' }, 'Aide'),
            revoir ? el('p', { class: 'wt-menu__revoir' }, revoir, el('span', { class: 'nv-doux nv-petit' }, 'moins d’une minute')) : null,
            conseils ? el('label', { class: 'wt-menu__case' },
                el('input', { type: 'checkbox', checked: options.conseils !== false, onchange: (e) => changer('conseils', e.target.checked) }),
                el('span', {}, 'Conseils dans le jeu (bulles de la première fois)')) : null,
            el('details', { class: 'wt-menu__aide' },
                el('summary', {}, 'Toutes les commandes'),
                el('h4', { class: 'wt-panneau__sous-titre' }, 'Au clavier et à la souris'),
                listeAide(AIDE_CLAVIER),
                el('h4', { class: 'wt-panneau__sous-titre' }, 'Au doigt'),
                listeAide(AIDE_TACTILE),
                el('p', { class: 'nv-petit' }, `${compagnon ? 'Le bouton de ton compagnon : il part te montrer le chemin, et une bulle propose les lieux proches' : 'Le bouton boussole : les lieux proches'} ; en choisir un y fait marcher ton personnage.`)),
            effacer ? el('h3', { class: 'wt-panneau__sous-titre' }, 'Ton voyage') : null,
            effacer ? el('p', {}, effacer) : null,
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer() }, 'Reprendre'),
                suivant ? el('button', {
                    type: 'button', class: 'nv-bouton', onclick: () => { panneau.fermer(); suivant.passer(); },
                }, suivant.texte) : null,
                surRejouer ? el('button', {
                    type: 'button', class: 'nv-bouton', onclick: () => { panneau.fermer(); surRejouer(); },
                }, 'Rejouer avec d’autres') : null,
                // À plusieurs (#532) : quitter la partie du groupe (plus de reprise) et continuer le voyage seul
                surQuitterGroupe ? el('button', {
                    type: 'button', class: 'nv-bouton wt-menu__quitter',
                    onclick: () => { panneau.fermer(); surQuitterGroupe(); },
                }, 'Quitter le groupe') : null),
        ],
        focus: { tutoriel: revoir, ville: effacer }[retour] ?? null,
        surFermer: () => surFermer(options),
    });
    return panneau;
}
