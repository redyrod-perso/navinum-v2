/*
 * Entre deux entrepôts (#360) : annonce du premier (attente commune), puis la pause après chaque entrepôt réglé, son
 * plateau gardé à l'écran avec le bilan.
 */
import { annoncer, el } from '../affichage/dom.js';
import { Plateau } from '../affichage/plateau.js';
import { mondeAffiche } from '../logique/equipe.js';
import { majuscule, resumeBilan } from '../logique/libelles.js';
import { app, ctx, etat, moi, noms, nomZone, objet, textes } from '../etat.js';
import { nommerCaisseEn } from '../jeu/commandes.js';
import {
    afficher, annonceEntrepot, arcadeDans, boutonSuivant, dockersAffiches, fermerVue, fiches, legendeDe, majAttente, passees,
} from './commun.js';

/**
 * Annonce du premier entrepôt jusqu'à son ouverture, commune à toute l'équipe ; « Commencer » l'ouvre tout de suite
 * (n'importe quel joueur). Aussi l'annonce d'un entrepôt suivant quand le plateau réglé ne peut pas être montré (état
 * d'avant #360, sans positions) : avec le bilan du précédent.
 */
export function ecranAttente(p) {
    etat.ecran = `attente-${p.entrepot}`;
    fermerVue();
    const t = textes();
    const b = p.bilan;
    const compte = el('p', { class: 'en-compte', role: 'timer', 'aria-live': 'off' });
    // Le compte à rebours et le bouton d'abord : visibles sans défilement, même en paysage sous un long bilan
    afficher(el('section', { class: 'nv-panneau nv-pile en-intro' },
        compte,
        boutonSuivant(p, 'Commencer'),
        b ? el('div', { class: 'en-bilan' },
            el('h1', { tabindex: '-1' }, b.cause === 'range' ? t.range : t.tempsEcoule),
            el('p', {}, resumeBilan(b, t)),
            fiches(b.fixees),
            passees(b.passer)) : null,
        ...annonceEntrepot(p, b ? 'h2' : 'h1')));
    if (p.entrepot === 0) etat.plancherDit = null; // nouvelle partie : la règle du plancher sera redite
    app.querySelector('h1').focus();
    annoncer(b ? `${b.cause === 'range' ? t.range : t.tempsEcoule} ${resumeBilan(b, t)}` : `${majuscule(t.entrepot)} ${p.entrepot + 1}. ${t.ordre}`);
    majAttente(p);
}

/**
 * Pause après un entrepôt réglé (#360) : son plateau reste affiché (caisses où elles ont fini), avec le bilan, le score
 * et « Entrepôt suivant » ; sans clic, le suivant s'ouvre seul à la fin de la pause (`PAUSE`, 30 s).
 */
export function ecranPause(p, regle) {
    etat.ecran = `pause-${p.entrepot}`;
    fermerVue();
    const t = textes();
    const b = p.bilan;
    const contexte = { ...ctx(b.entrepot), positions: etat.positionsRegle };
    const m = mondeAffiche(regle, contexte);
    const plateau = new Plateau({
        textes: t, nomZone, objet,
        dockers: dockersAffiches(),
        onCase: (x, y) => nommerCaisseEn(plateau, m, x, y),
    });
    plateau.creer(m);
    plateau.maj(m, { controle: noms().indexOf(moi()) });
    const legende = legendeDe(regle.zones);
    afficher(el('section', { class: 'en-jeu en-jeu--pause', 'aria-label': `${majuscule(t.entrepot)} ${b.entrepot + 1} : bilan` },
        el('header', { class: 'en-entete' },
            el('span', { class: 'en-entete__lieu' }, `${b.entrepot + 1}/${p.plans.length} · ${t.lieux?.[p.plans[b.entrepot].difficulte] || ''}`),
            arcadeDans(document.createElement('span'), p.score)),
        legende,
        el('div', { class: 'en-centre' }, plateau.racine),
        el('div', { class: 'en-pause' },
            el('h1', { tabindex: '-1' }, b.cause === 'range' ? t.range : t.tempsEcoule),
            el('p', {}, resumeBilan(b, t)),
            el('div', { class: 'en-pause__suite' }, boutonSuivant(p, `${majuscule(t.entrepot)} suivant`), el('p', { class: 'en-compte nv-doux', role: 'timer', 'aria-live': 'off' })),
            fiches(b.fixees),
            passees(b.passer),
            el('div', { class: 'en-pause__annonce' }, ...annonceEntrepot(p, 'h2')))));
    app.querySelector('h1').focus();
    annoncer(`${b.cause === 'range' ? t.range : t.tempsEcoule} ${resumeBilan(b, t)}. Score de l'équipe : ${p.score}.`);
    majAttente(p);
}
