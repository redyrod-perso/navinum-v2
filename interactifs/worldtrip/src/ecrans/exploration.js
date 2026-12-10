/*
 * Écran d'exploration : la scène 3D en plein écran (place laissée par le bandeau), avec par-dessus, en HTML, le titre
 * de la destination et le compteur d'objets, les boutons « Autour de moi », « Carnet » et « Menu », le bouton d'action
 * quand un point d'intérêt est à portée, les repères des points d'intérêt, le rappel des touches (ordinateur) et le
 * joystick (tactile). Le canvas est une image décrite ; les repères, purement visuels, sont cachés aux lecteurs
 * d'écran (« Autour de moi » et les annonces en tiennent lieu).
 */
import { el } from '../affichage/dom.js';
import { etatLocal } from '../etat.js';
import { echelleRepere, texteDistance } from '../logique/proximite.js';

export const DESCRIPTION_SCENE = 'Place du marché au bord de la mer : façades blanches et arcade au nord, fontaine au '
    + 'centre, quatre étals sous des parasols rayés (poissons, citrons, olives, épices), la mer au sud. '
    + 'Votre personnage est au premier plan, face à la fontaine.';

/**
 * Construit l'écran. `actions` : { autour(), carnet(), menu(), interagir() }.
 * Rend { racine, canvas, zone, joystick, ips, compteur(texte), action(point, texte), reperes(liste) }.
 */
export function ecranExploration(actions) {
    const titre = etatLocal.config.titre || etatLocal.nom;
    const canvas = el('canvas', { class: 'wt-canvas', role: 'img', 'aria-label': DESCRIPTION_SCENE });
    const joystick = el('div', { class: 'wt-joystick', 'aria-hidden': 'true', hidden: true },
        el('div', { class: 'wt-joystick__bouton' }));
    const calque = el('div', { class: 'wt-reperes', 'aria-hidden': 'true' });
    const ips = etatLocal.afficherIps ? el('p', { class: 'wt-ips', 'aria-hidden': 'true' }, '…') : null;
    const touches = el('p', { class: 'wt-touches nv-petit' },
        'ZQSD : se déplacer · Maj : courir · souris : caméra · E : interagir · J : carnet · Tab : autour de moi · Échap : menu');
    const compteur = el('p', { class: 'wt-hud__compteur' });
    const bouton = (texte, onclick, raccourci) => el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton', onclick, 'aria-keyshortcuts': raccourci,
    }, texte);
    const boutonAction = el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal wt-action', hidden: true, onclick: actions.interagir,
        'aria-keyshortcuts': 'E',
    });
    // La scène prend le focus à l'entrée (main.js) : les raccourcis Tab et Entrée y sont ceux du jeu
    const zone = el('div', { class: 'wt-scene', tabindex: '-1' }, canvas, calque, joystick);
    const racine = el('section', { class: 'wt-jeu', 'aria-label': titre },
        zone,
        el('header', { class: 'wt-hud' },
            el('div', { class: 'wt-hud__titres' }, el('h1', { class: 'wt-hud__titre' }, titre), compteur, ips),
            el('nav', { class: 'wt-hud__boutons', 'aria-label': 'Exploration' },
                bouton('Autour de moi', actions.autour, 'Tab'),
                bouton('Carnet', actions.carnet, 'J'),
                bouton('Menu', actions.menu, 'Escape'))),
        boutonAction,
        touches);

    /** Repères : un losange par point d'intérêt, réutilisé d'une image à l'autre (aucune création par image). */
    const reperes = new Map();
    const repere = (id) => {
        if (!reperes.has(id)) {
            const etiquette = el('span', { class: 'wt-repere__etiquette', hidden: true });
            const losange = el('span', { class: 'wt-repere__losange' });
            const noeud = el('div', { class: 'wt-repere' }, losange, etiquette);
            calque.append(noeud);
            reperes.set(id, { noeud, losange, etiquette, texte: '' });
        }
        return reperes.get(id);
    };

    return {
        racine,
        canvas,
        zone,
        joystick,
        ips,
        compteur(texte) {
            compteur.textContent = `Objets : ${texte}`;
        },
        /** Bouton d'action : « Parler · Rosa » quand un point est à portée, caché sinon. */
        action(texte) {
            boutonAction.hidden = !texte;
            if (texte && boutonAction.textContent !== texte) boutonAction.textContent = texte;
        },
        /**
         * Place les repères : `liste` = [{ id, ecran: { x, y } | null, distance, libelle, aPortee }]. L'étiquette « nom ·
         * distance » n'apparaît qu'à portée ; un point absent de la liste (objet ramassé) perd son repère.
         */
        reperes(liste) {
            const vus = new Set();
            for (const point of liste) {
                vus.add(point.id);
                const r = repere(point.id);
                r.noeud.hidden = !point.ecran;
                if (!point.ecran) continue;
                // Le losange grossit à l'approche (CSS : --wt-echelle) ; l'étiquette garde sa taille de texte
                r.noeud.style.transform = `translate(${point.ecran.x.toFixed(1)}px, ${point.ecran.y.toFixed(1)}px)`;
                r.losange.style.setProperty('--wt-echelle', echelleRepere(point.distance).toFixed(2));
                const texte = point.aPortee ? `${point.libelle} · ${texteDistance(point.distance)}` : '';
                if (texte !== r.texte) {
                    r.texte = texte;
                    r.etiquette.textContent = texte;
                    r.etiquette.hidden = !texte;
                }
            }
            for (const [id, r] of reperes) {
                if (!vus.has(id)) { r.noeud.remove(); reperes.delete(id); }
            }
        },
    };
}
