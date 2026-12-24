// Accueil du portail (#600) : place des textes à côté des scènes, questions, visiteurs présents, progression d'une exposition.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { largeurEtiquette, placerEtiquette } from '../../assets/portail/chemin/etiquette.js';
import { avanceesDesHaltes, largeurHalte, placerTexteHalte } from '../../assets/portail/chemin/halte.js';
import { tracerChemin } from '../../assets/portail/chemin/trace.js';
import { placerPresents, repartirPresents } from '../../assets/portail/chemin/visiteurs.js';
import { ordreDesExpositions, progressionExposition, suiteDeLAccueil } from '../../assets/portail/progression.js';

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

test('question à découvrir : au milieu du chemin qui mène à son exposition, hors des scènes et des autres haltes', () => {
    assert.deepEqual(avanceesDesHaltes([]), []);
    assert.deepEqual(avanceesDesHaltes([2, 4]), [1.5, 3.5]);
    assert.deepEqual(avanceesDesHaltes([0]), [0.5], 'rien ne mène à la première : juste après elle');
    for (const rangs of [[0], [1, 2, 3], [0, 1, 2, 3, 4], [0, 2]]) {
        for (const [largeur, hauteur] of ECRANS) {
            const { scenes, haltes, lignes } = tracerChemin(5, cadrer(largeur, hauteur), { haltes: avanceesDesHaltes(rangs) });
            assert.equal(haltes.length, rangs.length);
            haltes.forEach((halte, i) => {
                const libre = Math.min(...[...scenes, ...haltes.filter((h) => h !== halte)].map((s) => Math.hypot(s.x - halte.x, s.z - halte.z) - s.rayon - halte.rayon));
                assert.ok(libre > 0, `${largeur} × ${hauteur}, question ${rangs[i]} : ${libre.toFixed(2)}`);
                assert.ok(lignes[0].points.every((p) => Math.hypot(p.x - halte.x, p.z - halte.z) > halte.rayon), 'pas de pointillé dessous');
            });
        }
    }
});

test('devant une question, son texte est entier à l\'écran, fermé ou ouvert ; jamais deux à la fois', () => {
    for (const [largeur, hauteur] of ECRANS) {
        const cadre = cadrer(largeur, hauteur);
        const { haltes, ecart } = tracerChemin(5, cadre, { haltes: avanceesDesHaltes([0, 1, 2, 3, 4]) });
        for (const halte of haltes) {
            const vue = placerCamera(cadre, 0, halte.z);
            for (const ouverte of [false, true]) {
                const taille = { largeur: largeurHalte(cadre, halte, ouverte), hauteur: ouverte ? hauteur - 130 : 100 };
                assert.ok(taille.largeur >= 100, `${largeur} × ${hauteur} : ${taille.largeur} px`);
                const { x, y, opacite } = placerTexteHalte(vue, halte, taille, { avancee: halte.v, ouverte });
                assert.ok(x >= 8 && x + taille.largeur <= largeur - 7, `${largeur} × ${hauteur} : dans la largeur`);
                assert.ok(y >= 52 && y + taille.hauteur <= hauteur - 57, `${largeur} × ${hauteur} : dans la hauteur`);
                assert.equal(opacite, 1);
            }
        }
        const seules = tracerChemin(5, cadre, { haltes: avanceesDesHaltes([2, 3]) }).haltes;
        for (const v of [1, 2, 3]) {
            for (const halte of seules) {
                const { opacite } = placerTexteHalte(placerCamera(cadre, 0, -ecart * v), halte, { largeur: 300, hauteur: 250 }, { avancee: v, ouverte: true });
                assert.equal(opacite, 0, 'devant une exposition, son texte seul');
            }
        }
        for (let v = 0; v <= 4; v += 0.02) {
            const vue = placerCamera(cadre, 0, -ecart * v);
            const vues = haltes.filter((halte) => placerTexteHalte(vue, halte, { largeur: 150, hauteur: 90 }, { avancee: v, ouverte: false }).opacite > 0);
            assert.ok(vues.length <= 1, `avancée ${v.toFixed(2)} : ${vues.length} questions`);
        }
    }
});

