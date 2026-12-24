'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { isDeepStrictEqual } = require('node:util');
const { JsonAdapter } = require('../src/converters/jsonAdapter');
const { FormatError } = require('../src/converters/formatError');
const { ParsedDocument } = require('../src/converters/parsedDocument');

const adapter = new JsonAdapter();
const nested = (levels, leaf = '') => '['.repeat(levels) + leaf + ']'.repeat(levels);
const nestedObjects = (levels) => '{"a":'.repeat(levels) + '1' + '}'.repeat(levels);
const refused = (operation) => (error) =>
  error instanceof FormatError &&
  error.format === 'JSON' &&
  error.operation === operation &&
  error.message.length > 0;

test('accepte objet, tableau, valeurs simples et null', () => {
  for (const text of ['{"a":1}', '[1,2]', '"x"', '25', 'true', 'null']) {
    const document = adapter.parse(text);
    assert.ok(document instanceof ParsedDocument);
    assert.deepStrictEqual(document.notices, []);
    assert.strictEqual(JSON.stringify(document.model), text);
  }
});

test('refuse un texte vide ou invalide', () => {
  for (const text of ['', '   ', '{a:1}', '[1,]', undefined]) {
    assert.throws(() => adapter.parse(text), refused('parse'));
  }
});

test('retire le BOM', () => {
  assert.strictEqual(adapter.parse('\uFEFF{"a":1}').model.a, 1);
});

test('conserve les clés sensibles sans polluer Object.prototype', () => {
  const text = '{"__proto__":{"polluted":true},"constructor":1,"prototype":2}';
  const { model } = adapter.parse(text);
  assert.strictEqual(Object.getPrototypeOf(model), null);
  assert.deepStrictEqual(Object.keys(model), ['__proto__', 'constructor', 'prototype']);
  assert.strictEqual({}.polluted, undefined);
  assert.strictEqual(JSON.stringify(model), text);
  assert.ok(adapter.serialize(model).includes('__proto__'));
});

test('préserve @, #text, #mixed et l’ordre des tableaux', () => {
  const text = '{"p":{"@id":1,"#mixed":["a",{"b":"c"},"d"]},"q":{"#text":"e"}}';
  assert.strictEqual(JSON.stringify(adapter.parse(text).model), text);
});

test('accepte 100 niveaux et en refuse 101', () => {
  for (const build of [nested, (n) => nested(n, '1'), nestedObjects]) {
    assert.doesNotThrow(() => adapter.parse(build(100)));
    assert.doesNotThrow(() => adapter.serialize(JSON.parse(build(100))));
    assert.throws(() => adapter.parse(build(101)), refused('parse'));
    assert.throws(() => adapter.serialize(JSON.parse(build(101))), refused('serialize'));
  }
});

test('refuse les nombres non finis à l’analyse', () => {
  for (const text of ['1e400', '{"a":[-1e400]}']) {
    assert.throws(() => adapter.parse(text), refused('parse'));
  }
});

test('refuse les nombres non finis à la génération', () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(() => adapter.serialize({ a: [value] }), refused('serialize'));
  }
});

test('refuse les valeurs que JSON perdrait en silence', () => {
  for (const value of [undefined, () => 1, 10n, new Date(), new Array(1)]) {
    assert.throws(() => adapter.serialize({ a: value }), refused('serialize'));
  }
});

test('aller-retour : même sens après génération', () => {
  const first = adapter.parse('{ "b": [1, "1", true, null], "a": { "é": "x" } }').model;
  const second = adapter.parse(adapter.serialize(first)).model;
  assert.ok(isDeepStrictEqual(first, second));
});