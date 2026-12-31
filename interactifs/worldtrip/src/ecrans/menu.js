/*
 * Menu (Échap ou bouton « Menu ») : qualité, vitesse de la caméra, axe vertical, mouvements réduits, sons, couleur du
 * personnage, « Le compagnon parle de lui-même » (avec compagnon, #484), aide (« Revoir le tutoriel », « Conseils
 * dans le jeu », #582, toutes les commandes), « Recommencer cette ville » (#696).
 * Une ligne par réglage ou par action (#710) ; la croix ramène au jeu. Chaque réglage s'applique aussitôt (`surChanger(options)`) ; il est gardé à la
 * fermeture du menu (api.memoire, voir main.js).
 */
import { el } from '../affichage/dom.js';
import { etatLocal } from '../etat.js';
import { SENSIBILITES, mouvementsReduits } from '../logique/carnet.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * Comment revenir dans la partie à plusieurs après avoir fermé la page (#842). Les deux heures sont celles du manifeste
 * (`x-navinum.retour.equipe`).
 */
export const texteRevenir = (code) => `Partie ${code}. Tu dois t’arrêter ? Rouvre le jeu sur le même appareil : ta place est gardée 2 heures tant qu’un coéquipier joue.`;

/** Crans du curseur « Distance de la caméra ». */
const CRANS_RECUL = 10;
/** Réglage du joystick (#809) : JOYSTICKS, src/logique/commandes.js. */
const REACTIONS = [['doux', 'Doux'], ['moyen', 'Moyen'], ['vif', 'Vif']];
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
    ['Joystick en bas à droite', 'se déplacer (à peine poussé : se tourner ; à fond : courir, puis très vite au bout de 5 s si la voie est libre) ; « Joystick », dans ce menu, règle sa réaction'],
    ['Glisser sur la scène', 'tourner la caméra'],
    ['Pincer', 'zoomer (même joystick tenu) ; sans pincer : « Distance de la caméra », dans ce menu'],
    ['Bouton « Parler », en bas', 'parler ; « Examiner » ou « Monter » selon l’endroit'],
];

export const listeAide = (lignes) => el('ul', { class: 'wt-aide' },
    lignes.map(([touche, action]) => el('li', {}, el('strong', {}, touche), ` : ${action}`)));

/**
 * `compagnon` : vrai quand le compagnon de voyage est là (sa case n'est montrée qu'alors). `titre` : destination en
 * cours, rappelée en tête du menu (elle n'est en grand qu'à l'arrivée, #513), avec le `niveau` de difficulté joué (son
 * nom, ou '' ; il se choisit sur l'écran de chargement, #574). `codePartie` (#842) : code de la partie à plusieurs, avec la façon d'y revenir ; null en jouant seul. `surQuitterGroupe` : à plusieurs, le
 * bouton « Quitter le groupe » (#532) l'appelle après avoir fermé le menu. `surRejouer` (#503) : de même pour « Rejouer avec
 * d'autres », quand le voyage fait seul est terminé. `suivant` (#684) : { texte, passer() }, bouton du niveau suivant une fois
 * celui-ci terminé, ou null. `surRevoir` (#582) : rouvre le tutoriel, qui
 * ramène ici ; null : pas d'écran à revoir. `recommencer` (#696) : { texte, ouvrir() }, ou null. `retour` : 'tutoriel' ou 'ville', on revient
 * d'un de ces deux boutons, qui reprend le focus. `conseils` : le jeu a des bulles. `recul` (#765) : { part(), regler(part) }, distance de la
 * caméra de 0 à 1, sur un écran tactile (pour qui ne pince pas), sinon null. `joystick` (#809) : écran tactile, son réglage est montré.
 */
