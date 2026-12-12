/*
 * Morceaux communs aux écrans (#370) : affichage de la page, messages, annonce d'un entrepôt, légende des zones,
 * fiches des marchandises rangées ou passées.
 */
import { annoncer, el, remplacer, svg } from '../affichage/dom.js';
import { dessinMarchandise, dessinZone } from '../affichage/dessins.js';
import { lettre } from '../affichage/plateau.js';
import { duree, majuscule, nomAffiche } from '../logique/libelles.js';
import { api, app, erreurs, etat, ficheDe, joueurs, maintenant, moi, nomZone, objet, textes, zoneDe } from '../etat.js';
import { ouvrirSuivant } from '../jeu/commandes.js';

export function afficher(...contenu) {
    app.classList.remove('en-page--entree'); // marges de la page (retirées pendant les écrans communs d'entrée)
    remplacer(app, ...contenu);
}

/** On quitte l'écran de jeu : ses commandes (clavier, croix) sont débranchées. */
export function fermerVue() {
    etat.vue?.commandes.debrancher();
    etat.vue = null;
}

/** Erreur d'une action (créer, rejoindre, lancer, partager) en tête de la page. */
export function annoncerErreur(err) {
    const { message } = erreurs.decrire(err);
    app.querySelector('.en-erreur')?.remove();
    app.prepend(el('p', { class: 'nv-alerte nv-alerte--erreur en-erreur', role: 'alert' }, message));
}

/** Message du jeu (sous le plateau), annoncé aux lecteurs d'écran. */
export function afficherMessage(texte) {
    etat.message = texte;
    annoncer(texte);
}

export function majScore(score) {
    if (api.bandeau.actif?.()) api.bandeau.score?.(score); // retenu par Navinum ; le jeu l'affiche (score arcade)
    etat.arcade?.score(score);
}

/**
 * Score de l'équipe façon arcade (#427, `api.arcade`), placé dans l'en-tête `parent`. Un seul compteur pour toute la
 * partie, déplacé d'un écran à l'autre (jeu, pause) : il ne repart pas de zéro à chaque entrepôt.
 */
export function arcadeDans(parent, score) {
    if (!etat.arcade) etat.arcade = api.arcade.creer(parent, { libelle: 'Score', chiffres: 5 });
    else parent.append(etat.arcade.racine);
    etat.arcade.racine.classList.add('en-arcade');
    etat.arcade.score(score);
    return etat.arcade.racine;
}

/** Dockers du plateau : joueurs puis bots, dans l'ordre de la partie. */
export function dockersAffiches() {
    return joueurs().map(j => ({ nom: nomAffiche(j, moi()), initiale: (j.nom.trim()[0] || '?').toUpperCase(), bot: j.bot }));
}

/** Annonce d'un entrepôt : lieu, rang, difficulté, temps, consigne, et que l'ordre compte (#360). */
export function annonceEntrepot(p, titre) {
    const t = textes();
    const ref = p.plans[p.entrepot];
    return [
        el(titre, { tabindex: '-1' }, t.lieux?.[ref.difficulte] || majuscule(t.entrepot)),
        el('p', { class: 'nv-doux' }, `${majuscule(t.entrepot)} ${p.entrepot + 1} sur ${p.plans.length} · ${ref.difficulte}${ref.limite ? ` · ${duree(ref.limite * 1000)}` : ''}`),
        el('p', {}, etat.config.consigne || t.consigne),
        el('p', { class: 'en-ordre' }, t.ordre),
    ];
}

/** « Entrepôt suivant » (ou « Commencer ») : n'importe quel joueur ouvre l'entrepôt annoncé tout de suite (#360). */
export function boutonSuivant(p, texte) {
    return el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal en-suivant', onclick: () => ouvrirSuivant(p.entrepot) }, texte);
}

/** Compte à rebours avant l'ouverture de l'entrepôt annoncé (écrans d'attente et de pause). */
export function majAttente(p) {
    const compte = app.querySelector('.en-compte');
    if (!compte) return;
    const s = Math.max(1, Math.ceil((p.debut - maintenant()) / 1000));
    compte.textContent = etat.ecran?.startsWith('pause-')
        ? `Sinon, il s'ouvre seul dans ${s} s.`
        : `${majuscule(textes().entrepot)} ${p.entrepot + 1} : ouverture dans ${s} s`;
}

/** Légende des zones : lettre, drapeau ou emblème du pays (#361, décoratif) et nom. */
export function legendeDe(zones) {
    return el('ul', { class: 'en-legende', 'aria-label': 'Zones' },
        zones.map((z, i) => {
            const dessin = dessinZone(z.zone);
            return el('li', {}, el('b', {}, lettre(i)), dessin ? el('span', { class: 'en-legende__drapeau' }, svg(dessin)) : null, ' ', nomZone(z.zone));
        }));
}

/** Titre d'une fiche : le dessin de la marchandise (#361, décoratif) à la place de son emoji quand il existe. */
export function titreIllustre(element) {
    const o = objet(element);
    const dessin = o.image ? null : dessinMarchandise(o.icone);
    if (!dessin) return [titreRange(element)];
    const zone = zoneDe(element);
    return [el('span', { class: 'en-vignette' }, svg(dessin)), `${o.nom}${zone ? ` · ${nomZone(zone)}` : ''}`];
}

/** Titre d'un objet rangé : icône, nom et zone (révélée par le serveur). */
export function titreRange(element) {
    const o = objet(element);
    const zone = zoneDe(element);
    return `${o.icone || ''} ${o.nom}${zone ? ` · ${nomZone(zone)}` : ''}`.trim();
}

/**
 * Fiches relisibles des objets rangés ou passés (révélées par le serveur ; à l'entraînement, le nom et la zone
 * seulement). Les fiches des objets passés arrivent un peu après le bilan (l'arbitre les passe au serveur) : la liste
 * est complétée à leur arrivée (`majFiches()`).
 */
export function fiches(elements) {
    if (!elements.length) return null;
    const liste = el('ul', { class: 'en-fiches' });
    liste.dataset.elements = elements.join(',');
    remplirFiches(liste);
    return liste;
}

function remplirFiches(liste) {
    const elements = liste.dataset.elements.split(',').map(Number);
    liste.dataset.signature = elements.map(e => (ficheDe(e) ? 1 : 0) + (zoneDe(e) ? 2 : 0)).join('');
    liste.replaceChildren(...elements.map((element) => {
        const fiche = ficheDe(element);
        const titre = titreIllustre(element);
        return el('li', {}, fiche
            ? el('details', {}, el('summary', {}, ...titre), el('p', {}, fiche))
            : el('span', { class: 'en-fiches__titre' }, ...titre));
    }));
}

/** Listes de fiches de l'écran : redessinées quand une fiche ou une zone est arrivée du serveur. */
export function majFiches() {
    for (const liste of app.querySelectorAll('.en-fiches[data-elements]')) {
        const signature = liste.dataset.elements.split(',').map(Number).map(e => (ficheDe(e) ? 1 : 0) + (zoneDe(e) ? 2 : 0)).join('');
        if (signature !== liste.dataset.signature) remplirFiches(liste);
    }
}

/** Caisses passées (temps écoulé) : à part des caisses rangées, avec leur zone et leur fiche, pour apprendre d'où elles venaient. */
export function passees(elements, titre = 'h2') {
    if (!elements?.length) return null;
    return el('div', { class: 'en-passees' }, el(titre, {}, `Passées (${elements.length})`), fiches(elements));
}
