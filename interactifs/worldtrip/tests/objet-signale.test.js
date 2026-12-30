/* Objet signalé (#811) : Lou fait remarquer le billet tombé près du départ, une seule fois, avant de parler du tramway. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, configs, lire, partie } from './aide-parcours.js';
import { autourDuPoint, ecarterBulle } from '../src/logique/compagnon.js';
import { recevoir, recusDe } from '../src/logique/carnet.js';
import { RienAEcrire } from '../src/logique/equipe.js';
import { lireVehicule } from '../src/logique/ferry.js';
import { missionAcceptee } from '../src/logique/missions.js';
import { parleDeLObjectif } from '../src/logique/objectif.js';
import { SIGNAL, objetSignale, signalesTrouves, suiviSignal } from '../src/logique/objet-signale.js';
import { tireur } from '../src/logique/repliques.js';
import { TROUVES_MAX, avecTrouvailles, avecTrouvesDAvance, lireTrouvailles, lireTrouves } from '../src/logique/trouvailles.js';
import { avecVehicule, suiviVehicule } from '../src/logique/vehicule-conseille.js';
import { lireVoyage } from '../src/logique/voyage.js';

const niveau = 'decouverte';
const config = configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux'));
const [d] = lireVoyage(config, SCENES, { niveau });
const tram = lireVehicule(d.plan, { niveau });
const mission = d.missions[0];
const { depart } = d.scene;
const BILLET = 'arret-de-la-bourse';
const billet = d.points.find((p) => p.id === BILLET);
const cocher = tram.embarcaderes.find((e) => e.id === 'bourse').passeur;

/** Lou, comme annoncerObjectif() de src/main.js : `image(position, plus)` rend ce qu'elle dit à cette image ('signal', 'vehicule', 'objectif') ou null. */
function lou({ reglage = mission } = {}) {
    const p = partie(d);
    const signal = suiviSignal();
    const vehicule = suiviVehicule();
    let annonce = null;
    let aDire = false;
    let t = 0;
    return {
        p, signal,
        image(position, { ms = 100, pris = false } = {}) {
            t += ms;
            const pied = p.objectif();
            const base = pied.mission === mission ? { ...pied, mission: reglage } : pied;
            const objectif = avecVehicule(base, vehicule.pas({ objectif: base, position, vehicule: tram }), tram);
            const etat = { objectif, objet: pris ? null : objetSignale(d, objectif.mission), position, maintenant: t };
            if (signal.pas(etat)) aDire = true;
            if (objectif.cle !== annonce) [annonce, aDire] = [objectif.cle, true];
            if (!aDire) return null;
            aDire = false;
            if (!signal.aDire(etat)) return objectif.vehicule ? 'vehicule' : 'objectif';
            signal.dit(etat);
            return 'signal';
        },
    };
}
const nord = (m) => ({ x: depart.x - 0.32 * m, z: depart.z - 0.947 * m });

test('la mission de Jules signale son billet ; aucune autre mission, dans aucune ville', () => {
    assert.equal(objetSignale(d, mission), billet);
    for (const c of configs) for (const v of lireVoyage(c, SCENES, { niveau })) {
        assert.deepEqual(v.missions.filter((m) => objetSignale(v, m)).map((m) => m.id), v.scene.id === 'bordeaux' ? [mission.id] : [], v.scene.id);
    }
    assert.equal(objetSignale(d, undefined), null);
    assert.equal(objetSignale(d, { ...mission, etapes: [mission.etapes[1]] }), null, 'première étape sans objet à chercher');
    assert.equal(objetSignale({ ...d, points: [] }, mission), null);
});

test('la phrase validée, et sa bulle disparaît avec l’objectif', () => {
    assert.equal(tireur().dire('objectifSignale', { cote: 'à gauche' }), 'Oh, quelque chose est tombé par terre, c’est à gauche ! On va voir ?');
    assert.ok(parleDeLObjectif('objectifSignale'));
});

test('au départ : le billet, une seule fois, à la place du tramway ; billet ramassé : le tramway', () => {
    const l = lou();
    assert.equal(l.image(depart), 'signal');
    for (let i = 0; i < 600; i++) assert.equal(l.image(depart), null, 'sur place, une minute : rien de plus');
    assert.equal(l.image(billet), null);
    assert.equal(l.image(billet, { pris: true }), 'vehicule', 'par lui ou par un coéquipier');
    for (let i = 0; i < 50; i++) assert.equal(l.image(depart, { pris: true }), null);
});

test('billet déjà ramassé : le tramway tout de suite ; mission sans l’option : comme avant', () => {
    assert.equal(lou().image(depart, { pris: true }), 'vehicule');
    const sans = lou({ reglage: { ...mission, signalerObjet: undefined } });
    assert.equal(sans.image(depart), 'vehicule');
    for (let m = 0; m <= 40; m += 1) assert.equal(sans.image(nord(m), { ms: 1000 }), null);
});

test('mission acceptée : la recherche habituelle, jamais le signal', () => {
    const l = lou();
    l.p.suivi = missionAcceptee(l.p.suivi, mission);
    assert.notEqual(l.image(depart), 'signal');
});

test('celui qui s’éloigne sans le prendre : le tramway, jamais juste après le billet', () => {
    // En flânant : dès qu'il est assez loin
    const lent = lou();
    assert.equal(lent.image(depart), 'signal');
    let dit = null;
    for (let m = 0; m <= 60 && !dit; m += 1) if (lent.image(nord(m), { ms: 1000 })) dit = m;
    const loin = (m) => Math.hypot(nord(m).x - billet.x, nord(m).z - billet.z);
    assert.ok(dit && loin(dit) > SIGNAL.ecart && dit < 40, `${dit} m`);
    // En courant : pas avant la fin de la bulle et un silence
    const vite = lou();
    vite.image(depart);
    assert.equal(vite.image(nord(35), { ms: 5000 }), null);
    assert.equal(vite.image(nord(35), { ms: SIGNAL.silence - 5000 }), 'vehicule');
    // Au cocher, à côté du billet : il monte, rien à lui redire
    const droit = lou();
    droit.image(depart);
    assert.equal(droit.image(cocher, { ms: 60000 }), null);
});

