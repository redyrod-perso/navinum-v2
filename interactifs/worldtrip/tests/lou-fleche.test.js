// Lou à côté du joueur montre le même point que la flèche (#792), et repart devant sur ce chemin ; sinon, elle garde le sien.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arreterGuide, coteDuBut, guider, nouveauCompagnon, pasCompagnon } from '../src/logique/compagnon.js';
import { ecartAngle, pasPersonnage } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { suiviChemin } from '../src/logique/guidage.js';
import { angleVers, distance } from '../src/logique/proximite.js';

const boite = (x0, z0, x1, z1) => ({ min: [x0, 0, z0], max: [x1, 3, z1] });
const limites = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
/** Un long pâté de maisons entre le joueur (au sud) et le but : on le contourne par l'est, plus court, ou par l'ouest. */
const obstacles = indexer([boite(-30, 0, 20, 20)]);
const BUT = { id: 'but', x: 0, z: 40 };
const AILLEURS = { id: 'ailleurs', x: -60, z: -40 };
const IMAGE = 1000 / 30;

/**
 * Le joueur (la caméra suit sa marche) part de (8, -6) avec Lou qui guide vers `cible`, la flèche vers `objectif(t)` ; `marche(t, guide, joueur)` :
 * direction, ou null (arrêté). Rend une ligne par image. `sansFleche(t)` : la flèche ne dit rien (en véhicule).
 */
function promenade({ cible = BUT, objectif = () => BUT, marche, duree = 20000, calcul = 0, sansFleche = () => false, voisins = [], chaque = () => {} }) {
    const contexte = { obstacles, limites };
    let joueur = { x: 8, z: -6, angle: Math.PI / 2, vitesse: 0, allure: 'repos' };
    const chemin = suiviChemin();
    const c = nouveauCompagnon(joueur, { ...contexte, voisins });
    assert.ok(guider(c, cible, { ...contexte, maintenant: 0, calcul: Infinity }));
    let guide = null;
    const images = [];
    for (let k = 0; k * IMAGE < duree; k++) {
        const t = k * IMAGE;
        chaque(t, c);
        const vers = marche(t, guide, joueur);
        const commande = vers === null ? { x: 0, y: 0, intensite: 0 } : { x: -Math.sin(vers), y: -Math.cos(vers), intensite: 1 };
        joueur = { ...joueur, ...pasPersonnage(joueur, commande, { lacet: 0, course: true, dt: IMAGE / 1000, ...contexte }) };
        const lacet = joueur.angle;
        const visible = (p) => {
            const [dx, dz] = [p.x - joueur.x + Math.sin(lacet) * 6, p.z - joueur.z + Math.cos(lacet) * 6];
            const loin = dx * Math.sin(lacet) + dz * Math.cos(lacet);
            return loin > 0.1 && Math.abs(dx * Math.cos(lacet) - dz * Math.sin(lacet)) <= loin * 0.23;
        };
        const evenements = pasCompagnon(c, joueur, { ...contexte, dt: IMAGE / 1000, maintenant: t, calcul, visible, voisins, lacet, mobiles: [], fleche: guide });
        images.push({ t, evenements, joueur, lacet, guide, etapes: guide && [...guide.etapes], aCote: Boolean(c.guide?.aCote), mode: c.mode, regard: c.regard, trajet: c.trajet && [...c.trajet.etapes], x: c.x, z: c.z });
        guide = chemin.pas({ position: joueur, cible: sansFleche(t) ? null : objectif(t), ...contexte, maintenant: t, calcul });
    }
    return images;
}
/** Écart (degrés) entre ce que montre Lou et la flèche, vu du joueur. */
const desaccord = ({ joueur, regard, guide }) => Math.abs(ecartAngle(angleVers(joueur, regard), angleVers(joueur, guide.prochain))) * (180 / Math.PI);
/** Il part à l'ouest, à l'opposé du chemin, jusqu'à ce que l'ouest soit plus court, puis s'arrête dos au chemin. */
const versLOuest = (t, guide, joueur) => (joueur.x > -26 ? -Math.PI / 2 : t < 9500 ? Math.PI : null);

