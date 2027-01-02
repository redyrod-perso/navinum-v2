// Carrefour d'une exposition (#601) : une ligne par parcours, de 1 à 5 ; places des scènes, des textes et des noms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cadrer, placerCamera, projeter } from '../../assets/portail/chemin/camera.js';
import { carrefourPossible, lignesPossibles, tracerCarrefour } from '../../assets/portail/chemin/carrefour.js';
import { HAUT, largeurEtiquette, largeurNom, placerEtiquette, placerNom } from '../../assets/portail/chemin/etiquette.js';
import { MARGE_SCENE, placeSurLigne } from '../../assets/portail/chemin/trace.js';
import { texteJeu } from '../../assets/portail/progression.js';

const ORDINATEURS = [[1024, 768], [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1920, 1080], [2560, 1080]];
const DEBOUT = [[320, 568], [360, 640], [375, 812], [390, 844], [430, 932], [768, 1024], [1000, 1000]];
const COUCHES = [[568, 320], [640, 360], [740, 360], [812, 375], [844, 390], [932, 430]];
/** Parcours inégaux ; le troisième n'a qu'un jeu qui porte son nom, le quatrième n'en a pas encore. */
const PARCOURS = [{ jeux: 2, nomme: true }, { jeux: 4, nomme: true }, { jeux: 1, nomme: false }, { jeux: 0, nomme: true }, { jeux: 3, nomme: true }];
/** Les objets les plus hauts qu'une scène accepte (`placerObjets`), en rayons au-dessus de son centre. */
const OBJETS = 1.75;

/** Hauteur d'un texte d'après sa largeur : un titre de `lettres` caractères, et des lignes de 22 px autour. */
const hauteur = (largeur, lettres, police, autour) => Math.ceil((lettres * police * 0.58) / (largeur * 0.8)) * police * 1.2 + autour * 22;
const boite = ({ x, y }, largeur, h) => ({ gauche: x, haut: y, droite: x + largeur, bas: y + h });
const croise = (a, b) => a.gauche < b.droite && b.gauche < a.droite && a.haut < b.bas && b.haut < a.bas;

/**
 * Tout ce qu'on voit à une avancée : boîtes des scènes et des textes, en px. `lignes` : lignes de texte d'un jeu autour de
 * son nom ; 2 : son état et son bouton.
 */
function voir(plan, cadre, avancee, lignes = 2) {
    const vue = placerCamera(cadre, 0, -plan.ecart * avancee);
    const scenes = plan.scenes.map((s) => {
        const p = projeter(vue, s.x, 0, s.z);
        const r = s.rayon * p.k;
        return { quoi: `scène ${s.rang}`, gauche: p.x - r, droite: p.x + r, haut: p.y - (s.rang ? OBJETS : 1.1) * r, bas: projeter(vue, s.x, 0, s.z - s.rayon).y };
    });
    const textes = [];
    for (const s of plan.scenes) {
        const l = largeurEtiquette(cadre, s);
        const h = s.rang ? hauteur(l, 28, 18, lignes) : cadre.hauteur < 480 ? 170 : 130;
        const place = placerEtiquette(vue, s, { largeur: l, hauteur: h });
        if (place.opacite > 0.3) textes.push({ quoi: `texte ${s.rang}`, ...boite(place, l, h) });
    }
    plan.lignes.forEach(({ nom }, j) => {
        if (!nom) return;
        const l = largeurNom(cadre, nom);
        const h = hauteur(l - 16, 24, 15, 1) + 10;
        const place = placerNom(vue, nom, { largeur: l, hauteur: h });
        if (place.opacite > 0.3) textes.push({ quoi: `nom ${j}`, ...boite(place, l, h) });
    });
    return { scenes: scenes.filter((s) => s.bas > 0 && s.haut < cadre.hauteur), textes };
}

/** Fait défiler tout le carrefour : aucun texte ne chevauche une scène ou un autre texte, ni ne sort de l'écran. */
function verifier(nombre, ecrans, cotes, lignes) {
    for (const [l, h] of ecrans) {
        const cadre = cadrer(l, h);
        assert.equal(lignesPossibles(nombre, cadre), cotes, `${l} × ${h}`);
        // Chaque parcours à chaque place : ses jeux, son absence de nom ou de jeu ne dérangent pas les voisins
        for (let tour = 0; tour < PARCOURS.length; tour++) {
            const plan = tracerCarrefour(Array.from({ length: nombre }, (_, j) => PARCOURS[(j + tour) % PARCOURS.length]), cadre);
            for (let v = 0; v <= plan.fin; v += 0.05) {
                const { scenes, textes } = voir(plan, cadre, v, lignes);
                textes.forEach((texte, i) => {
                    const gene = [...scenes, ...textes.slice(i + 1)].find((autre) => croise(texte, autre));
                    assert.ok(!gene, `${l} × ${h}, tour ${tour}, avancée ${v.toFixed(2)} : ${texte.quoi} sur ${gene?.quoi} ${JSON.stringify([texte, gene])}`);
                    assert.ok(texte.gauche >= 0 && texte.droite <= l, `${l} × ${h} : ${texte.quoi} dans la largeur`);
                });
            }
        }
    }
}

