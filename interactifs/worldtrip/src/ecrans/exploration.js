/*
 * Écran d'exploration : la scène 3D en plein écran (les coins Navinum flottent en haut), avec par-dessus, en HTML, le titre
 * de la destination et le compteur d'objets, les boutons « Autour de moi », « Carnet » et « Menu », le bouton d'action
 * quand un point d'intérêt est à portée, les repères des points d'intérêt, le rappel des touches (ordinateur) et le
 * joystick commun (tactile, en bas à droite, composant nv-joystick du thème ; hors de la scène pour que son toucher ne
 * tourne pas la caméra). Le canvas est une image décrite ; les repères, purement visuels, sont cachés aux lecteurs
 * d'écran (« Autour de moi » et les annonces en tiennent lieu).
 */
import { el } from '../affichage/dom.js';
import { etatLocal } from '../etat.js';
import { echelleRepere, texteDistance } from '../logique/proximite.js';

/**
 * Construit l'écran de `destination` (src/logique/voyage.js : son titre ; le texte de sa scène, plan.json, est le nom
 * accessible du canvas). `actions` : { autour(), carnet(), menu(), interagir() }.
 * Rend { racine, canvas, zone, joystick, ips, compteur(texte), action(point, texte), reperes(liste), mission(bandeau) }.
 */
export function ecranExploration(actions, destination) {
    const titre = destination.titre || etatLocal.nom;
    const canvas = el('canvas', { class: 'wt-canvas', role: 'img', 'aria-label': destination.scene.texte });
    const joystick = el('div', { class: 'nv-joystick wt-joystick', 'aria-hidden': 'true' }, el('span', { class: 'nv-joystick__bouton' }));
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
    // Bandeau de la mission en cours (#392) : titre, « Étape 2/3 », barre par étape, consigne. En paysage court, replié
    // en pastille « Titre · 2/3 » qui se déplie au toucher (styles.css)
    const pastille = el('button', {
        type: 'button', class: 'wt-mission__pastille', 'aria-expanded': 'false', onclick: () => {
            const ouvert = !bandeau.classList.contains('wt-mission--ouvert');
            bandeau.classList.toggle('wt-mission--ouvert', ouvert);
            pastille.setAttribute('aria-expanded', String(ouvert));
        },
    });
    const detail = el('div', { class: 'wt-mission__detail' });
    const bandeau = el('section', { class: 'wt-mission', 'aria-label': 'Mission en cours', hidden: true }, pastille, detail);
    // La scène prend le focus à l'entrée (main.js) : les raccourcis Tab et Entrée y sont ceux du jeu
    const zone = el('div', { class: 'wt-scene', tabindex: '-1' }, canvas, calque);
    const racine = el('section', { class: 'wt-jeu', 'aria-label': titre },
        zone,
        el('header', { class: 'wt-hud' },
            el('div', { class: 'wt-hud__titres' }, el('h1', { class: 'wt-hud__titre' }, titre), compteur, ips, bandeau),
            el('nav', { class: 'wt-hud__boutons', 'aria-label': 'Exploration' },
                bouton('Autour de moi', actions.autour, 'Tab'),
                bouton('Carnet', actions.carnet, 'J'),
                bouton('Menu', actions.menu, 'Escape'))),
        boutonAction,
        joystick,
        touches);

    /** Repères : un losange par point d'intérêt, réutilisé d'une image à l'autre (aucune création par image). */
    const reperes = new Map();
    const repere = (id) => {
        if (!reperes.has(id)) {
            const etiquette = el('span', { class: 'wt-repere__etiquette', hidden: true });
            const losange = el('span', { class: 'wt-repere__losange' });
            const signe = el('span', { class: 'wt-repere__signe', hidden: true }, '!');
            const noeud = el('div', { class: 'wt-repere' }, losange, signe, etiquette);
            calque.append(noeud);
            reperes.set(id, { noeud, losange, signe, etiquette, texte: '', mission: null });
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
        /** Bandeau de mission : `b` = { titre, etape, total, consigne, faites } (logique/missions.js), ou null (caché). */
        mission(b) {
            bandeau.hidden = !b;
            if (!b) return;
            pastille.textContent = `${b.titre} · ${b.etape}/${b.total}`;
            detail.replaceChildren(
                el('p', { class: 'wt-mission__titre' }, b.titre, el('span', { class: 'nv-doux' }, ` · Étape ${b.etape}/${b.total}`)),
                el('ol', { class: 'wt-mission__barre', 'aria-label': `${b.faites} étape${b.faites > 1 ? 's' : ''} réussie${b.faites > 1 ? 's' : ''} sur ${b.total}` },
                    Array.from({ length: b.total }, (_, i) => el('li', {
                        class: i < b.faites ? 'wt-mission__pas wt-mission__pas--fait' : i === b.faites ? 'wt-mission__pas wt-mission__pas--courant' : 'wt-mission__pas',
                    }))),
                el('p', { class: 'wt-mission__consigne nv-petit' }, b.consigne));
        },
        /** Bouton d'action : « Parler · Rosa » quand un point est à portée, caché sinon. */
        action(texte) {
            boutonAction.hidden = !texte;
            if (texte && boutonAction.textContent !== texte) boutonAction.textContent = texte;
        },
        /**
         * Place les repères : `liste` = [{ id, ecran: { x, y } | null, distance, libelle, aPortee, mission }]. L'étiquette
         * « nom · distance » n'apparaît qu'à portée ; un point absent de la liste (objet ramassé) perd son repère.
         * `mission` (#392) : 'offre' (« ! » : ce personnage confie une mission) ou 'cible' (lieu de l'étape en cours,
         * étiquette et distance toujours visibles), en corail ; null sinon.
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
                if (point.mission !== r.mission) {
                    r.mission = point.mission;
                    r.noeud.classList.toggle('wt-repere--offre', point.mission === 'offre');
                    r.noeud.classList.toggle('wt-repere--cible', point.mission === 'cible');
                    r.signe.hidden = point.mission !== 'offre';
                }
                const texte = point.aPortee || point.mission === 'cible'
                    ? `${point.mission === 'cible' ? 'Mission : ' : ''}${point.libelle} · ${texteDistance(point.distance)}` : '';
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
