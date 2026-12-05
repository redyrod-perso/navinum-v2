// Tutoriel rapide (#323) : textes du manifeste, étapes selon la partie, navigation, mémoire « déjà vu ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TUTORIEL_DEFAUT, avecTutorielVu, etapesTutoriel, lireTutoriel, parcours, tutorielVu } from '../src/interface/tutoriel.js';

const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url)));

test('lireTutoriel : valeurs par défaut, textes du manifeste, textes vides ignorés', () => {
    const d = lireTutoriel({});
    assert.equal(d.proposer, true);
    assert.equal(d.proposition, TUTORIEL_DEFAUT.proposition);
    assert.deepEqual(d.etapes.examiner, TUTORIEL_DEFAUT.etapes.examiner);

    const t = lireTutoriel({ tutoriel: { proposer: false, proposition: '  Envie d’un tour ?  ', etapes: { examiner: { titre: 'Fouiller', texte: '' } } } });
    assert.equal(t.proposer, false);
    assert.equal(t.proposition, 'Envie d’un tour ?');
    assert.equal(t.etapes.examiner.titre, 'Fouiller');
    assert.equal(t.etapes.examiner.texte, TUTORIEL_DEFAUT.etapes.examiner.texte, 'texte vide : celui par défaut');
    assert.equal(lireTutoriel({ tutoriel: 'n’importe quoi' }).proposer, true);
});

test('lireTutoriel : les valeurs par défaut du module sont celles du manifeste', () => {
    const schema = manifeste.configSchema.properties.tutoriel.properties;
    assert.equal(schema.proposition.default, TUTORIEL_DEFAUT.proposition);
    assert.equal(schema.avertissement.default, TUTORIEL_DEFAUT.avertissement);
    for (const [id, e] of Object.entries(TUTORIEL_DEFAUT.etapes)) {
        assert.equal(schema.etapes.properties[id].properties.titre.default, e.titre, id);
        assert.equal(schema.etapes.properties[id].properties.texte.default, e.texte, id);
    }
});

test('etapesTutoriel : seulement ce qui existe dans la partie', () => {
    const t = lireTutoriel({});
    assert.deepEqual(etapesTutoriel(t).map((e) => e.id), ['deplacer', 'examiner'], 'seul, sans énigme, une salle');
    assert.deepEqual(etapesTutoriel(t, { enigmes: true, portes: true }).map((e) => e.id), ['deplacer', 'examiner', 'enigme', 'indice', 'portes']);
    assert.deepEqual(etapesTutoriel(t, { equipe: true, voix: true, enigmes: true, portes: true }).map((e) => e.id),
        ['deplacer', 'examiner', 'enigme', 'indice', 'signaux', 'portes', 'voix']);
    assert.ok(!etapesTutoriel(t, { equipe: false, voix: true }).some((e) => e.id === 'voix'), 'pas de voix sans coéquipier');
    const e = etapesTutoriel(t)[0];
    assert.deepEqual(e.cibles, ['joystick', 'touches']);
    assert.equal(e.titre, TUTORIEL_DEFAUT.etapes.deplacer.titre);
});

test('parcours : suivant, précédent, fin après la dernière, passer', () => {
    const p = parcours([{ id: 'a' }, { id: 'b' }]);
    assert.equal(p.etape.id, 'a');
    assert.ok(p.premiere);
    assert.equal(p.precedent().id, 'a', 'pas avant la première');
    assert.equal(p.suivant().id, 'b');
    assert.ok(p.derniere);
    assert.equal(p.suivant(), null);
    assert.ok(p.fini);
    assert.equal(p.suivant(), null);

    const q = parcours([{ id: 'a' }, { id: 'b' }]);
    q.passer();
    assert.ok(q.fini);
    assert.equal(q.etape, null);
    assert.ok(parcours([]).fini, 'aucune étape : fini');
});

test('mémoire : tutoriel proposé une seule fois, le reste de la mémoire gardé', () => {
    assert.equal(tutorielVu(null), false);
    assert.equal(tutorielVu({ autre: 1 }), false);
    assert.deepEqual(avecTutorielVu(null), { tutoriel: true });
    assert.deepEqual(avecTutorielVu({ record: 3 }), { record: 3, tutoriel: true });
    assert.deepEqual(avecTutorielVu([1]), { tutoriel: true });
    assert.equal(tutorielVu(avecTutorielVu({ record: 3 })), true);
});
