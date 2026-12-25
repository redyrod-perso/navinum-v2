// « Jouer seul » puis « Retour » au choix : avant, on arrivait sur le code d'une partie à plusieurs jamais demandée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('retour du choix : seul, vers les autres jeux ; à plusieurs, la salle d’attente', () => {
    const source = app.match(/function retourDuChoix[\s\S]*?\n\}/)[0];
    const retourDuChoix = new Function(`${source}; return retourDuChoix;`)();
    const essai = (seul, sortie) => {
        const faits = [];
        const r = retourDuChoix({ sortie: () => sortie, versPortail: () => faits.push('portail') }, { quitter: () => faits.push('quitter') }, seul, () => faits.push('salle'));
        r.onRetour();
        return [r.retour, ...faits];
    };
    assert.deepEqual(essai(false, 'Autres jeux'), ['Retour', 'salle']);
    assert.deepEqual(essai(true, 'Autres jeux'), ['Autres jeux', 'portail']);
    assert.deepEqual(essai(true, null), ['Retour', 'quitter'], 'borne : l’entrée du jeu');
    assert.match(app, /\{\.\.\.retourDuChoix\(entree, partie, lancement\.seul/);
    assert.match(app, /seul(Ref)?\.current = true;[\s\S]*?creer\(\)[\s\S]*?finally/);
});
