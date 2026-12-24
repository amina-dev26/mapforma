'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ManualYamlAdapter } = require('../src/converters/manualYamlAdapter');
const { LibraryYamlAdapter } = require('../src/converters/libraryYamlAdapter');

const manual = new ManualYamlAdapter();
const library = new LibraryYamlAdapter();
const plain = (model) => JSON.parse(JSON.stringify(model));
const read = (adapter, text) => plain(adapter.parse(text).model);

test('YAML : différences de lecture documentées', () => {
    const refusedByManual = [
        ['a: True', { a: true }], ['a: NULL', { a: null }], ['a: +5', { a: 5 }],
        ['a: .5', { a: 0.5 }], ['a: 0x1F', { a: 31 }], ['a: 0o17', { a: 15 }],
        ['<<: x', { '<<': 'x' }],
    ];
    for (const [text, expected] of refusedByManual) {
        assert.throws(() => manual.parse(text), { format: 'YAML' }, text);
        assert.deepEqual(read(library, text), expected, text);
    }
    assert.deepEqual(read(manual, 'a: 007'), { a: '007' });
    assert.deepEqual(read(library, 'a: 007'), { a: 7 });
});

test('YAML : chaque méthode relit le YAML généré par l’autre', () => {
    const values = ['007', '+5', '.5', '0x1F', '0o17', '1_000', '1e3', 'True', 'NULL',
        '~', 'yes', '<<', '.inf', '2026-01-01', ''];
    for (const value of values) {
        for (const model of [{ a: value }, { [value]: 'x' }]) {
            assert.deepEqual(read(library, manual.serialize(model)), model);
            assert.deepEqual(read(manual, library.serialize(model)), model);
        }
    }
});