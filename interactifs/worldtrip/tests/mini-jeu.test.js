/*
 * Étape « mini-jeu » d'une mission (#850) : lecture de la configuration, étape en cours, schéma, puis panneau de l'étape (jouer, passer
 * après deux essais perdus, jeu qui ne s'ouvre pas, envoi perdu, coéquipier). Faux DOM minimal, avec les clics.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cartonsPerces } from '@navinum/mini-jeux/cartons-perces';
import { leverDeRideau } from '@navinum/mini-jeux/lever-de-rideau';
import { rayonDeSoleil } from '@navinum/mini-jeux/rayon-de-soleil';
import { rouages } from '@navinum/mini-jeux/rouages';
import { tourDuSonneur } from '@navinum/mini-jeux/tour-du-sonneur';
import { MINI_JEUX, PASSER_APRES, essaiPerdu, lireMiniJeu } from '../src/logique/mini-jeux.js';
import { etapeDeLaPartie, miniJeuPerdu, missionsDuVoyage, motDeLaFin } from '../src/logique/missions.js';
import { notificationDe } from '../src/logique/annonces.js';
import { texteDeLaSuite } from '../src/logique/conversation.js';
import { lireVoyage } from '../src/logique/voyage.js';

class Noeud {
    constructor(nom) { this.nom = nom; this.enfants = []; this.attributs = {}; this.texte = ''; this.ecoutes = {}; }
    append(...enfants) { this.enfants.push(...enfants.map((e) => (e instanceof Noeud ? e : new Texte(e)))); }
    prepend(...enfants) { this.enfants.unshift(...enfants); }
    replaceChildren(...enfants) { this.enfants = []; this.texte = ''; this.append(...enfants); }
    setAttribute(n, v) { this.attributs[n] = String(v); }
    getAttribute(n) { return this.attributs[n] ?? null; }
    removeAttribute(n) { delete this.attributs[n]; }
    addEventListener(n, f) { this.ecoutes[n] = f; }
    click() { return this.ecoutes.click?.({}); }
    get id() { return this.attributs.id; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    remove() {}
    focus() { Noeud.focus = this; }
    get classList() { return { add() {}, remove() {}, toggle() {}, contains: (x) => (this.attributs.class ?? '').split(' ').includes(x) }; }
    get hidden() { return 'hidden' in this.attributs; }
    set hidden(v) { if (v) this.attributs.hidden = ''; else delete this.attributs.hidden; }
    get textContent() { return this.texte + this.enfants.map((e) => e.textContent).join(''); }
    set textContent(v) { this.enfants = []; this.texte = String(v); }
    get style() { return { setProperty() {} }; }
    get dataset() { return {}; }
    get tous() { return this.enfants.flatMap((e) => [e, ...e.tous]); }
    querySelectorAll(s) { return this.tous.filter((e) => e.nom === s); }
    querySelector() { return null; }
}
class Texte extends Noeud { constructor(t) { super('#texte'); this.texte = String(t); } }
const app = new Noeud('div');
globalThis.Node = Noeud;
globalThis.document = {
    createElement: (n) => new Noeud(n), createElementNS: (_, n) => new Noeud(n), createTextNode: (t) => new Texte(t), getElementById: () => app,
};
const { ouvrirEtape } = await import('../src/ecrans/missions.js');

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));
const manifeste = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url)));
const quiz = { type: 'quiz', consigne: 'Réponds', texte: 'Pourquoi ?', choix: [{ texte: 'A' }, { texte: 'B' }] };
const atelier = (miniJeu) => ({ type: 'mini-jeu', consigne: 'Rattrape les costumes', texte: 'Aide-moi !', miniJeu });
const lire = (etapes, signaler, plus = {}) => missionsDuVoyage(lireVoyage({ destinations: [{
    scene: 'marche', pnj: [{ emplacement: 'marche/etal-poissons', nom: 'Rosa' }],
    missions: [{ id: 'atelier', pnj: 'marche/etal-poissons', titre: 'L’atelier', introduction: 'Viens !', etapes, ...plus }],
}] }, SCENES, { parDefaut: 'marche', signaler }));

test('étape lue : le jeu et ses seuls réglages connus ; sans choix ; jeu inconnu : mission ignorée et signalée', () => {
    const [m] = lire([quiz, atelier({ jeu: 'lever-de-rideau', leverDeRideau: { vitesse: 1.2, intrus: 1 } })]);
    assert.deepEqual(m.etapes[1].miniJeu, { jeu: 'lever-de-rideau', reglages: { vitesse: 1.2 } });
    assert.deepEqual([m.etapes[1].choix, m.etapes[1].point], [[], 'etal-poissons']);
    const messages = [];
    assert.deepEqual(lire([quiz, atelier({ jeu: 'toString' })], (t) => messages.push(t)), []);
    assert.match(messages.join(' '), /mini-jeu « toString » inconnu/);
    for (const v of [undefined, null, 3, {}, { jeu: 4 }]) assert.equal(lireMiniJeu(v), null);
    assert.deepEqual(lireMiniJeu({ jeu: 'lever-de-rideau', apres: ' ' }), { jeu: 'lever-de-rideau', reglages: {} }, 'sans réglage : ceux du jeu');
    assert.deepEqual(lireMiniJeu({ jeu: 'rayon-de-soleil', apres: ' Regarde ! ', rayonDeSoleil: { part: 60, image: 'x' }, leverDeRideau: { duree: 20 } }), { jeu: 'rayon-de-soleil', apres: 'Regarde !', reglages: { part: 60 } });
    assert.deepEqual(lireMiniJeu({ jeu: 'tour-du-sonneur', tourDuSonneur: { duree: 90, etages: [], consigne: 'x' } }), { jeu: 'tour-du-sonneur', reglages: { duree: 90 } });
    assert.deepEqual(lireMiniJeu({ jeu: 'cartons-perces', cartonsPerces: { rythme: 0.8, part: 70, motif: [] } }), { jeu: 'cartons-perces', reglages: { rythme: 0.8, part: 70 } });
    assert.deepEqual(lireMiniJeu({ jeu: 'rouages', rouages: { arrivee: 'cloche', combien: 1 } }), { jeu: 'rouages', reglages: { arrivee: 'cloche' } });
});

test('étape en cours : réussies et passées ; mission commencée avant la mise à jour (sans `passes`) : inchangée', () => {
    const [m] = lire([quiz, atelier({ jeu: 'lever-de-rideau' }), quiz]);
    assert.equal(etapeDeLaPartie(m, { score: 1 }), 1);
    assert.equal(etapeDeLaPartie(m, { score: 1, epreuve: { passes: [{ index: 1 }] } }), 2);
    assert.equal(etapeDeLaPartie(m, { score: 3, epreuve: { passes: [{ index: 1 }] } }), 3, 'borné');
});

test('schéma : réglages repris du manifeste du mini-jeu, mêmes bornes et mêmes valeurs par défaut', () => {
    const etape = manifeste('../public/navinum.json').configSchema.properties.destinations.items.properties.missions.items.properties.etapes.items;
    const { miniJeu } = etape.properties;
    assert.deepEqual(miniJeu.properties.jeu.enum, Object.keys(MINI_JEUX));
    const coeurs = { 'lever-de-rideau': leverDeRideau, 'rayon-de-soleil': rayonDeSoleil, 'tour-du-sonneur': tourDuSonneur, 'cartons-perces': cartonsPerces, rouages };
    for (const [id, { champ, manifeste: nom, reglages }] of Object.entries(MINI_JEUX)) {
        const source = manifeste(`../../${nom}/public/navinum.json`).configSchema.properties;
        for (const r of reglages) {
            assert.deepEqual(miniJeu.properties[champ].properties[r], source[r], r);
            assert.equal(coeurs[id].normaliser({})[r], source[r].default, r);
        }
    }
});

test('essais perdus : comptés jusqu’à « Passer », gardés avec les choix essayés', () => {
    const essais = [];
    for (let i = 0; i < 4; i += 1) { const n = essaiPerdu(essais); if (!essais.includes(n)) essais.push(n); }
    assert.deepEqual(essais, [1, 2]);
    assert.equal(PASSER_APRES, 2);
});

test('essai perdu après qu’un coéquipier a réglé l’étape : rien de noté sur la suivante (aucun choix grisé)', () => {
    const suivi = { reussies: [], enCours: { id: 'atelier', etape: 1, essais: [], indices: [], e: [], n: 0 } };
    assert.deepEqual(miniJeuPerdu(suivi, { id: 'atelier', etape: 1 }).enCours.essais, [1]);
    const avancee = { ...suivi, enCours: { ...suivi.enCours, etape: 2 } };
    assert.equal(miniJeuPerdu(avancee, { id: 'atelier', etape: 1 }), avancee);
    assert.equal(miniJeuPerdu(suivi, { id: 'autre', etape: 1 }), suivi);
    assert.deepEqual(miniJeuPerdu({ reussies: [], enCours: null }, { id: 'atelier', etape: 1 }).enCours, null);
});

test('textes : « Continuer » vers un mini-jeu ; coéquipier qui passe l’étape', () => {
    const [m] = lire([quiz, atelier({ jeu: 'lever-de-rideau' })]);
    assert.equal(texteDeLaSuite({ type: 'etape', mission: m, etape: 1 }), 'Continuer');
    assert.equal(texteDeLaSuite({ type: 'etape', mission: m, etape: 0 }), 'Question suivante');
    const lue = (passee) => notificationDe({ type: 'etape', joueur: 'Léa', passee }, { mission: m, etape: 1 }, ['Léa', 'Tom'])?.titre;
    assert.equal(lue(true), 'Léa a passé l’étape 1 !');
    assert.equal(lue(undefined), 'Léa a réussi l’étape 1 !');
});

/** Panneau de l'étape avec un faux mini-jeu : `issues`, ce que rend chaque partie (une erreur est levée). */
function ouvrir(issues, { perdus = 0, reussir, passer, apres } = {}) {
    const appels = [];
    const etat = { perdus };
    const vue = ouvrirEtape({ type: 'pnj', donnees: { nom: 'Rosa', metier: '' } }, { titre: 'L’atelier', etapes: [{ ...atelier({ jeu: 'lever-de-rideau', ...(apres ? { apres } : {}) }), choix: [] }] }, 0, {
        pnj: { type: 'pnj', donnees: { nom: 'Rosa' } }, reponses: [], essais: [], indices: [], texteSuite: () => 'Terminer la mission', surSuite() {}, surFermer() {},
        miniJeu: {
            geste: Promise.resolve('Glisse le chariot.'),
            perdus: () => etat.perdus,
            jouer: async () => {
                const i = issues.shift();
                if (i instanceof Error) throw i;
                if (i.perdus) etat.perdus = i.perdus;
                return i.issue ?? i;
            },
            reussir: async () => { appels.push('reussir'); return (reussir ?? (() => ({ juste: true, explication: 'Les cintres.' })))(); },
            passer: async () => { appels.push('passer'); return (passer ?? (() => ({ juste: false, explication: 'Les cintres.' })))(); },
            arreter: () => appels.push('arreter'),
        },
    });
    const { racine } = vue.panneau;
    const bouton = (t) => racine.tous.find((n) => n.nom === 'button' && n.textContent === t);
    const visible = (t) => Boolean(bouton(t)) && !bouton(t).hidden;
    return { vue, racine, bouton, visible, appels };
}

