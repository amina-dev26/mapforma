'use strict';

const { FormatError } = require('./formatError');

// Conventions XML communes aux méthodes manuelle et par bibliothèque.

const NAME_START = ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D' +
  '\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF' +
  '\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NAME = new RegExp(`[${NAME_START}][${NAME_START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*`, 'uy');
const INVALID_CHAR = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const DECLARATION = /^<\?xml\s+version\s*=\s*("1\.\d+"|'1\.\d+')(\s+encoding\s*=\s*("[A-Za-z][\w.-]*"|'[A-Za-z][\w.-]*'))?(\s+standalone\s*=\s*("(yes|no)"|'(yes|no)'))?\s*\?>/;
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
// Refuse un préfixe d'espace de noms non déclaré. Les URI ne sont pas résolues.
function checkNamespaces(model) {
  const fail = (message) => {
    throw new FormatError('XML', 'parse', message);
  };
  const prefixOf = (name) => {
    const parts = name.split(':');
    if (parts.length === 1) return null;
    if (parts.length !== 2 || parts[0] === '' || !isXmlName(parts[1])) fail(`Nom qualifié invalide : « ${name} ».`);
    return parts[0];
  };
  const visit = (name, value, inherited) => {
    const entries = isObject(value) ? Object.entries(value) : [];
    const attributes = entries.filter(([key]) => key.startsWith('@'));
    const declared = new Set(inherited);
    for (const [key, uri] of attributes) {
      if (!key.startsWith('@xmlns:')) continue;
      const prefix = key.slice('@xmlns:'.length);
      prefixOf(key.slice(1));
      if (prefix === 'xmlns' || uri === '') fail(`Déclaration d’espace de noms invalide : « ${key.slice(1)} ».`);
      declared.add(prefix);
    }
    const check = (qualified) => {
      const prefix = prefixOf(qualified);
      if (prefix !== null && !declared.has(prefix)) fail(`Préfixe non déclaré : « ${qualified} ».`);
    };
    check(name);
    for (const [key] of attributes) {
      if (!key.startsWith('@xmlns:')) check(key.slice(1));
    }
    for (const [key, child] of entries) {
      if (key === '#mixed') {
        for (const item of child) {
          if (typeof item !== 'string') visit(...Object.entries(item)[0], declared);
        }
      } else if (!key.startsWith('@') && !key.startsWith('#')) {
        for (const item of Array.isArray(child) ? child : [child]) visit(key, item, declared);
      }
    }
  };
  for (const [name, value] of Object.entries(model)) visit(name, value, ['xml']);
}

// --- Règles communes de génération ---

function failWrite(message) {
  throw new FormatError('XML', 'serialize', message);
}

function checkName(name) {
  if (!isXmlName(name)) failWrite(`Nom XML invalide : « ${name} »`);
}

function escapeXml(value, pattern) {
  const text = String(value);
  if (INVALID_CHAR.test(text)) failWrite('Caractère interdit en XML.');
  const named = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return text.replace(pattern, (char) => named[char] || `&#${char.charCodeAt(0)};`);
}

const escapeText = (value) => escapeXml(value, /[&<>\r]/g);
const escapeAttribute = (value) => escapeXml(value, /[&<>"\t\n\r]/g);

// Segment de #mixed : un texte fait de blancs est écrit avec une référence.
function escapeSegment(text) {
  if (text === '') return '<![CDATA[]]>';
  if (!/^[ \t\n\r]*$/.test(text)) return escapeText(text);
  return `&#${text.charCodeAt(0)};${escapeText(text.slice(1))}`;
}

// Élément d'un tableau #mixed : un texte, ou [nom, valeur].
function mixedElement(item) {
  const keys = isObject(item) ? Object.keys(item) : [];
  if (keys.length !== 1 || Array.isArray(item[keys[0]])) {
    failWrite('#mixed accepte des chaînes ou des objets représentant un seul élément.');
  }
  return [keys[0], item[keys[0]]];
}

// Vérifie une valeur du modèle et la décompose ; textes et attributs sont échappés.
function describeElement(name, value) {
  checkName(name);
  const element = { attributes: [], text: '', mixed: null, children: [] };
  if (Array.isArray(value)) {
    for (const item of value) element.children.push(['item', item]);
  } else if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (key.startsWith('@')) {
        checkName(key.slice(1));
        if (child === null || typeof child === 'object') {
          failWrite(`L’attribut ${key} n’accepte qu’une valeur simple, pas null.`);
        }
        element.attributes.push([key.slice(1), escapeAttribute(child)]);
      } else if (key === '#text') {
        if (child === null || typeof child === 'object') failWrite('#text n’accepte qu’une valeur simple.');
        element.text = escapeText(child);
      } else if (key === '#mixed') {
        if (!Array.isArray(child)) failWrite('#mixed doit être un tableau.');
        element.mixed = child;
      } else if (Array.isArray(child)) {
        for (const item of child) element.children.push([key, item]);
      } else {
        element.children.push([key, child]);
      }
    }
    const hasText = Object.prototype.hasOwnProperty.call(value, '#text');
    if (element.mixed && (hasText || element.children.length > 0)) {
      failWrite('#mixed ne se combine ni avec #text ni avec des éléments hors du tableau.');
    }
    // Un tableau enfant vide compte aussi comme un élément enfant.
    const hasElements = Object.keys(value).some((key) => !key.startsWith('@') && !key.startsWith('#'));
    if (hasText && hasElements) failWrite('#text ne se combine pas avec des éléments enfants.');
  } else if (value !== null) {
    element.text = escapeText(value);
  }
  return element;
}

module.exports = {
  failWrite, escapeSegment, mixedElement, describeElement,
  NAME, INVALID_CHAR,DECLARATION,checkNamespaces, isObject, isXmlName, buildValue, modelDepth, chooseRoot,
};