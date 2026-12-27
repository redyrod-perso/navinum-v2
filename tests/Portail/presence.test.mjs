// Phrases de présence dans les mots du musée (#504) : singulier, pluriel, résumé de « En ce moment ».
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { montresAEtape, nombreAu, phrasePresence, resumePresence } from '../../assets/portail/presence.js';

const TEXTES = {
    musee: { un: '{n} joueur ici', plusieurs: '{n} joueurs ici' },
    exposition: { un: 'Déjà {n} explorateur !', plusieurs: 'Déjà {n} explorateurs !' },
};

test('phrase de présence : singulier jusqu\'à 1, le nombre à sa place', () => {
    assert.equal(phrasePresence(TEXTES, 'musee', 0), '0 joueur ici');
    assert.equal(phrasePresence(TEXTES, 'musee', 1), '1 joueur ici');
    assert.equal(phrasePresence(TEXTES, 'musee', 2), '2 joueurs ici');
    assert.equal(phrasePresence(TEXTES, 'exposition', 12), 'Déjà 12 explorateurs !');
    assert.equal(phrasePresence({ musee: { un: '', plusieurs: '{n}/{n}' } }, 'musee', 3), '3/3');
    assert.equal(phrasePresence(undefined, 'musee', 3), '', 'page sans réglages');
});

test('résumé de « En ce moment »', () => {
    assert.equal(resumePresence(TEXTES, 'musee', 27), '27 joueurs ici.', 'sans compte : le nombre seul');
    assert.equal(resumePresence(TEXTES, 'musee', 27, 0), '27 joueurs ici. Personne ne se montre aux autres.');
    assert.equal(resumePresence(TEXTES, 'musee', 27, 1), '27 joueurs ici. 1 se montre aux autres, le reste ne compte que dans le nombre.');
    assert.equal(resumePresence(TEXTES, 'exposition', 27, 7), 'Déjà 27 explorateurs ! 7 se montrent aux autres, le reste ne compte que dans le nombre.', 'pas de point après « ! »');
});

test('joueurs d\'un jeu (#703) : ceux de l\'étape, pas ceux des autres étapes du même interactif', () => {
    const nombres = { disponible: true, musee: 4, expositions: { e: 3 }, interactifs: { i: 2 }, etapes: { marseille: 2 } };
    assert.equal(nombreAu(nombres, 'etape', 'marseille'), 2);
    assert.equal(nombreAu(nombres, 'etape', 'bordeaux'), 0);
    assert.equal(nombreAu(nombres, 'exposition', 'e'), 3);
    assert.equal(nombreAu(nombres, 'musee'), 4);
    assert.equal(nombreAu({ ...nombres, disponible: false }, 'etape', 'marseille'), 0);
    assert.equal(nombreAu(null, 'musee'), 0);
    const visibles = { joueurs: [{ pseudo: 'Jade', interactifs: ['i'], etapes: ['marseille'] }, { pseudo: 'Malo', interactifs: ['i'], etapes: [] }] };
    assert.deepEqual(montresAEtape(2, visibles, 'marseille').map((j) => j.pseudo), ['Jade']);
    assert.deepEqual(montresAEtape(1, visibles, 'bordeaux'), []);
    assert.deepEqual(montresAEtape(0, visibles, 'marseille'), [], 'le nombre dit personne : personne');
    assert.equal(phrasePresence({ interactif: { un: '{n} joueur', plusieurs: '' } }, 'etape', 1), '1 joueur', 'la phrase du musée pour un jeu');
});

test('plus de phrase de présence écrite dans les scripts ni les gabarits du portail', () => {
    for (const dossier of ['assets/controllers/portail', 'assets/portail', 'templates/portail']) {
        const ici = new URL(`../../${dossier}/`, import.meta.url);
        for (const fichier of readdirSync(ici).filter((nom) => /\.(js|twig)$/.test(nom))) {
            const code = readFileSync(new URL(fichier, ici), 'utf8').replace(/\/\*[\s\S]*?\*\/|\{#[\s\S]*?#\}/g, '');
            assert.doesNotMatch(code, /(visiteurs?|joueurs?)(\$\{[^}]*\})? (ici|en ligne|au musée|en ce moment|dans l['’]exposition)/, `${dossier}/${fichier}`);
        }
    }
});