test('celui qui part à pied entend l’annonce de Jules, et pas celle du tramway ensuite', () => {
    const l = lou();
    l.image(depart);
    const dits = [];
    for (let m = 0; m <= 200; m += 5) dits.push(l.image(nord(m), { ms: 100 }));
    assert.deepEqual(dits.filter(Boolean), ['objectif']);
});

test('trop loin du billet : le tramway, et le signal reste à dire ; bulle coupée par un message vocal : redite', () => {
    const l = lou();
    const loin = { x: cocher.x - SIGNAL.portee - 20, z: cocher.z };
    assert.equal(l.image(loin), 'vehicule');
    const s = suiviSignal();
    const etat = { objectif: { type: 'offre', cle: 'a', mission, vehicule: {} }, objet: billet, position: depart, maintenant: 0 };
    assert.equal(s.aDire(etat), billet);
    s.dit(etat);
    assert.equal(s.aDire(etat), null);
    s.oublier();
    assert.equal(s.aDire(etat), billet);
    assert.equal(s.aDire({ ...etat, objectif: { ...etat.objectif, vehicule: undefined } }), null, 'sans véhicule proposé');
    assert.equal(s.aDire({ ...etat, objet: null }), null);
});

test('la bulle laisse voir l’objet dont elle parle', () => {
    assert.equal(autourDuPoint(null), null);
    assert.equal(autourDuPoint({ x: 1, y: 1, derriere: true }), null);
    // 812 × 375 : la bulle de Lou, telle que mesurée, passait devant le billet
    const [bulle, objet] = [{ gauche: 322, haut: 175, droite: 610, bas: 232 }, autourDuPoint({ x: 359, y: 203 })];
    const { dx, dy } = ecarterBulle(bulle, [objet], { largeur: 812, hauteur: 375 });
    assert.ok(bulle.gauche + dx > objet.droite || bulle.droite + dx < objet.gauche || bulle.haut + dy > objet.bas || bulle.bas + dy < objet.haut);
});

test('à plusieurs, billet pris avant la mission : dit tout de suite à l’équipe, une fois, au nom de qui l’a trouvé', () => {
    const suivi = { reussies: [], enCours: null };
    assert.deepEqual(signalesTrouves(d, suivi, [BILLET, 'autre']), [BILLET]);
    assert.deepEqual(signalesTrouves(d, suivi, ['autre']), []);
    assert.deepEqual(signalesTrouves(d, { reussies: [{ id: mission.id }], enCours: null }, [BILLET]), []);
    assert.deepEqual(signalesTrouves(d, { reussies: [], enCours: { id: mission.id, etape: 0 } }, [BILLET]), [], 'mission en cours : le partage habituel');
    const ou = '0/bordeaux';
    const brut = avecTrouvesDAvance({ destination: 0 }, { moi: 'Léa', ids: [BILLET], ou });
    assert.deepEqual([brut.destination, lireTrouves(brut)], [0, { [`${ou}/${BILLET}`]: 'Léa' }]);
    assert.throws(() => avecTrouvesDAvance(brut, { moi: 'Tom', ids: [BILLET], ou }), RienAEcrire);
    assert.throws(() => avecTrouvesDAvance(null, { moi: 'Tom', ids: [], ou }), RienAEcrire);
    const plein = { trouves: Object.fromEntries(Array.from({ length: TROUVES_MAX }, (_, i) => [`${ou}/o${i}`, 'Léa'])) };
    assert.throws(() => avecTrouvesDAvance(plein, { moi: 'Tom', ids: [BILLET], ou }), RienAEcrire);
    // Chez Tom : dans son carnet, donc plus rien à signaler, et l'étape avance dès que la mission commence
    const carnet = recevoir({ lieux: [], objets: [], decouverts: [] }, { cles: Object.keys(lireTrouves(brut)), retires: [] }, [d]);
    assert.deepEqual(recusDe(carnet, d), [BILLET]);
    // La mission commence : Léa redit son billet, déjà connu, sans erreur ni doublon
    assert.throws(() => avecTrouvailles(brut, { rang: 1, etape: 0, moi: 'Léa', objets: [BILLET], ou }), RienAEcrire);
    assert.deepEqual(lireTrouvailles(brut, { rang: 1, etape: 0 }).objets, []);
});

test('src/main.js : Lou se tourne vers l’objet, le dit aux lecteurs d’écran, et le guidage n’y touche pas', () => {
    const main = lire('../src/main.js');
    const bloc = main.slice(main.indexOf('if (objet) {'), main.indexOf("const { vers, ...cote } = o.cible"));
    for (const attendu of ['coteVers(objet, objet)', 'monde.compagnon.montrer(vers)', 'annoncer(dite)', 'jeu.signal.dit(signal)']) assert.ok(bloc.includes(attendu), attendu);
    assert.match(main, /const objet = jeu\.signal\.aDire\(signal\);\n\s+if \(objet && jeu\.ecran\.aFaireCouvre\(aLEcran\(objet\)\)\) return;/, 'sur un téléphone, le bloc déplié couvrirait l’objet');
    assert.ok(!/guidage|jeu\.objectif\b|guider/.test(bloc));
});
