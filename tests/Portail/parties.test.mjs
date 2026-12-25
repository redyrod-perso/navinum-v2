// Parties ouvertes greffées sur le chemin (#500) : lesquelles, en quels mots, à quelle place sur la scène, à côté de quel texte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { tracerCarrefour } from '../../assets/portail/chemin/carrefour.js';
import { largeurEtiquette, placerEtiquette } from '../../assets/portail/chemin/etiquette.js';
import { PION_PARTIE, placerPartie, touchePartie } from '../../assets/portail/chemin/partie.js';
import { avancerScene, etatFerme } from '../../assets/portail/chemin/scene.js';
import { tracerChemin } from '../../assets/portail/chemin/trace.js';
import { placerPresents, repartirPresents } from '../../assets/portail/chemin/visiteurs.js';
import { aRejoindre, depuisQuand, detailPartie, nombreOuvrable, nombreParties, partiesAttendent, partiesDe, placesPartie, proposerParties, quiAttend, texteParties } from '../../assets/portail/parties.js';

const ECRANS = [[320, 568], [375, 812], [390, 844], [640, 360], [812, 375], [844, 390], [1024, 960], [1440, 900]];
const partie = (autres = {}) => ({ id: 'p', etape: 'e1', exposition: 'x', interactif: 'j', jeu: 'WorldTrip', titre: 'Autour du monde', hote: { pseudo: 'Tom' }, joueurs: 1, max: 4, depuis: '2026-12-24T10:00:00+00:00', ...autres });

test('parties d\'une scène : celles de son exposition ou de son jeu, si le portail sait lancer leur étape', () => {
    const etapes = { e1: { lancable: true }, e2: { lancable: false } };
    const [a, b, c, d, e] = [partie({ id: 'a' }), partie({ id: 'b', exposition: 'y' }), partie({ id: 'c', etape: 'e2' }), partie({ id: 'd', etape: null }), partie({ id: 'e', etape: 'ailleurs' })];
    const toutes = [a, b, c, d, e];
    assert.deepEqual(partiesDe(toutes, 'exposition', 'x', etapes), [a], 'ni étape fermée, ni partie hors du portail, ni étape inconnue');
    assert.deepEqual(partiesDe(toutes, 'etape', 'e1', etapes), [a, b], 'dans l\'ordre reçu');
    assert.deepEqual(partiesDe([partie({ etape: 'e3' })], 'etape', 'e1', { ...etapes, e3: { lancable: true } }), [], 'même interactif, placé dans une autre étape');
    assert.deepEqual(partiesDe([], 'exposition', 'x', etapes), []);
});

test('nombre de parties de la page : celles qu\'elle peut lancer, comme pour un compte qui les voit', () => {
    const etapes = { e1: { lancable: true }, e2: { lancable: false }, e3: { lancable: true } };
    const parEtape = { e1: 2, e2: 4, e3: 1, ailleurs: 5 };
    assert.equal(nombreParties(parEtape, ['e1', 'e2', 'e3', 'inconnue', 'e1'], etapes), 3, 'ni étape fermée, ni étape comptée deux fois');
    assert.equal(nombreParties(parEtape, ['e1'], etapes), 2, 'page d\'une exposition : pas les parties des autres');
    assert.equal(nombreParties({}, ['e1'], etapes), 0);
    assert.deepEqual([1, 3].map(aRejoindre), ['1 partie à rejoindre', '3 parties à rejoindre']);
    assert.deepEqual([1, 3].map(partiesAttendent), ['1 partie attend des joueurs', '3 parties attendent des joueurs']);
    assert.deepEqual([1, 3].map(proposerParties), ['1 partie attend des joueurs\u00a0: la rejoindre\u00a0?', '3 parties attendent des joueurs\u00a0: en rejoindre une\u00a0?']);
});

test('nombre de parties sur place : seul, sans bouton, selon le mode de chaque exposition', () => {
    const [ici, chezSoi, sansPartie] = [{ mode: 'sur_place', nombre: 2 }, { mode: 'en_ligne', nombre: 1 }, { mode: 'en_ligne', nombre: 0 }];
    assert.equal(nombreOuvrable('en_ligne', [ici, chezSoi]), true, 'accueil : une partie dans une exposition en ligne suffit');
    assert.equal(nombreOuvrable('en_ligne', [ici, sansPartie]), false, 'des parties seulement dans une exposition sur place');
    assert.equal(nombreOuvrable('sur_place', [chezSoi]), false, 'accueil sur un écran du musée');
    assert.equal(nombreOuvrable('en_ligne', [{ nombre: 2 }]), true, 'page d\'une exposition : ses jeux ont son mode');
    assert.equal(nombreOuvrable('sur_place', [{ nombre: 2 }]), false);
    assert.equal(nombreOuvrable('en_ligne', []), false);
});

