'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { ManualYamlAdapter } = require('../src/converters/manualYamlAdapter');
const { FormatError } = require('../src/converters/formatError');

const adapter = new ManualYamlAdapter();
const check = (yaml, expected) =>
  assert.strictEqual(JSON.stringify(adapter.parse(yaml).model), JSON.stringify(expected));
const refused = (error) =>
  error instanceof FormatError && error.format === 'YAML' && error.operation === 'parse';
const refuseAll = (sources) => {
  for (const yaml of sources) assert.throws(() => adapter.parse(yaml), refused, yaml);
};

test('lit objets et listes en blocs', () => {
  check('\uFEFFuser:\r\n  name: Amina\r\n  tags:\r\n    - a\r\n    - b', { user: { name: 'Amina', tags: ['a', 'b'] } });
  check('a:\n- 1\n- 2', { a: [1, 2] });
});

test('lit les listes d’objets et les listes imbriquées', () => {
  check('- nom: A\n  age: 1\n- nom: B', [{ nom: 'A', age: 1 }, { nom: 'B' }]);
  check('- - 1\n  - 2\n- 3', [[1, 2], 3]);
});

test('type les booléens, null et les nombres', () => {
  check('a: true\nb: false\nc: null\nd: ~\ne:\nf: 25\ng: -3.5\nh: 1e3',
    { a: true, b: false, c: null, d: null, e: null, f: 25, g: -3.5, h: 1000 });
});

test('conserve les chaînes', () => {
  check(String.raw`a: 001
b: yes
c: on
d: 2026-12-24
e: 'l''été'
f: "x\ny"
g: "25"
1: z`, { a: '001', b: 'yes', c: 'on', d: '2026-12-24', e: "l'été", f: 'x\ny', g: '25', 1: 'z' });
});

test('accepte ---, [], {} et signale les commentaires', () => {
  check('---\na: []\nb: {}', { a: [], b: {} });
  const document = adapter.parse('# c\na: 1 # d\nb: "#"');
  assert.strictEqual(document.model.b, '#');
  assert.strictEqual(document.notices.length, 1);
});

test('refuse les constructions non prises en charge', () => {
  refuseAll([
    '', '# seul', 'a: [1]', 'a: {b: 1}', 'a: &x 1', 'a: *x', 'a: !t 1', 'a: |\n  x',
    'a: >', '<<: *x', '%YAML 1.2\n---\na: 1', 'a: 1\n---\nb: 2',
  ]);
  assert.throws(() => adapter.parse('a: 1\nb: [2]'), /ligne 2/);
});

test('refuse les documents incohérents et les valeurs ambiguës', () => {
  refuseAll([
    'a: 1\na: 2', 'a:\n\tb: 1', 'a: "x', 'a: b: c', 'a: 1\n  b: 2', '- a\nb: 1',
    'a: True', 'a: NULL', 'a: 0x1A', 'a: +5', 'a: .5', 'a: .inf', 'a: .nan', 'a: 1e400',
  ]);
});

test('traite les clés sensibles comme des données', () => {
  const { model } = adapter.parse('__proto__:\n  polluted: true\nconstructor: 1');
  assert.deepStrictEqual(Object.keys(model), ['__proto__', 'constructor']);
  assert.strictEqual({}.polluted, undefined);
});

test('limite la profondeur à 100', () => {
  const objects = (n) => Array.from({ length: n }, (_, i) => `${' '.repeat(i)}a:`).join('\n') + ' 1';
  const lists = (n) => '- '.repeat(n) + '1';
  for (const build of [objects, lists]) {
    assert.doesNotThrow(() => adapter.parse(build(100)));
    assert.throws(() => adapter.parse(build(101)), refused);
  }
  refuseAll(['- '.repeat(100) + '[]']);
});

// --- Génération YAML ---

const { isDeepStrictEqual } = require('node:util');
const writes = (model, yaml) => assert.strictEqual(adapter.serialize(model), `${yaml}\n`);
const refusedWrite = (error) =>
  error instanceof FormatError && error.format === 'YAML' && error.operation === 'serialize';
const roundTrips = (model) => {
  const expected = JSON.parse(JSON.stringify(model));
  const back = adapter.parse(adapter.serialize(model)).model;
  assert.strictEqual(JSON.stringify(back), JSON.stringify(expected));
};

test('écrit objets et listes en blocs', () => {
  writes({ user: { name: 'Amina', tags: ['a', 'b'] } }, 'user:\n  name: Amina\n  tags:\n    - a\n    - b');
  writes([{ a: 1, b: null }, [true, 2]], '- a: 1\n  b: null\n- - true\n  - 2');
});

test('écrit les vides et les valeurs simples à la racine', () => {
  writes({ a: [], b: {} }, 'a: []\nb: {}');
  writes([], '[]');
  writes({}, '{}');
  writes(null, 'null');
  writes(-0, '0');
  writes('x', 'x');
});

test('met les chaînes ambiguës entre guillemets', () => {
  for (const text of ['', 'true', 'True', 'null', '~', 'yes', 'on', '25', '001', '2026-12-24', '.inf', '- a', 'a: b', 'a #b', ' a', 'a ', '[1]', '&x', '*x', '!t', '|', '<<', '---']) {
    writes(text, JSON.stringify(text));
  }
  writes({ 'true': '1', '<<': 'x' }, '"true": "1"\n"<<": x');
});

test('aller-retour : mêmes données et mêmes types', () => {
  roundTrips({ s: 'l’été "ici"\n\t\\ \u0000\u007F\u0085\u2028\uFEFF\uFFFF 😀', n: [0, -3.5, 1e21, 1e-7], t: [true, false, null] });
  roundTrips([[[]], [{}], { '': '', 'a: b': ['x', { y: [['z']] }], 1: 'un' }]);
});

test('conserve les clés sensibles', () => {
  const model = JSON.parse('{"__proto__":{"polluted":true},"constructor":1}');
  const back = adapter.parse(adapter.serialize(model)).model;
  assert.deepStrictEqual(Object.keys(back), ['__proto__', 'constructor']);
  assert.strictEqual({}.polluted, undefined);
  assert.ok(isDeepStrictEqual(Object.getPrototypeOf(back), null));
});

test('refuse les valeurs interdites et la profondeur excessive', () => {
  for (const model of [NaN, { a: Infinity }, { a: undefined }, new Date(), '\uD800', { '\uDC00': 1 }]) {
    assert.throws(() => adapter.serialize(model), refusedWrite);
  }
  const deep = (n) => JSON.parse('['.repeat(n) + ']'.repeat(n));
  assert.doesNotThrow(() => adapter.serialize(deep(100)));
  assert.throws(() => adapter.serialize(deep(101)), refusedWrite);
});
