'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { LibraryXmlAdapter } = require('../src/converters/libraryXmlAdapter');

const adapter = new LibraryXmlAdapter();
const model = (xml) => JSON.parse(JSON.stringify(adapter.parse(xml).model));

test('bibliothèque XML : texte, attributs et éléments répétés', () => {
  assert.deepEqual(model('<?xml version="1.0"?>\n<a id="007">\n  <b> 1 </b>\n  <b/>\n</a>\n'),
    { a: { '@id': '007', b: [' 1 ', ''] } });
});

test('bibliothèque XML : contenu mixte, CDATA et commentaires', () => {
  assert.deepEqual(model('<a>x<b/>y</a>'), { a: { '#mixed': ['x', { b: '' }, 'y'] } });
  assert.deepEqual(model('<a>1<!--c--><![CDATA[<&amp;>]]></a>'), { a: '1<&amp;>' });
});

test('bibliothèque XML : décode les entités une seule fois', () => {
  assert.deepEqual(model('<a t="&#65;\n&quot;">&amp;lt;&#x42;</a>'),
    { a: { '@t': 'A "', '#text': '&lt;B' } });
});

test('bibliothèque XML : refuse les documents interdits', () => {
  const invalid = [
    '', 'texte<a/>', '<a/>texte', '<a/><b/>', '<a></b>', '<a><b></a></b>',
    '<!DOCTYPE a><a/>', '<a>&</a>', '<a>&inconnue;</a>', '<a>&#0;</a>', '<a>]]></a>',
    '<a x="<"/>', '<a x="1" x="2"/>', '<a x="1"y="2"/>', '<a x=1/>', '<a x/>',
    '<a>\u0001</a>', '<a><!--a--b--></a>', '<1a/>', ' <?xml version="1.0"?><a/>',
    '<a><constructor/></a>', '<a><__proto__/></a>', '<a toString="1"/>', '<hasOwnProperty/>',
  ];
  for (const xml of invalid) {
    assert.throws(() => adapter.parse(xml), { format: 'XML' }, xml);
  }
});

test('bibliothèque XML : limite la profondeur', () => {
  const nested = (n) => `${'<a>'.repeat(n)}${'</a>'.repeat(n)}`;
  assert.doesNotThrow(() => adapter.parse(nested(100)));
  assert.throws(() => adapter.parse(nested(101)), { format: 'XML' });
});

const roundTrip = (value) => JSON.parse(JSON.stringify(adapter.parse(adapter.serialize(value)).model));

test('bibliothèque XML : aller-retour avec caractères spéciaux', () => {
  const source = {
    a: {
      '@t': '"<&>\n\t\r', '@u': 'true', b: [' ', '', '&lt;', ']]>'],
      c: { '#mixed': [' ', { d: 'x' }, '\r'] },
    },
  };
  assert.deepEqual(roundTrip(source), source);
});

test('bibliothèque XML : règles de racine et valeurs simples', () => {
  assert.deepEqual(roundTrip([1, true, null]), { root: { item: ['1', 'true', ''] } });
  assert.doesNotThrow(() => adapter.serialize(JSON.parse(`${'{"a":'.repeat(100)}1${'}'.repeat(100)}`)));
});

test('bibliothèque XML : refuse de générer un document interdit', () => {
  const invalid = [
    { '1a': 1 }, { a: '\u0001' }, { a: { '@x': null } }, { a: { '#text': 'x', b: 1 } },
    { a: { '#mixed': ['x'], b: 1 } }, { a: { '#mixed': [{ b: 1, c: 2 }] } },
    { a: { constructor: 1 } }, { a: { '@toString': 1 } }, JSON.parse('{"a":{"__proto__":1}}'),
  ];
  for (const value of invalid) {
    assert.throws(() => adapter.serialize(value), { format: 'XML' }, JSON.stringify(value));
  }
});
