/*
 * Retours de La Rochelle (#783) : le personnage d'une étape parle dans une bulle claire, avec son visage ; la consigne d'une collecte quand
 * l'objet est peut-être déjà dans le carnet ; la fenêtre « Mission réussie », où seule la suite défile.
 */
import { app, arrive, demandes } from './faux-dom-images.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { CONSIGNE_CARNET, consigneDeLEtape, missionsDuCarnet } from '../src/logique/missions.js';
import { detailDeLObjectif } from '../src/logique/objectif.js';
import { lireVoyage } from '../src/logique/voyage.js';

const { ouvrirEtape, ouvrirReussite } = await import('../src/ecrans/missions.js');
const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

const samuel = { type: 'pnj', donnees: { nom: 'Samuel', metier: 'gardien', apparence: 'inconnue' } };
const table = { type: 'objet', donnees: { nom: 'La table', texte: 'Une entaille.', forme: 'table' } };
const mission = (type) => ({ titre: 'La table', etapes: [{ type, consigne: 'Rapporte la liste', texte: 'Qui l’a frappée ?' }] });
const ouvrir = (point, type, plus = {}) => ouvrirEtape(point, mission(type), 0, {
    pnj: samuel, reponses: [{ valeur: '1', texte: 'Le maire', reaction: 'Mais non !' }, { valeur: '2', texte: 'Un roi' }], essais: [], indices: [],
    repondre: async () => ({ juste: false }), demanderIndice: async () => null, texteSuite: () => 'Continuer', surSuite() {}, surFermer() {}, ...plus,
});
const bulles = () => app.tous.filter((n) => n.classes.includes('wt-parole'));
const repondre = (texte) => app.tous.find((n) => n.nom === 'button' && n.textContent.includes(texte)).ecoutes.click();

test('chez un personnage : question et réaction dans une bulle claire, avec son visage et son nom', async () => {
    for (const type of ['dialogue', 'quiz', 'collecte']) {
        app.replaceChildren();
        const { panneau } = ouvrir(samuel, type);
        assert.equal(bulles().length, 1, type);
        const [question] = bulles();
        assert.ok(question.tous.some((n) => n.classes.includes('wt-parole__visage')), type);
        assert.equal(question.querySelector('.wt-parole__nom').textContent, 'Samuel : ');
        const texte = question.querySelector('.wt-parole__texte');
        assert.equal(texte.textContent, 'Qui l’a frappée ?');
        assert.equal(panneau.racine.getAttribute('aria-describedby'), texte.getAttribute('id'), 'la fenêtre reste décrite par la question');
    }
    app.replaceChildren();
    ouvrir(samuel, 'dialogue');
    await repondre('Le maire');
    assert.deepEqual(bulles().map((b) => b.querySelector('.wt-parole__texte').textContent), ['Qui l’a frappée ?', 'Mais non !']);
});

test('question et réaction : le portrait reste dans les deux bulles', async () => {
    app.replaceChildren();
    const connue = { ...samuel, donnees: { ...samuel.donnees, apparence: 'libraire' } };
    ouvrir(connue, 'dialogue');
    await arrive(demandes.at(-1).getAttribute('src'), [96, 96]);
    await repondre('Le maire');
    assert.deepEqual(bulles().map((b) => b.querySelectorAll('img').length), [1, 1]);
});

test('devant un objet : la question reste un texte simple, réaction comprise', async () => {
    app.replaceChildren();
    ouvrir(table, 'quiz');
    assert.equal(app.tous.find((n) => n.classes.includes('wt-etape__question')).textContent, 'Qui l’a frappée ?');
    await repondre('Le maire');
    assert.equal(bulles().length, 0);
    assert.ok(app.textContent.includes('Mais non !'));
});

