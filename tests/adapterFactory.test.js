'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { AdapterFactory } = require('../src/converters/adapterFactory');
const { JsonAdapter } = require('../src/converters/jsonAdapter');
const { ManualXmlAdapter } = require('../src/converters/manualXmlAdapter');
const { ManualYamlAdapter } = require('../src/converters/manualYamlAdapter');
const { LibraryXmlAdapter } = require('../src/converters/libraryXmlAdapter');
const { LibraryYamlAdapter } = require('../src/converters/libraryYamlAdapter');

const factory = new AdapterFactory();
const FORMATS = ['json', 'xml', 'yaml'];
const METHODS = ['manual', 'library'];
const example = (format) =>
    fs.readFileSync(path.join(__dirname, '..', 'examples', `bibliotheque.${format}`), 'utf8');
const read = (method, format, text) => factory.get(format, method).parse(text).model;
const convert = (method, source, target, text) =>
    factory.get(target, method).serialize(read(method, source, text));
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));

test('choisit l’adaptateur selon le format et la méthode', () => {
  assert.ok(factory.get('json', 'manual') instanceof JsonAdapter);
  assert.ok(factory.get('json', 'library') instanceof JsonAdapter);
  assert.ok(factory.get('xml', 'manual') instanceof ManualXmlAdapter);
  assert.ok(factory.get('yaml', 'manual') instanceof ManualYamlAdapter);
  assert.ok(factory.get('xml', 'library') instanceof LibraryXmlAdapter);
  assert.ok(factory.get('yaml', 'library') instanceof LibraryYamlAdapter);
});

test('refuse les formats et méthodes inconnus', () => {
  const invalid = [
    ['csv', 'manual'], ['__proto__', 'library'], ['JSON', 'manual'],
    ['json', 'auto'], ['json', undefined], ['xml', 'constructor'],
  ];
  for (const [format, method] of invalid) {
    assert.throws(() => factory.get(format, method), RangeError, `${format} ${method}`);
  }
});

for (const method of METHODS) {
  for (const source of FORMATS) {
    for (const target of FORMATS.filter((format) => format !== source)) {
      test(`${method} : convertit ${source} vers ${target} puis revient, sans différence`, () => {
        const original = read(method, source, example(source));
        const converted = convert(method, source, target, example(source));
        same(read(method, target, converted), original);
        same(read(method, source, convert(method, target, source, converted)), original);
      });
    }
  }

  test(`${method} : montre les changements de types après un passage par XML`, () => {
    const json = '{"a":{"n":25,"b":true,"z":null,"t":["x"]}}';
    same(read(method, 'xml', convert(method, 'json', 'xml', json)),
        { a: { n: '25', b: 'true', z: '', t: 'x' } });
    same(read(method, 'yaml', convert(method, 'json', 'yaml', json)), JSON.parse(json));
  });
}

test('les deux méthodes lisent les exemples de la même façon', () => {
  for (const format of FORMATS) {
    same(read('library', format, example(format)), read('manual', format, example(format)));
  }
});