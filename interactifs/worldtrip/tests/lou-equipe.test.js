/*
 * Lou à plusieurs (#691) : ce qu'un coéquipier trouve fait avancer l'objectif de tous et Lou le dit ; elle ne reste pas sur un
 * coéquipier, ne prend la place d'aucun joueur à bord, et il n'y en a qu'une sur la photo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUIVI, nouveauCompagnon, pasCompagnon } from '../src/logique/compagnon.js';
import { RienAEcrire, consignesDeLEquipe, titreDeLIndice } from '../src/logique/equipe.js';
import { CAISSE, GABARITS } from '../src/logique/ferry.js';
import { marquesDeMission, trouvaillesDuJoueur } from '../src/logique/missions.js';
import { objectifCourant, paroleDeLObjectif, paroleDeLaNouvelle } from '../src/logique/objectif.js';
import { avecCompagnon, estFlou, placesDuGroupe, texteDeLaPhoto } from '../src/logique/photo.js';
import { equipeEnDetail } from '../src/logique/personnages.js';
import { distance } from '../src/logique/proximite.js';
import { tireur } from '../src/logique/repliques.js';
import { RIEN_TROUVE, avecTrouvailles, lireTrouvailles, nouvelleTrouvaille } from '../src/logique/trouvailles.js';

const LIEU = { x: 40, z: 0 };
const billet = { id: 'billet', type: 'objet', x: 42, z: 0, donnees: { nom: 'Un billet' } };
const caillou = { id: 'caillou', type: 'objet', x: 41, z: 1, donnees: { nom: 'Un caillou' } };
const loin = { id: 'loin', type: 'objet', x: -80, z: 0, donnees: { nom: 'Une ancre' } };
const jules = { id: 'jules', type: 'pnj', x: 0, z: 0, donnees: { nom: 'Jules' } };
const etapes = [
    { type: 'collecte', point: 'jules', consigne: 'Trouve le billet', aChercher: 'le billet', ouChercher: LIEU, choix: [], reactions: {} },
    { type: 'quiz', point: 'jules', consigne: 'Réponds', aVoir: { id: 'porte', nom: 'La porte', x: 10, z: 10 }, choix: [] },
    { type: 'collecte', point: 'jules', consigne: 'Trouve un objet', choix: [], reactions: {} },
];
const ville = { scene: { id: 'ville' }, points: [jules, billet, caillou, loin], missions: [{ id: 'm', titre: 'M', pnj: 'jules', etapes }] };
const suivi = (etape, essais = []) => ({ reussies: [], enCours: { id: 'm', etape, essais } });
const ICI = { rang: 2, etape: 0 };
const objectif = (s, ramasses, decouverts, equipe) => objectifCourant({ destination: ville, suivi: s, marques: marquesDeMission(ville, s, ramasses, decouverts, equipe) });

test('Léa trouve l’objet : l’objectif de Bruno passe à « Rapporte », et Lou dit qui l’a trouvé puis où aller', () => {
    const lea = trouvaillesDuJoueur(ville, suivi(0), ['billet', 'loin'], []);
    assert.deepEqual(lea, { objets: ['billet'], lieu: false }, 'un objet pris ailleurs ne compte pas');
    const brut = avecTrouvailles({ destination: 0 }, { ...ICI, moi: 'Léa', ...lea });
    assert.equal(brut.destination, 0, 'le reste de l’état partagé est gardé');
    const trouve = lireTrouvailles(brut, ICI);
    assert.equal(objectif(suivi(0), [], [], RIEN_TROUVE).type, 'recherche');
    const o = objectif(suivi(0), [], [], trouve);
    assert.equal(o.texte, 'Rapporte le billet à Jules');
    assert.equal(o.cible.id, 'jules');
    assert.equal(nouvelleTrouvaille(RIEN_TROUVE, trouve, 'Léa'), null, 'rien à apprendre à Léa');
    const nouvelle = nouvelleTrouvaille(RIEN_TROUVE, trouve, 'Bruno');
    assert.deepEqual(nouvelle, { type: 'objet', joueur: 'Léa' });
    const { situation, valeurs } = paroleDeLaNouvelle(nouvelle, o);
    const dire = tireur(() => 0);
    assert.equal(dire.dire(situation, valeurs), 'Léa a trouvé le billet !');
    const suite = paroleDeLObjectif(o);
    assert.match(dire.dire(suite.situation, { ...suite.valeurs, cote: 'à gauche' }), /Jules, c’est à gauche/);
});

test('objet refusé : refusé pour toute l’équipe, on cherche encore ; un autre objet trouvé la relance', () => {
    let brut = avecTrouvailles({}, { ...ICI, moi: 'Léa', objets: ['caillou'] });
    brut = avecTrouvailles(brut, { ...ICI, moi: 'Bruno', refuses: ['caillou'] });
    assert.equal(objectif(suivi(0), [], [], lireTrouvailles(brut, ICI)).type, 'recherche');
    assert.equal(objectif(suivi(0), ['caillou'], [], lireTrouvailles(brut, ICI)).type, 'recherche', 'Léa aussi, qui l’a dans son carnet');
    brut = avecTrouvailles(brut, { ...ICI, moi: 'Bruno', objets: ['billet'] });
    assert.equal(objectif(suivi(0), ['caillou'], [], lireTrouvailles(brut, ICI)).type, 'rapport');
});

test('lieu vu par un coéquipier : l’équipe répond au personnage ; sans endroit connu, rien n’est partagé', () => {
    assert.deepEqual(trouvaillesDuJoueur(ville, suivi(1), [], ['porte']), { objets: [], lieu: true });
    const etape1 = { rang: 2, etape: 1 };
    const trouve = lireTrouvailles(avecTrouvailles({}, { ...etape1, moi: 'Léa', lieu: true }), etape1);
    assert.equal(objectif(suivi(1), [], [], RIEN_TROUVE).type, 'voir');
    const o = objectif(suivi(1), [], [], trouve);
    assert.equal(o.type, 'etape');
    assert.deepEqual(paroleDeLaNouvelle(nouvelleTrouvaille(RIEN_TROUVE, trouve, 'Bruno'), o).valeurs, { joueur: 'Léa', quoi: 'la porte' });
    assert.deepEqual(trouvaillesDuJoueur(ville, suivi(2), ['loin'], []), { objets: [], lieu: false });
    assert.deepEqual(trouvaillesDuJoueur(ville, { reussies: [], enCours: null }, ['billet'], []), { objets: [], lieu: false });
});

test('état partagé : pas d’écriture inutile, étape dépassée ignorée, données abîmées sans effet', () => {
    const brut = avecTrouvailles(null, { ...ICI, moi: 'Léa', objets: ['billet'] });
    for (const quoi of [{ ...ICI, objets: ['billet'] }, { ...ICI }, { rang: 1, etape: 5, objets: ['x'] }]) {
        assert.throws(() => avecTrouvailles(brut, { moi: 'Bruno', ...quoi }), RienAEcrire);
    }
    assert.throws(() => avecTrouvailles(avecTrouvailles(brut, { rang: 2, etape: 1, moi: 'Léa', lieu: true }), { ...ICI, moi: 'Bruno', objets: ['caillou'] }), RienAEcrire);
    assert.deepEqual(lireTrouvailles(avecTrouvailles(brut, { rang: 3, etape: 0, moi: 'Léa', objets: ['caillou'] }), { rang: 3, etape: 0 }).objets, [{ id: 'caillou', par: 'Léa' }], 'nouvelle mission : on repart de rien');
    for (const trouve of [null, 'x', [], { ...ICI, objets: 'x', refuses: {} }, { ...ICI, objets: [null, { id: '../x', par: 'Léa' }, { id: 'a' }], lieu: 3, refuses: [4] }]) {
        assert.deepEqual(lireTrouvailles({ trouve }, ICI), RIEN_TROUVE);
    }
});

test('étape réussie par un coéquipier : Lou le dit ; nouvelle sans rapport avec l’objectif : rien', () => {
    assert.deepEqual(paroleDeLaNouvelle({ type: 'etape', joueur: 'Léa' }, {}), { situation: 'nouvelleEtape', valeurs: { joueur: 'Léa' } });
    assert.equal(paroleDeLaNouvelle({ type: 'objet', joueur: 'Léa' }, { type: 'monument' }).situation, null);
});

test('Lou ne reste pas sur un coéquipier arrêté : elle se pousse, près du joueur ; sans lui, elle ne bouge pas', () => {
    const contexte = { obstacles: [], limites: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, visible: () => false };
    const joueur = { x: 0, z: 0, angle: 0, allure: 'repos' };
    const jouer = (voisins) => {
        const c = nouveauCompagnon(joueur, contexte);
        const depart = { x: c.x, z: c.z };
        for (let k = 0; k < 150; k++) pasCompagnon(c, joueur, { ...contexte, voisins: voisins(depart), dt: 1 / 30, maintenant: k * 33 });
        return { c, depart };
    };
    const seul = jouer(() => []);
    assert.ok(distance(seul.c, seul.depart) < 0.01);
    const { c, depart } = jouer((d) => [{ x: d.x, z: d.z }, { x: d.x + 0.9, z: d.z }]);
    assert.ok(distance(c, depart) >= SUIVI.gene, `à ${distance(c, depart).toFixed(2)} m`);
    assert.ok(distance(c, { x: depart.x + 0.9, z: depart.z }) >= SUIVI.gene);
    assert.ok(distance(c, joueur) <= SUIVI.loin && c.allure === 'repos');
    // Elle n'apparaît pas non plus sur un coéquipier
    const place = nouveauCompagnon(joueur, contexte);
    assert.ok(distance(nouveauCompagnon(joueur, { ...contexte, voisins: [place] }), place) >= SUIVI.gene);
});

test('à bord avec l’équipe : Lou tient sur le pont, à l’écart des huit places des joueurs', () => {
    for (const [forme, g] of Object.entries(GABARITS)) {
        const p = g.compagnonEquipe;
        for (const place of g.places) assert.ok(Math.hypot(p.cote - place.cote, p.avant - place.avant) > 0.45, forme);
        if (g.aTerre) assert.ok(Math.abs(p.cote) < CAISSE.demiLargeur - 0.2 && p.avant < CAISSE.arriere - 0.25 && p.avant > g.aTerre.emprise.arriere, forme);
    }
});

test('photo : une seule Lou, au bout du premier rang, à la même place chez tous ; jamais floue', () => {
    for (let n = 1; n <= 8; n++) {
        const joueurs = Array.from({ length: n }, (_, i) => ({ nom: `J${i}`, moi: i === 0 }));
        const vus = joueurs.map((_, moi) => avecCompagnon(joueurs.map((j, i) => ({ ...j, moi: i === moi })), { nom: 'Lou' }));
        const rang = vus[0].findIndex((p) => p.compagnon);
        for (const v of vus) {
            assert.equal(v.length, n + 1);
            assert.equal(v.filter((p) => p.compagnon).length, 1);
            assert.equal(v.findIndex((p) => p.compagnon), rang);
            assert.deepEqual(v.filter((p) => !p.compagnon).map((p) => p.nom), joueurs.map((j) => j.nom));
        }
        const places = placesDuGroupe(n + 1);
        assert.equal(places[rang].avant, 0, 'devant : elle est petite');
        assert.ok(places.filter((p) => p.avant === 0).every((p) => p.cote <= places[rang].cote));
    }
    assert.equal(avecCompagnon(['a'], null).length, 1);
    const [moi, lou, homonyme] = [{ nom: 'Léa', moi: true }, { nom: 'Lou', compagnon: true }, { nom: 'Lou' }];
    const bouges = { moi: false, noms: ['Lou'] };
    assert.deepEqual([moi, lou, homonyme].map((p) => estFlou(p, bouges)), [false, false, true]);
    assert.match(texteDeLaPhoto([moi, { nom: 'Bruno' }, lou], { lieu: 'Quai', legende: '1880' }), /toi, Bruno et Lou/);
});

test('consignes de l’équipe (#765) : avec Lou, ni ligne d’indice ni bouton « Aide » ; sans compagnon, l’indice reste là', () => {
    const mission = { mission: ville.missions[0], fini: false, indicesPar: [{ texte: 'Cherche au quai.', joueur: 'Bruno', reste: 1 }] };
    const membres = [{ nom: 'Léa', moi: true, leader: true, statut: 'present' }, { nom: 'Bruno', statut: 'present' }];
    const lignes = (plus) => consignesDeLEquipe({ commun: {}, membres, mission, maintenant: 0, titre: () => 'M', ...plus });
    assert.deepEqual(lignes({ compagnon: true }), []);
    assert.deepEqual(lignes({ compagnon: false }), [{ texte: 'Indice de Bruno : Cherche au quai.', actions: ['indice'], aide: true }]);
    assert.equal(lignes({ mission: { ...mission, indicesPar: [] } })[0].texte, 'Besoin d’aide ? Un indice pour l’équipe\u00a0: −5 XP chacun.');
    // La mission proposée et les « prêts » ne dépendent pas du compagnon
    assert.deepEqual(lignes({ compagnon: true, mission: null, commun: { proposition: { mission: 'm', par: 'Bruno' } } })[0].actions, ['lancer', 'refuser']);
    assert.deepEqual(lignes({ compagnon: true, commun: { prets: { depuis: 0, noms: ['Bruno'], a: 0 } } }).map((l) => l.actions[0]), ['pret']);
});

test('un indice de l’équipe dit de qui il vient', () => {
    assert.deepEqual(['Léa', 'Bruno', '', undefined].map((joueur) => titreDeLIndice({ joueur }, 'Léa')), ['Ton indice', 'Indice de Bruno', 'Indice', 'Indice']);
    assert.equal(titreDeLIndice({ joueur: '' }, ''), 'Indice', 'joueur inconnu : pas le mien');
});

test('crans légers : seuls les coéquipiers les plus proches en détail, sans clignoter ; tous dans les crans plus beaux', () => {
    const equipe = [6, 3, 5.8, 9].map((d) => ({ distance: d, niveau: 'loin' }));
    assert.deepEqual(equipeEnDetail(equipe, 'basse'), [false, true, false, false]);
    Object.assign(equipe[0], { distance: 3.2, niveau: 'detail' });
    assert.deepEqual(equipeEnDetail(equipe, 'basse'), [true, false, false, false], 'à distance presque égale, celui qui l’est déjà le reste');
    assert.ok(equipeEnDetail(equipe, 'minimale').every((d) => !d));
    for (const nom of ['haute', 'moyenne', undefined]) assert.ok(equipeEnDetail(equipe, nom).every(Boolean));
    assert.deepEqual(equipeEnDetail([], 'basse'), []);
});