for (const [nom, plus] of Object.entries({
    seul: {}, 'à plusieurs, un coéquipier arrêté près d’elle': { voisins: [{ x: -27, z: -7 }] }, 'chemins trouvés d’un coup': { calcul: Infinity },
})) {
    test(`le joueur s’écarte du chemin de Lou (${nom}) : à côté de lui, elle montre le point de la flèche, et le dit du même côté`, () => {
        const images = promenade({ marche: versLOuest, ...plus });
        const montre = images.filter((i) => i.aCote && i.guide?.etat === 'chemin');
        assert.ok(montre.length > 60, `${montre.length} images à côté de lui`);
        const faux = montre.filter((i) => desaccord(i) > 1);
        assert.equal(faux.length, 0, `${faux.length} images sur ${montre.length} où elle montre autre chose que la flèche (${Math.round(Math.max(0, ...faux.map(desaccord)))}°)`);
        assert.ok(images.at(-1).guide.prochain.x < -30, 'la flèche passe maintenant par l’ouest');
        const dit = images.filter((i) => i.evenements.includes('tourne'));
        assert.ok(dit.length >= 1);
        for (const { joueur, lacet, regard, guide } of dit) {
            const cote = (prochain) => coteDuBut({ position: joueur, lacet, prochain, but: BUT, cache: () => true }).cote;
            assert.equal(cote(regard), cote(guide.prochain));
        }
    });
}

test('il se tourne vers la flèche : Lou repart devant, sur ce chemin, sans attendre un nouveau calcul, et le mène au but', () => {
    const images = promenade({ marche: (t, guide, joueur) => (t < 12000 ? versLOuest(t, guide, joueur) : angleVers(joueur, guide.prochain)), duree: 45000, calcul: Infinity });
    const n = images.findIndex((i, k) => i.t > 12000 && images[k - 1].aCote && !i.aCote);
    assert.ok(n > 0, 'elle repart');
    assert.deepEqual(images[n].trajet, images[n].etapes, 'sur le chemin de la flèche');
    assert.ok(images.slice(n).some((i) => i.evenements.includes('fin')), 'jusqu’au but');
    assert.ok(images.slice(n).every((i) => !i.evenements.some((e) => ['perdu', 'reapparu'].includes(e))));
    assert.ok(images.slice(n, n + 30).some((i) => distance(i, images[n]) > 1), 'elle marche aussitôt');
});

test('elle repart, mais un mur la sépare du chemin de la flèche : elle cherche le sien, sans traverser ni renoncer', () => {
    const c = nouveauCompagnon({ x: 0, z: -3, angle: 0 }, { obstacles, limites });
    Object.assign(c, { x: 19, z: -1 });
    const joueur = { x: 21.5, z: 1.5, angle: 0, vitesse: 0, allure: 'repos' };
    assert.ok(guider(c, BUT, { obstacles, limites, maintenant: 0, calcul: Infinity }));
    Object.assign(c.guide, { aCote: true, partie: true });
    const fleche = { etat: 'chemin', but: BUT, prochain: { x: 21, z: 21 }, etapes: [{ x: 21, z: 21 }, { x: 2, z: 38 }] };
    const contexte = { obstacles, limites, dt: IMAGE / 1000, lacet: 0, visible: () => true, mobiles: [], fleche };
    const evenements = pasCompagnon(c, joueur, { ...contexte, maintenant: 0, calcul: 0 });
    assert.equal(c.guide.aCote, false);
    for (let k = 1; k < 90; k++) evenements.push(...pasCompagnon(c, joueur, { ...contexte, maintenant: k * IMAGE, calcul: 0 }));
    assert.ok(c.trajet && c.mode === 'guider');
    assert.ok(distance(c, { x: 19, z: -1 }) > 2);
    assert.ok(!evenements.includes('perdu'));
});

