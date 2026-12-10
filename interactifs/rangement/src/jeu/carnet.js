/*
 * Carnet (#348, partie 2) : pages réparties par le serveur (`partie.onPart`), à partager avec l'équipe ; seul avec le
 * bot, « Demander à <bot> » sur une caisse (indices comptés par le serveur).
 */
import { annoncer, el, remplacer } from '../affichage/dom.js';
import { indicesRevele, pagesDuCarnet } from '../logique/savoir.js';
import { epreuve, etat, finiParLeServeur, moi, objet, seulAvecLeBot, textes } from '../etat.js';
import { annoncerErreur } from '../ecrans/commun.js';
import { majJeu } from '../ecrans/jeu.js';

/** Ce que montre le carnet : mes pages, celles de l'équipe, et (seul avec le bot) les indices déjà révélés. */
export function contenuDuCarnet() {
    const p = etat.partage;
    const { miennes, equipe } = pagesDuCarnet(etat.part, etat.partie?.etat().partages, moi());
    const bot = (etat.equipe?.bots() || [])[0] ?? null;
    const indices = bot && p ? indicesRevele(epreuve()?.indices, p.caisses.map(c => c.element)) : [];
    return { miennes, equipe, bot, indices, nombre: miennes.length + equipe.length + indices.length };
}

export function ouvrirCarnet() {
    const { vue } = etat;
    if (!vue || vue.carnet.open) return;
    rendreCarnet();
    vue.carnet.showModal();
    vue.carnet.querySelector('button')?.focus();
}

/** Redessine le carnet ouvert quand son contenu change (le bouton qui a le focus le garde : `data-cle`). */
export function rendreCarnet() {
    const c = contenuDuCarnet();
    const p = etat.partage;
    const aDemander = c.bot && p ? p.caisses.filter(k => !k.fixee).map(k => k.element) : [];
    const cle = JSON.stringify([c.miennes, c.equipe, c.indices, aDemander, [...etat.indicesEpuises], etat.indiceEnVol]);
    if (cle === etat.cleCarnet) return;
    etat.cleCarnet = cle;
    const seul = seulAvecLeBot();
    const page = (texte, ...suite) => el('li', {}, el('p', {}, texte), ...suite);
    remplacer(etat.vue.carnet,
        el('h2', { id: 'en-carnet-titre' }, 'Carnet'),
        c.bot ? el('section', { class: 'en-carnet__bot' },
            el('h3', {}, `Carnet de ${c.bot.nom} (bot)`),
            c.indices.length
                ? el('ul', { class: 'en-carnet__pages' }, c.indices.map(i => page(`${objet(i.element).nom} : ${i.textes.join(' ')}`)))
                : el('p', { class: 'nv-doux' }, `${c.bot.nom} peut vous donner un indice sur une marchandise de cet ${textes().entrepot}.`),
            el('div', { class: 'en-carnet__demandes' }, aDemander.map(element => el('button', {
                type: 'button', class: 'nv-bouton', 'data-cle': `indice-${element}`,
                disabled: etat.indiceEnVol || etat.indicesEpuises.has(element), onclick: () => demanderIndice(element),
            }, etat.indicesEpuises.has(element) ? `${objet(element).nom} : plus d'indice` : `Demander à ${c.bot.nom} : ${objet(element).nom}`)))) : null,
        el('h3', {}, 'Vos pages'),
        c.miennes.length
            ? el('ul', { class: 'en-carnet__pages' }, c.miennes.map(m => page(m.texte, seul ? null : m.partagee
                ? el('span', { class: 'nv-doux' }, 'Partagée avec l\'équipe')
                : el('button', { type: 'button', class: 'nv-bouton', 'data-cle': `partager-${m.element}`, onclick: () => partagerPage(m.element) }, 'Partager'))))
            : el('p', { class: 'nv-doux' }, 'Aucune page pour vous dans ce carnet.'),
        seul ? null : el('h3', {}, 'Pages de l\'équipe'),
        seul ? null : (c.equipe.length
            ? el('ul', { class: 'en-carnet__pages' }, c.equipe.map(e => page(e.texte, el('span', { class: 'nv-doux' }, `Partagée par ${e.joueur}`))))
            : el('p', { class: 'nv-doux' }, 'Aucune page partagée pour l\'instant.')),
        el('form', { method: 'dialog' }, el('button', { class: 'nv-bouton nv-bouton--principal', 'data-cle': 'fermer-carnet' }, 'Fermer')));
}

/** « Demander à <bot> » : indice suivant de la marchandise, compté par le serveur et révélé à toute l'équipe. */
async function demanderIndice(element) {
    if (etat.indiceEnVol || finiParLeServeur()) return;
    etat.indiceEnVol = true;
    if (etat.vue?.carnet.open) rendreCarnet();
    try {
        const r = await etat.partie.indice(element);
        if (r?.reste === 0) etat.indicesEpuises.add(element);
        annoncer(`${objet(element).nom} : ${r?.texte ?? ''}`);
    } catch (e) {
        // Plus d'indice (ou marchandise déjà réglée) : le bouton s'éteint
        if (e?.code === 'CONFLIT') etat.indicesEpuises.add(element);
        else console.warn('[rangement] indice non obtenu', e);
    } finally {
        etat.indiceEnVol = false;
        if (etat.vue?.carnet.open) rendreCarnet();
        if (etat.vue) majJeu();
    }
}

/** « Partager » une page de mon carnet : toute l'équipe la voit (`etat.partages`). */
async function partagerPage(element) {
    try {
        await etat.partie.partager(element);
    } catch (e) {
        annoncerErreur(e);
    }
    if (etat.vue) majJeu();
}

/** Ma part du carnet a changé (démarrage de la partie, redistribution après un départ). */
export function surPart(part) {
    etat.part = Array.isArray(part) ? part : [];
    if (etat.vue) majJeu();
}
