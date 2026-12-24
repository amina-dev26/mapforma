'use strict';

const yaml = require('js-yaml');
const { isDeepStrictEqual } = require('node:util');
const { FormatError } = require('./formatError');
const { ParsedDocument } = require('./parsedDocument');
const { JsonAdapter, MAX_DEPTH } = require('./jsonAdapter');

const MAX_VALUES = 100000;
const jsonAdapter = new JsonAdapter();

// Parcourt les données telles qu'elles seront copiées, alias développés.
// La limite arrête les « bombes » d'alias et la profondeur arrête les cycles.
function inspect(data, fail) {
  const seen = new Set();
  let count = 0;
  let shared = false;
  const checkText = (text) => {
    if (/[\uD800-\uDFFF]/u.test(text)) fail('Caractère Unicode isolé (surrogate) refusé.');
  };
  const visit = (value, depth) => {
    count += 1;
    if (count > MAX_VALUES) fail(`Plus de ${MAX_VALUES} valeurs (alias développés).`);
    if (typeof value === 'string') checkText(value);
    if (value === null || typeof value !== 'object') return;
    if (depth >= MAX_DEPTH) fail(`Profondeur maximale de ${MAX_DEPTH} niveaux dépassée.`);
    if (seen.has(value)) shared = true;
    seen.add(value);
    for (const [key, child] of Object.entries(value)) {
      checkText(key);
      visit(child, depth + 1);
    }
  };
  visit(data, 0);
  return shared;
}

// Contrôles communs, puis copie dans le modèle intermédiaire.
function toModel(data, operation) {
  const fail = (message) => {
    throw new FormatError('YAML', operation, message);
  };
  const shared = inspect(data, fail);
  try {
    return { model: jsonAdapter.parse(jsonAdapter.serialize(data)).model, shared };
  } catch (error) {
    if (!(error instanceof FormatError)) throw error;
    return fail(error.message);
  }
}

class LibraryYamlAdapter {
  parse(text) {
    if (typeof text !== 'string') {
      throw new FormatError('YAML', 'parse', 'Le document doit être un texte.');
    }
    let data;
    try {
      // Limite de la bibliothèque relevée : notre règle de 100 niveaux s'applique ensuite.
      data = yaml.load(text.replace(/^\uFEFF/, ''), { maxDepth: MAX_DEPTH * 2 });
    } catch (error) {
      throw new FormatError('YAML', 'parse', `YAML invalide : ${error.message}`);
    }
    const { model, shared } = toModel(data, 'parse');
    return new ParsedDocument(model, shared ? ['Alias YAML développés.'] : []);
  }

  serialize(model) {
    const clean = toModel(model, 'serialize').model;
    const output = yaml.dump(clean);
    // Contrôle : le document produit doit redonner les mêmes données.
    if (!isDeepStrictEqual(this.parse(output).model, clean)) {
      throw new FormatError('YAML', 'serialize', 'Le YAML généré ne redonne pas les mêmes données.');
    }
    return output;
  }
}

module.exports = { LibraryYamlAdapter, MAX_VALUES };