test('gagné : le serveur est prévenu, l’explication s’affiche, la mission continue', async () => {
    const { racine, bouton, visible, appels } = ouvrir(['gagne']);
    await null;
    assert.match(racine.textContent, /Glisse le chariot\./);
    assert.equal(visible('Passer et continuer'), false);
    assert.equal(bouton('Indice'), undefined);
    await bouton('Jouer').click();
    assert.deepEqual(appels, ['reussir']);
    assert.match(racine.textContent, /Bravo, c’est réussi !.*Les cintres\./);
    assert.ok(visible('Terminer la mission'));
});

test('quitté : on peut rejouer ; « Passer » seulement après deux essais perdus, même après un rechargement', async () => {
    const p = ouvrir([{ issue: 'quitte', perdus: 1 }, { issue: 'quitte', perdus: 2 }]);
    await p.bouton('Jouer').click();
    assert.equal(p.visible('Passer et continuer'), false);
    await p.bouton('Jouer').click();
    assert.ok(p.visible('Passer et continuer'));
    assert.deepEqual(p.appels, []);
    await p.bouton('Passer et continuer').click();
    assert.deepEqual(p.appels, ['passer']);
    assert.match(p.racine.textContent, /On continue !/);
    assert.doesNotMatch(p.racine.textContent, /Bravo/);
    assert.ok(ouvrir([], { perdus: 2 }).visible('Passer et continuer'), 'rechargé : toujours proposé');
});

