/*
 * Aperçu du tutoriel dans l'admin (#580, src/logique/apercu.js) : écran montré pour le champ en cours, écran absent expliqué,
 * repères posés, déplacés et retirés ; la page ne touche ni à la partie, ni au score, ni à la mémoire du joueur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
    CIBLE, aideDesReperes, ajouterRepere, cibleDuChamp, deplacerAuClavier, ecransDeLApercu, placerRepere, positionDansLImage, retirerRepere,
} from '../src/logique/apercu.js';

const lire = (chemin) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8');
const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(lire(`src/scenes/${d.name}/plan.json`))]));
const { configSchema } = JSON.parse(lire('public/navinum.json'));
const accueil = { titre: 'Ta mission', texte: '<p>Je suis {personnage}.</p>', zooms: [] };
const config = (valeurs = {}) => ({
    tutoriel: structuredClone(configSchema.properties.tutoriel.default),
    destinations: [
        { scene: 'marche', titre: 'Un', pnj: [{ emplacement: 'marche/etal-poissons', nom: 'Ada' }], accueilTutoriel: accueil },
        { scene: 'village', titre: 'Deux', accueilTutoriel: { ...accueil, texte: '' } },
    ],
    ...valeurs,
});
const apercu = (c, champ, format = 'ordinateur') => ecransDeLApercu(c, cibleDuChamp(champ), format, SCENES, 'marche');
const montre = (a) => a.ecrans[a.appareil][a.rang];

test('champ en cours → écran : celui qu’on règle, « Ta mission » d’une destination, sinon on ne bouge pas', () => {
    assert.deepEqual(cibleDuChamp(null), CIBLE);
    assert.deepEqual(cibleDuChamp('tutoriel.ecrans.2.titre'), { ...CIBLE, ecran: 2 });
    assert.deepEqual(cibleDuChamp('tutoriel.ecrans.2.reperes.0.x'), { ...CIBLE, ecran: 2 });
    assert.deepEqual(cibleDuChamp('tutoriel.ecrans.1.texteVoix'), { ...CIBLE, ecran: 1, voix: true });
    const la = { ...CIBLE, destination: 1, ecran: 3 };
    assert.deepEqual(cibleDuChamp('tutoriel.ecrans', la), la);
    assert.deepEqual(cibleDuChamp('compagnon.nom', la), la);
    assert.deepEqual(cibleDuChamp('tutoriel.bulles.objet.clavier', la), { ...la, bulles: true });
    assert.deepEqual(cibleDuChamp('destinations.0.accueilTutoriel.texte', la), CIBLE);
});

test('chaque écran du manifeste se montre quand on le règle, même réservé à l’autre appareil ou aux parties à plusieurs', () => {
    const c = config();
    c.tutoriel.ecrans.forEach((e, i) => {
        for (const format of ['portrait', 'paysage', 'ordinateur']) {
            const a = apercu(c, `tutoriel.ecrans.${i}.titre`, format);
            assert.equal(montre(a).index, i, `écran ${i + 1}, ${format}`);
            assert.equal(a.appareil, e.appareil !== 'tous' ? e.appareil : format === 'ordinateur' ? 'clavier' : 'toucher');
        }
    });
    assert.deepEqual(montre(apercu(c, null)).personnage.nom, 'Ada');
    assert.equal(apercu(c, null).destination, 'Un');
});

test('la ligne sur les messages vocaux se montre quand on la règle, sauf si la voix est coupée', () => {
    const c = config();
    c.tutoriel.ecrans[1].texteVoix = '<p>Micro</p>';
    assert.equal(montre(apercu(c, 'tutoriel.ecrans.1.titre')).texteVoix, '');
    assert.equal(montre(apercu(c, 'tutoriel.ecrans.1.texteVoix')).texteVoix, '<p>Micro</p>');
    assert.equal(montre(apercu({ ...c, vocal: false }, 'tutoriel.ecrans.1.texteVoix')).texteVoix, '');
});

test('écran que le jeu ne montre pas : la raison, jamais un autre écran à la place', () => {
    const c = config();
    c.tutoriel.ecrans[0].titre = '';
    c.tutoriel.ecrans[1].texte = '<p></p>';
    assert.match(apercu(c, 'tutoriel.ecrans.0.titre').absent, /l’écran 1 : titre vide/);
    assert.match(apercu(c, 'tutoriel.ecrans.1.texte').absent, /l’écran 2 : texte vide/);
    assert.equal(montre(apercu(c, 'tutoriel.ecrans.2.titre')).index, 2, 'les écrans ignorés ne décalent pas les autres');
    assert.match(apercu(c, 'tutoriel.ecrans.7.titre').absent, /pas d’écran 8/);
    assert.match(apercu(c, 'destinations.1.accueilTutoriel.texte').absent, /« Deux » n’a pas d’écran d’accueil/);
    assert.match(apercu(config({ tutoriel: { actif: false } }), null).absent, /décoché/);
});

test('configuration incomplète pendant la saisie : jamais d’erreur', () => {
    for (const c of [{}, { tutoriel: null, destinations: null }, { tutoriel: { ecrans: [null, {}] }, destinations: [null, { scene: 'x' }] }]) {
        for (const champ of [null, 'tutoriel.ecrans.0.titre', 'destinations.1.titre']) assert.ok(apercu(c, champ).absent, JSON.stringify([c, champ]));
    }
});

test('repères : position en % entiers de l’image, quatre au plus, déplacés au clavier sans sortir de l’image', () => {
    const cadre = { left: 100, top: 50, width: 400, height: 200 };
    assert.deepEqual(positionDansLImage({ x: 140, y: 224 }, cadre), { x: 10, y: 87 });
    assert.deepEqual(positionDansLImage({ x: 0, y: 999 }, cadre), { x: 0, y: 100 });
    assert.deepEqual(positionDansLImage({ x: 5, y: 5 }, { left: 0, top: 0, width: 0, height: 0 }), { x: 100, y: 100 });
    const [a, b, c] = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
    assert.deepEqual(ajouterRepere([a], b), [a, b]);
    const plein = [a, b, c, a];
    assert.equal(ajouterRepere(plein, b), plein);
    assert.deepEqual(placerRepere([a, b], 1, c), [a, c]);
    assert.deepEqual(retirerRepere([a, b, c], 1), [a, c]);
    assert.deepEqual(deplacerAuClavier({ x: 99, y: 50 }, { key: 'ArrowRight', shiftKey: true }), { x: 100, y: 50 });
    assert.deepEqual(deplacerAuClavier({ x: 0, y: 50 }, { key: 'ArrowUp' }), { x: 0, y: 49 });
    assert.equal(deplacerAuClavier(a, { key: 'Enter' }), null);
});

test('aide affichée par l’admin : quoi faire, selon l’image, le nombre de repères et celui qui est choisi', () => {
    const zoom = { modele: 'zoom', image: 'x.webp', reperes: [{ x: 10, y: 87 }] };
    assert.equal(aideDesReperes({ ...zoom, modele: 'illustration' }, null), '');
    assert.match(aideDesReperes({ ...zoom, image: null }, null), /Choisissez une image/);
    assert.match(aideDesReperes({ ...zoom, reperes: [] }, null), /repère 1\.$/);
    assert.match(aideDesReperes(zoom, null), /repère 2, ou faites glisser/);
    assert.match(aideDesReperes(zoom, 0), /^Repère 1 : 10 % depuis la gauche, 87 % depuis le haut/);
    assert.match(aideDesReperes({ ...zoom, reperes: Array(4).fill({ x: 1, y: 1 }) }, null), /4 repères, le maximum/);
});

test('page d’aperçu : ni partie, ni score, ni mémoire du joueur ; seulement api.apercu et api.texte', () => {
    const sources = ['src/apercu/main.js', 'src/apercu/reperes.js', 'src/ecrans/tutoriel.js', 'src/ecrans/panneau.js', 'src/logique/apercu.js', 'src/etat.js'];
    const usages = new Set(sources.flatMap((f) => [...lire(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').matchAll(/\bapi\.(\w+)/g)].map((m) => m[1])));
    assert.deepEqual([...usages].sort(), ['apercu', 'texte']);
    const { apercu: declaration } = configSchema['x-navinum'];
    assert.match(lire(declaration.page), /src="\/src\/apercu\/main\.js"/);
});
