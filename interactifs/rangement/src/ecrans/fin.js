/*
 * Fin de partie (#347, #348) : score de l'équipe, une ligne par joueur, inventaire et caisses passées avec leurs
 * fiches ; puis l'événement de fin pour le serveur et l'inventaire du joueur gardé d'une partie à l'autre.
 */
import { annoncer, el, remplacer } from '../affichage/dom.js';
import { lignesJoueurs, resumeBilan } from '../logique/libelles.js';
import { fusionnerInventaire, inventaireDe } from '../logique/savoir.js';
import { api, app, etat, joueurs, moi, objet, textes } from '../etat.js';
import { partirHorsLigne } from '../jeu/partie.js';
import { afficher, fermerVue, fiches, passees } from './commun.js';

/**
 * Suite d'une partie jouée seul, avec le bot (#503) : panneau « Rejouer avec d'autres » de la librairie. La sortie et la
 * nouvelle salle d'attente passent par `surPartie`.
 */
function panneauRejouer() {
    const element = el('div');
    etat.rejouer?.detruire();
    etat.rejouer = api.multijoueur.rejouerAvecDautres({
        partie: etat.partie,
        element,
        seul: async () => {
            await etat.partie.quitter();
            etat.entree.jouerSeul();
        },
    });
    // Entraînement : pas d'épreuve sur le serveur, c'est le jeu qui dit que la partie est finie
    if (etat.entrainement) etat.partie.terminer().catch(() => null);
    return element;
}

/** Boutons de l'écran de fin : quitter l'équipe (en ligne, à plusieurs) ou recommencer (hors ligne). */
function boutons(t) {
    return el('div', { class: 'en-fin__boutons' },
        etat.equipe.enLigne
            ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => etat.partie.quitter() }, 'Quitter l\'équipe')
            : el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: partirHorsLigne }, `Un nouvel ${t.entrepot}`),
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => api.bandeau.retourPortail?.() }, api.bandeau.libelleRetour?.() ?? 'Autres jeux'));
}

export function ecranFin(p) {
    etat.ecran = 'fin';
    fermerVue();
    const t = textes();
    const erreursTotal = Object.values(p.erreurs).reduce((a, b) => a + b, 0);
    const b = p.bilan;
    const lignes = lignesJoueurs({
        joueurs: joueurs(), moi: moi(), serveur: etat.entrainement ? [] : etat.partie?.etat().joueurs ?? [], entrainement: etat.entrainement, p,
    }, t);
    afficher(el('section', { class: 'nv-panneau nv-pile en-fin' },
        b ? el('p', { class: 'nv-doux' }, `${b.cause === 'range' ? t.range : t.tempsEcoule} ${resumeBilan(b, t)}`) : null,
        el('h1', { tabindex: '-1' }, `Score de l'équipe : ${p.score}`),
        el('p', {}, `${p.inventaire.length} ${t.caisse}${p.inventaire.length > 1 ? 's' : ''} rangée${p.inventaire.length > 1 ? 's' : ''}, ${erreursTotal} erreur${erreursTotal > 1 ? 's' : ''}`),
        el('ul', { class: 'en-joueurs', 'aria-label': 'Équipe' }, lignes.map(ligne => el('li', {}, ligne))),
        el('h2', {}, 'Inventaire'),
        fiches(p.inventaire) || el('p', { class: 'nv-doux' }, 'Aucune marchandise rangée.'),
        passees(p.lots.flatMap(l => l.elements).filter(e => !p.inventaire.includes(e)), 'h3'),
        etat.entrainement ? el('p', { class: 'nv-doux' }, t.entrainement) : el('div', { class: 'en-inventaire', 'aria-live': 'polite' }),
        etat.equipe.enLigne && api.multijoueur.equipe.joueeSeul(etat.partie.etat()) ? panneauRejouer() : boutons(t)));
    app.querySelector('h1').focus();
    annoncer(`Score de l'équipe : ${p.score}`);
    if (!etat.entrainement) terminerPourLeServeur(p);
}

/**
 * Fin de partie, une fois par partie et par appareil : événement `rangement.termine` (le serveur reprend le résultat
 * de la partie, `scoreSession` : XP et médailles ne dépendent d'aucune valeur du navigateur) et inventaire du joueur
 * gardé dans `api.memoire` (noms des marchandises rangées ; jamais leur zone ni leur fiche).
 */
async function terminerPourLeServeur(p) {
    const groupe = etat.partie?.etat().groupe;
    if (!groupe || etat.finEnvoyee === groupe) return;
    etat.finEnvoyee = groupe;
    api.gamification.evenement('rangement.termine', { groupe, joueur: moi() }).catch(() => null);
    const ranges = p.inventaire.map(e => objet(e).nom);
    let inventaire = ranges;
    try {
        const memoire = await api.memoire.lire();
        const nouvelle = fusionnerInventaire(memoire, ranges);
        inventaire = inventaireDe(nouvelle);
        if (JSON.stringify(inventaire) !== JSON.stringify(inventaireDe(memoire))) await api.memoire.ecrire(nouvelle);
    } catch (e) {
        console.warn('[rangement] inventaire non gardé', e);
    }
    afficherInventaire(inventaire);
}

/** Inventaire du joueur (toutes ses parties) : les marchandises de cette configuration déjà rangées au moins une fois. */
function afficherInventaire(noms) {
    const zone = app.querySelector('.en-inventaire');
    if (!zone) return;
    const deCetteListe = etat.objets.map(o => o.nom).filter(n => noms.includes(n));
    const total = etat.objets.length;
    remplacer(zone,
        el('h3', {}, 'Ton inventaire'),
        el('p', {}, deCetteListe.length >= total
            ? `Inventaire complet : les ${total} marchandises rangées au moins une fois !`
            : `${deCetteListe.length} marchandise${deCetteListe.length > 1 ? 's' : ''} sur ${total} rangée${deCetteListe.length > 1 ? 's' : ''} au moins une fois, toutes parties confondues.`),
        deCetteListe.length ? el('p', { class: 'nv-doux' }, deCetteListe.join(' · ')) : null,
        deCetteListe.length < total ? el('p', { class: 'nv-doux' }, 'Rejoue pour découvrir les autres marchandises.') : null);
}
