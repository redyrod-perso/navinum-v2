/* Côtés, cas limites (#792) : ce que dit Lou autour de 45° et 135°, les chevrons autour de 110°, tout près du but, sans chemin, en véhicule. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { direCote } from '../src/logique/compagnon.js';
import { VITESSE_COURSE } from '../src/logique/deplacement.js';
import { suiviDirection } from '../src/logique/direction.js';
import { indexer } from '../src/logique/grille.js';
import { suiviChemin, suiviParoles } from '../src/logique/guidage.js';
import { PORTEE } from '../src/logique/proximite.js';
import { BUT, IMAGE, boite, limites, objectif } from './aide-guidage.js';

const ICI = { x: 0, z: 0 };
/** Un point à `degres` (positif : à gauche de l'écran, la caméra regardant vers +z) et `d` m. */
const vers = (degres, d = 50) => ({ x: Math.sin((degres * Math.PI) / 180) * d, z: Math.cos((degres * Math.PI) / 180) * d });

test('Lou dit « devant nous » jusqu’à 45°, « derrière nous » à partir de 135°, le côté entre les deux', () => {
    const dit = (degres) => direCote(ICI, 0, vers(degres));
    assert.deepEqual([44, 46, 134, 136].map(dit), ['devant nous', 'à gauche', 'à gauche', 'derrière nous']);
    assert.deepEqual([-44, -46, -134, -136].map(dit), ['devant nous', 'à droite', 'à droite', 'derrière nous']);
    // La caméra a fait un demi-tour : mêmes limites
    assert.deepEqual([44, 46, 134, 136].map((a) => direCote(ICI, Math.PI, vers(a + 180))), ['devant nous', 'à gauche', 'à gauche', 'derrière nous']);
});

test('à deux portées du but, « juste ici », où qu’il soit ; un pas plus loin, le côté', () => {
    assert.equal(direCote(ICI, 0, vers(180, 2 * PORTEE - 0.01)), 'juste ici');
    assert.equal(direCote(ICI, 0, vers(180, 2 * PORTEE + 0.01)), 'derrière nous');
});

/** Ce que montrent les chevrons quand on court 1 s (à pied, rien : #828) à `degres` du chemin ; `metres` : ce qui reste à marcher. */
function chevrons(degres, { metres = 50, etat = 'chemin' } = {}) {
    const suivi = suiviDirection();
    const guide = { etat, but: vers(0), prochain: vers(0), metres, etapes: [vers(0)], virages: [], passe: null };
    let vu = null;
    for (let t = 0; t < 1000; t += IMAGE) vu = suivi.pas({ maintenant: t, libre: true, position: ICI, vitesse: VITESSE_COURSE, angle: (degres * Math.PI) / 180, lacet: (degres * Math.PI) / 180, guide });
    return vu;
}

test('chevrons « demi-tour » à partir de 110° ; pas à moins de 8 m du but, ni sans chemin', () => {
    assert.equal(chevrons(109), null);
    assert.deepEqual([chevrons(111), chevrons(-111)], [{ type: 'demi-tour', cote: 'droite' }, { type: 'demi-tour', cote: 'gauche' }]);
    assert.equal(chevrons(180, { metres: 7.9 }), null);
    assert.equal(chevrons(180, { metres: 8.1 })?.type, 'demi-tour');
    assert.equal(chevrons(180, { etat: 'sans' }), null);
});

test('entre 110° et 135°, Lou dit le côté et les chevrons montrent le même', () => {
    for (const degres of [111, 120, 134]) {
        assert.equal(`à ${chevrons(degres).cote}`, direCote(ICI, (degres * Math.PI) / 180, vers(0)));
        assert.equal(`à ${chevrons(-degres).cote}`, direCote(ICI, (-degres * Math.PI) / 180, vers(0)));
    }
});

test('sans chemin, la flèche montre le but à vol d’oiseau, et Lou ne dit rien de la distance', () => {
    const enclos = indexer([boite(-6, -6, 6, -5), boite(-6, 5, 6, 6), boite(-6, -6, -5, 6), boite(5, -6, 6, 6)]);
    const guide = suiviChemin().pas({ position: ICI, cible: BUT, obstacles: enclos, limites, maintenant: 0, calcul: Infinity });
    assert.deepEqual([guide.etat, guide.metres, guide.etapes.length, guide.prochain.x, guide.prochain.z], ['sans', 30, 0, BUT.x, BUT.z]);
    assert.equal(suiviParoles().pas({ position: ICI, objectif, guide }), null);
});

test('en véhicule (pas de cible) : ni guide, ni chevron, ni phrase ; à la descente, le chemin est refait', () => {
    const chemin = suiviChemin();
    const pas = (cible, position, maintenant) => chemin.pas({ position, cible, obstacles: indexer([]), limites, maintenant, calcul: Infinity });
    const { depart } = pas(BUT, ICI, 0);
    const guide = pas(null, ICI, IMAGE);
    assert.equal(guide, null);
    assert.equal(suiviDirection().pas({ maintenant: 0, libre: true, position: ICI, vitesse: 2, angle: 0, lacet: 0, guide }), null);
    assert.equal(suiviParoles().pas({ position: ICI, objectif, guide }), null);
    const apres = pas(BUT, { x: 10, z: 0 }, 2 * IMAGE);
    assert.deepEqual([apres.etat, Math.round(apres.metres)], ['chemin', 20]);
    assert.notEqual(apres.depart, depart);
});
