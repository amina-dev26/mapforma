'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { ManualXmlAdapter } = require('../src/converters/manualXmlAdapter');
const { FormatError } = require('../src/converters/formatError');

const adapter = new ManualXmlAdapter();
const json = (xml) => JSON.stringify(adapter.parse(xml).model);
const check = (xml, expected) => assert.strictEqual(json(xml), JSON.stringify(expected));
const refused = (error) =>
  error instanceof FormatError && error.format === 'XML' && error.operation === 'parse';
const chain = (n) => '<a>'.repeat(n) + 'x' + '</a>'.repeat(n);

test('lit texte, attributs et élément vide', () => {
  check('<?xml version="1.0"?>\n<p id="1">Oui</p>', { p: { '@id': '1', '#text': 'Oui' } });
  check('<a/>', { a: '' });
  check('<a x="1"></a>', { a: { '@x': '1' } });
  check('\uFEFF<a>  25 </a>', { a: '  25 ' });
});

test('regroupe les éléments répétés et ignore l’indentation', () => {
  check('<u>\r\n  <n>A</n>\r\n  <n>B</n>\r\n</u>', { u: { n: ['A', 'B'] } });
});

test('signale un ordre perdu entre éléments répétés', () => {
  assert.strictEqual(adapter.parse('<r><a/><b/><a/></r>').notices.length, 1);
  assert.strictEqual(adapter.parse('<r><a/><a/><b/></r>').notices.length, 0);
});

test('préserve l’ordre du contenu mixte', () => {
  check('<p>Bonjour <b>Amina</b> !</p>', { p: { '#mixed': ['Bonjour ', { b: 'Amina' }, ' !'] } });
});

test('conserve préfixes et xmlns', () => {
  check('<x:a xmlns:x="urn:t"><x:b/></x:a>', { 'x:a': { '@xmlns:x': 'urn:t', 'x:b': '' } });
});

test('décode les entités standards et numériques', () => {
  check('<a v="&quot;&#65;">&lt;&amp;&#x1F600;</a>', { a: { '@v': '"A', '#text': '<&😀' } });
});

test('signale commentaires, instructions et CDATA', () => {
  const document = adapter.parse('<!-- c --><a><?pi x?>1<![CDATA[<2>]]></a>');
  assert.strictEqual(document.model.a, '1<2>');
  assert.strictEqual(document.notices.length, 3);
});

test('refuse DTD et entités inconnues', () => {
  for (const xml of ['<!DOCTYPE a [<!ENTITY x SYSTEM "file:///c">]><a>&x;</a>', '<a>&nbsp;</a>']) {
    assert.throws(() => adapter.parse(xml), refused);
  }
});

test('refuse les documents mal formés', () => {
  const invalid = [
    '', 'texte', '<a>', '<a></b>', '<a/><b/>', '<a x="1" x="2"/>', '<a x=1/>',
    '<a x="<"/>', '<a x="1"y="2"/>', '<1a/>', '<a>&</a>', '<a>]]></a>',
    '<a><!-- -- --></a>', '<a>\u0001</a>', '<a>&#0;</a>', ' <?xml version="1.0"?><a/>',
  ];
  for (const xml of invalid) {
    assert.throws(() => adapter.parse(xml), refused, xml);
  }
});

test('indique la ligne et la colonne', () => {
  assert.throws(() => adapter.parse('<a>\n  <b></c>\n</a>'), /ligne 2, colonne 6/);
});

test('traite les clés sensibles comme des données', () => {
  const { model } = adapter.parse('<__proto__ constructor="1"><prototype/></__proto__>');
  assert.deepStrictEqual(Object.keys(model), ['__proto__']);
  assert.strictEqual({}.constructor, Object);
});

test('limite la profondeur du modèle à 100', () => {
  assert.doesNotThrow(() => adapter.parse(chain(100)));
  assert.throws(() => adapter.parse(chain(101)), refused);
  assert.throws(() => adapter.parse(chain(100000)), refused);
  // Une répétition ajoute un niveau (le tableau) au modèle.
  const repeated = '<a>'.repeat(99) + '<b><c/></b><b><c/></b>' + '</a>'.repeat(99);
  assert.throws(() => adapter.parse(repeated), refused);
});

// --- Génération XML ---

const { isDeepStrictEqual } = require('node:util');
const HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';
const writes = (model, xml) => assert.strictEqual(adapter.serialize(model), `${HEADER}${xml}\n`);
const refusedWrite = (error) =>
  error instanceof FormatError && error.format === 'XML' && error.operation === 'serialize';

