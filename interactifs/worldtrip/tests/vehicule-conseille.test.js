/* Véhicule conseillé (#811) : « À faire », la flèche et Lou mènent à l'arrêt quand il épargne une longue marche ; marcher reste possible. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENES, configs, partie, trajetsDe } from './aide-parcours.js';
import { lireMemoire, ramassesDe } from '../src/logique/carnet.js';
import { suiteDeLaMission } from '../src/logique/annonces.js';
import { choisirCible } from '../src/logique/compagnon.js';
import { lireVehicule, pointsDuFerry } from '../src/logique/ferry.js';
import { missionAcceptee } from '../src/logique/missions.js';
import { LIGNE_MAX, NOTE_VEHICULE, dansLaPhrase, detailDeLObjectif, paroleDeLObjectif } from '../src/logique/objectif.js';
import { lireQuartiers } from '../src/logique/quartiers.js';
import { tireur } from '../src/logique/repliques.js';
import { CONSEIL, avecVehicule, suiviVehicule, trajetConseille } from '../src/logique/vehicule-conseille.js';
import { lireVoyage } from '../src/logique/voyage.js';

const niveau = 'decouverte';
const config = configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux'));
const voyage = () => lireVoyage(config, SCENES, { niveau });
const [d] = voyage();
const tram = lireVehicule(d.plan, { niveau });
const arret = (id) => tram.embarcaderes.find((e) => e.id === id);
const jules = d.missions[0];
const chez = d.points.find((p) => p.id === jules.pnj);

test('Bordeaux, au départ : le tramway jusqu’aux Quinconces ; un seul point pour la ligne, la flèche et Lou', () => {
    const p = partie(d);
    const o = p.objectif();
    const suivi = suiviVehicule();
    const trajet = suivi.pas({ objectif: o, position: d.scene.depart, vehicule: tram });
    assert.deepEqual([trajet.depuis.id, trajet.vers.id], ['bourse', 'quinconces']);
    const v = avecVehicule(o, trajet, tram);
    assert.equal(v.texte, 'Prends le tramway jusqu’aux Quinconces');
    assert.deepEqual([v.cible.id, v.cible.x, v.cible.z], ['ferry-bourse', arret('bourse').passeur.x, arret('bourse').passeur.z]);
    assert.equal(choisirCible({ position: d.scene.depart, points: d.points, objectif: v }).point, v.cible, 'Lou mène au même point');
    assert.equal(v.type, 'offre');
    assert.notEqual(v.cle, o.cle, 'annoncé comme un autre objectif');
    assert.equal(detailDeLObjectif(v, d, p.suivi).note, NOTE_VEHICULE);
    assert.equal(suiteDeLaMission(v).texte, 'Va voir Jules, cocher du tramway', 'l’écran de la mission réussie nomme le personnage');
    const { situation, valeurs } = paroleDeLObjectif(v);
    assert.match(tireur(() => 0).dire(situation, { ...valeurs, cote: 'à droite' }), /Prenons le tramway jusqu’aux Quinconces\. C’est à droite\./);
    assert.equal(suivi.pas({ objectif: o, position: d.scene.depart, vehicule: tram }), trajet, 'le même objet : la ligne ne se redessine pas');
    assert.equal(avecVehicule(o, null, tram), o);
});

test('mission acceptée sans billet : le tramway dans l’autre sens ; billet trouvé : de nouveau vers les Quinconces ; près du but : plus rien', () => {
    const p = partie(d);
    p.suivi = missionAcceptee(p.suivi, jules);
    const suivi = suiviVehicule();
    const la = (position) => {
        const o = p.objectif();
        return avecVehicule(o, suivi.pas({ objectif: o, position, vehicule: tram }), tram);
    };
    const retour = la({ x: chez.x + 1, z: chez.z });
    assert.equal(retour.texte, 'Prends le tramway jusqu’à la Bourse');
    assert.equal(retour.cible.id, 'ferry-quinconces');
    assert.match(la(arret('bourse').arrivee).texte, /^Trouve le billet de tramway/);
    p.ramasses = ['arret-de-la-bourse'];
    assert.equal(la({ x: 15, z: 2.5 }).texte, 'Prends le tramway jusqu’aux Quinconces');
    assert.equal(la(arret('quinconces').arrivee).texte, 'Rapporte le billet de tramway à Jules');
});

test('celui qui s’éloigne de l’arrêt marche : tout le mène à Jules, et le tramway n’est plus proposé pour cet objectif', () => {
    const p = partie(d);
    const objectif = p.objectif();
    const suivi = suiviVehicule();
    const { depart } = d.scene;
    const la = (position, plus = {}) => suivi.pas({ objectif, position, vehicule: tram, ...plus });
    assert.ok(la(depart));
    assert.equal(la(depart, { libre: false }), null, 'à bord, ou mené par un lead');
    assert.ok(la(depart), 'sans l’oublier');
    // Vers les Quinconces par le quai, sans détour
    const vu = [];
    for (let t = 0; t <= 1; t += 0.01) vu.push(Boolean(la({ x: depart.x + t * (chez.x - depart.x), z: depart.z + t * (chez.z - depart.z) })));
    const abandon = vu.indexOf(false);
    assert.ok(abandon * 4.75 < 80, `proposé encore après ${abandon * 4.75} m`);
    assert.ok(vu.slice(abandon).every((x) => !x), 'une seule bascule');
    assert.equal(la(depart), null, 'même en repassant devant');
    assert.ok(la(depart, { objectif: { ...objectif, cle: 'autre' } }), 'l’objectif suivant peut le proposer');
});

test('sous 500 m, rien sans le réglage de la mission ; rien sans véhicule, sans cible, pour un gain trop petit ou un arrêt fermé', () => {
    const objectif = partie(d).objectif();
    const essai = (plus) => suiviVehicule().pas({ objectif, position: d.scene.depart, vehicule: tram, ...plus });
    assert.ok(essai({}));
    assert.equal(essai({ objectif: { ...objectif, mission: { ...jules, proposerVehicule: undefined } } }), null);
    assert.equal(essai({ objectif: { ...objectif, mission: undefined } }), null);
    assert.equal(essai({ objectif: { ...objectif, cible: null } }), null);
    assert.equal(essai({ vehicule: null }), null);
    assert.equal(essai({ position: { x: 7, z: -CONSEIL.approche - 200 } }), null);
    assert.equal(trajetConseille({ position: d.scene.depart, cible: { x: 7, z: -CONSEIL.gain + 10 }, vehicule: tram }), null);
    const q = lireQuartiers(d.plan);
    assert.equal(essai({ quartiers: q, fermes: [q.find((x) => x.id === 'q1')] }), null);
    // Les missions sans ce réglage : aucun trajet n'en parle, dans aucune ville
    for (const c of configs) for (const v of lireVoyage(c, SCENES, { niveau })) {
        const proposes = trajetsDe({ d: v, niveau }).filter((t) => t.vehicule).map((t) => t.objectif.mission.id);
        assert.deepEqual([...new Set(proposes)], v.scene.id === 'bordeaux' ? [jules.id] : [], v.scene.id);
    }
});

test('un plan sans nom court ni tournure d’arrêt donne une phrase juste, dans la ligne', () => {
    const { vehicule, ...plan } = d.plan;
    const nu = lireVehicule({ ...plan, vehicule: { ...vehicule, court: undefined, arrets: vehicule.arrets.map(({ jusqua, ...a }) => a) } }, { niveau });
    const o = partie(d).objectif();
    const texte = (v) => avecVehicule(o, trajetConseille({ position: d.scene.depart, cible: o.cible, vehicule: v }), v).texte;
    assert.equal(texte(nu), 'Prends le tramway à chevaux', 'trop long : le véhicule seul');
    nu.court = 'La navette';
    assert.equal(texte(nu), 'Prends la navette jusqu’à l’arrêt Quinconces');
    assert.ok(texte(nu).length <= LIGNE_MAX);
});

test('le billet : visible du départ, à côté de l’arrêt sans gêner la montée, hors des rails', () => {
    const billet = d.points.find((p) => p.id === 'arret-de-la-bourse');
    const loin = (a, b = billet) => Math.hypot(a.x - b.x, a.z - b.z);
    const { depart } = d.scene;
    assert.ok(loin(depart) < 20 && loin(arret('bourse').passeur) < 15);
    // Bouton d'action : au départ de l'arrêt et à la descente, le cocher reste le plus proche
    for (const p of [arret('bourse').passeur, arret('bourse').arrivee]) assert.ok(loin(p) > 10, `${loin(p)} m`);
    const cap = Math.atan2(billet.x - depart.x, billet.z - depart.z) - depart.angle;
    assert.ok(Math.abs(Math.atan2(Math.sin(cap), Math.cos(cap))) < 0.2, 'à l’écran, même sur un téléphone en portrait');
});

test('progression d’avant #811 : mission réussie gardée avec ses XP ; mission en cours et ancien billet au carnet relus sans erreur', () => {
    const relire = (missions) => lireMemoire({ version: 7, options: {}, villes: { bordeaux: {
        destination: 0, niveau, carnet: { lieux: ['0/quinconces'], objets: ['0/billet-quinconces'], decouverts: [] }, missions,
    } } }, voyage());
    const reussie = { id: jules.id, i: 1, e: ['Une explication', 'Une autre'], x: 50 };
    assert.deepEqual(relire({ reussies: [reussie], enCours: null }).missions.reussies, [reussie]);
    for (const etape of [0, 1]) {
        const lu = relire({ reussies: [], enCours: { id: jules.id, etape, essais: ['1'], indices: ['Vieil indice'], e: [], n: 1 } });
        assert.equal(lu.missions.enCours.id, jules.id);
        const p = partie(d);
        p.suivi = lu.missions;
        p.ramasses = ramassesDe(lu.carnet, d);
        assert.match(p.objectif().texte, etape ? /^Va voir les colonnes/ : /^Trouve le billet de tramway/);
    }
});

test('Lou mène au cocher : pas de majuscule au milieu de sa phrase', () => {
    const [{ libelle }] = pointsDuFerry(tram);
    const phrases = tireur(() => 0.5);
    assert.equal(phrases.dire('guideDecouverte', { pnj: dansLaPhrase(libelle) }), 'Suis-moi, je te montre le cocher du tramway à chevaux.');
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    assert.doesNotMatch(main, /annoncerCompagnon\([^\n]*pnj: libelle\(/);
});
