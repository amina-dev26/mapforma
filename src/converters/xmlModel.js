'use strict';

// Conventions XML communes aux méthodes manuelle et par bibliothèque.

const NAME_START = ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D' +
  '\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF' +
  '\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NAME = new RegExp(`[${NAME_START}][${NAME_START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*`, 'uy');
const INVALID_CHAR = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function isXmlName(name) {
  NAME.lastIndex = 0;
  return NAME.test(name) && NAME.lastIndex === name.length;
}

// parts : { text, significant } ou { name, value }, dans l'ordre du document.
function buildValue(attributes, parts, notices) {
  const children = parts.filter((part) => part.name !== undefined);
  const result = Object.assign(Object.create(null), attributes);
  const hasAttributes = Object.keys(attributes).length > 0;

  if (children.length === 0) {
    const text = parts.map((part) => part.text).join('');
    if (!hasAttributes) return text;
    if (text !== '') result['#text'] = text;
    return result;
  }

  if (parts.some((part) => part.significant)) {
    result['#mixed'] = parts.map((part) => {
      if (part.name === undefined) return part.text;
      const element = Object.create(null);
      element[part.name] = part.value;
      return element;
    });
    return result;
  }

  const groups = new Map();
  let previous;
  for (const { name, value } of children) {
    if (!groups.has(name)) groups.set(name, []);
    else if (name !== previous) {
      notices.add('Ordre entre éléments répétés et autres éléments non conservé.');
    }
    groups.get(name).push(value);
    previous = name;
  }
  for (const [name, values] of groups) {
    result[name] = values.length === 1 ? values[0] : values;
  }
  return result;
}

// Nombre de niveaux d'objets et de tableaux du modèle.
function modelDepth(value) {
  if (value === null || typeof value !== 'object') return 0;
  return 1 + Object.values(value).reduce((max, item) => Math.max(max, modelDepth(item)), 0);
}

function chooseRoot(model) {
  const keys = isObject(model) ? Object.keys(model) : [];
  if (keys.length === 1 && isXmlName(keys[0]) && !Array.isArray(model[keys[0]])) {
    return [keys[0], model[keys[0]]];
  }
  return ['root', model];
}

module.exports = {
  NAME, INVALID_CHAR, isObject, isXmlName, buildValue, modelDepth, chooseRoot,
};