test('une partie en mots : qui attend, combien de joueurs, depuis quand', () => {
    assert.equal(quiAttend(partie()), 'Tom attend un 2e joueur');
    assert.equal(quiAttend(partie({ joueurs: 2 })), 'Tom attend un 3e joueur');
    assert.equal(quiAttend(partie({ joueurs: 0 })), 'Tom attend un 1er joueur');
    const a = (minutes) => Date.parse('2026-12-24T10:00:00Z') + minutes * 60000;
    const { depuis } = partie();
    assert.deepEqual([-5, 0.5, 1, 59, 60, 150].map((m) => depuisQuand(depuis, a(m))), ['à l\'instant', 'à l\'instant', 'depuis\u00a01\u00a0min', 'depuis\u00a059\u00a0min', 'depuis\u00a01\u00a0h', 'depuis\u00a02\u00a0h'], 'espaces insécables');
    assert.deepEqual([depuisQuand(null), depuisQuand('hier')], ['', '']);
    assert.equal(detailPartie(partie(), a(3)), 'Autour du monde · 1 joueur sur 4 · depuis\u00a03\u00a0min');
    assert.equal(placesPartie(partie({ joueurs: 2 }), a(3)), '2 joueurs sur 4 · depuis\u00a03\u00a0min', 'dans la présentation du jeu, sans son nom');
    assert.equal(detailPartie(partie({ titre: null, joueurs: 2, depuis: null }), a(3)), 'WorldTrip · 2 joueurs sur 4');
});

test('texte greffé : la partie et son jeu ; plusieurs parties, leur nombre et un choix', () => {
    assert.deepEqual(texteParties([partie()]), { texte: 'Tom attend un 2e joueur', jeu: 'Autour du monde', action: 'Rejoindre' });
    assert.deepEqual(texteParties([partie({ titre: null, jeu: null })]).jeu, '');
    assert.deepEqual(texteParties([partie(), partie(), partie()]), { texte: '3 parties attendent des joueurs', jeu: '', action: 'Choisir' });
});

test('l\'hôte et la place vide : sur l\'anneau, du côté du texte, entiers à l\'écran, loin des visiteurs présents', () => {
    const presents = repartirPresents(9, [{ nom: 'Jade' }, { nom: 'Malo' }, { nom: 'Lina' }]);
    for (const [largeur, hauteur] of ECRANS) {
        const cadre = cadrer(largeur, hauteur);
        for (const scene of tracerChemin(4, cadre).scenes) {
            const vue = placerCamera(cadre, 0, scene.z);
            const { libre, hote } = placerPartie(scene);
            for (const pion of [libre, hote]) {
                assert.ok(Math.abs(Math.hypot(pion.x - scene.x, pion.z - scene.z) - scene.rayon) < PION_PARTIE / 2);
                assert.ok(scene.cote * (pion.x - scene.x) > 0, 'du côté du texte');
                const p = projeter(vue, pion.x, 0, pion.z);
                const rayon = (PION_PARTIE * p.k) / 2;
                assert.ok(p.x - rayon >= 0 && p.x + rayon <= largeur, `${largeur} × ${hauteur} : pion à ${p.x.toFixed(0)} px`);
                for (const temps of [0, 5, 12]) {
                    const visibles = placerPresents(scene, presents, temps).filter((place) => place.visible);
                    assert.ok(visibles.every((place) => Math.hypot(place.x - pion.x, place.z - pion.z) > 0.6), 'aucun visiteur dessus');
                }
            }
            assert.ok(Math.hypot(libre.x - hote.x, libre.z - hote.z) > PION_PARTIE, 'côte à côte');
        }
    }
});

test('zone à toucher : les deux pions, au moins 44 px, pas le centre de la scène', () => {
    for (const [largeur, hauteur] of ECRANS) {
        const cadre = cadrer(largeur, hauteur);
        for (const scene of tracerChemin(2, cadre).scenes) {
            const vue = placerCamera(cadre, 0, scene.z);
            for (const pion of Object.values(placerPartie(scene))) {
                const p = projeter(vue, pion.x, 0, pion.z);
                const y = p.y - (PION_PARTIE * p.k) / 2;
                for (const [dx, dy] of [[0, 0], [21, 0], [-21, 0], [0, 21], [0, -21]]) assert.ok(touchePartie(vue, scene, p.x + dx, y + dy));
            }
            const centre = projeter(vue, scene.x, 0, scene.z);
            assert.ok(!touchePartie(vue, scene, centre.x, centre.y), `${largeur} × ${hauteur} : le centre ouvre la scène`);
        }
    }
});

