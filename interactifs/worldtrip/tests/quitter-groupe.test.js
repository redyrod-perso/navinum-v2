// Sortie du groupe pendant le voyage (#532) : avant, une partie de voyage ne se quittait qu'à sa fin ou par
// exclusion. À plusieurs, le menu a « Quitter le groupe » : départ voulu de la partie (plus de reprise), le joueur
// continue le voyage seul. L'affichage se vérifie au navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('menu : « Quitter le groupe » à plusieurs seulement, qui quitte la partie et continue seul', () => {
    assert.match(source('ecrans/menu.js'), /surQuitterGroupe \? action\('Quitter le groupe', surQuitterGroupe\) : null/);
    assert.match(source('main.js'), /surQuitterGroupe: enGroupe\(\) \? quitterGroupe : null/);
    const quitter = source('groupe.js').match(/export async function quitterGroupe\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(quitter, /finirGroupe\(/);
    assert.match(quitter, /groupe\.partie\.quitter\(\)/);
});
