import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { VOYAGE_DU_MARCHE, schema } from '../outils/schema.js';
import { APPARENCES, FORMES, LIMITES, lireVoyage } from '../src/logique/voyage.js';
import {
    OPTIONS_PAR_DEFAUT, cleLieu, clesDuVoyage, compteObjets, decouvrir, lireMemoire, memoireAEcrire, ramasser, ramassesDe, visiter,
} from '../src/logique/carnet.js';

const dossier = new URL('../src/scenes/', import.meta.url);
const SCENES = Object.fromEntries(readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => [d.name, JSON.parse(readFileSync(new URL(`${d.name}/plan.json`, dossier)))]));
const manifeste = JSON.parse(readFileSync(new URL('../public/navinum.json', import.meta.url)));
const fixture = (nom) => JSON.parse(readFileSync(new URL(`fixtures/${nom}.json`, import.meta.url)));
const PAR_DEFAUT = { destinations: manifeste.configSchema.properties.destinations.default, bandeau: true };
// Voyage du lot 1 (le voyage par défaut jusqu'à #493)
const MARCHE = { destinations: VOYAGE_DU_MARCHE, bandeau: true };
const lire = (config, signaler) => lireVoyage(config, SCENES, { parDefaut: 'marche', signaler });
const resume = (voyage) => voyage.map((d) => ({
    scene: d.scene.id, titre: d.titre, points: d.points.map((p) => `${p.type}@${p.emplacement ?? p.id}`),
}));

test('manifeste : configSchema à jour avec le catalogue, les formes et les apparences (node outils/schema.js)', () => {
    assert.deepEqual(manifeste.configSchema, schema({ ressources: manifeste.configSchema['x-navinum'].ressources }));
});

test('schéma : scène choisie dans le catalogue, emplacements « scène/emplacement » réservés au bon type, libellés de l’admin', () => {
    const { properties } = manifeste.configSchema;
    const destination = properties.destinations.items;
    // Marseille (#493), le marché et le village d'abord (lot 1, #387), puis les autres scènes par ordre alphabétique
    // (outils/schema.js)
    const ordre = ['marseille', 'marche', 'village'];
    const rang = (id) => ordre.indexOf(id) + 1 || 99;
    // Une scène en préparation (#551) n'est pas proposée
    const proposees = Object.keys(SCENES).filter((id) => !SCENES[id].enPreparation);
    assert.deepEqual(destination.properties.scene.enum, proposees.sort((a, b) => rang(a) - rang(b) || a.localeCompare(b)));
    assert.deepEqual(destination.properties.scene.options.enum_titles, destination.properties.scene.enum.map((id) => SCENES[id].titre));
    for (const [type, pour] of [['pnj', 'pnj'], ['objets', 'objet']]) {
        const champ = destination.properties[type].items.properties.emplacement;
        const attendus = destination.properties.scene.enum.flatMap((id) => SCENES[id].emplacements.filter((e) => e.pour.includes(pour))
            .map((e) => [`${id}/${e.id}`, `${SCENES[id].titre} · ${e.libelle}`]));
        assert.deepEqual(champ.enum, attendus.map(([v]) => v), type);
        assert.deepEqual(champ.options.enum_titles, attendus.map(([, l]) => l), type);
    }
    // Image de la médiathèque hors de tout oneOf : Navinum la vérifie et la change en adresse absolue
    assert.equal(destination.properties.objets.items.properties.image.format, 'navinum-media');
    assert.ok(!JSON.stringify(manifeste.configSchema).includes('oneOf'));
    assert.equal(destination.properties.pnj.maxItems, LIMITES.pnj);
    assert.equal(destination.properties.objets.maxItems, LIMITES.objets);
    assert.deepEqual(destination.properties.objets.items.properties.forme.enum, Object.keys(FORMES));
    assert.deepEqual(destination.properties.pnj.items.properties.apparence.enum, Object.keys(APPARENCES));
    assert.equal(properties.destinations.maxItems, LIMITES.destinations);
});