test('applique les règles de racine', () => {
  writes({ user: { name: 'Amina' } }, '<user>\n  <name>Amina</name>\n</user>');
  writes({ a: 1, b: true }, '<root>\n  <a>1</a>\n  <b>true</b>\n</root>');
  writes({ user: ['A', 'B'] }, '<root>\n  <user>A</user>\n  <user>B</user>\n</root>');
  writes([1, [2]], '<root>\n  <item>1</item>\n  <item>\n    <item>2</item>\n  </item>\n</root>');
  writes(25, '<root>25</root>');
  for (const empty of [null, {}, [], '']) writes(empty, '<root/>');
});

test('écrit attributs, texte et contenu mixte sans indentation ajoutée', () => {
  writes({ p: { '@id': 1, '#text': 'Oui' } }, '<p id="1">Oui</p>');
  writes({ p: { '#mixed': ['Salut ', { b: 'A' }, ' !'] } }, '<p>Salut <b>A</b> !</p>');
});

test('échappe les caractères spéciaux', () => {
  writes(
    { a: { '@v': '"<&\n\t', '#text': '<&>\r' } },
    '<a v="&quot;&lt;&amp;&#10;&#9;">&lt;&amp;&gt;&#13;</a>',
  );
});

test('conserve les blancs seuls dans #mixed', () => {
  const model = { p: { '#mixed': [{ b: 'A' }, ' ', { i: 'B' }] } };
  writes(model, '<p><b>A</b>&#32;<i>B</i></p>');
  assert.ok(isDeepStrictEqual(adapter.parse(adapter.serialize(model)).model.p['#mixed'][1], ' '));
});

test('refuse noms, caractères et combinaisons interdits', () => {
  const invalid = [
    { 'a b': 1, c: 2 }, { a: { '1x': 1 } }, { a: '\u0001' }, { a: '\uD800' },
    { a: { '@id': null } }, { a: { '@id': {} } }, { a: { '#text': null } },
    { a: { '#text': 'x', b: 1 } }, { a: { '#text': 'x', b: [] } },
    { a: { '#mixed': 'x' } }, { a: { '#mixed': [25] } }, { a: { '#mixed': [null] } },
    { a: { '#mixed': [{ b: 1, i: 2 }] } }, { a: { '#mixed': [{ b: [1] }] } },
    { a: { '#mixed': [], b: 1 } },
  ];
  for (const model of invalid) {
    assert.throws(() => adapter.serialize(model), refusedWrite, JSON.stringify(model));
  }
});

test('applique les règles de nombres et de profondeur', () => {
  assert.throws(() => adapter.serialize({ a: NaN }), refusedWrite);
  assert.doesNotThrow(() => adapter.serialize(JSON.parse('{"a":'.repeat(100) + '1' + '}'.repeat(100))));
  assert.throws(() => adapter.serialize(JSON.parse('{"a":'.repeat(101) + '1' + '}'.repeat(101))), refusedWrite);
  // Chaque tableau imbriqué devient deux niveaux à la relecture : objet puis tableau.
  let deep = 1;
  for (let i = 0; i < 60; i += 1) deep = [deep, 1];
  assert.throws(() => adapter.serialize(deep), refusedWrite);
});

test('aller-retour identique pour un modèle issu du XML', () => {
  const sources = [
    '<a/>', '<a x="1&#10;2"> </a>', '<u><n>A</n><n/></u>', '<p>a <b>b</b> <i/></p>',
    '<p>&#32;<b/></p>', '<p><![CDATA[]]><b/></p>', '<x:a xmlns:x="urn:t"><x:b y="">  </x:b></x:a>',
    '<__proto__><constructor/></__proto__>',
  ];
  for (const source of sources) {
    const first = adapter.parse(source).model;
    const second = adapter.parse(adapter.serialize(first)).model;
    assert.ok(isDeepStrictEqual(first, second), source);
  }
});

test('documente les différences attendues pour un modèle issu du JSON', () => {
  const back = (model) => JSON.stringify(adapter.parse(adapter.serialize(model)).model);
  assert.strictEqual(back({ a: { n: 1, b: false, z: null } }), '{"a":{"n":"1","b":"false","z":""}}');
  assert.strictEqual(back({ a: { t: ['x'] } }), '{"a":{"t":"x"}}');
  assert.strictEqual(back([1]), '{"root":{"item":"1"}}');
  assert.strictEqual(back({ p: { '#mixed': ['a', 'b'] } }), '{"p":"ab"}');
});