test('sortie de l’écran un instant, en avance sur le même chemin que la flèche : elle continue, sans revenir à l’étape que le joueur n’a pas passée', () => {
    const c = nouveauCompagnon({ x: 25, z: -6, angle: 0 }, { obstacles, limites });
    Object.assign(c, { x: 22, z: 8 }); // elle a passé le coin (21, -1), pas lui
    assert.ok(guider(c, BUT, { obstacles, limites, maintenant: 0, calcul: Infinity }));
    c.guide.partie = true;
    const joueur = { x: 18, z: -2, angle: Math.PI / 2, vitesse: 0, allure: 'repos' };
    const fleche = { etat: 'chemin', but: BUT, prochain: { x: 21, z: -1 }, etapes: [{ x: 21, z: -1 }, { x: 21, z: 21 }, { x: 2, z: 38 }] };
    const visible = (p) => p.z < 7 || p.z > 9;
    for (let k = 0; k < 40; k++) {
        c.x = 22; c.z = 8; // retenue là, hors de l'écran
        pasCompagnon(c, joueur, { obstacles, limites, dt: IMAGE / 1000, maintenant: k * IMAGE, calcul: 0, lacet: Math.PI / 2, visible, mobiles: [], fleche });
        assert.equal(c.guide.aCote, false);
        assert.ok(c.trajet.etapes.every((e) => e.z > 8), 'jamais le coin déjà passé');
    }
});

test('le but change en route : guidée vers l’ancien, puis vers le nouveau, elle ne montre jamais le point d’un autre but', () => {
    const images = promenade({
        marche: versLOuest, objectif: (t) => (t < 12000 ? BUT : AILLEURS), duree: 24000,
        // Le jeu arrête le guide au changement d'objectif (annoncerObjectif(), src/main.js) ; le joueur la rappelle un peu plus tard
        chaque: (t, c) => {
            if (t >= 12500 && t < 12500 + IMAGE) arreterGuide(c);
            if (t >= 14000 && t < 14000 + IMAGE) assert.ok(guider(c, AILLEURS, { obstacles, limites, maintenant: t, calcul: Infinity }));
        },
    });
    const entre = images.filter((i) => i.t > 12100 && i.t < 12500 && i.aCote);
    assert.ok(entre.length > 5 && entre.every((i) => desaccord(i) > 45), 'avant l’arrêt : son chemin à elle, pas celui du nouveau but');
    for (const i of images.filter((x) => x.t >= 14000 && x.aCote && x.guide.etat === 'chemin')) assert.ok(desaccord(i) < 1);
});

test('la flèche vise autre chose, n’a pas encore de chemin, ou se tait (véhicule) : Lou garde son propre chemin, comme sans flèche', () => {
    const suivi = (options) => promenade({ marche: versLOuest, duree: 14000, ...options }).map(({ guide, etapes, ...i }) => i);
    const seule = suivi({ sansFleche: () => true });
    assert.ok(seule.some((i) => i.aCote && i.regard));
    assert.deepEqual(suivi({ objectif: () => AILLEURS }), seule, 'autre but');
    const c = (fleche) => {
        const lou = nouveauCompagnon({ x: 8, z: -6, angle: 0 }, { obstacles, limites });
        guider(lou, BUT, { obstacles, limites, maintenant: 0, calcul: Infinity });
        const joueur = { x: 8, z: -6, angle: Math.PI, vitesse: 0, allure: 'repos' };
        pasCompagnon(lou, joueur, { obstacles, limites, dt: IMAGE / 1000, maintenant: 0, lacet: Math.PI, visible: (p) => p.z < -6, mobiles: [], fleche });
        assert.ok(lou.guide.aCote);
        return lou.regard;
    };
    const sien = c(null);
    for (const etat of ['attente', 'sans']) assert.deepEqual(c({ etat, but: BUT, prochain: BUT, etapes: [] }), sien, etat);
    assert.notDeepEqual(c({ etat: 'chemin', but: BUT, prochain: { x: -31, z: -1 }, etapes: [{ x: -31, z: -1 }] }), sien);
});

test('la flèche dit vers quel but elle mène, et le jeu la donne à Lou', () => {
    const chemin = suiviChemin();
    const { but } = chemin.pas({ position: { x: 0, z: -6 }, cible: BUT, obstacles, limites, maintenant: 0, calcul: Infinity });
    assert.deepEqual([but.x, but.z], [BUT.x, BUT.z]);
    const source = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.match(source('main.js'), /fleche: \(\) => jeu\.guidage/);
    assert.match(source('scene/monde.js'), /pasCompagnon\(lou\.etat, etat, \{[^}]*fleche: compagnon\.fleche\?\.\(\)/);
});
