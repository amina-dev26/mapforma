'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { AdapterFactory } = require('../src/converters/adapterFactory');
const { JsonAdapter } = require('../src/converters/jsonAdapter');
const { ManualXmlAdapter } = require('../src/converters/manualXmlAdapter');
const { ManualYamlAdapter } = require('../src/converters/manualYamlAdapter');

const factory = new AdapterFactory();
const FORMATS = ['json', 'xml', 'yaml'];
const example = (format) =>
  fs.readFileSync(path.join(__dirname, '..', 'examples', `bibliotheque.${format}`), 'utf8');
const read = (format, text) => factory.get(format, 'manual').parse(text).model;
const convert = (source, target, text) =>
  factory.get(target, 'manual').serialize(read(source, text));
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));

test('choisit l’adaptateur selon le format', () => {
  assert.ok(factory.get('json', 'manual') instanceof JsonAdapter);
  assert.ok(factory.get('json', 'library') instanceof JsonAdapter);
  assert.ok(factory.get('xml', 'manual') instanceof ManualXmlAdapter);
  assert.ok(factory.get('yaml', 'manual') instanceof ManualYamlAdapter);
});

test('refuse les formats et méthodes inconnus ou indisponibles', () => {
  const invalid = [['csv', 'manual'], ['__proto__', 'manual'], ['JSON', 'manual'], ['json', 'auto'], ['json', undefined]];
  for (const [format, method] of invalid) {
    assert.throws(() => factory.get(format, method), RangeError, `${format} ${method}`);
  }
  for (const format of ['xml', 'yaml']) {
    assert.throws(() => factory.get(format, 'library'), /pas encore disponible/);
  }
});

for (const source of FORMATS) {
  for (const target of FORMATS.filter((format) => format !== source)) {
    test(`convertit ${source} vers ${target} puis revient, sans différence sur l’exemple`, () => {
      const original = read(source, example(source));
      const converted = convert(source, target, example(source));
      same(read(target, converted), original);
      same(read(source, convert(target, source, converted)), original);
    });
  }
}

test('montre les changements de types après un passage par XML', () => {
  const json = '{"a":{"n":25,"b":true,"z":null,"t":["x"]}}';
  same(read('xml', convert('json', 'xml', json)), { a: { n: '25', b: 'true', z: '', t: 'x' } });
  same(read('yaml', convert('json', 'yaml', json)), JSON.parse(json));
});
