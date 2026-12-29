/*
 * Bulle du bouton de Lou (#709) : une petite fenêtre posée près du bouton, sans couper le jeu. En haut ce que dit Lou, « Ne me guide plus »
 * tant qu'elle montre le chemin, les indices déjà pris par l'équipe (#765), puis les lieux proches (en choisir un y mène) et, pendant une question, « Un indice ». Sans compagnon, le
 * même bouton n'ouvre que la liste. Elle se ferme en touchant ailleurs, avec Échap, en rappuyant, ou quand le joueur se
 * remet à marcher (src/logique/repli.js) ; le guide, lui, continue. Ce qu'elle propose : main.js.
 */
import { el } from '../affichage/dom.js';
import { placerConseil } from '../logique/conseils.js';
import { repliEnMarche } from '../logique/repli.js';
import { RAYON_AUTOUR, texteDistance } from '../logique/proximite.js';

/** Temps entre deux mises à jour (ms) : distances, et place (écran tourné, liste plus courte). */
const MISE_A_JOUR = 250;

/**
 * `ancre` : le bouton ; `obstacles()` : éléments à ne pas recouvrir ; `quitter()` : le focus était dans la bulle qui se ferme. Rend
 * { noeud, ouverte, ouvrir(choix), dire(phrase), suivre(lire), marcher(position), focus(), fermer() }.
 */
