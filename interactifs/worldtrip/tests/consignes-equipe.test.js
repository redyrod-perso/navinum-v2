/*
 * Consignes d'équipe (#575) : le HUD laisse passer le pointeur vers la scène (`pointer-events: none`), et le bandeau
 * « Bruno propose la mission… » en héritait : « Lancer », « Pas maintenant », « Je suis prêt » ne répondaient ni au doigt
 * ni à la souris, l'hôte ne pouvait pas lancer la mission d'un coéquipier.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const regle = (selecteur) => css.match(new RegExp(`^${selecteur.replaceAll('.', '\\.')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';

test('le HUD laisse passer le pointeur, mais pas les consignes d’équipe (bouton « Je suis prêt »), ni la carte d’attente', () => {
    assert.match(regle('.wt-hud'), /pointer-events: none/);
    assert.match(regle('.wt-consignes__ligne'), /pointer-events: auto/);
    assert.match(regle('.wt-proposition--attente'), /pointer-events: auto/);
});