test('visiteurs présents : trois pions au plus, les autres en lumières anonymes', () => {
    const [jade, malo, lina, noe] = ['Jade', 'Malo', 'Lina', 'Noé'].map((nom) => ({ nom }));
    assert.deepEqual(repartirPresents(0, []), { visibles: [], autres: 0 });
    assert.deepEqual(repartirPresents(3, [jade]), { visibles: [jade], autres: 2 });
    assert.deepEqual(repartirPresents(1, [jade, malo]), { visibles: [jade, malo], autres: 0 }, 'nombres et liste lus à deux moments');
    assert.deepEqual(repartirPresents(40, [jade, malo, lina, noe]), { visibles: [jade, malo, lina], autres: 6 });
});

test('visiteurs présents : autour de la scène, pions devant elle et entiers à l\'écran, sans se chevaucher', () => {
    const presents = repartirPresents(9, [{ nom: 'Jade' }, { nom: 'Malo' }, { nom: 'Lina' }]);
    for (const [largeur, hauteur] of ECRANS) {
        const cadre = cadrer(largeur, hauteur);
        for (const scene of tracerChemin(4, cadre).scenes) {
            const vue = placerCamera(cadre, 0, scene.z);
            const places = placerPresents(scene, presents, 12);
            assert.equal(places.length, 9);
            for (const place of places) assert.ok(Math.hypot(place.x - scene.x, place.z - scene.z) > scene.rayon + 0.3);
            // Du côté du texte, à la hauteur de la scène : ni pion, ni lumière
            assert.ok(places.every((place) => scene.cote * (place.x - scene.x) < 0.5 * (scene.rayon + 0.42)));
            const [seule] = placerPresents(scene, repartirPresents(1, []), 0);
            const l = projeter(vue, seule.x, seule.y, seule.z);
            assert.ok(l.x > 12 && l.x < largeur - 12 && l.y > 0, `${largeur} × ${hauteur} : une lumière seule se voit`);
            const pions = places.filter((place) => place.visible);
            assert.ok(pions.every((pion) => pion.devant));
            pions.forEach((pion, i) => {
                const p = projeter(vue, pion.x, 0, pion.z);
                assert.ok(p.x - 0.3 * p.k >= 0 && p.x + 0.3 * p.k <= largeur, `${largeur} × ${hauteur} : pion à ${p.x.toFixed(0)} px`);
                for (const autre of pions.slice(i + 1)) assert.ok(Math.hypot(autre.x - pion.x, autre.z - pion.z) > 0.6);
            });
        }
    }
});

test('l\'exposition de la partie à reprendre passe en premier, les autres gardent l\'ordre de l\'admin', () => {
    const expositions = [['a1', 'a2'], [], ['c1'], ['d1', 'c1']];
    assert.deepEqual(ordreDesExpositions(expositions, 'c1'), [2, 0, 1, 3], 'étape dans deux expositions : la première');
    assert.deepEqual(ordreDesExpositions(expositions, 'd1'), [3, 0, 1, 2]);
    for (const etape of ['a2', 'ailleurs', null, undefined]) assert.deepEqual(ordreDesExpositions(expositions, etape), [0, 1, 2, 3], `${etape}`);
});

test('clavier : une question reste avec son exposition, avant elle sauf pour la première', () => {
    const scenes = ['A', 'B', 'C'];
    const questions = new Map([[0, 'a?'], [2, 'c?']]);
    assert.deepEqual(suiteDeLAccueil([0, 1, 2], scenes, questions), ['A', 'a?', 'B', 'c?', 'C'], 'comme le serveur');
    assert.deepEqual(suiteDeLAccueil([2, 0, 1], scenes, questions), ['C', 'c?', 'a?', 'A', 'B']);
    assert.deepEqual(suiteDeLAccueil([1, 0, 2], scenes, questions), ['B', 'a?', 'A', 'c?', 'C']);
    assert.deepEqual(suiteDeLAccueil([1, 0, 2], scenes, new Map()), ['B', 'A', 'C']);
});
