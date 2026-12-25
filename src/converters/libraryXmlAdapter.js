'use strict';

const { XMLParser, XMLBuilder, XMLValidator } = require('fast-xml-parser');
const { FormatError } = require('./formatError');
const { ParsedDocument } = require('./parsedDocument');
const { JsonAdapter, MAX_DEPTH } = require('./jsonAdapter');
const {
  INVALID_CHAR, DECLARATION , isXmlName, buildValue, modelDepth, chooseRoot,
  failWrite, escapeSegment, mixedElement, describeElement, checkNamespaces,
} = require('./xmlModel');

// Noms que la bibliothèque refuse ou renomme en silence (toString → __toString).
const RESERVED = new Set([
  '__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf',
  '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]);

const ENTITIES = new Map([['lt', '<'], ['gt', '>'], ['amp', '&'], ['apos', "'"], ['quot', '"']]);

// Commentaire, CDATA, instruction, déclaration « <! », balise, ou « < » isolé.
const TOKEN = /<!--([\s\S]*?)-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?([\s\S]*?)\?>|<!|<(?:"[^"]*"|'[^']*'|[^<>"'])+>|</g;
const ATTRIBUTE_NAME = /([^\s=/<>"']+)\s*=\s*(?:"[^"]*"|'[^']*')/g;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: false, // décodage strict fait par decode()
  ignoreDeclaration: true,
  ignorePiTags: true,
  cdataPropName: '#cdata', // « # » est impossible dans un nom XML : pas de collision
  commentPropName: '#comment',
  maxNestedTags: MAX_DEPTH + 1,
});

const builder = new XMLBuilder({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  processEntities: false, // textes déjà échappés par xmlModel
  suppressEmptyNode: true,
  suppressBooleanAttributes: false, // sinon a="true" deviendrait « a »
  format: false, // l'indentation ajouterait du texte au contenu mixte
  maxNestedTags: MAX_DEPTH + 1,
});
const jsonAdapter = new JsonAdapter();

function fail(message) {
  throw new FormatError('XML', 'parse', message);
}

function decode(raw) {
  return raw.replace(/&([^;&]*;)?/g, (match, body) => {
    if (!body) fail('Caractère « & » non échappé.');
    const entity = body.slice(0, -1);
    if (ENTITIES.has(entity)) return ENTITIES.get(entity);
    const number = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(entity);
    if (!number) fail(`Entité non prise en charge : ${match}`);
    const code = number[1] ? parseInt(number[1], 16) : parseInt(number[2], 10);
    if (code > 0x10FFFF || INVALID_CHAR.test(String.fromCodePoint(code))) {
      fail(`Référence de caractère invalide : ${match}`);
    }
    return String.fromCodePoint(code);
  });
}

function checkName(name) {
  if (RESERVED.has(name)) fail(`Nom réservé refusé : « ${name} ».`);
  if (!isXmlName(name)) fail(`Nom XML invalide : « ${name} ».`);
}

// Contrôles que la bibliothèque et son validateur laissent passer.
function guard(text, notices) {
  let depth = 0;
  let roots = 0;
  let end = 0;
  const checkText = (part) => {
    if (part.includes(']]>')) fail('« ]]> » interdit dans le texte.');
    if (depth === 0 && !/^[ \t\n]*$/.test(part)) fail('Contenu interdit hors de l’élément racine.');
  };
  for (const match of text.matchAll(TOKEN)) {
    const [token, comment, instruction] = match;
    checkText(text.slice(end, match.index));
    end = match.index + token.length;
    if (comment !== undefined) {
      if (comment.includes('--') || comment.endsWith('-')) fail('« -- » interdit dans un commentaire.');
      notices.add('Commentaires XML ignorés.');
    } else if (token.startsWith('<![CDATA[')) {
      if (depth === 0) fail('CDATA interdit hors de l’élément racine.');
      notices.add('Sections CDATA lues comme du texte.');
    } else if (instruction !== undefined) {
      // Une déclaration valide n'est acceptée qu'au tout début.
      if (match.index === 0 && DECLARATION.test(text)) continue;
      const target = instruction.split(/[ \t\n]/, 1)[0];
      if (!isXmlName(target)) fail('Instruction de traitement invalide.');
      if (target.toLowerCase() === 'xml') fail('Déclaration XML mal placée ou invalide.');
      notices.add('Instructions de traitement ignorées.');
    } else if (token === '<!') {
      fail('DOCTYPE et DTD refusés (protection XXE).');
    } else if (token === '<' || token.indexOf('<', 1) !== -1) {
      fail('Caractère « < » mal placé.');
    } else if (token.startsWith('</')) {
      depth -= 1;
    } else {
      if (depth === 0) roots += 1;
      if (roots > 1) fail('Un seul élément racine est autorisé.');
      checkName(/^<([^\s/>]*)/.exec(token)[1]);
      for (const [, name] of token.matchAll(ATTRIBUTE_NAME)) checkName(name);
      if (depth >= MAX_DEPTH) fail(`Profondeur maximale de ${MAX_DEPTH} niveaux dépassée.`);
      if (!token.endsWith('/>')) depth += 1;
    }
  }
  checkText(text.slice(end));
  if (roots === 0) fail('Élément racine attendu.');
}

// Convertit un nœud de la bibliothèque en [nom, valeur du modèle].
function toElement(node, notices) {
  const name = Object.keys(node).find((key) => key !== ':@');
  const attributes = Object.create(null);
  for (const [key, raw] of Object.entries(node[':@'] || {})) {
    attributes[key] = decode(raw.replace(/[\t\n]/g, ' '));
  }
  const parts = [];
  const addText = (value, significant) => {
    const last = parts[parts.length - 1];
    if (last && last.name === undefined) {
      last.text += value;
      last.significant = last.significant || significant;
    } else {
      parts.push({ text: value, significant });
    }
  };
  for (const child of node[name]) {
    if ('#comment' in child) continue;
    if ('#cdata' in child) {
      addText(child['#cdata'].map((item) => item['#text']).join(''), true);
    } else if ('#text' in child) {
      const raw = child['#text'];
      addText(decode(raw), !/^[ \t\n]*$/.test(raw));
    } else {
      const [childName, value] = toElement(child, notices);
      parts.push({ name: childName, value });
    }
  }
  return [name, buildValue(attributes, parts, notices)];
}

// Convertit une valeur du modèle en nœud pour XMLBuilder.
function toNode(name, value) {
  if (RESERVED.has(name)) failWrite(`Nom réservé refusé : « ${name} ».`);
  const { attributes, text, mixed, children } = describeElement(name, value);
  let content = text === '' ? [] : [{ '#text': text }];
  if (mixed) {
    content = mixed.map((item) => (typeof item === 'string'
      ? { '#text': escapeSegment(item) }
      : toNode(...mixedElement(item))));
  } else if (children.length > 0) {
    content = children.map(([childName, child]) => toNode(childName, child));
  }
  const node = { [name]: content };
  if (attributes.length > 0) {
    node[':@'] = Object.fromEntries(attributes.map(([key, item]) => {
      if (RESERVED.has(key)) failWrite(`Nom réservé refusé : « ${key} ».`);
      return [`@${key}`, item];
    }));
  }
  return node;
}

class LibraryXmlAdapter {
  serialize(model) {
    // Mêmes contrôles de types, de nombres et de profondeur que JsonAdapter.
    let clean;
    try {
      clean = jsonAdapter.parse(jsonAdapter.serialize(model)).model;
    } catch (error) {
      if (!(error instanceof FormatError)) throw error;
      failWrite(error.message);
    }
    const node = toNode(...chooseRoot(clean));
    const output = `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build([node])}\n`;
    // Ne jamais produire un document que notre analyseur refuserait.
    try {
      this.parse(output);
    } catch (error) {
      if (!(error instanceof FormatError)) throw error;
      failWrite(`Le XML généré serait illisible : ${error.message}`);
    }
    return output;
  }

  parse(text) {
    if (typeof text !== 'string') fail('Le document doit être un texte.');
    const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (INVALID_CHAR.test(source)) fail('Caractère interdit en XML.');
    const notices = new Set();
    guard(source, notices);
    const check = XMLValidator.validate(source);
    if (check !== true) {
      fail(`XML invalide : ${check.err.msg} (ligne ${check.err.line}, colonne ${check.err.col})`);
    }
    let tree;
    try {
      tree = parser.parse(source);
    } catch (error) {
      fail(`XML invalide : ${error.message}`);
    }
    const root = tree.find((node) => !('#comment' in node) && !('#text' in node));
    const [name, value] = toElement(root, notices);
    const model = Object.create(null);
    model[name] = value;
    if (modelDepth(model) > MAX_DEPTH) fail(`Profondeur maximale de ${MAX_DEPTH} niveaux dépassée.`);
    checkNamespaces(model);
    return new ParsedDocument(model, [...notices]);
  }
}

module.exports = { LibraryXmlAdapter };