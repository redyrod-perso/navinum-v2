// Règles de déplacement (section 2) : une règle, au moins un test. Logique pure, sans navigateur (`npm test`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agir, DELAI_LOURDE, pas } from '../src/logique/monde.js';
import { lirePlan } from '../src/logique/plan.js';

/** Monde de test : les lignes du bas de l'entrepôt (la dernière est le sol), complétées par du vide en haut. */
export function monde(lignes, nbDockers = 1) {
    return lirePlan([...Array(11 - lignes.length).fill('........'), ...lignes], nbDockers);
}

const ou = (m, id = 0) => { const d = m.dockers.find(k => k.id === id); return [d.x, d.y]; };
const caisse = (m, id = 0) => { const c = m.caisses.find(k => k.id === id); return [c.x, c.y]; };
const suite = (m, ...sens) => sens.reduce((r, s) => agir(r.monde, 0, s), { monde: m }).monde;

test('docker : marcher à gauche et à droite, une case par pas, vers le vide, une échelle ou une zone', () => {
    const m = monde(['..dHz...', 'XXXXXXXX']);
    assert.deepEqual(ou(agir(m, 0, 'gauche').monde), [1, 9]);
    const echelle = agir(m, 0, 'droite');
    assert.equal(echelle.evenement, 'marche');
    assert.deepEqual(ou(echelle.monde), [3, 9], 'traverse l\'échelle en marchant');
    assert.deepEqual(ou(agir(echelle.monde, 0, 'droite').monde), [4, 9], 'une zone est une case vide');
});

test('docker : bloc infranchissable sans marche possible (ni plancher ni brique ni sol ne se traversent)', () => {
    const m = monde(['B.......', 'Bd......', 'XXXXXXXX']);
    const r = agir(m, 0, 'gauche');
    assert.equal(r.evenement, 'rien', 'deux blocs empilés : ni marche ni passage');
    assert.deepEqual(ou(r.monde), [1, 9]);
});

test('docker : monter et descendre seulement sur une échelle ; depuis le dessus du sommet, « bas » y entre ; pas de saut', () => {
    const m = monde(['...H....', '...H....', 'd..H....', 'XXXXXXXX']);
    assert.equal(agir(m, 0, 'haut').evenement, 'rien', 'pas de saut hors d\'une échelle');
    const sur = suite(m, 'droite', 'droite', 'droite');
    assert.deepEqual(ou(sur), [3, 9]);
    const haut = suite(sur, 'haut', 'haut', 'haut');
    assert.deepEqual(ou(haut), [3, 6], 'au-dessus du sommet, posé sur l\'échelle');
    assert.equal(agir(haut, 0, 'haut').evenement, 'rien', 'pas plus haut');
    assert.deepEqual(ou(agir(haut, 0, 'bas').monde), [3, 7], '« bas » entre dans l\'échelle');
    assert.deepEqual(ou(agir(suite(haut, 'bas'), 0, 'bas').monde), [3, 8]);
    assert.equal(agir(sur, 0, 'bas').evenement, 'rien', 'sol sous l\'échelle');
});

test('docker : se tient sur une échelle sans tomber, tombe sans appui jusqu\'au premier appui, s\'arrête sur une échelle', () => {
    const m = monde(['.d......', '.##H....', '...H....', '...H....', 'XXXXXXXX']);
    // Au bord du plancher : tombe jusqu'au sol
    assert.deepEqual(ou(agir(m, 0, 'gauche').monde), [0, 9]);
    // Marche au-dessus de l'échelle : posé dessus, puis y descend et s'y tient
    const surEchelle = suite(m, 'droite', 'droite');
    assert.deepEqual(ou(surEchelle), [3, 6]);
    assert.deepEqual(ou(suite(surEchelle, 'bas')), [3, 7], 'tient sur l\'échelle');
    // Sortie latérale d'une échelle en hauteur : chute
    assert.deepEqual(ou(suite(surEchelle, 'bas', 'droite')), [4, 9]);
    // Chute qui traverse une échelle : arrêt dessus
    const chute = monde(['....d...', '....#...', '...H#...', '...H....', 'XXXXXXXX']);
    assert.deepEqual(ou(agir(chute, 0, 'gauche').monde), [3, 7], 'arrêt en atteignant une échelle');
});