test('chaque forme a son dessin, chaque scène suivie d’une autre a un point de sortie', () => {
    for (const forme of Object.keys(FORMES)) {
        assert.ok(existsSync(new URL(`../public/images/${forme}.svg`, import.meta.url)), `${forme}.svg`);
    }
    for (const plan of Object.values(SCENES)) assert.ok(plan.sortie?.libelle, `${plan.id} : sortie`);
});

test('voyage du lot 1 (le marché, Rosa, les citrons et l’amphore, aux mêmes places)', () => {
    const messages = [];
    const voyage = lire(MARCHE, (m) => messages.push(m));
    assert.deepEqual(messages, []);
    assert.equal(voyage.length, 1);
    const [marche] = voyage;
    assert.equal(marche.titre, 'Le marché');
    assert.deepEqual(marche.points.map((p) => [p.id, p.type, p.x, p.z]),
        [['etal-poissons', 'pnj', -9, -0.4], ['devant-citrons', 'objet', 9, 2.4], ['pres-fontaine', 'objet', 3.2, -5.5]]);
    const rosa = marche.points[0].donnees;
    assert.equal(rosa.nom, 'Rosa');
    assert.equal(rosa.apparence, 'marchande');
    assert.equal(rosa.dialogue.length, 2);
    assert.match(rosa.dialogue[0].reponse, /sardines/);
    assert.deepEqual(marche.points.slice(1).map((p) => [p.forme, p.donnees.image]), [['cagette', null], ['amphore', null]]);
    // Une seule destination : pas de point de sortie
    assert.ok(!marche.points.some((p) => p.type === 'sortie'));
});

test('deux configurations d’exemple donnent deux voyages différents (scènes, nombre et place des PNJ et des objets)', () => {
    const messages = [];
    const a = lire(fixture('voyage-marche-village'), (m) => messages.push(m));
    const b = lire(fixture('voyage-village-seul'), (m) => messages.push(m));
    assert.deepEqual(messages, []);
    assert.deepEqual(resume(a), [
        { scene: 'marche', titre: 'Le marché du port', points: ['pnj@devant-olives', 'pnj@sous-arcade', 'objet@devant-epices', 'objet@pres-jarres', 'sortie@sortie'] },
        { scene: 'village', titre: 'Le village des pêcheurs', points: ['pnj@quai-barques', 'objet@pres-filets', 'objet@bout-ponton'] },
    ]);
    assert.deepEqual(resume(b), [{
        scene: 'village',
        titre: 'Le village côtier',
        points: ['pnj@porte-bleue', ...['bout-ponton', 'quai-barques', 'sous-olivier', 'pres-filets', 'barque-a-terre', 'pres-caisses'].map((e) => `objet@${e}`)],
    }]);
    assert.notDeepEqual(resume(a), resume(b));
    // Textes, apparences, formes et images de la configuration
    assert.equal(a[0].points[0].donnees.apparence, 'jeune');
    assert.equal(a[1].points[0].donnees.apparence, 'pecheur');
    assert.equal(a[0].points[2].donnees.image, '/medias/epices.webp');
    assert.equal(a[0].points[3].donnees.image, null);
    assert.equal(a[0].points.at(-1).libelle, 'Prendre le bateau');
    assert.deepEqual(b[0].points.slice(1).map((p) => p.forme), ['amphore', 'cagette', 'panier', 'filet', 'jarre', 'coquillage']);
});

