'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { LibraryYamlAdapter } = require('../src/converters/libraryYamlAdapter');

const notices = (text) => new LibraryYamlAdapter().parse(text).notices;

test('library YAML : signale les commentaires', () => {
    for (const text of ['# c\na: 1', 'a: 1 # c', 'a: | # c\n  x']) {
        assert.deepEqual(notices(text), ['Commentaires YAML ignorés.'], text);
    }
});

test('library YAML : un « # » dans une valeur n’est pas un commentaire', () => {
    for (const text of ['a: "#x"', 'a: x#y', 'a: |\n  # texte']) {
        assert.deepEqual(notices(text), [], text);
    }
});