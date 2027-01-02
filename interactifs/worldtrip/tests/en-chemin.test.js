/*
 * Parcours sans revenir sur ses pas (#759) : les monuments `enChemin` d'une mission se découvrent en allant voir le personnage qui la confie ; et un
 * but sans aucun chemin à pied (une autre rive) passe par le véhicule de la ville, monument compris.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suiteDeLaMission } from '../src/logique/annonces.js';
import { lireVehicule } from '../src/logique/ferry.js';
import { NOTE_VEHICULE, detailDeLObjectif, monumentsRestants, paroleDeLEtape, paroleDeLObjectif } from '../src/logique/objectif.js';
import { avecVehicule, mesureDuGain, suiviVehicule } from '../src/logique/vehicule-conseille.js';
import { lireVoyage } from '../src/logique/voyage.js';
import { obstaclesAuSol } from '../src/logique/deplacement.js';
import { indexer } from '../src/logique/grille.js';
import { chemin } from '../src/logique/trajet.js';
import { terrainsDe } from './aide-terrains.js';
import { SCENES, configs, partie, trajetsDe } from './aide-parcours.js';

const config = configs.find((c) => c.destinations.some((d) => d.scene === 'paris'));
const ville = (niveau, c = config, signaler = undefined) => lireVoyage(c, SCENES, { niveau, ...(signaler ? { signaler } : {}) })[0];
const paris = ville('decouverte');
const [fete, moyenAge] = paris.missions;
const apres = (p) => { p.suivi = { ...p.suivi, reussies: [{ id: fete.id, i: 0 }] }; return p; };

test('Paris, niveau 1 : après Félix, la tour de l’Horloge, la Sainte-Chapelle, l’Hôtel-Dieu, puis Augustine', () => {
    const p = apres(partie(paris));
    const o = p.objectif();
    assert.deepEqual([o.type, o.texte, o.cible.monument], ['monument', 'Découvre la tour de l\'Horloge', 'tour-de-l-horloge']);
    assert.equal(paroleDeLObjectif(o).situation, 'objectifMonument');
    const detail = detailDeLObjectif(o, paris, p.suivi, null);
    assert.equal(detail.note, 'En chemin vers Augustine, pour ta prochaine mission.');
    assert.deepEqual(detail.liste.map((l) => l.etat), ['faite', 'en-cours']);
    assert.equal(detail.liste[1].texte, 'Vrai ou faux Moyen Âge ? Avec Augustine', 'pas de virgule après un point d’interrogation');
    assert.deepEqual(suiteDeLaMission(o), { etiquette: 'Prochaine mission', titre: moyenAge.titre, texte: 'Va voir Augustine, marchande de fleurs. En chemin : la tour de l\'Horloge' });
    p.aller(o.cible);
    assert.equal(p.objectif().texte, 'Découvre la Sainte-Chapelle');
    assert.notEqual(p.objectif().cle, o.cle, 'un nouvel objectif : Lou le dit');
    p.aller(p.objectif().cible);
    assert.equal(p.objectif().texte, 'Découvre l\'Hôtel-Dieu');
    p.aller(p.objectif().cible);
    assert.deepEqual([p.objectif().type, p.objectif().mission], ['offre', moyenAge]);
});

test('pages déjà dans le carnet, quartier fermé, réglage absent ou lieu inconnu : droit au personnage', () => {
    const p = apres(partie(paris));
    for (const id of ['tour-de-l-horloge', 'palais-de-justice', 'hotel-dieu']) p.aller(paris.plan.lieux.find((l) => l.id === id));
    assert.equal(p.objectif().type, 'offre');
    const q = apres(partie(paris));
    const [ailleurs, ferme] = [{ id: 'x', polygone: [] }, { id: 'q', polygone: [[-300, -400], [-150, -400], [-150, -200], [-300, -200]] }];
    q.aller(paris.plan.lieux.find((l) => l.id === 'hotel-dieu'));
    assert.equal(q.objectif({ quartiers: [ailleurs, ferme], fermes: [ferme] }).type, 'offre');
    for (const valeur of [undefined, 'paris/pont-neuf', [], ['paris/nulle-part', 3, null]]) {
        const c = structuredClone(config);
        c.destinations[0].missions[1].enChemin = valeur;
        const messages = [];
        const d = ville('decouverte', c, (m) => messages.push(m));
        assert.equal(d.missions[1].enChemin, undefined);
        assert.equal(messages.length, Array.isArray(valeur) ? valeur.length : 0);
        assert.equal(apres(partie(d)).objectif().type, 'offre');
    }
});

test('Paris : chaque niveau découvre ses monuments dans le sens de la marche, le long de la Seine', () => {
    const nouveaux = (niveau) => {
        const d = ville(niveau);
        const p = partie(d, { niveau });
        const vus = [];
        const noter = () => vus.push(...p.carnet.decouverts.map((x) => x.split('/').at(-1)).filter((x) => !vus.includes(x)));
        noter();
        for (const { objectif: o } of trajetsDe({ d, niveau })) { if (/^monument/.test(o.cle)) break; p.aller(o.cible); noter(); }
        return vus;
    };
    assert.deepEqual(nouveaux('decouverte'), ['pont-neuf', 'tour-de-l-horloge', 'palais-de-justice', 'hotel-dieu', 'notre-dame']);
    assert.deepEqual(nouveaux('explorateur'), ['hotel-de-ville', 'tour-saint-jacques', 'place-du-chatelet']);
    assert.deepEqual(nouveaux('troisieme').filter((x) => /ruines|champ/.test(x)), ['ruines-des-tuileries', 'champ-de-mars']);
});

test('sans aucun chemin à pied : le bateau pour un monument aussi, sans dire que l’on peut marcher', () => {
    const d = ville('troisieme');
    const bateau = lireVehicule(d.plan, { niveau: 'troisieme' });
    const position = d.plan.lieux.find((l) => l.id === 'champ-de-mars');
    const { x, z } = d.plan.lieux.find((l) => l.id === 'tour-de-l-horloge');
    const objectif = { type: 'monument', cle: 'monument|8', action: 'Découvre la tour', texte: 'Découvre la tour', cible: { id: 'monument', type: 'monument', monument: 'tour', x, z, donnees: { nom: 'La tour' } } };
    const sans = { etat: 'sans', but: { x, z } };
    const suivi = suiviVehicule();
    const pas = (plus = {}) => suivi.pas({ objectif, position, vehicule: bateau, ...plus });
    assert.equal(pas(), null, 'on ne sait pas encore');
    assert.equal(pas({ guide: { etat: 'chemin', but: { x, z }, metres: 4000 } }), null, 'un monument qu’on peut atteindre à pied : jamais proposé');
    const trajet = pas({ guide: sans });
    assert.deepEqual([trajet.depuis.id, trajet.vers.id, trajet.sans], ['champ-de-mars', 'cite', true]);
    assert.equal(pas({ guide: { etat: 'attente', but: { x: 0, z: 0 } } }), trajet, 'le même, une fois la flèche tournée vers l’arrêt');
    const loin = { x: position.x - 200, z: position.z + 200 };
    assert.equal(pas({ position: loin }), null, 'loin de l’arrêt : le guide cherche de nouveau le but');
    const encore = pas({ position: loin, guide: sans });
    assert.equal(encore?.sans, true, 'toujours aucun chemin : de nouveau le bateau');
    assert.equal(pas({ position: loin, guide: { etat: 'attente', but: { x: 0, z: 0 } } }), encore, 'et il reste proposé à l’image suivante');
    const o = avecVehicule(objectif, trajet, bateau);
    const detail = detailDeLObjectif(o, d, { reussies: [], enCours: null });
    assert.match(detail.note, /^Descends .*\.$/);
    assert.ok(!detail.note.includes(NOTE_VEHICULE));
});

test('mission : proposé à vol d’oiseau, puis reproposé à celui qui s’en éloigne quand il n’y a pas de chemin ; la mesure le découvre aussi', () => {
    const d = ville('troisieme');
    const bateau = lireVehicule(d.plan, { niveau: 'troisieme' });
    const objectif = partie(d, { niveau: 'troisieme' }).objectif();
    const suivi = suiviVehicule();
    const { depart } = d.plan;
    const pas = (position, guide = null) => suivi.pas({ objectif, position, vehicule: bateau, guide });
    const trajet = pas(depart);
    assert.deepEqual([trajet.vers.id, trajet.sans], ['tuileries', undefined]);
    const loin = { x: depart.x + 60, z: depart.z - 60 };
    assert.equal(pas(loin), null, 'il marche');
    const { x, z } = objectif.cible;
    assert.equal(pas(loin, { etat: 'sans', but: { x, z } })?.sans, true, 'pas de chemin : de nouveau le bateau');
    const mur = [{ min: [-900, 0, -9000], max: [-890, 3, 9000] }];
    const mesure = mesureDuGain(trajet, objectif.cible);
    for (let i = 0; i < 50 && !trajet.sans; i++) mesure.pas({ obstacles: mur, limites: d.plan.limites, calcul: Infinity });
    assert.deepEqual([trajet.sans, mesure.metres], [true, null]);
});

test('descendu du bateau : le conseil s’efface, même s’il n’y avait aucun chemin à pied depuis le départ', () => {
    const d = ville('troisieme');
    const bateau = lireVehicule(d.plan, { niveau: 'troisieme' });
    const objectif = partie(d, { niveau: 'troisieme' }).objectif();
    const { x, z } = objectif.cible;
    const suivi = suiviVehicule();
    const pas = (position, plus = {}) => suivi.pas({ objectif, position, vehicule: bateau, ...plus });
    const trajet = pas(d.plan.depart, { guide: { etat: 'sans', but: { x, z } } });
    assert.deepEqual([trajet.vers.id, trajet.sans], ['tuileries', true]);
    assert.equal(pas(d.plan.depart, { libre: false }), null, 'à bord');
    const { arrivee } = trajet.vers;
    assert.equal(pas(arrivee), null, 'jamais « reprends le bateau » à celui qui vient d’en descendre');
    assert.equal(pas(arrivee, { guide: { etat: 'chemin', but: { x, z }, metres: 90 } }), null);
});

test('étape `passerPar` (#868) : la ligne mène au monument, puis au personnage ; jamais obligatoire ; un lieu inconnu est signalé', () => {
    const lyon = configs.find((c) => c.destinations.some((d) => d.scene === 'lyon'));
    const d = ville('explorateur', lyon);
    const [travail] = d.missions;
    const rang = travail.etapes.findIndex((e) => e.passerPar);
    const a = (v) => { const p = partie(v, { niveau: 'explorateur' }); p.suivi = { reussies: [], enCours: { id: travail.id, etape: rang, essais: [] } }; return p; };
    const p = a(d);
    const o = p.objectif();
    assert.deepEqual([o.type, o.texte, o.cible.monument, o.rang], ['monument', 'Découvre la colline de Fourvière', 'fourviere', rang]);
    assert.equal(paroleDeLObjectif(o).situation, 'objectifMonument');
    const detail = detailDeLObjectif(o, d, p.suivi, null);
    assert.deepEqual([detail.titre, detail.liste[rang]], [`${travail.titre} · étape ${rang + 1} sur 4`, { texte: 'Passe le pont et écoute Monsieur Vernay', etat: 'en-cours' }]);
    assert.equal(paroleDeLEtape(o).texte, travail.etapes[rang].replique, 'droit au personnage : sa réplique, comme d’habitude');
    p.aller(o.cible);
    assert.deepEqual([p.objectif().type, p.objectif().texte], ['etape', 'Passe le pont et écoute Monsieur Vernay']);
    assert.notEqual(p.objectif().cle, o.cle, 'un nouvel objectif : Lou le dit');
    const c = structuredClone(lyon);
    c.destinations[0].missions.find((m) => m.id === travail.id).etapes[rang].passerPar = 'lyon/nulle-part';
    const messages = [];
    const sans = ville('explorateur', c, (m) => messages.push(m));
    assert.equal(messages.length, 1);
    assert.equal(a(sans).objectif().type, 'etape');
});

test('Lyon : à chaque niveau, tous les monuments se découvrent pendant les missions, sans y revenir à la fin', () => {
    const lyon = configs.find((c) => c.destinations.some((d) => d.scene === 'lyon'));
    for (const niveau of ['decouverte', 'explorateur', 'troisieme']) {
        const d = ville(niveau, lyon);
        const obstacles = indexer(obstaclesAuSol([...d.plan.obstacles, ...terrainsDe(d.plan).obstacles, { nom: 'mer', mer: terrainsDe(d.plan).relief }]));
        const p = partie(d, { niveau });
        for (const { de, objectif: o } of trajetsDe({ d, niveau })) {
            if (o.cle.startsWith('monument')) break;
            for (const pas of [...(chemin(de, o.cible, { obstacles, limites: d.plan.limites, portee: 1.5 }) ?? []), o.cible]) p.aller(pas);
        }
        assert.equal(monumentsRestants(d, p.carnet).length, 0, niveau);
    }
});