test('un élément invalide est ignoré et signalé, sans faire planter le jeu', () => {
    const messages = [];
    const voyage = lire({
        destinations: [
            { scene: 'lune', titre: 'La Lune' },
            {
                scene: 'marche',
                pnj: [
                    { emplacement: 'nulle-part', nom: 'A' },
                    { emplacement: 'sous-arcade', nom: 'B', apparence: 'astronaute', choix: ['Oui', 7], reponses: ['Bien'] },
                    { emplacement: 'sous-arcade', nom: 'C' },
                ],
                objets: [
                    { emplacement: 'village/quai-barques', nom: 'Z', forme: 'amphore' },
                    { emplacement: 'marche/etal-poissons', nom: 'D', forme: 'amphore' },
                    { emplacement: 'bord-de-mer', nom: 'E', forme: 'soucoupe' },
                    { emplacement: 'pres-caisses', nom: '', forme: 'jarre', image: 'javascript:alert(1)' },
                    'pas un objet',
                ],
            },
            'pas une destination',
        ],
    }, (m) => messages.push(m));
    assert.equal(voyage.length, 1);
    assert.equal(voyage[0].titre, 'Le marché'); // titre vide : celui de la scène
    assert.deepEqual(voyage[0].points.map((p) => p.id), ['sous-arcade', 'pres-caisses']);
    const b = voyage[0].points[0].donnees;
    assert.equal(b.apparence, 'marchande');
    assert.deepEqual(b.dialogue, [{ choix: 'Oui', reponse: 'Bien' }]);
    const jarre = voyage[0].points[1].donnees;
    assert.equal(jarre.nom, 'Objet');
    assert.equal(jarre.image, null);
    assert.ok(messages.some((m) => m.includes('« lune » inconnue')));
    assert.ok(messages.some((m) => m.includes('apparence « astronaute »')));
    assert.ok(messages.some((m) => m.includes('déjà pris')));
    assert.ok(messages.some((m) => m.includes('soucoupe')));
    assert.ok(messages.some((m) => m.includes("n'accueille pas")));
    assert.ok(messages.some((m) => m.includes('« village/quai-barques » inconnu de la scène marche')));
});

/**
 * Grande scène d'essai (#488) : Marseille avec 42 emplacements pour PNJ et objets, sur une grille de 4 m, aux
 * identifiants aussi longs que les vrais (le pire cas pour la mémoire).
 */
const GRANDE = {
    ...SCENES.marseille,
    emplacements: Array.from({ length: 42 }, (_, n) => ({
        id: `emplacement-${n}-du-vieux-port`, libelle: `n° ${n}`, x: (n % 7) * 4, z: Math.floor(n / 7) * 4, angle: 0, pour: ['pnj', 'objet'],
    })),
};
const AVEC_GRANDE = { ...SCENES, marseille: GRANDE };

test('au plus 3 destinations, 16 PNJ et 24 objets (#488) ; sans destination valable, le marché vide', () => {
    const marche = { scene: 'marche', pnj: [], objets: [] };
    const messages = [];
    assert.equal(lire({ destinations: [marche, marche, marche, marche] }, (m) => messages.push(m)).length, 3);
    assert.ok(messages.some((m) => m.includes('au plus 3')));
    // Grande scène : 18 PNJ et 26 objets demandés, les suivants ignorés et signalés
    const ids = GRANDE.emplacements.map((e) => e.id);
    const [grande] = lireVoyage({ destinations: [{
        scene: 'marseille',
        pnj: ids.slice(0, 18).map((e) => ({ emplacement: e, nom: e })),
        objets: ids.slice(16).map((e) => ({ emplacement: e, nom: e, forme: 'jarre' })),
    }] }, AVEC_GRANDE, { parDefaut: 'marche', signaler: (m) => messages.push(m) });
    assert.equal(grande.points.filter((p) => p.type === 'pnj').length, LIMITES.pnj);
    assert.equal(grande.points.filter((p) => p.type === 'objet').length, LIMITES.objets);
    assert.ok(messages.some((m) => m.includes('au plus 16 PNJ')) && messages.some((m) => m.includes('au plus 24 objets')));
    // Petite scène : ses emplacements (un élément chacun) bornent le nombre d'éléments
    const emplacements = SCENES.marche.emplacements.filter((e) => e.pour.includes('objet')).map((e) => e.id);
    const plein = lire({ destinations: [{
        scene: 'marche',
        pnj: emplacements.slice(0, 5).map((e) => ({ emplacement: e, nom: e })),
        objets: emplacements.slice(5).concat(emplacements.slice(0, 5)).map((e) => ({ emplacement: e, nom: e, forme: 'jarre' })),
    }] });
    assert.equal(plein[0].points.filter((p) => p.type === 'pnj').length, 5);
    assert.equal(plein[0].points.length, emplacements.length);
    for (const config of [{}, null, { destinations: 'x' }, { destinations: [] }]) {
        const vide = lire(config);
        assert.deepEqual(resume(vide), [{ scene: 'marche', titre: 'Le marché', points: [] }]);
    }
});

