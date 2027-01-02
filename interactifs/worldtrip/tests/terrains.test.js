/*
 * Les terrains de chaque grande ville sont dans Git (#794), identiques à ceux que le manifeste publie : sans eux, les tests de
 * guidage, de caméra et de foule dans les vraies villes seraient ignorés en silence. Une ville nouvelle de src/scenes/ est vérifiée
 * sans rien ajouter. En CI, un terrain absent fait échouer ; ailleurs, le test est ignoré, avec la marche à suivre.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const racine = new URL('../', import.meta.url);
const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, racine), 'utf8'));
const { ressources } = lire('public/navinum.json').configSchema['x-navinum'];
const villes = readdirSync(new URL('src/scenes/', racine)).filter((id) => existsSync(new URL(`src/scenes/${id}/plan.json`, racine)))
    .map((id) => lire(`src/scenes/${id}/plan.json`)).filter((plan) => plan.quartiers);

test('les grandes villes sont trouvées', () => assert.ok(villes.length >= 5, `${villes.length} villes`));

for (const { id, quartiers } of villes) {
    const terrains = quartiers.map((q) => q.terrain);
    const absents = terrains.filter((t) => !existsSync(new URL(`ressources/${t}`, racine)));
    const aFaire = `${id} : ${absents.join(', ')} absent de interactifs/worldtrip/ressources/. Ville existante : git checkout -- ressources/terrains ; `
        + `ville nouvelle : python3 outils/ign/terrain.py ${id}, puis commiter le fichier (outils/README.md)`;

    test(`${id} : terrains dans Git, ceux que le manifeste publie`, { skip: !process.env.CI && absents.length > 0 && aFaire }, () => {
        assert.deepEqual(absents, [], aFaire);
        for (const terrain of terrains) {
            const empreinte = createHash('sha256').update(readFileSync(new URL(`ressources/${terrain}`, racine))).digest('hex');
            assert.equal(empreinte, ressources[terrain]?.sha256, `${terrain} n'est pas celui du manifeste : bin/publier-ressources interactifs/worldtrip, puis commiter le terrain et les manifestes`);
        }
    });
}
