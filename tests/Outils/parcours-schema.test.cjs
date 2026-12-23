/*
 * Secrets masqués dans les vues JSON de l'admin (assets/admin/schema.js, #589) : mêmes formes de déclaration que le
 * serveur (tests/Unit/Service/ParcoursSchemaTest.php), une par test.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../../assets/admin/schema.js'), 'utf8');
const charger = import(`data:text/javascript,${encodeURIComponent(source)}`); // module ES, sans package.json à côté

for (const { nom, schema, config } of JSON.parse(fs.readFileSync(path.join(__dirname, '../Fixtures/parcours-schema.json'), 'utf8'))) {
    test(`secret masqué puis remis : ${nom}`, async () => {
        const { masquer, demasquer } = await charger;
        const masquee = masquer(schema, config);
        const texte = JSON.stringify(masquee);
        assert.ok(texte.includes('"•••"') && !texte.includes('"S"'), texte);
        assert.deepEqual(demasquer(schema, masquee, config), config);
    });
}

test('objet rendu en liste par PHP (clés « 0 », « 1 »…)', async () => {
    const { masquer } = await charger;
    const schema = { type: 'object', additionalProperties: { type: 'string', 'x-navinum': { secret: true } } };
    assert.deepEqual(masquer(schema, ['S']), ['•••']);
});

test('référence en boucle ou introuvable : valeur inchangée', async () => {
    const { masquer } = await charger;
    const schema = { type: 'object', properties: { a: { $ref: '#/definitions/x' }, b: { $ref: '#/definitions/absente' } }, definitions: { x: { $ref: '#/definitions/x' } } };
    assert.deepEqual(masquer(schema, { a: 1, b: { c: 2 }, constructor: 'x' }), { a: 1, b: { c: 2 }, constructor: 'x' });
});