test('mémoire du lot 1 (version 1) relue : lieu et objets du marché, reprise à la première destination', () => {
    const voyage = lire(MARCHE);
    const lu = lireMemoire({ version: 1, carnet: { lieux: ['marche'], objets: ['objet2', 'objet1', 'tresor'] }, options: { couleur: 5 } }, voyage);
    assert.deepEqual(lu.carnet, { lieux: ['0/marche'], objets: ['0/marche/devant-citrons', '0/marche/pres-fontaine'], decouverts: [] });
    assert.equal(lu.destination, 0);
    assert.equal(lu.options.couleur, 5);
    assert.deepEqual(ramassesDe(lu.carnet, voyage[0]), ['devant-citrons', 'pres-fontaine']);
    assert.equal(compteObjets(lu.carnet, voyage[0]), '2/2');
    // Le marché n'est plus la première destination : l'ancien carnet ne correspond plus à rien
    const ailleurs = lire(fixture('voyage-village-seul'));
    assert.deepEqual(lireMemoire({ version: 1, carnet: { lieux: ['marche'], objets: ['objet1'] } }, ailleurs).carnet, { lieux: [], objets: [], decouverts: [] });
});

test('mémoire : objets identifiés par destination et emplacement, ceux sortis de la configuration ignorés, reprise', () => {
    const voyage = lire(fixture('voyage-marche-village'));
    let carnet = { lieux: [], objets: [], decouverts: [] };
    carnet = visiter(visiter(carnet, voyage[1], voyage), voyage[0], voyage);
    carnet = ramasser(carnet, voyage[1], 'bout-ponton', voyage);
    carnet = ramasser(ramasser(carnet, voyage[0], 'pres-jarres', voyage), voyage[0], 'pres-jarres', voyage);
    assert.deepEqual(carnet, { lieux: ['0/marche', '1/village'], objets: ['0/marche/pres-jarres', '1/village/bout-ponton'], decouverts: [] });
    const ecrit = JSON.parse(JSON.stringify(memoireAEcrire({ carnet, destination: 1, options: OPTIONS_PAR_DEFAUT, voyage })));
    assert.equal(ecrit.version, 7);
    const ville = ecrit.villes['marche+village'];
    assert.deepEqual(lireMemoire(ecrit, voyage), { missions: { reussies: [], enCours: null }, carnet, destination: 1, options: OPTIONS_PAR_DEFAUT, dernierNiveau: null, carnetPartie: null, position: null, autresVilles: {} });
    // Version 4 (#484) : « Le compagnon parle de lui-même » gardé ; une valeur abîmée revient au défaut (vrai)
    const muet = JSON.parse(JSON.stringify(memoireAEcrire({ carnet, destination: 1, options: { ...OPTIONS_PAR_DEFAUT, parleSeul: false }, voyage })));
    assert.equal(lireMemoire(muet, voyage).options.parleSeul, false);
    assert.equal(lireMemoire({ ...muet, options: { parleSeul: 'non' } }, voyage).options.parleSeul, true);
    // Mémoire de la version 3 (#392, avant le compagnon) relue : missions gardées, le compagnon parle de lui-même
    const v3 = { ...ville, version: 3, options: { couleur: 5 } };
    const relu3 = lireMemoire(v3, voyage);
    assert.deepEqual(relu3.missions, lireMemoire(ecrit, voyage).missions);
    assert.equal(relu3.options.parleSeul, true);
    assert.equal(relu3.options.couleur, 5);
    assert.deepEqual(relu3.carnet, carnet);
    // Mémoire de la version 2 (#387, sans missions) relue telle quelle
    assert.deepEqual(lireMemoire({ ...ville, version: 2, missions: undefined }, voyage).carnet, carnet);
    // Objets sortis de la configuration, valeurs abîmées : ignorés
    const avec = (plus) => lireMemoire({ ...ecrit, villes: { 'marche+village': { ...ville, ...plus } } }, voyage);
    assert.deepEqual(avec({ carnet: { ...ville.carnet, objets: [...ville.carnet.objets, '0/village/bout-ponton', '9/x/y', 3] } }).carnet, carnet);
    for (const destination of [-1, '1', 2, null]) assert.equal(avec({ destination }).destination, 0);
    // Autre voyage (#694) : le sien commence, celui-ci est gardé tel quel
    const relu = lireMemoire(ecrit, lire(fixture('voyage-village-seul')));
    assert.deepEqual(relu.carnet, { lieux: [], objets: [], decouverts: [] });
    assert.deepEqual(relu.autresVilles, ecrit.villes);
});

