'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateXsd } = require('../src/services/xsdValidator');

const schema = (body) =>
    `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">${body}</xs:schema>`;
const XSD = schema('<xs:element name="age" type="xs:positiveInteger"/>');

async function assertRefused(xml, xsd, source) {
    const result = await validateXsd(xml, xsd);
    assert.equal(result.valid, false);
    assert.equal(result.errors[0].source, source);
    assert.ok(result.errors[0].message);
}

test('accepte un document conforme', async () => {
    assert.deepEqual(await validateXsd('<age>25</age>', XSD), { valid: true, errors: [] });
});

test('refuse une valeur non conforme', () => assertRefused('<age>abc</age>', XSD, 'xml'));

test('refuse un XML mal formé', () => assertRefused('<age>', XSD, 'xml'));

test('refuse une DTD', () => assertRefused('<!DOCTYPE age><age>1</age>', XSD, 'xml'));

test('refuse un schéma qui n’en est pas un', () => assertRefused('<age>1</age>', '<a/>', 'xsd'));

test('ne charge pas de schéma externe', () => assertRefused(
    '<age>1</age>',
    schema('<xs:include schemaLocation="package.json"/><xs:element name="age"/>'),
    'xsd',
));