test('docker : grimper une marche (bloc ou caisse normale non poussable), une seule case, tête libre', () => {
    const bloc = monde(['.Bd.....', 'XXXXXXXX']);
    const r = agir(bloc, 0, 'gauche');
    assert.equal(r.evenement, 'grimpe');
    assert.deepEqual(ou(r.monde), [1, 8]);
    // Caisse contre un mur : non poussable → grimpée
    const caisseBloquee = monde(['Bcd.....', 'XXXXXXXX']);
    const g = agir(caisseBloquee, 0, 'gauche');
    assert.equal(g.evenement, 'grimpe');
    assert.deepEqual(caisse(g.monde), [1, 9], 'la caisse ne bouge pas');
    // Deux obstacles empilés, ou plafond : pas de marche
    assert.equal(agir(monde(['.c......', '.Bd.....', 'XXXXXXXX']), 0, 'gauche').evenement, 'rien');
    assert.equal(agir(monde(['.B##....', '.Bd.....', 'XXXXXXXX']), 0, 'gauche').evenement, 'rien', 'pas de place au-dessus du docker');
});

test('docker : une caisse lourde ne se grimpe jamais', () => {
    const lourdeBloquee = monde(['B=d.....', 'XXXXXXXX']);
    const r = agir(lourdeBloquee, 0, 'gauche');
    assert.equal(r.evenement, 'rien');
    assert.deepEqual(ou(r.monde), [2, 9]);
    assert.equal(pas(lourdeBloquee, 2, 9, 'gauche'), null);
});

test('dockers : se traversent et partagent une case, ne gênent jamais les caisses', () => {
    const m = monde(['..dd....', 'XXXXXXXX'], 2);
    // Deux départs : chacun le sien ; le premier passe sur le second
    assert.deepEqual([ou(m, 0), ou(m, 1)], [[2, 9], [3, 9]]);
    const r = agir(m, 0, 'droite');
    assert.deepEqual(ou(r.monde, 0), ou(r.monde, 1));
    // Une caisse poussée vers un docker passe
    const pousse = monde(['.dcd....', 'XXXXXXXX'], 2);
    assert.deepEqual(caisse(agir(pousse, 0, 'droite').monde), [3, 9]);
    // Moins de départs que de dockers : ils les partagent
    assert.deepEqual(monde(['.d......', 'XXXXXXXX'], 3).dockers.map(d => [d.x, d.y]), [[1, 9], [1, 9], [1, 9]]);
});

test('caisse : poussée d\'une case si la case derrière est vide, le docker prend sa place ; ni deux caisses, ni échelle', () => {
    const m = monde(['..cd....', 'XXXXXXXX']);
    const r = agir(m, 0, 'gauche');
    assert.equal(r.evenement, 'poussee');
    assert.deepEqual(caisse(r.monde), [1, 9]);
    assert.deepEqual(ou(r.monde), [2, 9]);
    assert.deepEqual(r.mouvement, { caisse: 0, de: { x: 2, y: 9 }, a: { x: 1, y: 9 } });
    assert.equal(agir(monde(['.ccd....', 'XXXXXXXX']), 0, 'gauche').evenement, 'grimpe', 'jamais deux caisses à la fois');
    assert.equal(agir(monde(['.Hcd....', 'XXXXXXXX']), 0, 'gauche').evenement, 'grimpe', 'une caisse n\'entre jamais dans une échelle');
    // Ni vers le haut ni vers le bas
    const dessus = monde(['..d.....', '..c.....', 'XXXXXXXX']);
    assert.deepEqual(caisse(agir(dessus, 0, 'bas').monde), [2, 9]);
});

test('caisse fixée : ne se pousse plus, on la grimpe et on marche dessus', () => {
    const m = monde(['..cd....', 'XXXXXXXX']);
    m.caisses[0].fixee = true;
    const r = agir(m, 0, 'gauche');
    assert.equal(r.evenement, 'grimpe');
    assert.deepEqual(caisse(r.monde), [2, 9]);
    assert.deepEqual(ou(agir(r.monde, 0, 'droite').monde), [3, 9], 'redescend de l\'autre côté');
});

