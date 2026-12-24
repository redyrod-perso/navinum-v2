// Profil (#603) : le joueur et ses médailles, en mots et dans leurs scènes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { avancerScene, etatFerme } from '../../assets/portail/chemin/scene.js';
import { imagesDe, preparerScene } from '../../assets/portail/chemin/dessin-scene.js';
import { tracerChemin } from '../../assets/portail/chemin/trace.js';
import { cadrer } from '../../assets/portail/chemin/camera.js';
import { compteMedailles, texteJoueur, texteMedaille } from '../../assets/portail/progression.js';

test('le joueur : niveau et XP qui restent ; invité ; dernier niveau', () => {
    const p = { totalXp: 420, niveau: { numero: 4, xpNiveau: 300, xpSuivant: 500, pourcentage: 60 } };
    assert.deepEqual(texteJoueur(p, true), { niveau: 'Niveau 4', xp: '420 XP, encore 80 pour le niveau 5' });
    assert.equal(texteJoueur(p, false).niveau, 'Invité, niveau 4');
    assert.equal(texteJoueur({ totalXp: 12000, niveau: { numero: 14, xpSuivant: null } }, true).xp, '12000 XP');
});

test('nombre de médailles : aucune, une, plusieurs, rien à gagner', () => {
    const liste = (...obtenues) => obtenues.map((obtenue) => ({ obtenue }));
    assert.equal(compteMedailles(liste(false, false)), '0 médaille sur 2');
    assert.equal(compteMedailles(liste(true, false)), '1 médaille sur 2');
    assert.equal(compteMedailles(liste(true, true)), '2 médailles sur 2');
    assert.equal(compteMedailles([]), 'Aucune médaille à gagner pour le moment');
});

test('une médaille : à gagner, la façon de la gagner et où ; obtenue, ce qu’elle récompense et quand', () => {
    const m = { libelle: 'Éclair', description: 'Très rapide.', condition: 'Gagner en 90 secondes.', interactif: '7 différences', exposition: 'Secrets' };
    assert.deepEqual(texteMedaille({ ...m, obtenue: false, obtenueLe: null }), { etat: 'À gagner', nom: 'Éclair', texte: 'Gagner en 90 secondes.', lieu: '7 différences' });
    assert.deepEqual(texteMedaille({ ...m, obtenue: true, obtenueLe: '2026-12-24T12:00:00+01:00' }), { etat: 'Obtenue le 24 décembre 2026', nom: 'Éclair', texte: 'Très rapide.', lieu: '' });
    assert.equal(texteMedaille({ ...m, interactif: null, obtenue: false }).lieu, 'Secrets');
    assert.equal(texteMedaille({ libelle: 'Nue', obtenue: false }).texte, '');
    assert.equal(texteMedaille({ libelle: 'Nue', condition: 'Jouer.', obtenue: true }).texte, 'Jouer.', 'sans description : sa condition');
});

test('scène d’une médaille ou du joueur : son image est attendue, et ce n’est pas une scène neutre (boussole)', () => {
    const medaille = { image: '/m.svg', obtenue: true };
    assert.deepEqual(imagesDe({ medaille }), ['/m.svg']);
    assert.deepEqual(imagesDe({ medaille: { image: null } }), []);
    const absente = preparerScene({ medaille }, () => null, 80, 1);
    assert.deepEqual([absente.neutre, absente.medaille.image, absente.medaille.obtenue], [false, null, true]);
    assert.equal(preparerScene({ joueur: { jeton: null, part: 0.5 } }, () => null, 80, 1).neutre, false);
    assert.equal(preparerScene({}, () => null, 80, 1).neutre, true);
});

test('médaille touchée : elle tourne, puis s’arrête ; immobile en mouvement réduit', () => {
    const etat = { ...etatFerme(), tour: 1 };
    const contexte = { proche: true, charge: 1, duree: 0.2, reduit: false };
    avancerScene(etat, contexte);
    assert.ok(etat.tour > 0 && etat.tour < 1);
    for (let i = 0; i < 10; i++) avancerScene(etat, contexte);
    assert.equal(etat.tour, 0);
    etat.tour = 1;
    avancerScene(etat, { ...contexte, reduit: true });
    assert.equal(etat.tour, 0);
});

test('chemin des médailles : chacune entière à l’écran, avec la place de son texte, dans tous les formats', () => {
    for (const [largeur, hauteur] of [[375, 812], [390, 844], [640, 360], [844, 390], [1440, 900]]) {
        const cadre = cadrer(largeur, hauteur);
        const { scenes } = tracerChemin(9, cadre, { genre: 'medaille' });
        for (const { x, rayon } of scenes) assert.ok(Math.abs(x) + rayon <= cadre.demi, `${largeur}×${hauteur}`);
    }
});
