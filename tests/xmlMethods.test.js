'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ManualXmlAdapter } = require('../src/converters/manualXmlAdapter');
const { LibraryXmlAdapter } = require('../src/converters/libraryXmlAdapter');

const manual = new ManualXmlAdapter();
const library = new LibraryXmlAdapter();
const example = fs.readFileSync(path.join(__dirname, '..', 'examples', 'bibliotheque.xml'), 'utf8');

test('XML : les deux analyseurs donnent le même modèle', () => {
  const documents = [
    example,
    '<a t="1&#10;2\n3">x<b/>&amp;<![CDATA[<y>]]><!--c-->z</a>',
    '<a>\r\n  <b>1</b>\r\n  <c/>\r\n  <b> </b>\r\n</a>',
    '<a>&#32;<b/></a>',
  ];
  for (const xml of documents) {
    assert.deepEqual(library.parse(xml).model, manual.parse(xml).model, xml);
  }
});

test('XML : les deux générateurs produisent des documents équivalents', () => {
  const models = [
    manual.parse(example).model,
    { a: { '@x': 'true', b: [1, null, ' '], c: { '#mixed': ['d', { e: 'f' }, ''] } } },
    [1, [2]],
  ];
  for (const model of models) {
    assert.deepEqual(
      manual.parse(library.serialize(model)).model,
      manual.parse(manual.serialize(model)).model,
    );
  }
});
test('XML : mêmes règles pour les déclarations et les instructions', () => {
  const valid = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a><?pi x?><?pi?></a>';
  assert.deepEqual(library.parse(valid).model, manual.parse(valid).model);

  const invalid = [
    '<?xml version="2.0"?><a/>', '<?xml version=1.0?><a/>', '<?xml version="1.0" bidon?><a/>',
    '<a><? ?></a>', '<a><?1x?></a>', '<a><?xml version="1.0"?></a>',
  ];
  for (const xml of invalid) {
    assert.throws(() => manual.parse(xml), { format: 'XML' }, xml);
    assert.throws(() => library.parse(xml), { format: 'XML' }, xml);
  }
});
