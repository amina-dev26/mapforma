'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { LibraryYamlAdapter } = require('../src/converters/libraryYamlAdapter');
const { FormatError } = require('../src/converters/formatError');

const adapter = new LibraryYamlAdapter();
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
const check = (text, expected) => same(adapter.parse(text).model, expected);
const refused = (operation) => (error) =>
  error instanceof FormatError && error.format === 'YAML' && error.operation === operation;

test('bibliothèque YAML : blocs, collections en ligne et textes sur plusieurs lignes', () => {
  check('\uFEFFa: [1, 2]\nb: {c: d}\ne: |\n  x\n  y\n', { a: [1, 2], b: { c: 'd' }, e: 'x\ny\n' });
});

test('bibliothèque YAML : typage propre à la bibliothèque', () => {
  check('a: 001\nb: yes\nc: 2026-12-24\nd: True\ne: 0x1A', { a: 1, b: 'yes', c: '2026-12-24', d: true, e: 26 });
});

test('bibliothèque YAML : développe les alias et le signale', () => {
  const document = adapter.parse('a: &x [1]\nb: *x');
  same(document.model, { a: [1], b: [1] });
  assert.strictEqual(document.notices.length, 1);
});

test('bibliothèque YAML : refuse les documents interdits', () => {
  let bomb = 'a: &a [x,x,x,x,x,x,x,x,x,x]\n';
  let previous = 'a';
  for (const key of 'bcdefg') {
    bomb += `${key}: &${key} [${Array(10).fill(`*${previous}`)}]\n`;
    previous = key;
  }
  const invalid = [
    '', '# seul', 'a: 1\n---\nb: 2', 'a: 1\na: 2', 'a: [1', 'a: .inf', 'a: .nan',
    '&a [*a]', '!!binary aGk=', 'a: "\\uD800"', bomb,
  ];
  for (const text of invalid) {
    assert.throws(() => adapter.parse(text), refused('parse'), text.slice(0, 40));
  }
});

test('bibliothèque YAML : limite la profondeur à 100', () => {
  const nested = (n) => '['.repeat(n) + ']'.repeat(n);
  assert.doesNotThrow(() => adapter.parse(nested(100)));
  const filled = '['.repeat(100) + '1' + ']'.repeat(100);
  assert.doesNotThrow(() => adapter.parse(adapter.serialize(JSON.parse(filled))));
  assert.throws(() => adapter.parse(nested(5000)), refused('parse'));
  assert.throws(() => adapter.parse(nested(101)), refused('parse'));
});

test('bibliothèque YAML : aller-retour avec mêmes données et mêmes types', () => {
  const model = {
    s: ['', 'true', '001', 'null', 'a: b', 'x\ny', 'l’été 😀', '\u0085\u2028\uFEFF', 'long '.repeat(40)],
    n: [0, -3.5, 1e21, 1e-7, null, true],
    e: [{}, []],
  };
  same(adapter.parse(adapter.serialize(model)).model, model);
});

test('bibliothèque YAML : clés sensibles traitées comme des données', () => {
  const model = JSON.parse('{"__proto__":{"polluted":true},"constructor":1}');
  const back = adapter.parse(adapter.serialize(model)).model;
  assert.deepStrictEqual(Object.keys(back), ['__proto__', 'constructor']);
  assert.strictEqual({}.polluted, undefined);
});

test('bibliothèque YAML : refuse les valeurs interdites à la génération', () => {
  for (const model of [NaN, { a: undefined }, new Date(), '\uD800']) {
    assert.throws(() => adapter.serialize(model), refused('serialize'));
  }
});
