// Phrases du compagnon (#484) : pas de répétition immédiate, remplacements, phrases génériques.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REPLIQUES, remplacer, tireur } from '../src/logique/repliques.js';

test('jamais deux fois de suite la même phrase d’une situation', () => {
    // Hasard qui viserait toujours la première phrase : la deuxième fois, elle est écartée
    const t = tireur(() => 0);
    const vues = [];
    for (let k = 0; k < 10; k++) vues.push(t.dire('objet'));
    for (let k = 1; k < vues.length; k++) assert.notEqual(vues[k], vues[k - 1]);
    // Une seule phrase : elle peut revenir
    assert.equal(t.dire('toutVu'), 'On a tout vu ici !');
    assert.equal(t.dire('toutVu'), 'On a tout vu ici !');
    assert.equal(t.dire('inconnue'), null);
});

test('remplacements {nom}, {lieu}, {pnj}, et texte neutre sans valeur', () => {
    assert.equal(remplacer('{nom} te montre {pnj} à {lieu}', { nom: 'Lou', pnj: 'Rosa', lieu: 'Le marché' }), 'Lou te montre Rosa à Le marché');
    assert.ok(!remplacer('Voilà {pnj} !', {}).includes('{'));
    assert.equal(remplacer('{pnj} attend, c’est {cote}.', { pnj: 'l’officier de santé', cote: 'à gauche' }), 'L’officier de santé attend, c’est à gauche.');
    assert.equal(remplacer('Il nous faut {quoi}.'), 'Il nous faut ce qu’on nous demande.');
    const t = tireur(() => 0.99);
    assert.match(t.dire('arrive', { pnj: 'Rosa' }), /Rosa/);
});

/** Une seule phrase : « On a tout vu ici ! », où descendre du véhicule (#830), et la recherche à se partager (#767), dite une fois par mission. */
const UNIQUES = ['objectifSignale', 'objectifDescente', 'objectifGain', 'toutVu', 'partageMonuments', 'partageMonumentsSobre', 'partageObjet', 'partageObjetSobre', 'detour', 'contourner', 'approche', 'presque', 'devant'];

test('3 à 5 phrases par situation (sauf les uniques), sans accolade inconnue', () => {
    for (const [situation, liste] of Object.entries(REPLIQUES)) {
        if (!UNIQUES.includes(situation)) assert.ok(liste.length >= 3 && liste.length <= 5, situation);
        for (const phrase of liste) assert.ok(!/\{(?!nom\}|lieu\}|pnj\}|quoi\}|loin\}|arret\}|descente\}|gain\}|cote\}|joueur\}|a\}|avoir\})/.test(phrase), phrase);
    }
});

test('ton sobre (#724) : la version sobre quand elle existe, sans « ! », sinon la phrase habituelle', () => {
    const sobres = Object.keys(REPLIQUES).filter((s) => s.endsWith('Sobre'));
    for (const s of ['etapeJuste', 'erreur', 'missionReussie', 'objet', 'faitObjet', 'faitLieu', 'suiteMission']) assert.ok(sobres.includes(`${s}Sobre`), s);
    for (const s of sobres) {
        assert.ok(REPLIQUES[s.replace(/Sobre$/, '')], `${s} : pas de version habituelle`);
        for (const phrase of REPLIQUES[s]) assert.doesNotMatch(phrase, /!/, phrase);
    }
    const t = tireur(() => 0);
    assert.equal(t.dire('missionReussie', { pnj: 'Rosa' }, { sobre: true }), 'Merci d’avoir écouté Rosa.');
    assert.equal(t.dire('missionReussie', { pnj: 'Rosa' }), REPLIQUES.missionReussie[0]);
    assert.equal(t.dire('attente', {}, { sobre: true }), REPLIQUES.attente[0]);
});