test('carnet seul (sans mission) sous 4 Ko avec 3 destinations pleines (16 PNJ, 24 objets, #488) toutes visitées, tous les lieux découverts (#492)', () => {
    const ids = GRANDE.emplacements.map((e) => e.id);
    const destination = {
        scene: 'marseille',
        pnj: ids.slice(0, LIMITES.pnj).map((e) => ({ emplacement: e, nom: 'P' })),
        objets: ids.slice(LIMITES.pnj, LIMITES.pnj + LIMITES.objets).map((e) => ({ emplacement: e, nom: 'O', forme: 'coquillage' })),
    };
    const voyage = lireVoyage({ destinations: [destination, destination, destination] }, AVEC_GRANDE, { parDefaut: 'marche' });
    assert.equal(clesDuVoyage(voyage).objets.length, 3 * LIMITES.objets);
    let carnet = { lieux: [], objets: [] };
    for (const d of voyage) {
        carnet = visiter(carnet, d, voyage);
        for (const p of d.points.filter((x) => x.type === 'objet')) carnet = ramasser(carnet, d, p.id, voyage);
        carnet = decouvrir(carnet, d, d.scene.lieux.map((l) => l.id), voyage); // tous les lieux de la carte (#492)
    }
    assert.equal(carnet.objets.length, 3 * LIMITES.objets);
    assert.equal(carnet.decouverts.length, 3 * SCENES.marseille.lieux.length);
    assert.ok(carnet.lieux.includes(cleLieu(voyage[2])));
    const taille = new TextEncoder().encode(JSON.stringify(memoireAEcrire({ carnet, destination: 2, options: OPTIONS_PAR_DEFAUT, voyage }))).length;
    assert.ok(taille < 4096, `${taille} octets`);
});

test('schéma : compagnon de voyage (#484), présent et nommé « Lou » par défaut, nom de 1 à 20 caractères', () => {
    const { compagnon } = manifeste.configSchema.properties;
    assert.deepEqual(compagnon.default, { actif: true, nom: 'Lou' });
    assert.equal(compagnon.properties.actif.type, 'boolean');
    assert.equal(compagnon.properties.actif.default, true);
    assert.equal(compagnon.properties.nom.minLength, 1);
    assert.equal(compagnon.properties.nom.maxLength, 20);
    // Tout champ propre au jeu est rangé dans un onglet de l'admin (sinon Navinum refuse le manifeste)
    const ranges = manifeste.configSchema['x-navinum'].ui.onglets.flatMap((o) => o.champs);
    for (const champ of Object.keys(manifeste.configSchema.properties).filter((c) => c !== 'bandeau')) {
        assert.ok(ranges.includes(champ), `${champ} : dans un onglet`);
    }
});
