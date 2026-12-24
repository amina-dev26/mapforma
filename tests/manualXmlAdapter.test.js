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