const SCENES = Object.fromEntries(readdirSync(new URL('../src/scenes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`../src/scenes/${d.name}/plan.json`))]));
const niveaux = JSON.parse(lire('../public/navinum.json')).configSchema['x-navinum'].difficultes.niveaux.map((n) => n.id);
const villes = Object.values(parse(lire('../../../data/jeux/worldtrip/jeu.yaml')).parcours).map((p) => p.interactifs[0].config)
    .flatMap((c) => niveaux.flatMap((niveau) => lireVoyage(c, SCENES, { niveau })));

test('collecte, l’objet est peut-être au carnet : toutes les villes, à tous les niveaux, seul et en équipe', () => {
    let collectes = 0;
    for (const d of villes) {
        for (const m of d.missions) {
            for (const [rang, e] of m.etapes.entries()) {
                const nom = `${d.scene.id}, ${m.id}, étape ${rang + 1}`;
                const objets = d.points.filter((p) => p.type === 'objet').map((p) => p.id);
                const dite = (plus) => consigneDeLEtape(d, e, plus);
                assert.equal(dite(), e.consigne, nom);
                if (e.type !== 'collecte') {
                    assert.equal(dite({ avant: objets, equipe: objets }), e.consigne, nom);
                    continue;
                }
                collectes++;
                assert.equal(dite({ avant: objets }), CONSIGNE_CARNET, `${nom} : ramassé avant l’étape`);
                assert.equal(dite({ equipe: objets }), CONSIGNE_CARNET, `${nom} : trouvé par un coéquipier`);
                assert.equal(dite({ equipe: objets, ramasses: objets }), e.consigne, `${nom} : il vient de le ramasser lui-même`);
                assert.equal(dite({ avant: objets, essais: objets.map((id) => `${d.scene.id}/${id}`) }), e.consigne, `${nom} : tous refusés`);
            }
        }
    }
    assert.ok(collectes > 5, `${collectes} collectes`);
});

test('la consigne du carnet : dans le panneau (à jour après un refus), le détail de « À faire » et le carnet', async () => {
    app.replaceChildren();
    let consigne = CONSIGNE_CARNET;
    const etape = ouvrir(samuel, 'collecte', { consigne: () => consigne });
    const titre = () => app.tous.find((n) => n.classes.includes('wt-etape__titre')).textContent;
    assert.ok(titre().endsWith(CONSIGNE_CARNET));
    consigne = 'Rapporte la liste';
    etape.suivre();
    assert.ok(titre().endsWith('Rapporte la liste'));

    const d = villes.find((v) => v.missions.some((m) => m.etapes.some((e) => e.type === 'collecte')));
    const m = d.missions.find((x) => x.etapes.some((e) => e.type === 'collecte'));
    const rang = m.etapes.findIndex((e) => e.type === 'collecte');
    const suivi = { reussies: [], enCours: { id: m.id, etape: rang, essais: [], indices: [] } };
    const detail = detailDeLObjectif({ rang, mission: m }, d, suivi, null, CONSIGNE_CARNET).liste.map((l) => l.texte);
    assert.deepEqual(detail, m.etapes.map((e, i) => (i === rang ? CONSIGNE_CARNET : e.consigne)));
    const enCours = (c) => missionsDuCarnet([d], suivi, null, c).destinations[0].missions.find((x) => x.id === m.id).consigne;
    assert.deepEqual([enCours(CONSIGNE_CARNET), enCours(null)], [CONSIGNE_CARNET, m.etapes[rang].consigne]);
});

test('mission réussie : titre, bravo, XP, médailles, Lou et bouton hors de ce qui défile ; deux colonnes sur un écran couché', () => {
    app.replaceChildren();
    const r = ouvrirReussite({ ...mission('quiz'), conclusion: 'Merci !' }, samuel, {
        explications: ['Une entaille.'], indices: 0, compagnon: { nom: 'Lou', phrase: 'Bien joué !' }, suite: { etiquette: 'Prochaine mission', titre: 'Le port', texte: '' }, surFermer() {},
    });
    r.gains({ xp: 40, medailles: [{ libelle: 'Première escale', description: '' }] }, 40);
    const [defile, ...autres] = app.tous.filter((n) => n.classes.includes('wt-defile'));
    assert.equal(autres.length, 0);
    for (const visible of ['Bravo', 'XP', 'Première escale', 'Bien joué', 'En route']) {
        assert.ok(app.textContent.includes(visible), visible);
        assert.ok(!defile.textContent.includes(visible), `${visible} ne défile pas`);
    }
    for (const suite of ['Le port', 'Merci !', 'Une entaille.']) assert.ok(defile.textContent.includes(suite), suite);
    const css = lire('../src/styles.css');
    assert.match(css, /@media \(orientation: landscape\) \{\s*\.wt-panneau--reussite > \.wt-panneau__corps \{[^}]*\}\s*\.wt-fete \{ display: grid; grid-template: minmax\(0, 1fr\) \/ 1fr 1fr;/);
});
