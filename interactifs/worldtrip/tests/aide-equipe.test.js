/*
 * Aide de l'équipe repliable (#592) : « Besoin d'aide ? Un indice pour l'équipe : −5 XP chacun. », puis l'indice révélé,
 * restaient sur la scène pendant toute l'étape, sans moyen de les fermer. Une croix les replie en un bouton « Aide », chez
 * ce joueur seulement ; un nouvel indice d'un coéquipier les déplie une fois. Croix commune à tous les panneaux.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AIDE_DEPLIEE, consignesDeLEquipe, lireVoyageCommun, suivreAide } from '../src/logique/equipe.js';

/** Faux DOM : ce que consignes.js et panneau.js emploient, avec les clics, le focus et les attributs. */
class Noeud {
    constructor(nom) { this.nom = nom; this.enfants = []; this.attributs = {}; this.texte = ''; this.ecoutes = {}; }
    append(...enfants) { this.enfants.push(...enfants); }
    replaceChildren(...enfants) { this.enfants = enfants; }
    setAttribute(n, v) { this.attributs[n] = String(v); }
    getAttribute(n) { return this.attributs[n] ?? null; }
    addEventListener(n, f) { this.ecoutes[n] = f; }
    showModal() { this.open = true; }
    close() { this.open = false; this.ecoutes.close?.(); }
    remove() {}
    focus() { document.activeElement = this; }
    click() { this.ecoutes.click(); }
    contains(n) { return n === this || this.enfants.some((e) => e.contains(n)); }
    get dataset() { return { cle: this.attributs['data-cle'] }; }
    get hidden() { return 'hidden' in this.attributs; }
    set hidden(v) { if (v) this.attributs.hidden = ''; else delete this.attributs.hidden; }
    get textContent() { return this.texte + this.enfants.map((e) => e.textContent).join(''); }
    get classes() { return (this.attributs.class ?? '').split(' '); }
    get tous() { return this.enfants.flatMap((e) => [e, ...e.tous]); }
    querySelectorAll(noms) { return this.tous.filter((e) => noms.split(', ').includes(e.nom)); }
    querySelector(noms) { return this.querySelectorAll(noms)[0] ?? null; }
}
const app = new Noeud('div');
globalThis.Node = Noeud;
globalThis.document = {
    activeElement: null,
    createElement: (n) => new Noeud(n),
    createElementNS: (_, n) => new Noeud(n),
    createTextNode: (t) => Object.assign(new Noeud('#texte'), { texte: t }),
    getElementById: () => app,
};
const { blocConsignes } = await import('../src/ecrans/consignes.js');
const { ouvrirPanneau } = await import('../src/ecrans/panneau.js');

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const mission = (etape, joueurs = [], suite = {}) => ({
    rang: 0, etape, fini: false, mission: { etapes: [{}, {}] }, plusDIndice: false,
    indicesPar: joueurs.map((joueur, i) => ({ texte: `Indice ${i + 1}.`, joueur, reste: null })), ...suite,
});
const repliee = (aide) => ({ ...aide, repliee: true });

test('aide repliée : elle le reste pendant l’étape, à l’étape et à la mission suivantes', () => {
    let aide = repliee(suivreAide(AIDE_DEPLIEE, mission(0), 'Tom'));
    aide = suivreAide(aide, mission(0), 'Tom');
    assert.equal(aide.repliee, true, 'même étape');
    aide = suivreAide(aide, mission(1), 'Tom');
    assert.equal(aide.repliee, true, 'étape suivante');
    aide = suivreAide(aide, null, 'Tom');
    aide = suivreAide(aide, mission(0, [], { rang: 1 }), 'Tom');
    assert.equal(aide.repliee, true, 'mission suivante');
});

test('un nouvel indice d’un coéquipier déplie l’aide une fois, pas le mien', () => {
    let aide = repliee(suivreAide(AIDE_DEPLIEE, mission(0), 'Tom'));
    aide = suivreAide(aide, mission(0, ['Tom']), 'Tom');
    assert.equal(aide.repliee, true, 'le mien, déjà lu dans le panneau de l’étape');
    aide = suivreAide(aide, mission(0, ['Tom', 'Léa']), 'Tom');
    assert.equal(aide.repliee, false, 'celui de Léa');
    aide = suivreAide(repliee(aide), mission(0, ['Tom', 'Léa']), 'Tom');
    assert.equal(aide.repliee, true, 'refermée : le même indice ne la rouvre pas');
    aide = suivreAide(aide, mission(0, ['Tom']), 'Tom');
    aide = suivreAide(aide, mission(0, ['Tom', 'Léa']), 'Tom');
    assert.equal(aide.repliee, true, 'état ancien reçu en retard');
    assert.equal(suivreAide(aide, mission(1, ['Léa']), 'Tom').repliee, false, 'indice de Léa à l’étape suivante');
});

