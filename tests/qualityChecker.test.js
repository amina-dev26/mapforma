'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkQuality, compareModels } = require('../src/services/qualityChecker');

test('JSON vers YAML : aucune perte avec les deux méthodes', () => {
    for (const method of ['manual', 'library']) {
        const result = checkQuality('{"a":{"n":25}}', 'json', 'yaml', method);
        assert.equal(result.semantic.equal, true);
        assert.equal(result.roundTrip.equal, true);
    }
});

test('JSON vers XML : signale les changements de types', () => {
    const json = '{"a":{"n":25,"b":true,"z":null,"t":["x"]}}';
    const result = checkQuality(json, 'json', 'xml', 'manual');
    const paths = ['$.a.n', '$.a.b', '$.a.z', '$.a.t'];
    assert.deepEqual(result.semantic.differences.map((d) => d.path), paths);
    assert.deepEqual(result.roundTrip.differences.map((d) => d.path), paths);
});

test('détecte un changement d’ordre', () => {
    assert.deepEqual(compareModels({ a: 1, b: 2 }, { b: 2, a: 1 }), [{ path: '$', kind: 'ordre' }]);
});

test('détecte les éléments absents et ajoutés', () => {
    assert.deepEqual(compareModels({ a: 1 }, { b: 1 }), [
        { path: '$.a', kind: 'absent' },
        { path: '$.b', kind: 'ajouté' },
    ]);
});

test('signale une source invalide', () => {
    assert.equal(checkQuality('{', 'json', 'yaml', 'manual').success, false);
});

test('JSON vers XML : un tableau à la racine est converti et la perte est signalée', () => {
    for (const method of ['manual', 'library']) {
        const result = checkQuality('[1,2]', 'json', 'xml', method);
        assert.equal(result.success, true);
        assert.match(result.output, /<root>/);
        const expected = [{ path: '$', kind: 'type', before: 'liste', after: 'objet' }];
        assert.deepEqual(result.semantic.differences, expected);
        assert.deepEqual(result.roundTrip.differences, expected);
    }
});

test('signale une conversion impossible', () => {
    for (const method of ['manual', 'library']) {
        const result = checkQuality('{"a b":1}', 'json', 'xml', method);
        assert.equal(result.success, false);
        assert.match(result.error, /Nom XML invalide/);
    }
});
test('reprend les notices de la source', () => {
    for (const method of ['manual', 'library']) {
        const result = checkQuality('<a><!-- note --><b>x</b></a>', 'xml', 'json', method);
        assert.deepEqual(result.notices, [{ origin: 'source', message: 'Commentaires XML ignorés.' }]);
    }
});

test('signale l’ajout de l’élément root', () => {
    for (const method of ['manual', 'library']) {
        const result = checkQuality('[1,2]', 'json', 'xml', method);
        assert.deepEqual(result.notices, [{ origin: 'conversion', message: 'Ajout d’un élément « root ».' }]);
    }
});