test('ordre d\'une action : pousser si possible, sinon grimper, sinon rien', () => {
    assert.equal(agir(monde(['..cd....', 'XXXXXXXX']), 0, 'gauche').evenement, 'poussee');
    assert.equal(agir(monde(['.Bcd....', 'XXXXXXXX']), 0, 'gauche').evenement, 'grimpe');
    assert.equal(agir(monde(['.c......', '.Bcd....', 'XXXXXXXX']), 0, 'gauche').evenement, 'grimpe', 'la tête passe au-dessus de la caisse');
    assert.equal(agir(monde(['..c.....', '.Bcd....', 'XXXXXXXX']), 0, 'gauche').evenement, 'rien', 'caisse empilée : ni poussée ni marche');
});

test('chute d\'une caisse : jusqu\'au premier appui (bloc, caisse, échelle), sans jamais remonter', () => {
    const vide = monde(['...cd...', '...##...', '........', '........', 'XXXXXXXX']);
    const r = agir(vide, 0, 'gauche');
    assert.deepEqual(caisse(r.monde), [2, 9], 'tombe jusqu\'au sol');
    assert.deepEqual(r.mouvement.a, { x: 2, y: 9 });
    const surCaisse = monde(['...cd...', '...##...', '..c.....', 'XXXXXXXX']);
    assert.deepEqual(caisse(agir(surCaisse, 0, 'gauche').monde, 0), [2, 8], 'repose sur une caisse');
    const surEchelle = monde(['...cd...', '...##...', '........', '..H.....', 'XXXXXXXX']);
    assert.deepEqual(caisse(agir(surEchelle, 0, 'gauche').monde), [2, 8], 'repose sur une échelle, n\'y entre pas');
});

test('chute d\'une caisse dans la case d\'un docker : il est posé sur la caisse', () => {
    const m = monde(['...cd...', '...##...', '..d.....', 'XXXXXXXX'], 2);
    const r = agir(m, 0, 'gauche');
    assert.deepEqual(caisse(r.monde), [2, 9]);
    assert.deepEqual(ou(r.monde, 1), [2, 8], 'le docker du dessous est posé dessus');
});

test('caisse sur une caisse poussée : elle tombe (une seule caisse poussée à la fois)', () => {
    const m = monde(['..c.....', '..cd....', 'XXXXXXXX']);
    const r = agir(m, 0, 'gauche');
    assert.deepEqual(caisse(r.monde, 1), [1, 9], 'la caisse du bas est poussée');
    assert.deepEqual(caisse(r.monde, 0), [2, 9], 'celle du dessus tombe à sa place');
    assert.deepEqual(ou(r.monde), [2, 8], 'le docker est posé dessus');
});

test('caisse lourde : deux dockers différents, même sens, à moins d\'une seconde', () => {
    const m = monde(['..=d....', 'XXXXXXXX'], 2);
    const seul = agir(m, 0, 'gauche', { maintenant: 1000 });
    assert.equal(seul.evenement, 'tentative', '« Il faut quelqu\'un pour pousser avec vous »');
    assert.deepEqual(caisse(seul.monde), [2, 9]);
    assert.deepEqual(seul.lourdes, [{ caisse: 0, sens: 'gauche', docker: 0, a: 1000 }]);

    assert.equal(agir(seul.monde, 0, 'gauche', { maintenant: 1500, lourdes: seul.lourdes }).evenement, 'tentative', 'le même docker ne compte pas deux fois');
    const ensemble = agir(seul.monde, 1, 'gauche', { maintenant: 1000 + DELAI_LOURDE - 1, lourdes: seul.lourdes });
    assert.equal(ensemble.evenement, 'poussee');
    assert.deepEqual(caisse(ensemble.monde), [1, 9]);
    assert.deepEqual(ensemble.lourdes, [], 'tentatives effacées');

    assert.equal(agir(seul.monde, 1, 'gauche', { maintenant: 1000 + DELAI_LOURDE, lourdes: seul.lourdes }).evenement, 'tentative', 'une seconde ou plus : trop tard');
    const inverse = monde(['.d=d....', 'XXXXXXXX'], 2);
    const t = agir(inverse, 1, 'gauche', { maintenant: 0 });
    assert.equal(agir(t.monde, 0, 'droite', { maintenant: 10, lourdes: t.lourdes }).evenement, 'tentative', 'sens opposés');
});
