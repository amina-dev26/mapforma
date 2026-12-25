'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { convert } = require('../src/services/conversionService');

test('convertit avec un mapping modifié, avec les deux méthodes', () => {
    for (const method of ['manual', 'library']) {
        const request = { text: '{"personne":{"nom":"Ali"}}', source: 'json', target: 'xml', method };
        const { rules } = convert(request);
        rules[1].targetPath = ['personne', 'prenom'];
        const result = convert({ ...request, rules });
        assert.match(result.output, /<prenom>Ali<\/prenom>/);
        assert.deepEqual(result.differences, []);
    }
});