test('seule la ligne de l’indice se replie : mission proposée et « prêts » restent', () => {
    const membres = [{ nom: 'Léa', moi: true, leader: true, statut: 'present' }, { nom: 'Tom', moi: false, leader: false, statut: 'present' }];
    const lignes = (brut, m) => consignesDeLEquipe({ commun: lireVoyageCommun(brut, 2), membres, mission: m, maintenant: 0, titre: () => 'Les sardines' });
    assert.deepEqual(lignes({ proposition: { mission: 'sardines', par: 'Tom' } }, null).map((l) => Boolean(l.aide)), [false]);
    assert.deepEqual(lignes({ prets: { depuis: 0, noms: ['Tom'], a: 0 } }, mission(0)).map((l) => Boolean(l.aide)), [false, true]);
});

test('la croix « Masquer l’aide » laisse le bouton « Aide », qui rouvre ; le focus passe de l’un à l’autre', () => {
    let quittes = 0;
    const bloc = blocConsignes({ quitter: () => { quittes += 1; } });
    let replie = false;
    let indice = { texte: 'Indice · −5 XP', action() {} };
    const montrer = () => bloc.montrer([
        { texte: 'Destination suivante : 1/2 prêt.', boutons: [], repli: null },
        { texte: 'Besoin d’aide ?', boutons: indice ? [indice] : [], repli: { replie, basculer: () => { replie = !replie; montrer(); } } },
    ]);
    const boutons = () => bloc.noeud.querySelectorAll('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    montrer();
    assert.deepEqual(boutons(), ['Masquer l’aide', 'Indice · −5 XP']);

    const croix = bloc.noeud.querySelector('button');
    croix.focus();
    croix.click();
    assert.deepEqual(boutons(), ['Aide']);
    assert.match(bloc.noeud.textContent, /Destination suivante/, 'les autres consignes restent');
    assert.doesNotMatch(bloc.noeud.textContent, /Besoin/);
    assert.equal(document.activeElement.textContent, 'Aide', 'clavier : le focus suit');
    assert.equal(document.activeElement.getAttribute('aria-expanded'), 'false');

    document.activeElement.click();
    assert.deepEqual(boutons(), ['Masquer l’aide', 'Indice · −5 XP']);
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Masquer l’aide');

    bloc.noeud.querySelectorAll('button')[1].focus();
    indice = null; // dernier indice pris
    montrer();
    assert.equal(quittes, 1, 'bouton disparu : le focus est rendu à la scène');
});

test('tout panneau a une croix « Fermer », qui ne prend pas le focus à l’ouverture', () => {
    let ferme = 0;
    const premier = new Noeud('button');
    const { racine } = ouvrirPanneau({ titre: 'Carnet', contenu: [premier], surFermer: () => { ferme += 1; } });
    const croix = racine.querySelector('button');
    assert.equal(croix.getAttribute('aria-label'), 'Fermer');
    assert.equal(document.activeElement, premier);
    croix.click();
    assert.equal(ferme, 1);
    assert.equal(racine.open, false);
    assert.equal(ouvrirPanneau({ titre: 'Tutoriel', contenu: [new Noeud('button')], croix: false }).racine.querySelectorAll('button').length, 1);
});

test('croix d’au moins 44 px, toujours à l’écran quand le contenu défile', () => {
    const regle = (selecteur) => css.match(new RegExp(`^${selecteur.replaceAll('.', '\\.')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';
    // L'en-tête ne défile pas : seul le corps le fait
    assert.match(regle('.wt-panneau'), /overflow: hidden/);
    assert.match(regle('.wt-panneau__tete'), /flex: none/);
    assert.match(regle('.wt-panneau__corps'), /min-height: 0;[^}]*overflow: auto/);
    for (const s of ['.wt-panneau .wt-panneau__croix', '.wt-consignes__masquer']) {
        assert.match(regle(s), /width: 44px/, s);
        assert.match(regle(s), /height: 44px/, s);
    }
});
