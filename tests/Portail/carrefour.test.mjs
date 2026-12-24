// Carrefour d'une exposition (#601) : une ligne par parcours, de 1 à 5 ; places des scènes, des textes et des noms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { lignesPossibles, tracerCarrefour } from '../../assets/portail/chemin/carrefour.js';
import { largeurEtiquette, largeurNom, placerEtiquette, placerNom } from '../../assets/portail/chemin/etiquette.js';
import { MARGE_SCENE, placeSurLigne } from '../../assets/portail/chemin/trace.js';
import { texteJeu } from '../../assets/portail/progression.js';

const ORDINATEURS = [[1024, 768], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1920, 1080], [2560, 1080]];
/** Parcours inégaux ; le troisième n'a qu'un jeu qui porte son nom, le quatrième n'en a pas encore. */
const PARCOURS = [{ jeux: 2, nomme: true }, { jeux: 4, nomme: true }, { jeux: 1, nomme: false }, { jeux: 0, nomme: true }, { jeux: 3, nomme: true }];
/** Les objets les plus hauts qu'une scène accepte (`placerObjets`), en rayons au-dessus de son centre. */
const OBJETS = 1.75;

/** Hauteur d'un texte d'après sa largeur : un titre de `lettres` caractères, et des lignes de 22 px autour. */
const hauteur = (largeur, lettres, police, autour) => Math.ceil((lettres * police * 0.58) / (largeur * 0.8)) * police * 1.2 + autour * 22;
const boite = ({ x, y }, largeur, h) => ({ gauche: x, haut: y, droite: x + largeur, bas: y + h });
const croise = (a, b) => a.gauche < b.droite && b.gauche < a.droite && a.haut < b.bas && b.haut < a.bas;

/** Tout ce qu'on voit à une avancée : boîtes des scènes et des textes, en px. */
function voir(plan, cadre, avancee) {
    const vue = placerCamera(cadre, 0, -plan.ecart * avancee);
    const scenes = plan.scenes.map((s) => {
        const p = projeter(vue, s.x, 0, s.z);
        const r = s.rayon * p.k;
        return { quoi: `scène ${s.rang}`, gauche: p.x - r, droite: p.x + r, haut: p.y - (s.rang ? OBJETS : 1.1) * r, bas: projeter(vue, s.x, 0, s.z - s.rayon).y };
    });
    const textes = [];
    for (const s of plan.scenes) {
        const l = largeurEtiquette(cadre, s);
        const h = s.rang ? hauteur(l, 28, 18, 2) : 130;
        const place = placerEtiquette(vue, s, { largeur: l, hauteur: h });
        if (place.opacite > 0.3) textes.push({ quoi: `texte ${s.rang}`, ...boite(place, l, h) });
    }
    plan.lignes.forEach(({ nom }, j) => {
        if (!nom) return;
        const l = largeurNom(cadre, nom);
        const h = hauteur(l - 28, 24, 17, 1) + 14;
        const place = placerNom(vue, nom, { largeur: l, hauteur: h });
        if (place.opacite > 0.3) textes.push({ quoi: `nom ${j}`, ...boite(place, l, h) });
    });
    return { scenes: scenes.filter((s) => s.bas > 0 && s.haut < cadre.hauteur), textes };
}

for (const nombre of [1, 2, 3, 4, 5]) {
    test(`${nombre} parcours : aucun texte ne chevauche une scène ou un autre texte, sur ordinateur`, () => {
        for (const [l, h] of ORDINATEURS) {
            const cadre = cadrer(l, h);
            assert.ok(lignesPossibles(nombre, cadre), `${l} × ${h}`);
            // Chaque parcours à chaque place : ses jeux, son absence de nom ou de jeu ne dérangent pas les voisins
            for (let tour = 0; tour < PARCOURS.length; tour++) {
                const plan = tracerCarrefour(Array.from({ length: nombre }, (_, j) => PARCOURS[(j + tour) % PARCOURS.length]), cadre);
                for (let v = 0; v <= plan.fin; v += 0.05) {
                    const { scenes, textes } = voir(plan, cadre, v);
                    textes.forEach((texte, i) => {
                        const gene = [...scenes, ...textes.slice(i + 1)].find((autre) => croise(texte, autre));
                        assert.ok(!gene, `${l} × ${h}, tour ${tour}, avancée ${v.toFixed(2)} : ${texte.quoi} sur ${gene?.quoi} ${JSON.stringify([texte, gene])}`);
                        assert.ok(texte.gauche >= 0 && texte.droite <= l, `${l} × ${h} : ${texte.quoi} dans la largeur`);
                    });
                }
            }
        }
    });
}

test('écran trop étroit, trop bas ou trop de parcours : pas de lignes côte à côte, la page garde sa liste', () => {
    for (const [nombre, l, h] of [[2, 390, 844], [1, 375, 812], [2, 844, 390], [2, 640, 360], [5, 900, 800], [9, 1440, 900]]) {
        assert.equal(lignesPossibles(nombre, cadrer(l, h)), false, `${nombre} parcours, ${l} × ${h}`);
    }
});

test('plan : une couleur par parcours, ses jeux sur sa ligne, son arrivée après le dernier', () => {
    const plan = tracerCarrefour(PARCOURS, cadrer(1440, 900));
    assert.deepEqual(plan.lignes.map((ligne) => ligne.teinte), [0, 1, 2, 3, 4]);
    assert.deepEqual(plan.lignes.map((ligne) => ligne.rangs), [[1, 2], [3, 4, 5, 6], [7], [], [8, 9, 10]]);
    assert.deepEqual(plan.scenes.map((s) => s.ligne), [-1, 0, 0, 1, 1, 1, 1, 2, 4, 4, 4]);
    assert.equal(plan.lignes[2].nom, null, 'un seul jeu, du même nom que son parcours : pas de panneau');
    assert.ok(plan.lignes[3].nom, 'un parcours sans jeu garde son nom');
    for (const ligne of plan.lignes) {
        for (const rang of ligne.rangs) {
            const scene = plan.scenes[rang];
            assert.ok(Math.abs(placeSurLigne(ligne.noeuds, scene.v) - scene.x) < 1e-9, 'la ligne passe par ses jeux');
            assert.ok(scene.v < ligne.arrivee.v);
        }
        for (const { x, z } of ligne.points) {
            for (const scene of [plan.scenes[0], ...ligne.rangs.map((rang) => plan.scenes[rang])]) {
                assert.ok(Math.hypot(x - scene.x, z - scene.z) > scene.rayon + MARGE_SCENE - 0.02, 'pointillé interrompu sous les scènes');
            }
        }
        assert.ok(ligne.arrivee.v < plan.fin, 'toutes les arrivées sont atteintes');
    }
});

test('un jeu : son état et son bouton en mots, rien pour un jeu simplement à jouer', () => {
    assert.deepEqual(['termine', 'en_cours', 'dispo', 'verrou'].map((etat) => Object.values(texteJeu(etat))), [
        ['Exploré', 'Rejouer'], ['En cours', 'Reprendre'], ['', 'Jouer'], ['Bientôt disponible', ''],
    ]);
});
