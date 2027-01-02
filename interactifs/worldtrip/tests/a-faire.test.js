/*
 * Objectif courant et ligne « À faire » (#690) : le vrai jeu de données est parcouru, toutes les villes, tous les niveaux, seul et à
 * plusieurs, en suivant seulement l'objectif.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireSuivi, missionAcceptee, missionAuPoint, missionReussie, etapeReussie, suiviDesOffres } from '../src/logique/missions.js';
import { LIGNE_MAX, aQui, detailDeLObjectif, monumentsRestants, objectifCourant, paroleDeLObjectif, paroleDuPartage, parleDeLObjectif } from '../src/logique/objectif.js';
import { REPLIQUES, tireur } from '../src/logique/repliques.js';
import { lireVoyage } from '../src/logique/voyage.js';
import { NIVEAUX, SCENES, configs, lire, parcours, partie } from './aide-parcours.js';

test('le jeu de données a toutes les grandes villes, à tous les niveaux', () => {
    for (const ville of ['bordeaux', 'la-rochelle', 'lyon', 'marseille', 'nantes', 'paris']) for (const n of ['lyon', 'paris'].includes(ville) ? [...NIVEAUX, 'troisieme'] : NIVEAUX) assert.ok(parcours.some((p) => p.nom.includes(`${ville}, ${n}`)), `${ville} ${n}`);
});

for (const { nom, d, equipe, niveau } of parcours) {
    test(`${nom} : suivre l’objectif finit toutes les missions dans l’ordre, puis les monuments ; chaque ligne se lit sans rien ouvrir`, () => {
        const p = partie(d, { equipe, niveau });
        const faites = [];
        const types = new Set();
        let avant = null;
        for (let tour = 0; tour < 200; tour++) {
            const o = p.objectif();
            types.add(o.type);
            assert.ok(o.texte && o.texte.length <= LIGNE_MAX, `« ${o.texte} » : ${o.texte.length} caractères`);
            assert.match(o.texte, /^(Va|Trouve|Cherche|Rapporte|Retourne|Montre|Réponds|Examine|Écoute|Aide|Raconte|Lis|Observe|Traverse|Découvre|Compte|Passe|Retrouve|Continue|Relis|Compare|Sépare|Rallume|Monte|Tout est fait)/, 'un verbe d’abord');
            assert.notEqual(o.cle, avant, `bloqué sur « ${o.texte} »`);
            avant = o.cle;
            const detail = detailDeLObjectif(o, d, p.suivi, null);
            assert.ok(detail.titre && detail.liste.filter((l) => l.etat === 'en-cours').length === (o.mission || o.pour ? 1 : 0));
            const parole = paroleDeLObjectif(o);
            if (parole) assert.ok(REPLIQUES[parole.situation], parole.situation);
            if (['libre', 'sortie'].includes(o.type)) break;
            if (o.type === 'offre') {
                assert.equal(o.mission, d.missions[faites.length], 'dans l’ordre de la configuration');
                assert.equal(missionAuPoint(d, o.cible, suiviDesOffres(p.suivi, equipe ? p.faites : null), p.ramasses).offre, o.mission, 'ce personnage la confie');
                p.aller(o.cible);
                p.suivi = missionAcceptee(p.suivi, o.mission);
            } else if (o.type === 'recherche') {
                const etape = o.mission.etapes[o.rang];
                if (o.cible) p.aller(o.cible);
                // Le bon objet, connu du serveur seul : ici, le plus proche de l'endroit dit, ou n'importe lequel
                const [objet] = d.points.filter((x) => x.type === 'objet' && !p.ramasses.includes(x.id))
                    .sort((a, b) => (o.cible ? Math.hypot(a.x - o.cible.x, a.z - o.cible.z) - Math.hypot(b.x - o.cible.x, b.z - o.cible.z) : 0));
                assert.ok(objet, `rien à ramasser : ${etape.consigne}`);
                p.aller(objet);
                p.ramasses = [...p.ramasses, objet.id];
            } else if (o.type === 'monument' || (o.type === 'voir' && o.cible.type === 'voir')) {
                p.aller(o.cible);
            } else {
                assert.deepEqual(missionAuPoint(d, o.cible, p.suivi, p.ramasses), { etape: o.rang, mission: o.mission }, 'l’étape se joue là');
                p.aller(o.cible);
                p.suivi = etapeReussie(p.suivi, '');
                if (p.suivi.enCours.etape === o.mission.etapes.length) {
                    faites.push(o.mission.id);
                    p.suivi = missionReussie(p.suivi);
                    p.faites = [...faites];
                }
            }
        }
        assert.deepEqual(faites, d.missions.map((m) => m.id));
        assert.ok(['libre', 'sortie'].includes(p.objectif().type) && !(d.plan.monuments?.length && !types.has('monument') && monumentsRestants(d, p.carnet).length));
    });
}

const bordeauxAu = (niveau) => lireVoyage(configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux')), SCENES, { niveau }).find((d) => d.scene.id === 'bordeaux');
const bordeaux = bordeauxAu('decouverte');

test('Bordeaux, Découverte : les lignes, moment par moment', () => {
    const p = partie(bordeaux);
    const [jules, delmas] = bordeaux.missions;
    const ligne = () => p.objectif().texte;
    assert.equal(ligne(), 'Va voir Jules · Esplanade des Quinconces');
    p.suivi = missionAcceptee(p.suivi, jules);
    assert.equal(ligne(), 'Trouve le billet de tramway · Place de la Bourse');
    assert.equal(p.objectif().cible.type, 'recherche');
    p.ramasses = ['arret-de-la-bourse'];
    assert.equal(ligne(), 'Rapporte le billet de tramway à Jules');
    p.suivi = etapeReussie(p.suivi, '');
    assert.equal(ligne(), 'Va voir les colonnes rostrales des Quinconces');
    p.aller(p.objectif().cible);
    assert.equal(ligne(), 'Réponds à Jules · Esplanade des Quinconces');
    p.suivi = missionReussie(etapeReussie(p.suivi, ''));
    assert.equal(p.objectif().mission, delmas);
    p.suivi = etapeReussie(missionAcceptee(p.suivi, delmas), '');
    assert.match(ligne(), /^Trouve la barrique de Firmin/);
    p.ramasses.push('devant-la-tonnellerie');
    assert.match(ligne(), /^Rapporte la barrique de Firmin à Monsieur Delmas/);
    assert.deepEqual(detailDeLObjectif(p.objectif(), bordeaux, p.suivi).liste.map((l) => l.etat), ['faite', 'en-cours', 'suivante']);
    p.suivi = missionReussie(p.suivi);
    p.suivi = missionAcceptee(p.suivi, p.objectif().mission);
    assert.equal(p.suivi.enCours.id, 'lever-de-rideau');
    assert.match(ligne(), /^Va voir le Grand-Théâtre/);
});

test('Bordeaux (#745) : le nord au premier niveau, le sud au second, sans repasser devant les Quinconces', () => {
    const { x, z } = bordeaux.points.find((q) => q.id === 'quinconces');
    const etapes = (niveau) => {
        const d = bordeauxAu(niveau);
        const la = (id) => (id ? d.points.find((q) => q.id === id) ?? d.plan.lieux.find((l) => l.id === id) : null);
        const lieux = d.missions.flatMap((m) => [la(m.pnj), ...m.etapes.flatMap((e) => [e.ouChercher, e.aVoir])]).filter(Boolean);
        return { missions: d.missions.map((m) => m.id), lieux: [d.scene.depart, ...lieux] };
    };
    const un = etapes('decouverte');
    assert.deepEqual(un.missions, ['premier-tramway-decouverte', 'chai-du-negociant', 'lever-de-rideau']);
    assert.ok(un.lieux.every((l) => l.z <= 10), 'tout est place de la Bourse ou au nord');
    const deux = etapes('explorateur');
    assert.deepEqual(deux.missions, ['gabarrier-decouverte', 'jambes-du-sonneur', 'cloche-de-la-ville']);
    assert.ok(deux.lieux.length > 4 && deux.lieux.every((l) => l.z >= 0 && Math.hypot(l.x - x, l.z - z) > 400), 'tout est au sud');
});

test('l’ordre est conseillé, pas imposé : une autre mission acceptée devient l’objectif ; un quartier fermé passe après', () => {
    const p = partie(bordeaux);
    const [jules, delmas] = bordeaux.missions;
    p.suivi = missionAcceptee(p.suivi, delmas);
    assert.equal(p.objectif().mission, delmas);
    p.suivi = missionReussie(p.suivi);
    assert.equal(p.objectif().mission, jules);
    p.suivi = lireSuivi(null, [bordeaux]);
    const chez = bordeaux.points.find((x) => x.id === jules.pnj);
    const ailleurs = { id: 'ouvert', polygone: [] };
    const ferme = { id: 'q', polygone: [[chez.x - 5, chez.z - 5], [chez.x + 5, chez.z - 5], [chez.x + 5, chez.z + 5], [chez.x - 5, chez.z + 5]] };
    assert.equal(p.objectif({ quartiers: [ailleurs, ferme], fermes: [ferme] }).mission, delmas);
});

test('après les missions : monuments, niveau suivant (bouton au leader), départ, et jamais de ligne vide', () => {
    const d = { ...bordeaux, missions: [], points: [] };
    const base = { destination: d, suivi: { reussies: [], enCours: null }, marques: { offres: new Set(), cible: null, recherche: null, voir: null } };
    const cailhau = { id: 'c', nom: 'La porte Cailhau', lieuNom: 'Porte Cailhau', x: 0, z: 0 };
    const suivant = { nom: 'Explorateur' };
    const o = (plus) => objectifCourant({ ...base, ...plus });
    assert.equal(o({ monument: { reste: 2, monument: cailhau }, suivant }).texte, 'Découvre la porte Cailhau');
    assert.equal(o({ monument: { reste: 2, monument: { ...cailhau, nom: `La ${'très '.repeat(12)}grande tour` } } }).texte, 'Découvre un monument · Porte Cailhau');
    assert.equal(o({ monument: { reste: 2, monument: null } }).cible, null);
    assert.equal(o({ suivant }).texte, 'Passe au niveau Explorateur');
    assert.match(o({ suivant, leader: false }).texte, /leader/);
    assert.equal(o({ destination: { ...d, points: [{ id: 'sortie', type: 'sortie', libelle: 'Prendre le bateau', x: 1, z: 1 }] } }).texte, 'Continue le voyage · Prendre le bateau');
    assert.equal(o({ objets: 1 }).texte, 'Il te reste 1 objet à trouver');
    assert.equal(o({}).texte, 'Tout est fait ici\u00a0: promène-toi\u00a0!', 'jamais « ! » seul sur sa ligne');
    // Un autre monument plus proche n'est pas un autre objectif : ni animation, ni annonce, à chaque pas
    assert.equal(o({ monument: { reste: 2, monument: cailhau } }).cle, o({ monument: { reste: 2, monument: { ...cailhau, id: 'd' } } }).cle);
});

test('configuration d’avant #690, sans `aChercher` ni `aVoir` : la ligne se lit, sans rien révéler ; `aVoir` absent de ce niveau ignoré', () => {
    const config = structuredClone(configs.find((c) => c.destinations.some((d) => d.scene === 'bordeaux')));
    for (const m of config.destinations.flatMap((d) => d.missions ?? [])) for (const e of m.etapes) { delete e.aChercher; delete e.aVoir; if (e.type !== 'collecte') delete e.ouChercher; }
    const d = lireVoyage(config, SCENES, { niveau: 'decouverte' }).find((x) => x.scene.id === 'bordeaux');
    const p = partie(d);
    p.suivi = missionAcceptee(p.suivi, d.missions[0]);
    assert.equal(p.objectif().texte, 'Cherche ce que Jules demande · Place de la Bourse');
    p.suivi = etapeReussie(missionAcceptee(p.suivi, d.missions[1]), '');
    assert.match(p.objectif().texte, /^Cherche ce que Monsieur Delmas demande/);
    // Élision (#767)
    const lignePour = (nom) => {
        p.suivi = etapeReussie(missionAcceptee(lireSuivi(null, [d]), d.missions[1]), '');
        const points = d.points.map((x) => (x.id === d.missions[1].pnj ? { ...x, donnees: { ...x.donnees, nom } } : x));
        return objectifCourant({ destination: { ...d, points }, suivi: p.suivi, marques: p.marques() }).texte;
    };
    assert.deepEqual(['Armand', 'Honoré', 'Le passeur', "L'officier de santé"].map(lignePour),
        ['Cherche ce qu’Armand demande', 'Cherche ce qu’Honoré demande', 'Cherche ce que le passeur demande', "Cherche ce que l'officier de santé demande"]);
    const dits = [];
    config.destinations.find((x) => x.scene === 'bordeaux').missions.find((m) => m.niveaux?.includes('decouverte')).etapes[1].aVoir = 'bordeaux/gare-d-orleans';
    lireVoyage(config, SCENES, { niveau: 'decouverte', signaler: (m) => dits.push(m) });
    assert.ok(dits.some((m) => m.includes('gare-d-orleans')), dits.join(' ; '));
    assert.deepEqual(["L'officier de santé", 'Le passeur', 'Les pêcheurs', 'Rosa', 'La marchande'].map(aQui), ["à l'officier de santé", 'au passeur', 'aux pêcheurs', 'à Rosa', 'à la marchande']);
});

test('toutes les villes (#767) : une étape de recherche nomme l’objet et dit où aller (flèche), à tous les niveaux', () => {
    for (const { nom, d } of parcours) for (const m of d.missions) for (const [i, e] of m.etapes.entries()) {
        if (e.type !== 'collecte' && !e.ouChercher && !e.aChercher) continue;
        assert.ok(e.aChercher && e.ouChercher, `${nom}, ${m.id}, étape ${i + 1}`);
    }
});

test('se répartir la recherche (#767) : à plusieurs, une fois par mission, selon les monuments restants et le ton', () => {
    const o = { type: 'recherche', mission: { id: 'cartes' }, quoi: 'la carte des fonds' };
    const dire = (objectif, plus, sobre) => {
        const p = paroleDuPartage(objectif, plus);
        return p && tireur().dire(p.situation, p.valeurs, { sobre });
    };
    assert.equal(dire(o, { presents: 2, monuments: true }), 'On se partage le travail ? Qui cherche la carte des fonds ? Qui va voir les monuments ?');
    assert.equal(dire(o, { presents: 8 }), 'Partez chacun de votre côté : le premier qui trouve la carte des fonds aide toute l’équipe !');
    for (const monuments of [true, false]) assert.equal(dire(o, { presents: 3, monuments }, true), 'Vous pouvez vous partager les recherches. Ce que l’un trouve compte pour tous.');
    assert.equal(dire({ ...o, quoi: null }, { presents: 2, monuments: true }), 'On se partage le travail ? Qui cherche ce qu’on nous demande ? Qui va voir les monuments ?');
    assert.equal(paroleDuPartage(o, { presents: 1 }), null, 'seul, ou resté seul');
    assert.equal(paroleDuPartage(o, { presents: 2, propose: 'cartes' }), null, 'déjà proposé pour cette mission');
    assert.ok(paroleDuPartage(o, { presents: 2, propose: 'autre' }));
    for (const type of ['voir', 'etape', 'rapport', 'offre', 'monument']) assert.equal(paroleDuPartage({ ...o, type }, { presents: 2 }), null, type);
    assert.ok(parleDeLObjectif('partageObjet'), 'la bulle part avec l’objectif');
});

test('branchements : une seule source, l’objectif courant ; annoncé une fois ; Lou se tait si on le lui demande', () => {
    const main = lire('../src/main.js');
    assert.match(main, /const cible = jeu\.objectif\?\.cible;/, 'but des cartes');
    assert.match(main, /choisirCible\(\{[^}]*objectif: jeu\.objectif/, '« Où aller ? »');
    assert.match(main, /principal: p\.id === but\?\.id/, 'repère');
    assert.equal(main.match(/nouvelObjectif\(/g).length, 1);
    assert.match(main, /if \(partage && jeu\.ecran\.aFaireOuvert\) return;/, 'le bloc déplié couvrirait la bulle (#767)');
    assert.match(main, /direCompagnon\(parole\.situation,.*spontanee: true, cadence: false/);
    assert.ok(!/annoncer\([^)]*consigne/.test(main), 'la consigne n’est plus annoncée à part');
    assert.match(lire('../src/styles.css'), /\.wt-jeu--reduit \.wt-mission--nouveau \{ animation: none; \}/);
});
