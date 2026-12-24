'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { detectFormat } = require('../src/services/formatDetector');

const example = (format) =>
    fs.readFileSync(path.join(__dirname, '..', 'examples', `bibliotheque.${format}`), 'utf8');

for (const method of ['manual', 'library']) {
    test(`${method} : détecte les trois exemples`, () => {
        for (const format of ['json', 'xml', 'yaml']) {
            assert.deepEqual(detectFormat(example(format), method), { format, error: null });
        }
    });
}

test('un XML mal formé reste détecté comme XML, avec son erreur', () => {
    const result = detectFormat('<a><b></a>', 'manual');
    assert.equal(result.format, 'xml');
    assert.ok(result.error);
});

test('JSON passe avant YAML', () => {
    assert.equal(detectFormat('{"a": 1}', 'library').format, 'json');
});

test('les cas limites YAML sont détectés comme YAML', () => {
    assert.equal(detectFormat('{a: 1}', 'library').format, 'yaml');
    assert.equal(detectFormat('<<: x', 'library').format, 'yaml');
});

test('un texte vide ou simple n’est pas reconnu', () => {
    assert.equal(detectFormat('  \n', 'manual').format, null);
    assert.equal(detectFormat('bonjour', 'library').format, null);
});

test('une méthode inconnue est refusée', () => {
    assert.throws(() => detectFormat('a: 1', 'auto'), RangeError);
});