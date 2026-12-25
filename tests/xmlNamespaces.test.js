'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ManualXmlAdapter } = require('../src/converters/manualXmlAdapter');
const { LibraryXmlAdapter } = require('../src/converters/libraryXmlAdapter');

const adapters = [new ManualXmlAdapter(), new LibraryXmlAdapter()];

test('XML : accepte les préfixes déclarés', () => {
    const valid = [
        '<p:a xmlns:p="urn:x"/>',
        '<a xmlns:p="urn:x"><p:b p:c="1"/></a>',
        '<a xml:lang="fr"/>',
        '<a xmlns="urn:x"><b/></a>',
        '<a xmlns:p="urn:x">t <p:b/> u</a>',
    ];
    for (const adapter of adapters) {
        for (const xml of valid) assert.doesNotThrow(() => adapter.parse(xml), xml);
    }
});

test('XML : refuse les préfixes non déclarés', () => {
    const invalid = [
        '<p:a/>',
        '<a p:c="1"/>',
        '<a><b xmlns:p="urn:x"/><p:c/></a>',
        '<a>t <p:b/> u</a>',
        '<a xmlns:p=""/>',
        '<a:b:c xmlns:a="urn:x"/>',
    ];
    for (const adapter of adapters) {
        for (const xml of invalid) assert.throws(() => adapter.parse(xml), { format: 'XML' }, xml);
    }
});

test('vers XML : refuse une clé avec un préfixe non déclaré', () => {
    for (const adapter of adapters) {
        assert.throws(() => adapter.serialize({ 'p:a': 'x' }), /Préfixe non déclaré/);
    }
});