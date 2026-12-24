'use strict';

const { FormatError } = require('./formatError');
const { ParsedDocument } = require('./parsedDocument');

const MAX_DEPTH = 100;

// Copie le modèle en le contrôlant. Les objets copiés n'ont pas de prototype :
// "__proto__", "constructor" et "prototype" restent de simples données.
function copyValue(value, operation, depth) {
  const fail = (message) => {
    throw new FormatError('JSON', operation, message);
  };

  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('Nombre non fini (NaN ou Infinity) refusé.');
    return value;
  }
  if (typeof value !== 'object') {
    fail(`Type non représentable en JSON : ${typeof value}.`);
  }
  if (depth >= MAX_DEPTH) fail(`Profondeur maximale de ${MAX_DEPTH} niveaux dépassée.`);

  if (Array.isArray(value)) {
    // Array.from visite aussi les cases vides, qui sont alors refusées.
    return Array.from(value, (item) => copyValue(item, operation, depth + 1));
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== null && prototype !== Object.prototype) {
    fail('Seuls les objets simples sont acceptés.');
  }
  const copy = Object.create(null);
  for (const key of Object.keys(value)) {
    copy[key] = copyValue(value[key], operation, depth + 1);
  }
  return copy;
}

class JsonAdapter {
  parse(text) {
    if (typeof text !== 'string') {
      throw new FormatError('JSON', 'parse', 'Le document doit être un texte.');
    }
    let data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch (error) {
      throw new FormatError('JSON', 'parse', `JSON invalide : ${error.message}`);
    }
    return new ParsedDocument(copyValue(data, 'parse', 0));
  }

  serialize(model) {
    return JSON.stringify(copyValue(model, 'serialize', 0), null, 2);
  }
}

module.exports = { JsonAdapter, MAX_DEPTH };