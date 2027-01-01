// Chemin de la page d'erreur (#747) : node --test tests/Portail/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { cheminDErreur, tracerErreur } from '../../assets/portail/erreur.js';

/** Écrans, avec le message (bord droit) et le bouton tels que la page les pose, à peu près. */
const ECRANS = [[320, 568, 190], [390, 844, 250], [844, 390, 330], [640, 360, 330], [1280, 800, 420]].map(([largeur, hauteur, texte]) => {
    const bas = Math.round(hauteur * 0.55);
    return { largeur, hauteur, texte: (largeur + texte) / 2, zone: { haut: 16, bas }, bouton: { droite: largeur / 2 + 95, milieu: bas + 120 } };
});
const surLEcran = (e) => {
    const cadre = cadrer(e.largeur, e.hauteur);
    const plan = tracerErreur(cadre, e);
    return { plan, points: plan.lignes[0].points.map(({ x, z }) => projeter(placerCamera(cadre, 0, 0), x, 0, z)) };
};

test('page d’erreur : le chemin entre par la gauche, reste à l’écran et s’arrête devant le bouton, sans passer sur le message', () => {
    for (const e of ECRANS) {
        const { points } = surLEcran(e);
        assert.ok(points[0].x < 0, 'vient du bord');
        for (const { x, y } of points) {
            assert.ok(x < e.largeur - 8 && y > 8 && y < e.hauteur, `${e.largeur} × ${e.hauteur} : ${x}, ${y}`);
            if (x > 0.3 * e.largeur && y > e.zone.bas + 30 && y < e.bouton.milieu - 24) assert.ok(x > e.texte + 8, `sur le message : ${x}, ${y}`);
        }
        const fin = points.at(-1);
        assert.ok(fin.x > e.bouton.droite && fin.x < e.bouton.droite + 90 && Math.abs(fin.y - e.bouton.milieu) < 24);
    }
});

test('page d’erreur : le 0 est un anneau rond et fermé, au milieu de l’écran', () => {
    for (const e of ECRANS) {
        const noeuds = cheminDErreur(e);
        const anneau = noeuds.slice(5, 46);
        assert.ok(Math.hypot(anneau[0][0] - anneau.at(-1)[0], anneau[0][1] - anneau.at(-1)[1]) < 1e-6);
        const r = (e2) => Math.hypot(e2[0] - e.largeur / 2, e2[1] - (anneau[0][1] + anneau[20][1]) / 2);
        for (const point of anneau) assert.ok(Math.abs(r(point) - r(anneau[0])) < 1e-6);
    }
});

test('page d’erreur : caméra immobile, avancée qui suit la longueur du trait', () => {
    const { plan } = surLEcran(ECRANS[1]);
    assert.equal(plan.ecart, 0);
    assert.equal(plan.lignes[0].points.at(-1).v <= plan.fin, true);
    plan.lignes[0].points.slice(1).forEach(({ v }, i) => assert.ok(v > plan.lignes[0].points[i].v));
});
