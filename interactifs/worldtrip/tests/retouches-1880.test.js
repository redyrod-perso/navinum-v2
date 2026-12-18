/*
 * Retouches de 1880 de la grande scène « Marseille vers 1880 » (#489) : outils/ign/1880.json, seule source des écarts
 * à l'IGN, appliqué par outils/ign/retouches.py (lu par terrain.py et le script Blender). Le fichier est vérifié ici
 * (règles, sources citées dans LICENCE-GRAPHISMES.md) ; le résultat des retouches l'est par Python, s'il est installé.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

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
    const regles = [...retouches.retirer, ...retouches.tissus, ...retouches.ajouter];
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
        assert.ok(r.zone || r.dans_bassin || r.pres_du_bassin, `${r.id} : aucune condition`);
    }
    // Un tissu reprend la zone d'une règle existante, ou donne son polygone
    for (const t of retouches.tissus) {
        if (typeof t.zone === 'string') assert.ok(retouches.retirer.some((r) => r.id === t.zone && r.zone), t.zone);
        assert.ok(t.facade.length >= 2 && t.rangees.length > 0 && t.toits.length > 0, t.id);
    }
});

test('1880.json : chaque source est du domaine public ou sous licence ouverte, et citée dans LICENCE-GRAPHISMES.md', () => {
    const sources = Object.values(retouches.sources);
    assert.ok(sources.length > 0);
    for (const s of sources) {
        assert.match(s.licence, /domaine public|Licence Ouverte/i, s.titre);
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
zone = next(x['zone'] for x in r.charger()['retirer'] if x['id'] == 'rive-nord-1943')
print(json.dumps({
    'bilan': bilan,
    'stable': a == b,
    'brut_intact': len(brut['quais']) > 0,
    'chevauchements': sum(1 for x in ajouts if grille.touche(x['emprise'])),
    'dans_l_eau': sum(1 for x in ajouts if any(r.dans(p[0], p[1], bassin) for p in x['emprise'])),
    'hors_zone': sum(1 for x in ajouts if not r.dans(*r.centre(x['emprise']), zone)),
    'hotel_de_ville': any(r.dans(-358, -135, x['emprise']) for x in gardes),
    'eglises_rive_nord': sum(1 for x in brut['batiments'] if x.get('nature') in ('Eglise', 'Chapelle') and len(x['emprise']) >= 3 and r.dans(*r.centre(x['emprise']), zone)),
    'eglises_gardees': sum(1 for x in gardes if x.get('nature') in ('Eglise', 'Chapelle') and r.dans(*r.centre(x['emprise']), zone)),
    'quais': len(a['quais']),
}))
`;
    const r = JSON.parse(execFileSync(python, ['-c', script], { encoding: 'utf8' }));
    assert.ok(r.stable, 'deux applications donnent le même extrait');
    assert.ok(r.brut_intact, "l'extrait d'origine n'est pas modifié");
    assert.ok(r.bilan['rive-nord-1943'] < -100, `bâtiments retirés : ${r.bilan['rive-nord-1943']}`);
    assert.ok(r.bilan['rive-nord-1880'] > 500, `parcelles ajoutées : ${r.bilan['rive-nord-1880']}`);
    assert.equal(r.chevauchements, 0, 'une parcelle chevauche un bâtiment gardé');
    assert.equal(r.dans_l_eau, 0, 'une parcelle est dans le bassin');
    assert.equal(r.hors_zone, 0, 'une parcelle sort de la zone reconstruite');
    assert.ok(r.hotel_de_ville, "l'hôtel de ville est gardé");
    assert.equal(r.eglises_gardees, r.eglises_rive_nord, 'les églises de la rive nord sont gardées');
    assert.equal(r.quais, 0, 'pontons de la plaisance retirés');
});
