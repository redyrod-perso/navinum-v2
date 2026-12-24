// Accueil du portail (#600) : place des textes à côté des scènes, progression d'une exposition.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { largeurEtiquette, placerEtiquette } from '../../assets/portail/chemin/etiquette.js';
import { tracerChemin } from '../../assets/portail/chemin/trace.js';
import { progressionExposition } from '../../assets/portail/progression.js';

const ECRANS = [[320, 568], [375, 812], [390, 844], [640, 360], [812, 375], [844, 390], [1024, 960], [1440, 900]];

test('devant une scène, son texte est entier à l\'écran, lisible et ne la recouvre pas', () => {
    for (const [largeur, hauteur] of ECRANS) {
        const cadre = cadrer(largeur, hauteur);
        const plan = tracerChemin(5, cadre);
        for (const scene of plan.scenes) {
            const vue = placerCamera(cadre, 0, scene.z);
            const taille = { largeur: largeurEtiquette(cadre, scene), hauteur: 90 };
            assert.ok(taille.largeur >= 100, `${largeur} × ${hauteur} : ${taille.largeur} px pour le texte`);
            const { x, y, opacite } = placerEtiquette(vue, scene, taille);
            assert.ok(x >= 8 && x + taille.largeur <= largeur - 7, `${largeur} × ${hauteur} : dans la largeur`);
            assert.ok(y >= 52 && y + taille.hauteur <= hauteur - 40, `${largeur} × ${hauteur} : dans la hauteur`);
            assert.equal(opacite, 1);
            const bord = projeter(vue, scene.x + scene.cote * scene.rayon, 0, scene.z).x;
            if (scene.cote > 0) assert.ok(x >= bord); else assert.ok(x + taille.largeur <= bord);
        }
    }
});

test('le texte s\'efface sous l\'en-tête et sous les boutons du bas', () => {
    const cadre = cadrer(390, 844);
    const [scene] = tracerChemin(1, cadre).scenes;
    const opacite = (z) => placerEtiquette(placerCamera(cadre, 0, z), scene, { largeur: 140, hauteur: 90 }).opacite;
    assert.equal(opacite(scene.z - 9), 0, 'scène passée, en haut');
    assert.equal(opacite(scene.z + 9), 0, 'scène à venir, en bas');
});

test('sans joueur : le nombre de jeux, sans progression', () => {
    assert.deepEqual(progressionExposition(['a', 'b'], null), { etats: [], texte: '2 jeux', reprendre: null });
    assert.equal(progressionExposition(['a'], null).texte, '1 jeu');
    assert.equal(progressionExposition([], null).texte, 'Jeux à venir');
});

test('joueur connecté : un état par jeu, la même chose en mots, la partie à reprendre', () => {
    const progression = { etapes: { a: { etat: 'termine' }, b: { etat: 'en_cours' }, z: { etat: 'termine' } }, reprendre: { etape: 'b' } };
    assert.deepEqual(progressionExposition(['a', 'b', 'c'], progression), { etats: ['termine', 'en_cours', 'dispo'], texte: '1 sur 3 explorés', reprendre: 'b' });
    assert.deepEqual(progressionExposition(['a', 'z'], progression), { etats: ['termine', 'termine'], texte: 'Tout exploré', reprendre: null });
    assert.deepEqual(progressionExposition(['c'], { etapes: {}, reprendre: null }), { etats: ['dispo'], texte: '1 jeu', reprendre: null });
    assert.deepEqual(progressionExposition([], progression), { etats: [], texte: 'Jeux à venir', reprendre: null });
});