test('devant la scène, le texte avec sa partie reste entre l\'en-tête et les boutons du bas, sans recouvrir la scène', () => {
    for (const [largeur, hauteur] of ECRANS) {
        const cadre = cadrer(largeur, hauteur);
        for (const scene of tracerChemin(4, cadre).scenes) {
            const vue = placerCamera(cadre, 0, scene.z);
            for (const [haut, greffe] of [[150, 75], [210, 120]]) {
                const taille = { largeur: largeurEtiquette(cadre, scene), hauteur: haut, greffe };
                const { x, y, opacite } = placerEtiquette(vue, scene, taille);
                assert.equal(opacite, 1, `${largeur} × ${hauteur}, ${haut} px : lisible`);
                assert.ok(y >= 52 && y + haut <= hauteur - 40, `${largeur} × ${hauteur}, ${haut} px : de ${y.toFixed(0)} à ${(y + haut).toFixed(0)}`);
                const bord = projeter(vue, scene.x + scene.cote * scene.rayon, 0, scene.z).x;
                if (scene.cote > 0) assert.ok(x >= bord); else assert.ok(x + taille.largeur <= bord);
            }
        }
    }
});

test('page d\'une exposition : la partie d\'un jeu tient à l\'écran, quelle que soit la disposition des parcours', () => {
    const places = new Set();
    for (const [largeur, hauteur] of [...ECRANS, [900, 500], [1024, 768], [1440, 700]]) {
        for (const parcours of [1, 2, 3, 5]) {
            const cadre = cadrer(largeur, hauteur);
            const ou = `${largeur} × ${hauteur}, ${parcours} parcours`;
            for (const scene of tracerCarrefour(Array.from({ length: parcours }, () => ({ jeux: 3, nomme: true })), cadre).scenes.slice(1)) {
                places.add(scene.texte.place);
                const vue = placerCamera(cadre, 0, scene.z);
                const pions = Object.values(placerPartie(scene)).map(({ x, z }) => projeter(vue, x, 0, z));
                for (const { x, k } of pions) assert.ok(x - (PION_PARTIE * k) / 2 >= 0 && x + (PION_PARTIE * k) / 2 <= largeur, `${ou} : pion à ${x.toFixed(0)} px`);
                const taille = { largeur: largeurEtiquette(cadre, scene), hauteur: 160, greffe: 85 };
                const { x, y, opacite } = placerEtiquette(vue, scene, taille);
                assert.ok(opacite > 0.9, `${ou} : opacité ${opacite.toFixed(2)}`);
                assert.ok(x >= 0 && x + taille.largeur <= largeur && y >= 52 && y + taille.hauteur <= hauteur, `${ou} : texte de ${y.toFixed(0)} à ${(y + taille.hauteur).toFixed(0)}`);
                if (scene.texte.place === 'dessous' && hauteur >= 700) assert.ok(pions.every((p) => p.y <= y), `${ou} : pions au-dessus du texte`);
            }
        }
    }
    assert.deepEqual([...places].sort(), ['cote', 'dessous'], 'les deux dispositions sont essayées');
});

test('le texte avec sa partie suit sa scène sans glisser, et s\'efface comme les autres', () => {
    const cadre = cadrer(390, 844);
    const [scene] = tracerChemin(1, cadre).scenes;
    const taille = { largeur: 140, hauteur: 170, greffe: 90 };
    const place = (z) => placerEtiquette(placerCamera(cadre, 0, z), scene, taille);
    assert.equal(place(scene.z - 9).opacite, 0, 'scène passée, en haut');
    assert.equal(place(scene.z + 9).opacite, 0, 'scène à venir, en bas');
    const ys = [-0.4, -0.2, 0, 0.2, 0.4].map((dz) => place(scene.z + dz).y);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] > ys[i - 1], 'descend avec sa scène, sans à-coup');
});

test('la partie apparaît une fois la scène ouverte, disparaît avec elle, et revient', () => {
    const etat = etatFerme();
    const image = { proche: true, charge: 1, duree: 0.05, reduit: false, partie: true };
    avancerScene(etat, image);
    assert.equal(etat.partie, 0, 'scène pas encore ouverte');
    for (let i = 0; i < 40; i++) avancerScene(etat, image);
    assert.equal(etat.partie, 1);
    avancerScene(etat, { ...image, partie: false });
    assert.equal(etat.partie, 0);
    avancerScene(etat, image);
    assert.ok(etat.partie > 0 && etat.partie < 1);
    const reduit = etatFerme();
    avancerScene(reduit, { ...image, duree: 0, reduit: true });
    assert.equal(reduit.partie, 1, 'mouvement réduit : d\'un coup');
});