export function bulleLou({ ancre, obstacles, quitter }) {
    const parole = el('p', { class: 'wt-lou__parole' });
    const arret = el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal wt-lou__arret' }, 'Ne me guide plus');
    const vide = el('p', { class: 'wt-lou__vide nv-petit' }, `Personne ni rien à examiner à moins de ${RAYON_AUTOUR} m : explore les environs.`);
    const liste = el('ul', { class: 'wt-lou__lieux', 'aria-label': 'Lieux proches' });
    const indice = el('button', { type: 'button', class: 'nv-bouton wt-lou__indice' });
    const fleche = el('span', { class: 'wt-conseil__fleche', 'aria-hidden': 'true' });
    const noeud = el('section', { class: 'wt-lou', id: 'wt-lou', hidden: true }, parole, arret, liste, vide, indice, fleche);
    ancre.setAttribute('aria-expanded', 'false');
    ancre.setAttribute('aria-controls', 'wt-lou');
    let lignes = [];
    let notes = [];
    /** Rien à portée : on le dit ; la liste reste si elle a des indices. */
    const majListe = () => {
        liste.hidden = lignes.length + notes.length === 0;
        vide.hidden = lignes.length > 0;
    };
    let derniere = 0;
    const repli = repliEnMarche();

    const dehors = (e) => { if (!noeud.contains(e.target) && !ancre.contains(e.target)) fermer(); };
    const premier = () => [arret, ...lignes.map((l) => l.bouton), indice].find((b) => !b.hidden);
    const rectangle = (element) => {
        const r = element.getBoundingClientRect();
        return { gauche: r.left, haut: r.top, droite: r.right, bas: r.bottom };
    };
    function placer() {
        const p = placerConseil({
            cible: rectangle(ancre),
            bulle: { largeur: noeud.offsetWidth, hauteur: noeud.offsetHeight },
            ecran: { largeur: window.innerWidth, hauteur: window.innerHeight },
            obstacles: obstacles().filter((o) => o && o !== ancre && o.getClientRects().length > 0).map(rectangle),
            cotes: ['dessous', 'gauche'],
        });
        noeud.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
        noeud.dataset.cote = p.cote ?? '';
        fleche.hidden = p.fleche === null;
        if (p.fleche !== null) fleche.style.setProperty('--wt-fleche', `${Math.round(p.fleche)}px`);
    }
    function fermer() {
        if (noeud.hidden) return;
        const focus = noeud.contains(document.activeElement);
        noeud.hidden = true;
        ancre.setAttribute('aria-expanded', 'false');
        window.removeEventListener('pointerdown', dehors, true);
        if (focus) quitter();
    }
    /** Une action de la bulle la ferme d'abord. */
    const choisir = (action) => () => { fermer(); action(); };
    /** Ce qui part (lieu ramassé, « Ne me guide plus » une fois arrivé) ne garde pas le focus : il va au premier choix. */
    function retirer(element, faire) {
        const focus = element === document.activeElement;
        faire();
        if (focus) (premier() ?? ancre).focus();
    }

    return {
        noeud,
        get ouverte() { return !noeud.hidden; },
        /**
         * `titre` : dit tant que Lou ne parle pas ; `lieux` : [{ id, nom, mention, distance, aller() }], du plus proche au plus loin ;
         * `arreter()` ; `indice` : { texte, detail, demander() } ou null ;
         * `notes` : indices déjà obtenus à cette étape (textes), en tête de la liste, qui défile.
         */
        ouvrir({ titre, lieux, arreter, indice: aide, notes: textes = [] }) {
            parole.textContent = titre;
            noeud.setAttribute('aria-label', titre);
            arret.hidden = true; // suivre() le montre si Lou guide
            arret.onclick = choisir(arreter);
            lignes = lieux.map((l) => {
                const metres = el('span', { class: 'wt-lou__metres' }, texteDistance(l.distance));
                const bouton = el('button', { type: 'button', class: 'nv-bouton wt-lou__lieu', onclick: choisir(l.aller) },
                    el('span', {}, l.nom, l.mention ? el('span', { class: 'wt-lou__mission nv-petit' }, ` · ${l.mention}`) : null), metres);
                return { id: l.id, bouton, metres, noeud: el('li', {}, bouton) };
            });
            notes = textes.map((t) => el('li', { class: 'wt-lou__note' }, t));
            liste.replaceChildren(...notes, ...lignes.map((l) => l.noeud));
            liste.setAttribute('aria-label', notes.length ? 'Indices et lieux proches' : 'Lieux proches');
            majListe();
            indice.hidden = !aide;
            if (aide) {
                indice.replaceChildren(el('span', {}, aide.texte), el('span', { class: 'wt-lou__metres' }, aide.detail));
                indice.onclick = choisir(aide.demander);
            }
            noeud.hidden = false;
            repli.ouvrir(performance.now(), { seul: false });
            liste.scrollTop = 0;
            derniere = 0;
            ancre.setAttribute('aria-expanded', 'true');
            window.addEventListener('pointerdown', dehors, true);
        },
        /** Ce que dit Lou pendant que la bulle est ouverte, à la place de sa bulle à elle. */
        dire(phrase) {
            parole.textContent = phrase.replace(/ (?=[!?:;])/g, '\u00a0'); // jamais « ! » seul sur sa ligne
            derniere = 0;
        },
        /** À chaque image. `lire()` rend { guide : Lou montre-t-elle le chemin ?, distances : Map id → m des lieux encore là }. */
        suivre(lire) {
            const maintenant = performance.now();
            if (noeud.hidden || (derniere && maintenant - derniere < MISE_A_JOUR)) return;
            derniere = maintenant;
            const { guide, distances } = lire();
            if (arret.hidden === guide) retirer(arret, () => { arret.hidden = !guide; });
            for (const ligne of lignes) {
                const texte = distances.has(ligne.id) ? texteDistance(distances.get(ligne.id)) : null;
                if (texte && ligne.metres.textContent !== texte) ligne.metres.textContent = texte;
            }
            const partis = lignes.filter((l) => !distances.has(l.id));
            lignes = lignes.filter((l) => distances.has(l.id));
            for (const ligne of partis) retirer(ligne.bouton, () => ligne.noeud.remove());
            majListe();
            placer();
        },
        /** À chaque image, bulle fermée aussi : le joueur est en { x, z } ; il se met en marche, elle se ferme. Ouverte en marchant, elle reste jusqu'au départ suivant. */
        marcher(position) {
            if (repli.pas(position, performance.now())) fermer();
        },
        focus() { premier()?.focus(); },
        fermer,
    };
}
