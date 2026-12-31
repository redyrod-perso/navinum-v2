/*
 * Retouches de 1880 de la grande scène « Marseille vers 1880 » (#489) : outils/ign/1880.json, seule source des écarts
 * à l'IGN, appliqué par outils/ign/retouches.py (lu par terrain.py et le script Blender). Le fichier est vérifié ici
 * (règles, sources citées dans LICENCE-GRAPHISMES.md) ; le résultat des retouches l'est par Python, s'il est installé.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const ign = new URL('../outils/ign/', import.meta.url);
const retouches = JSON.parse(readFileSync(new URL('1880.json', ign)));
const licence = readFileSync(new URL('../LICENCE-GRAPHISMES.md', import.meta.url), 'utf8');

let python = null;
try {
    execFileSync('python3', ['--version']);
    python = 'python3';
} catch {
    python = null;
}

test('1880.json : chaque règle a un id unique, une raison et des sources déclarées', () => {
    const regles = [...retouches.retirer, ...retouches.tissus, ...retouches.ajouter, ...retouches.monuments, ...retouches.relief];
    const ids = regles.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length, `ids en double : ${ids}`);
    for (const r of regles) {
        assert.ok(r.raison && r.raison.length > 20, `${r.id} : raison manquante`);
        assert.ok(Array.isArray(r.sources) && r.sources.length > 0, `${r.id} : sources manquantes`);
        for (const s of r.sources) assert.ok(retouches.sources[s], `${r.id} : source inconnue ${s}`);
    }
    assert.ok(retouches.pontons.raison);
    // Une règle `retirer` a au moins une condition (sinon elle ôterait toute la ville)
    for (const r of retouches.retirer) {
        assert.ok(r.zone || r.dans_bassin || r.pres_du_bassin || r.hauteur_min, `${r.id} : aucune condition`);
    }
    // Une règle `relief` relève le sol d'une zone bornée (#512)
    for (const r of retouches.relief) {
        assert.ok(r.zone.length >= 3 && r.sol_min > 0 && r.sol_min < 5, `${r.id} : zone ou sol_min`);
    }
    // Un tissu reprend la zone d'une règle existante, ou donne son polygone
    for (const t of retouches.tissus) {
        if (typeof t.zone === 'string') assert.ok(retouches.retirer.some((r) => r.id === t.zone && r.zone), t.zone);
        assert.ok(t.facade.length >= 2 && t.rangees.length > 0 && t.toits.length > 0, t.id);
    }
});

test('1880.json : chaque source est du domaine public, sous licence ouverte ou seulement regardée, et citée dans LICENCE-GRAPHISMES.md', () => {
    const sources = Object.values(retouches.sources);
    assert.ok(sources.length > 0);
    for (const s of sources) {
        // CC BY-SA : seulement regardée ou lue pour un fait, jamais copiée (#833)
        assert.match(s.licence, /domaine public|Licence Ouverte|^CC BY-SA [\d.]+ \((faits seulement|référence seulement, aucune image copiée)\)$/i, s.titre);
        assert.ok(licence.includes(s.lien), `${s.lien} absent de LICENCE-GRAPHISMES.md`);
        assert.ok(licence.includes(s.titre), `« ${s.titre} » absent de LICENCE-GRAPHISMES.md`);
    }
});

test('retouches.py : rive nord de 1880 sans chevauchement, monuments gardés, résultat stable', { skip: !python && 'python3 absent' }, () => {
    // Le script Python vérifie l'extrait retouché et rend un bilan JSON (deux applications : même résultat)
    const script = `
import json, sys
sys.path.insert(0, ${JSON.stringify(new URL('.', ign).pathname)})
import retouches as r, terrain
brut, _ = terrain.charger(retouches=False)
a, bilan = r.appliquer(brut, r.charger())
b, _ = r.appliquer(brut, r.charger())
gardes = [x for x in a['batiments'] if not x.get('retouche') and len(x['emprise']) >= 3]
ajouts = [x for x in a['batiments'] if x.get('retouche')]
grille = r.Grille()
for x in gardes:
    grille.ajouter([tuple(p) for p in x['emprise']])
bassin = r.bassin_de(brut)
ret = r.charger()
zones = {x['id']: x['zone'] for x in ret['retirer'] if 'zone' in x}
zone_de = {t['id']: zones[t['zone']] if isinstance(t['zone'], str) else t['zone'] for t in ret['tissus']}
zone = zones['rive-nord-1943']
print(json.dumps({
    'bilan': bilan,
    'stable': a == b,
    'brut_intact': len(brut['quais']) > 0,
    'chevauchements': sum(1 for x in ajouts if grille.touche(x['emprise'])),
    'dans_l_eau': sum(1 for x in ajouts if any(r.dans(p[0], p[1], bassin) for p in x['emprise'])),
    'hors_zone': sum(1 for x in ajouts if x['retouche'] in zone_de and not r.dans(*r.centre(x['emprise']), zone_de[x['retouche']])),
    'hotel_de_ville': any(r.dans(-358, -135, x['emprise']) for x in a['batiments'] if x.get('monument') == 'hotel-de-ville'),
    'eglises_rive_nord': sum(1 for x in brut['batiments'] if x.get('nature') in ('Eglise', 'Chapelle') and len(x['emprise']) >= 3 and r.dans(*r.centre(x['emprise']), zone)),
    'eglises_gardees': sum(1 for x in gardes if x.get('nature') in ('Eglise', 'Chapelle') and r.dans(*r.centre(x['emprise']), zone)),
    'quais': len(a['quais']),
    'tours': [x['hauteur'] for x in gardes if (x.get('hauteur') or 0) >= 35 and x.get('nature') not in ('Eglise', 'Chapelle', 'Monument', 'Tour, donjon')],
    'palais_de_la_bourse': any(x.get('nature') == 'Monument' and r.dans(92, -108, x['emprise']) for x in gardes),
    'centre_bourse': any(r.dans(92, -300, x['emprise']) and not x.get('retouche') for x in a['batiments'] if len(x['emprise']) >= 3),
    'mucem': any(r.dans(-1075, -185, x['emprise']) for x in a['batiments'] if len(x['emprise']) >= 3),
}))
`;
    const r = JSON.parse(execFileSync(python, ['-c', script], { encoding: 'utf8' }));
    assert.ok(r.stable, 'deux applications donnent le même extrait');
    assert.ok(r.brut_intact, "l'extrait d'origine n'est pas modifié");
    assert.ok(r.bilan['rive-nord-1943'] < -100, `bâtiments retirés : ${r.bilan['rive-nord-1943']}`);
    assert.ok(r.bilan['rive-nord-1880'] > 500, `parcelles ajoutées : ${r.bilan['rive-nord-1880']}`);
    // Partie 2 : derrière la Bourse, J4, tours
    assert.ok(r.bilan['derriere-la-bourse'] < -20, `derrière la Bourse : ${r.bilan['derriere-la-bourse']}`);
    assert.ok(r.bilan['derriere-la-bourse-1880'] > 200, `maisons derrière la Bourse : ${r.bilan['derriere-la-bourse-1880']}`);
    assert.ok(!r.centre_bourse, 'le Centre Bourse est retiré');
    assert.ok(r.palais_de_la_bourse, 'le palais de la Bourse (1860) est gardé');
    assert.ok(!r.mucem, 'le Mucem est retiré');
    assert.deepEqual(r.tours, [], 'plus aucune maison de 35 m ou plus');
    assert.equal(r.chevauchements, 0, 'une parcelle chevauche un bâtiment gardé');
    assert.equal(r.dans_l_eau, 0, 'une parcelle est dans le bassin');
    assert.equal(r.hors_zone, 0, 'une parcelle sort de la zone reconstruite');
    assert.ok(r.hotel_de_ville, "l'hôtel de ville est gardé (refait à la main, #490)");
    assert.equal(r.eglises_gardees, r.eglises_rive_nord, 'les églises de la rive nord sont gardées');
    assert.equal(r.quais, 0, 'pontons de la plaisance retirés');
});

test('1880.json : noms de rues de 1880 posés sur des rues d\'aujourd\'hui qui existent (voies.json)', () => {
    const voies = new Set(JSON.parse(readFileSync(new URL('voies.json', ign))).voies.map((v) => v.nom));
    const { rues } = retouches;
    assert.ok(rues.raison && rues.sources.length > 0 && typeof rues.provisoire === 'boolean');
    for (const s of rues.sources) assert.ok(retouches.sources[s], `source inconnue ${s}`);
    const vus = new Set();
    for (const r of rues.noms) {
        assert.ok(r.nom && !vus.has(r.nom), `nom vide ou en double : ${r.nom}`);
        vus.add(r.nom);
        for (const n of [].concat(r.aujourdhui)) assert.ok(voies.has(n), `${r.nom} : rue d'aujourd'hui inconnue « ${n} »`);
        if (r.zone) assert.ok(r.zone.length >= 3, r.nom);
    }
});

test('retouches.py : rues de 1880 nommées, coupées sous les maisons ajoutées, Canebière arrêtée au cours Belsunce', { skip: !python && 'python3 absent' }, () => {
    const script = `
import json, sys
sys.path.insert(0, ${JSON.stringify(new URL('.', ign).pathname)})
import retouches as r, terrain
a, _ = terrain.charger()
ajouts = r.Grille()
for x in a['batiments']:
    if x.get('retouche'):
        ajouts.ajouter([tuple(p) for p in x['emprise']])
sous = 0
for rue in a['rues']:
    for l in rue['lignes']:
        for i in range(len(l) - 1):
            mx, mz = (l[i][0] + l[i + 1][0]) / 2, (l[i][1] + l[i + 1][1]) / 2
            if ajouts.touche([(mx - 0.2, mz - 0.2), (mx + 0.2, mz - 0.2), (mx + 0.2, mz + 0.2), (mx - 0.2, mz + 0.2)]):
                sous += 1
par_nom = {x['nom']: x for x in a['rues']}
xs = lambda n: [p[0] for l in par_nom[n]['lignes'] for p in l]
print(json.dumps({
    'noms': sorted(par_nom),
    'courtes': [x['nom'] for x in a['rues'] if any(len(l) < 2 for l in x['lignes'])],
    'provisoires': all(x['provisoire'] for x in a['rues']),
    'sous_une_maison': sous,
    'canebiere_max': max(xs('La Canebière')),
    'noailles_min': min(xs('Rue Noailles')),  # au morceau près (PAS_RUE = 4 m)
}))
`;
    const r = JSON.parse(execFileSync(python, ['-c', script], { encoding: 'utf8' }));
    const attendus = retouches.rues.noms.map((n) => n.nom);
    assert.ok(r.noms.length >= attendus.length - 2, `rues nommées : ${r.noms.length} sur ${attendus.length}`);
    for (const n of r.noms) assert.ok(attendus.includes(n), `nom absent de 1880.json : ${n}`);
    for (const n of ['Quai de la Fraternité', 'Quai du Port', 'Quai de Rive-Neuve', 'Grand-Rue', 'Rue du Panier']) {
        assert.ok(r.noms.includes(n), `${n} manque`);
    }
    assert.deepEqual(r.courtes, []);
    assert.ok(r.provisoires, 'sans réponse du musée, tous les noms sont provisoires');
    assert.equal(r.sous_une_maison, 0, 'un morceau de rue passe sous une maison ajoutée');
    assert.ok(r.canebiere_max <= 273 + 4, `la Canebière de 1880 dépasse le cours Belsunce : ${r.canebiere_max}`);
    assert.ok(r.noailles_min >= 273 - 4, `la rue Noailles commence avant le cours Saint-Louis : ${r.noailles_min}`);
});

test('1880.json : chaque monument fait à la main a son script, une zone, des pièces et des murs valides (#490)', () => {
    assert.ok(retouches.monuments.length >= 5);
    for (const m of retouches.monuments) {
        assert.ok(m.nom && /^[a-z_]+$/.test(m.script), `${m.id} : nom ou script`);
        assert.ok(existsSync(new URL(`../outils/blender/monuments/${m.script}.py`, import.meta.url)), `${m.id} : ${m.script}.py absent`);
        if (m.lointain) {
            // Hors de la zone (Notre-Dame-de-la-Garde) : ni bâtiment retiré ni obstacle, une position et un sol
            const { x, z, sol } = m.lointain;
            assert.ok(!m.retirer && !m.pieces && !m.murs, `${m.id} : un monument lointain ne touche pas l'extrait`);
            assert.ok([x, z, sol].every(Number.isFinite) && Math.hypot(x, z) > 800, `${m.id} : position lointaine`);
            continue;
        }
        assert.ok(m.retirer?.zone?.length >= 3, `${m.id} : zone à retirer`);
        assert.ok(m.pieces.length > 0, `${m.id} : aucune pièce`);
        const ids = [...m.pieces, ...(m.murs ?? [])].map((p) => p.id);
        assert.equal(new Set(ids).size, ids.length, `${m.id} : pièces en double`);
        for (const p of m.pieces) assert.ok(p.emprise.length >= 3 && p.hauteur > 0, `${m.id}/${p.id}`);
        for (const mur of m.murs ?? []) assert.ok(mur.ligne.length >= 2 && mur.epaisseur > 0 && mur.hauteur > 0, `${m.id}/${mur.id}`);
    }
});

test('retouches.py : monuments faits à la main à la place des bâtiments IGN de leur emprise (#490)', { skip: !python && 'python3 absent' }, () => {
    const script = `
import json, sys
sys.path.insert(0, ${JSON.stringify(new URL('.', ign).pathname)})
import retouches as r, terrain
brut, _ = terrain.charger(retouches=False)
a, bilan = r.appliquer(brut, r.charger())
mons = {m['id']: m for m in r.charger()['monuments']}
pieces = [x for x in a['batiments'] if x.get('monument')]
autres = [x for x in a['batiments'] if not x.get('monument') and len(x['emprise']) >= 3]
grille = r.Grille()
for x in autres:
    grille.ajouter([tuple(p) for p in x['emprise']])
fort = mons['fort-saint-jean']
dans_fort = [r.centre(x['emprise']) for x in autres if r.dans(*r.centre(x['emprise']), fort['retirer']['zone'])]
murs = [m for m in fort['murs']]
print(json.dumps({
    'bilan': bilan,
    'extrait': [(m['id'], m['script'], len(m.get('pieces', []))) for m in a['monuments']],
    'pieces': {i: sum(1 for x in pieces if x['monument'] == i) for i in mons},
    'attendu': {i: len(m.get('pieces', [])) + sum(len(w['ligne']) - 1 for w in m.get('murs', [])) for i, m in mons.items()},
    'chevauchements': [x['piece'] for x in pieces if grille.touche(x['emprise'])],
    'dans_fort': dans_fort,
    'vieille_major': any(r.dans(-730, -484, x['emprise']) for x in autres),
    'major': {x['piece']: x['emprise'] for x in pieces if x['monument'] == 'chantier-de-la-major'}.keys().__len__(),
    'consigne_ign': any(r.dans(-890, -45, x['emprise']) for x in autres),
    'lointain': [m.get('lointain') for m in a['monuments'] if m['id'] == 'notre-dame-de-la-garde'],
    'fanal': any(r.dans(-1066, -60, x['emprise']) for x in pieces if x['piece'] == 'tour-du-fanal'),
    'murs_couverts': all(any(r.dans((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, x['emprise']) for x in pieces)
                         for w in murs for p, q in zip(w['ligne'], w['ligne'][1:])),
    'orientees': all(sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(e, e[1:] + e[:1])) < 0
                     for e in (x['emprise'] for x in pieces if x['piece'] not in [p['id'] for m in mons.values() for p in m.get('pieces', [])])),
}))
`;
    const r = JSON.parse(execFileSync(python, ['-c', script], { encoding: 'utf8' }));
    assert.deepEqual(r.extrait, [['fort-saint-jean', 'fort_saint_jean', 3], ['hotel-de-ville', 'hotel_de_ville', 1],
        ['consigne-sanitaire', 'consigne_sanitaire', 2], ['chantier-de-la-major', 'chantier_de_la_major', 6],
        ['notre-dame-de-la-garde', 'notre_dame_de_la_garde', 0], ['tour-des-trinitaires', 'tour_des_trinitaires', 1],
        ['ouvrage-du-fort-saint-nicolas', 'ouvrage_du_fort_saint_nicolas', 2]]);
    assert.deepEqual(r.pieces, r.attendu, 'une pièce par emprise, un rectangle par segment de mur');
    // Le rocher du fort : tours, passerelle et bâtiments d'aujourd'hui retirés, seule la commanderie reste
    assert.ok(r.bilan['fort-saint-jean'] <= -10, `fort : ${r.bilan['fort-saint-jean']}`);
    assert.equal(r.bilan['hotel-de-ville'], -1, "l'hôtel de ville de l'IGN laisse la place au monument");
    assert.equal(r.dans_fort.length, 1, `restent dans le fort : ${JSON.stringify(r.dans_fort)}`);
    assert.ok(r.fanal, 'tour du Fanal à la pointe ouest');
    // La Major : la cathédrale d'aujourd'hui (4 bâtiments IGN) devient le chantier ; la Vieille Major reste
    assert.equal(r.bilan['chantier-de-la-major'], -4, `Major : ${r.bilan['chantier-de-la-major']}`);
    assert.equal(r.major, 6);
    assert.ok(r.vieille_major, 'la Vieille Major est gardée');
    // La Consigne de l'IGN (retirée avec la rive nord de 1943) est remplacée par la Consigne faite à la main
    assert.ok(!r.consigne_ign, "un bâtiment de l'IGN reste sous la Consigne");
    assert.deepEqual(r.lointain, [{ x: -247, z: 1239, sol: 150 }], 'Notre-Dame-de-la-Garde : lointain gardé dans l’extrait');
    assert.deepEqual(r.chevauchements, [], 'une pièce de monument chevauche un bâtiment gardé');
    assert.ok(r.murs_couverts, 'chaque segment de rempart est un obstacle');
    assert.ok(r.orientees, 'rectangles des murs orientés comme les emprises');
});

test('#833 : tour des Trinitaires et ouvrage du fort Saint-Nicolas faits à la main, palais de la Bourse dessiné une seule fois', { skip: !python && 'python3 absent' }, () => {
    const script = `
import importlib, json, sys
sys.path[:0] = [${JSON.stringify(new URL('.', ign).pathname)}, ${JSON.stringify(new URL('../blender/monuments/', ign).pathname)}]
import villes
villes.choisir('marseille')
import retouches as r, terrain
d, _ = terrain.charger()

class Atelier:
    def __init__(s, m, detail):
        s.monument, s.detail, s.triangles, s.y, s.matieres = m, detail, 0, [], set()
    def rgb(s, h, f=1.0):
        return tuple(int(h[i:i + 2], 16) / 255 * f for i in (1, 3, 5)) + (1.0,)
    def sol(s, x, z):
        return max(terrain.altitude(d['relief'], x, z), terrain.SOL_MIN)
    def ajouter(s, matiere, couleur, sommets, faces, uvs=None):
        s.triangles += sum(len(x) - 2 for x in faces)
        s.y += [p[1] for p in sommets]
        s.matieres.add(matiere)

res = {}
for m in d['monuments']:
    if m['id'] in ('tour-des-trinitaires', 'ouvrage-du-fort-saint-nicolas'):
        script = importlib.import_module(m['script'])
        for detail in (True, False):
            a = Atelier(m, detail)
            script.construire(a)
            res[m['id'] + ('' if detail else '-allege')] = dict(triangles=a.triangles, haut=max(a.y), textures=set(script.TEXTURES) >= a.matieres - {'couleurs'})
def la(x, z):
    return [b.get('piece') or b.get('nature') for b in d['batiments'] if len(b['emprise']) > 2 and r.dans(x, z, b['emprise'])]
print(json.dumps(dict(res=res, tour=la(-470, -605), haute=la(-875, 361), basse=la(-864, 351), bourse=la(93, -108))))
`;
    const { res, ...lieux } = JSON.parse(execFileSync(python, ['-c', script], { encoding: 'utf8' }));
    // Un seul volume à chaque endroit : le bâtiment ordinaire de l'IGN a laissé la place
    assert.deepEqual(lieux, { tour: ['tour'], haute: ['plate-forme'], basse: ['terrasse'], bourse: ['Monument'] });
    // Altitudes des sommets : relevé LiDAR HD de l'IGN
    for (const [id, haut] of [['tour-des-trinitaires', 40.7], ['ouvrage-du-fort-saint-nicolas', 30.6]]) {
        const [detaille, allege] = [res[id], res[`${id}-allege`]];
        assert.ok(Math.abs(detaille.haut - haut) < 0.3 && Math.abs(allege.haut - detaille.haut) < 0.1, `${id} : ${detaille.haut} et ${allege.haut} m`);
        assert.ok(detaille.triangles < 2000 && allege.triangles < 80, `${id} : ${detaille.triangles} et ${allege.triangles} triangles`);
        assert.ok(detaille.textures, `${id} : matière sans texture`);
    }
});