test('ce que dit le personnage une fois réussi (#851) : par moi ou par un coéquipier, jamais après un passage', async () => {
    const o = { apres: 'Quelle lumière !' };
    const dit = /Bravo, c’est réussi !.*Quelle lumière !.*Les cintres\./;
    const moi = ouvrir(['gagne'], o);
    await moi.bouton('Jouer').click();
    assert.match(moi.racine.textContent, dit);
    const passe = ouvrir(['passe'], o);
    await passe.bouton('Jouer').click();
    assert.doesNotMatch(passe.racine.textContent, /Quelle lumière/);
    for (const [r, attendu] of [[{ par: 'Léa' }, true], [{ par: 'Léa', passee: true }, false], [{ par: 'Tom', moi: true }, true], [{ par: 'Tom', moi: true, passee: true }, false]]) {
        const p = ouvrir([], o);
        p.vue.resolue({ texte: '', explication: 'Les cintres.', ...r });
        assert.equal(/Quelle lumière/.test(p.racine.textContent), attendu, JSON.stringify(r));
    }
});

test('mot de la fin (#854) : autre phrase si une étape a été passée ; sans elle, la conclusion habituelle', () => {
    const etapes = [quiz, atelier({ jeu: 'lever-de-rideau' })];
    const [avec] = lire(etapes, undefined, { conclusion: 'Bravo !', conclusionSiPasse: 'Merci !' });
    assert.deepEqual([motDeLaFin(avec, false), motDeLaFin(avec, true)], ['Bravo !', 'Merci !']);
    for (const conclusionSiPasse of [undefined, '', 3]) {
        const [sans] = lire(etapes, undefined, { conclusion: 'Bravo !', conclusionSiPasse });
        assert.equal('conclusionSiPasse' in sans, false);
        assert.equal(motDeLaFin(sans, true), 'Bravo !');
    }
});