export function ouvrirMenu(options, { surChanger, surFermer, couleurLibre = true, compagnon = false, titre = '', niveau = '', codePartie = null, surQuitterGroupe = null, surRejouer = null, suivant = null, surRevoir = null, recommencer = null, conseils = false, retour = null, recul = null, joystick = false }) {
    const changer = (cle, valeur) => {
        options = { ...options, [cle]: valeur };
        surChanger(options);
    };
    // Une ligne par réglage ou par action : le texte à gauche, la commande à droite
    const info = (texte, valeur) => (valeur ? el('p', { class: 'wt-menu__ligne' }, el('span', {}, texte), el('strong', {}, valeur)) : null);
    const inter = (texte, coche, cle) => el('label', { class: 'wt-menu__ligne' }, el('span', {}, texte),
        el('input', { type: 'checkbox', role: 'switch', class: 'wt-menu__inter', checked: coche, onchange: (e) => changer(cle, e.target.checked) }));
    const action = (texte, faire, classe = '') => el('button', {
        type: 'button', class: `wt-menu__ligne wt-menu__action ${classe}`.trim(), onclick: () => { panneau.fermer(); faire(); },
    }, texte);

    const liste = (texte, cle, choix) => el('label', { class: 'wt-menu__ligne' }, el('span', {}, texte),
        el('select', { class: 'wt-menu__liste', onchange: (e) => changer(cle, e.target.value) },
            choix.map(([valeur, nom]) => el('option', { value: valeur, selected: valeur === options[cle] }, nom))));

    /** Réglage au curseur ; la valeur est lue « 3 sur 5 ». */
    const curseur = (texte, { min, max, valeur, regler }) => el('label', { class: 'wt-menu__ligne' }, el('span', {}, texte),
        el('input', {
            type: 'range', class: 'wt-menu__curseur', min: String(min), max: String(max), step: '1', value: String(valeur), 'aria-valuetext': `${valeur} sur ${max}`,
            oninput: (e) => {
                e.target.setAttribute('aria-valuetext', `${e.target.value} sur ${max}`);
                regler(Number(e.target.value));
            },
        }));

    const revoir = surRevoir ? action('Revoir le tutoriel', surRevoir) : null;
    const effacer = recommencer ? action(recommencer.texte, recommencer.ouvrir) : null;
    let panneau = null;
    panneau = ouvrirPanneau({
        titre: 'Menu',
        classe: 'wt-panneau--menu',
        contenu: [
            info('Tu es à', titre),
            info('Niveau', niveau),
            codePartie ? el('p', { class: 'wt-menu__partie' }, texteRevenir(codePartie)) : null,
            suivant ? action(suivant.texte, suivant.passer, 'wt-menu__action--forte') : null,
            surRejouer ? action('Rejouer avec d’autres', surRejouer) : null,
            liste('Qualité de l’image', 'qualite', QUALITES),
            joystick ? liste('Joystick', 'joystick', REACTIONS) : null,
            recul ? curseur('Distance de la caméra', { min: 0, max: CRANS_RECUL, valeur: Math.round(recul.part() * CRANS_RECUL), regler: (v) => recul.regler(v / CRANS_RECUL) }) : null,
            curseur('Vitesse de la caméra', { min: SENSIBILITES[0], max: SENSIBILITES.at(-1), valeur: options.sensibilite, regler: (v) => changer('sensibilite', v) }),
            inter('Inverser l’axe vertical de la caméra', options.inverser, 'inverser'),
            inter('Réduire les mouvements', mouvementsReduits(options, etatLocal.reduit), 'reduit'),
            inter('Sons du jeu', options.sons !== false, 'sons'),
            // Éteint : il ne parle que quand on le lui demande (réponses, indices, répliques d'étape)
            compagnon ? inter('Le compagnon parle de lui-même', options.parleSeul !== false, 'parleSeul') : null,
            // À plusieurs (#406), chaque joueur a la couleur de son rang dans la partie : pas de choix
            couleurLibre ? el('fieldset', { class: 'wt-menu__couleurs' }, el('legend', {}, 'Couleur de ton personnage'),
                [1, 2, 3, 4, 5, 6].map((n) => el('label', { class: 'wt-menu__couleur', style: `--wt-pastille: var(--nv-joueur-${n})` },
                    el('input', {
                        type: 'radio', name: 'couleur', value: String(n), checked: n === options.couleur, 'aria-label': `Couleur ${n}`,
                        onchange: (e) => changer('couleur', Number(e.target.value)),
                    })))) : null,
            conseils ? inter('Conseils dans le jeu (bulles de la première fois)', options.conseils !== false, 'conseils') : null,
            revoir,
            el('details', { class: 'wt-menu__aide' },
                el('summary', { class: 'wt-menu__ligne wt-menu__action' }, 'Toutes les commandes'),
                el('h3', { class: 'wt-panneau__sous-titre' }, 'Au clavier et à la souris'),
                listeAide(AIDE_CLAVIER),
                el('h3', { class: 'wt-panneau__sous-titre' }, 'Au doigt'),
                listeAide(AIDE_TACTILE),
                el('p', { class: 'nv-petit' }, `${compagnon ? 'Le bouton de ton compagnon : il part te montrer le chemin, et une bulle propose les lieux proches' : 'Le bouton boussole : les lieux proches'} ; en choisir un y fait marcher ton personnage.`)),
            effacer,
            // À plusieurs (#532) : quitter la partie du groupe (plus de reprise) et continuer le voyage seul
            surQuitterGroupe ? action('Quitter le groupe', surQuitterGroupe) : null,
        ],
        focus: { tutoriel: revoir, ville: effacer }[retour] ?? null,
        surFermer: () => surFermer(options),
    });
    return panneau;
}
