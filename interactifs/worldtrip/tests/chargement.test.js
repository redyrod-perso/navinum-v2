import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progresModeles } from '../src/logique/chargement.js';

test('tailles connues : la barre suit les octets reçus de tous les fichiers', () => {
    assert.equal(progresModeles([{ recus: 50, total: 100, termine: false }, { recus: 0, total: 300, termine: false }]), 50 / 400);
    assert.equal(progresModeles([{ recus: 100, total: 100, termine: true }, { recus: 300, total: 300, termine: true }]), 1);
});

test('fichiers compressés (#385, sans taille) : un pas par fichier terminé, pas de saut direct à la fin', () => {
    const fichiers = [{ recus: 9000, total: 0, termine: false }, { recus: 0, total: 0, termine: false }, { recus: 0, total: 0, termine: false }];
    assert.equal(progresModeles(fichiers), 0);
    fichiers[1].termine = true;
    assert.equal(progresModeles(fichiers), 1 / 3);
    fichiers[0].termine = true;
    fichiers[2].termine = true;
    assert.equal(progresModeles(fichiers), 1);
});

test('taille connue pour certains seulement : un pas par fichier terminé ; aucun fichier : fini', () => {
    assert.equal(progresModeles([{ recus: 10, total: 100, termine: true }, { recus: 5, total: 0, termine: false }]), 1 / 2);
    assert.equal(progresModeles([]), 1);
});