test('jamais bloquant : jeu qui ne s’ouvre pas → réessayer ou passer ; envoi perdu → renvoyer sans rejouer', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const p = ouvrir([new Error('hors ligne'), 'gagne']);
    await p.bouton('Jouer').click();
    assert.match(p.racine.textContent, /Le jeu ne s’ouvre pas/);
    assert.ok(p.visible('Passer et continuer'));
    let coupe = true;
    const q = ouvrir(['gagne'], { reussir: () => { if (coupe) throw new Error('réseau'); return { juste: true, explication: 'Les cintres.' }; } });
    await q.bouton('Jouer').click();
    assert.match(q.racine.textContent, /Tu n’as pas à rejouer/);
    coupe = false;
    await q.bouton('Renvoyer').click();
    assert.match(q.racine.textContent, /Bravo, c’est réussi !/);
    assert.deepEqual(q.appels, ['reussir', 'reussir']);
});

test('à plusieurs : réglée par un coéquipier (réussie ou passée), ou mon propre envoi revenu par la partie', async () => {
    for (const [r, attendu] of [
        [{ par: 'Léa', texte: '', explication: 'E' }, /Léa a réussi l’étape\./], [{ par: 'Léa', texte: '', explication: 'E', passee: true }, /Léa a passé l’étape\./],
        [{ par: 'Tom', texte: '', explication: 'E', moi: true }, /Bravo, c’est réussi !/],
    ]) {
        const p = ouvrir(['gagne']);
        p.vue.resolue(r);
        assert.match(p.racine.textContent, attendu);
        await p.bouton('Jouer')?.click();
        assert.deepEqual(p.appels, [], 'rien d’envoyé en double');
    }
});