for (const nombre of [1, 2, 3, 4, 5]) {
    test(`${nombre} parcours : aucun texte ne chevauche une scène ou un autre texte, sur ordinateur`, () => verifier(nombre, ORDINATEURS, true));
    // Quatre lignes : la place d'un rendez-vous ou d'une partie ouverte, posés sur leur jeu (#500, #501)
    test(`${nombre} parcours : de même au téléphone, debout et couché`, () => verifier(nombre, [...DEBOUT, ...COUCHES], false, 4));
}

/** Titre court ou long, avec ou sans phrase ni bouton (#674) : autant d'espace sous l'en-tête que devant la scène. */
test('texte de l’exposition au-dessus de sa scène : au milieu de l’espace libre, sans la toucher ni passer sous l’en-tête', () => {
    for (const [l, h] of [...DEBOUT, ...ORDINATEURS]) {
        const cadre = cadrer(l, h);
        const plan = tracerCarrefour(PARCOURS, cadre);
        const [depart] = plan.scenes;
        assert.equal(depart.texte.place, 'dessus');
        const r = depart.rayon * cadre.echelle;
        const scene = cadre.centreY - r;
        for (const hauteurTexte of [50, 95, 140, 200]) {
            const placer = (v) => placerEtiquette(placerCamera(cadre, 0, -plan.ecart * v), depart, { largeur: largeurEtiquette(cadre, depart), hauteur: hauteurTexte });
            const { y, opacite } = placer(0);
            const cas = `${l} × ${h}, texte de ${hauteurTexte} px`;
            const [dessus, dessous] = [y - HAUT, scene - y - hauteurTexte];
            assert.ok(dessous >= 0.14 * r - 1e-6, `${cas} : ne touche pas la scène`);
            // Trop haut pour l'écran, il reste contre la scène ; sinon les deux espaces sont égaux
            if (dessous > 0.14 * r + 1e-6) assert.ok(Math.abs(dessus - dessous) < 1e-6, `${cas} : ${dessus} au-dessus, ${dessous} dessous`);
            else assert.ok(dessus <= dessous + 1e-6, cas);
            if (dessus >= 0) assert.equal(opacite, 1, `${cas} : lisible`);
            assert.ok(placer(0.1).y < y, `${cas} : il part vers le haut avec sa scène`);
        }
    }
});

test('écran trop étroit, trop bas ou trop de parcours pour des lignes côte à côte : elles prennent leur tour', () => {
    for (const [nombre, l, h] of [[2, 390, 844], [1, 375, 812], [2, 844, 390], [2, 640, 360], [5, 900, 800], [9, 1440, 900]]) {
        const cadre = cadrer(l, h);
        assert.equal(lignesPossibles(nombre, cadre), false, `${nombre} parcours, ${l} × ${h}`);
        assert.equal(tracerCarrefour(Array(nombre).fill({ jeux: 2, nomme: true }), cadre).tourATour, true);
        assert.ok(carrefourPossible(cadre));
    }
    assert.equal(tracerCarrefour(PARCOURS, cadrer(1440, 900)).tourATour, false);
    for (const [l, h] of [[280, 600], [700, 240]]) assert.equal(carrefourPossible(cadrer(l, h)), false, `${l} × ${h} : la liste`);
});

test('tour à tour : une seule ligne en cours, les suivantes au bord gauche sans se croiser', () => {
    for (const [l, h] of [...DEBOUT, ...COUCHES]) {
        const cadre = cadrer(l, h);
        const { lignes } = tracerCarrefour(PARCOURS, cadre);
        lignes.forEach((ligne, j) => {
            if (j) assert.ok(ligne.debut > lignes[j - 1].fin, 'son tour vient après l\'arrivée de la précédente');
            assert.equal(ligne.arrivee.x, 0, 'elle finit au centre');
        });
        for (let v = 0.7; v < lignes.at(-1).fin; v += 0.05) {
            const attente = lignes.filter((ligne) => v < ligne.debut - 0.2).map((ligne) => placeSurLigne(ligne.noeuds, v));
            assert.ok(attente.every((x) => x < -0.6 * cadre.demi && x > -cadre.demi), `${l} × ${h}, avancée ${v.toFixed(2)} : au bord, à l'écran`);
            assert.ok(attente.every((x, i) => !i || x < attente[i - 1] - 0.1), 'la prochaine est la plus près du centre');
        }
    }
});

for (const [l, h] of [[1440, 900], [390, 844], [844, 390]]) test(`plan, ${l} × ${h} : une couleur par parcours, ses jeux sur sa ligne, son arrivée après le dernier`, () => {
    const plan = tracerCarrefour(PARCOURS, cadrer(l, h));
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

test('écran étroit : le pied de page laisse libre la colonne du bouton « Liste », fixe en bas à droite (#882)', () => {
    const css = readFileSync(new URL('../../assets/styles/portail.css', import.meta.url), 'utf8');
    assert.match(css, /@media \(max-width: 32rem\) \{ \.portail:has\(\.portail-accueil--anime\) \.portail-pied \{ right: calc\(var\(--nv-esp-4\) \+ 6rem\); \} \}/);
});
