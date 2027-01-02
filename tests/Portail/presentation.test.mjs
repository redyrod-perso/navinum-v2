// Présentation d'un jeu (#602) : anneau qui couvre l'écran, et ce qu'elle dit des parties et des joueurs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SINUS } from '../../assets/portail/chemin/camera.js';
import { rayonCouvrant } from '../../assets/portail/chemin/scene.js';
import { boutonsJeu, detailJeu, estInterrompu, etatJeu, jeuAttendu, memesImages, quiJoue, texteJeu } from '../../assets/portail/progression.js';

test('l\'anneau grandit jusqu\'à couvrir les quatre coins, d\'où qu\'il parte, même hors de l\'écran', () => {
    for (const [largeur, hauteur] of [[390, 844], [844, 390], [320, 568], [1440, 900]]) {
        for (const [x, y] of [[largeur / 2, hauteur / 2], [0, 0], [largeur, hauteur], [30, hauteur - 10], [-60, hauteur + 200]]) {
            const rayon = rayonCouvrant(x, y, largeur, hauteur);
            for (const [cx, cy] of [[0, 0], [largeur, 0], [0, hauteur], [largeur, hauteur]]) {
                assert.ok(((cx - x) / rayon) ** 2 + ((cy - y) / (rayon * SINUS)) ** 2 <= 1, `${largeur} × ${hauteur} depuis ${x}, ${y}`);
            }
        }
    }
});

test('état d\'un jeu : celui du joueur, sauf s\'il n\'est pas encore jouable', () => {
    const progression = { etapes: { a: { etat: 'en_cours' } } };
    assert.equal(etatJeu('a', { lancable: true }, progression), 'en_cours');
    assert.equal(etatJeu('b', { lancable: true }, progression), 'dispo');
    assert.equal(etatJeu('a', { lancable: true }, null), 'dispo', 'visiteur sans joueur');
    assert.equal(etatJeu('a', { lancable: false }, progression), 'verrou');
    assert.equal(etatJeu('a', undefined, progression), 'verrou');
});

test('jeux l\'un après l\'autre : le premier à finir, et un jeu commencé reste ouvert (#818)', () => {
    const c = { lancable: true, apres: [{ id: 'a', titre: 'Le quiz' }, { id: 'b', titre: 'La malle' }] };
    const etapes = { a: { etat: 'en_cours', fini: true }, b: { etat: 'en_cours', fini: false } };
    assert.equal(jeuAttendu(c, null).titre, 'Le quiz', 'visiteur sans joueur');
    assert.equal(jeuAttendu(c, { etapes }).titre, 'La malle');
    assert.equal(etatJeu('c', c, { etapes }), 'apres');
    assert.equal(etatJeu('c', c, { etapes: { ...etapes, b: { etat: 'termine', fini: true } } }), 'dispo');
    assert.equal(etatJeu('c', c, { etapes: { ...etapes, c: { etat: 'en_cours', fini: false } } }), 'en_cours');
    assert.equal(jeuAttendu({ lancable: true }, null), null, 'parcours libre');
    assert.deepEqual(texteJeu('apres', c.apres[0]), { texte: 'Après « Le quiz »', action: '' });
    assert.equal(detailJeu('apres', undefined, c.apres[0]), 'Finis d\'abord « Le quiz » : ce jeu s\'ouvrira ensuite.');
    assert.deepEqual(boutonsJeu('apres', true), { action: '', nouvelle: false });
});

test('ce que la présentation dit des parties du joueur', () => {
    assert.equal(detailJeu('dispo'), '', 'jamais ouvert : le bouton suffit');
    assert.equal(detailJeu('verrou'), 'Bientôt disponible');
    assert.equal(detailJeu('en_cours', { meilleurScore: null, parties: 1 }), 'En cours · 1 partie');
    assert.equal(detailJeu('termine', { meilleurScore: 0, parties: 3 }), 'Exploré · meilleur score : 0 · 3 parties');
    assert.equal(detailJeu('termine', { meilleurScore: null, parties: 1 }), 'Exploré · 1 partie');
});

test('boutons : ceux de l\'état du jeu ; par le lien d\'une partie ouverte, la rejoindre (#499)', () => {
    assert.deepEqual(boutonsJeu('dispo'), { action: 'Jouer', nouvelle: false });
    assert.deepEqual(boutonsJeu('en_cours'), { action: 'Reprendre', nouvelle: true });
    assert.deepEqual(boutonsJeu('termine'), { action: 'Rejouer', nouvelle: false });
    assert.deepEqual(boutonsJeu('en_cours', true), { action: 'Rejoindre la partie', nouvelle: false });
    assert.equal(boutonsJeu('verrou', true).action, '', 'jeu pas encore jouable');
});

test('un jeu déjà fini, relancé puis interrompu : « Exploré », et à reprendre (#882)', () => {
    const progression = { etapes: { a: { etat: 'termine' }, b: { etat: 'termine' } }, reprendre: { etape: 'a' } };
    assert.deepEqual(['a', 'b'].map((id) => estInterrompu(id, progression)), [true, false]);
    assert.equal(estInterrompu('a', null), false, 'visiteur sans joueur');
    assert.equal(estInterrompu(undefined, { reprendre: null }), false);
    assert.deepEqual(boutonsJeu('termine', false, true), { action: 'Reprendre', nouvelle: true });
    assert.deepEqual(texteJeu('termine', null, true), { texte: 'Exploré', action: 'Reprendre' });
    assert.deepEqual(boutonsJeu('verrou', false, true), { action: '', nouvelle: false }, 'retiré depuis : rien à lancer');
});

test('qui joue : ceux qui se montrent, et le nombre des autres', () => {
    assert.equal(quiJoue([], 0), '');
    assert.equal(quiJoue([], 2), 'Aucun ne se montre aux autres.');
    assert.equal(quiJoue(['Jade'], 0), 'Jade');
    assert.equal(quiJoue(['Jade', 'Malo'], 1), 'Jade et Malo, et 1 autre qui ne se montre pas');
    assert.equal(quiJoue(['Jade', 'Malo', 'Lina'], 2), 'Jade, Malo et Lina, et 2 autres qui ne se montrent pas');
});

test('images : redessinées si l\'adresse ou le texte alternatif change (#650)', () => {
    const [propre, duJeu] = ['Des pommes', ''].map((texteAlternatif) => ({ adresse: '/medias/a.webp', texteAlternatif }));
    assert.ok(memesImages([propre], [{ ...propre, origine: 'etape' }]));
    assert.ok(memesImages([], []));
    assert.ok(!memesImages([propre], [duJeu]), 'même image, mais celle du jeu : sans texte');
    assert.ok(!memesImages([propre], [{ ...propre, adresse: '/medias/b.webp' }]));
    assert.ok(!memesImages([propre], []));
    assert.ok(!memesImages([propre], [propre, duJeu]));
});
