'use strict';

const { FormatError } = require('./formatError');
const { ParsedDocument } = require('./parsedDocument');
const { JsonAdapter, MAX_DEPTH } = require('./jsonAdapter');

const NAME_START = ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D' +
  '\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF' +
  '\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NAME = new RegExp(`[${NAME_START}][${NAME_START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*`, 'uy');
const INVALID_CHAR = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const DECLARATION = /^<\?xml\s+version\s*=\s*("1\.\d+"|'1\.\d+')(\s+encoding\s*=\s*("[A-Za-z][\w.-]*"|'[A-Za-z][\w.-]*'))?(\s+standalone\s*=\s*("(yes|no)"|'(yes|no)'))?\s*\?>/;
const ENTITIES = new Map([['lt', '<'], ['gt', '>'], ['amp', '&'], ['apos', "'"], ['quot', '"']]);
const isBlank = (text) => /^[ \t\n]*$/.test(text);

// Lecture d'un document : une instance par analyse.
class XmlReader {
  constructor(text) {
    this.text = text;
    this.pos = 0;
    this.notices = new Set();
  }

  fail(message, at = this.pos) {
    const lines = this.text.slice(0, at).split('\n');
    const column = lines[lines.length - 1].length + 1;
    throw new FormatError('XML', 'parse', `${message} (ligne ${lines.length}, colonne ${column})`);
  }

  startsWith(token) {
    return this.text.startsWith(token, this.pos);
  }

  expect(token) {
    if (!this.startsWith(token)) this.fail(`« ${token} » attendu`);
    this.pos += token.length;
  }

  skipSpaces() {
    const start = this.pos;
    while (' \t\n'.includes(this.text[this.pos] || 'x')) this.pos += 1;
    return this.pos > start;
  }

  readName() {
    NAME.lastIndex = this.pos;
    const match = NAME.exec(this.text);
    if (!match) this.fail('Nom XML invalide');
    this.pos = NAME.lastIndex;
    return match[0];
  }

  // Lit jusqu'au marqueur de fin et renvoie le contenu.
  readUntil(end, label) {
    const index = this.text.indexOf(end, this.pos);
    if (index === -1) this.fail(`${label} non terminé`);
    const content = this.text.slice(this.pos, index);
    this.pos = index + end.length;
    return content;
  }

  decode(raw, at) {
    return raw.replace(/&([^;&]*;)?/g, (match, body, offset) => {
      if (!body) this.fail('Caractère « & » non échappé', at + offset);
      const entity = body.slice(0, -1);
      if (ENTITIES.has(entity)) return ENTITIES.get(entity);
      const number = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(entity);
      if (!number) this.fail(`Entité non prise en charge : ${match}`, at + offset);
      const code = number[1] ? parseInt(number[1], 16) : parseInt(number[2], 10);
      if (code > 0x10FFFF || INVALID_CHAR.test(String.fromCodePoint(code))) {
        this.fail(`Référence de caractère invalide : ${match}`, at + offset);
      }
      return String.fromCodePoint(code);
    });
  }

  // Commentaire ou instruction de traitement : ignoré avec une notice.
  skipMisc() {
    const start = this.pos;
    if (this.startsWith('<!--')) {
      this.pos += 4;
      const body = this.readUntil('-->', 'Commentaire');
      if (body.includes('--') || body.endsWith('-')) this.fail('« -- » interdit dans un commentaire', start);
      this.notices.add('Commentaires XML ignorés.');
      return true;
    }
    if (this.startsWith('<?')) {
      this.pos += 2;
      const target = this.readName();
      if (target.toLowerCase() === 'xml') this.fail('Déclaration XML mal placée ou invalide', start);
      if (!this.startsWith('?>') && !this.skipSpaces()) this.fail('Instruction de traitement invalide');
      this.readUntil('?>', 'Instruction de traitement');
      this.notices.add('Instructions de traitement ignorées.');
      return true;
    }
    if (this.startsWith('<!DOCTYPE')) this.fail('DOCTYPE et DTD refusés (protection XXE)');
    return false;
  }

  skipOutside() {
    do {
      this.skipSpaces();
    } while (this.skipMisc());
  }

  readDocument() {
    const invalid = INVALID_CHAR.exec(this.text);
    if (invalid) this.fail('Caractère interdit en XML', invalid.index);
    const declaration = DECLARATION.exec(this.text);
    if (declaration) this.pos = declaration[0].length;
    this.skipOutside();
    if (!this.startsWith('<')) this.fail('Élément racine attendu');
    const [name, value] = this.readElement(1);
    this.skipOutside();
    if (this.pos < this.text.length) this.fail('Contenu interdit après l’élément racine');
    const model = Object.create(null);
    model[name] = value;
    return model;
  }

  readAttributes() {
    const attributes = Object.create(null);
    for (;;) {
      const spaced = this.skipSpaces();
      if (this.startsWith('>') || this.startsWith('/>')) return attributes;
      if (!spaced) this.fail('Espace, « > » ou « /> » attendu');
      const at = this.pos;
      const key = `@${this.readName()}`;
      if (key in attributes) this.fail(`Attribut en double : ${key.slice(1)}`, at);
      this.skipSpaces();
      this.expect('=');
      this.skipSpaces();
      const quote = this.text[this.pos];
      if (quote !== '"' && quote !== "'") this.fail('Valeur d’attribut sans guillemets');
      this.pos += 1;
      const start = this.pos;
      const raw = this.readUntil(quote, 'Attribut');
      if (raw.includes('<')) this.fail('« < » interdit dans un attribut', start);
      attributes[key] = this.decode(raw.replace(/[\t\n]/g, ' '), start);
    }
  }

  // Renvoie [nom, valeur du modèle].
  readElement(level) {
    if (level > MAX_DEPTH) this.fail(`Profondeur maximale de ${MAX_DEPTH} niveaux dépassée`);
    this.expect('<');
    const name = this.readName();
    const attributes = this.readAttributes();
    const parts = [];
    if (this.startsWith('/>')) {
      this.pos += 2;
    } else {
      this.expect('>');
      this.readContent(name, level, parts);
    }
    return [name, this.buildValue(attributes, parts)];
  }

  readContent(name, level, parts) {
    // Ajoute du texte en le fusionnant avec le segment précédent.
    const addText = (value, significant) => {
      const last = parts[parts.length - 1];
      if (last && last.name === undefined) {
        last.text += value;
        last.significant = last.significant || significant;
      } else {
        parts.push({ text: value, significant });
      }
    };
    for (;;) {
      if (this.pos >= this.text.length) this.fail(`Balise fermante </${name}> manquante`);
      if (this.startsWith('</')) {
        const at = this.pos;
        this.pos += 2;
        if (this.readName() !== name) this.fail(`Balise fermante </${name}> attendue`, at);
        this.skipSpaces();
        this.expect('>');
        return;
      }
      if (this.startsWith('<![CDATA[')) {
        this.pos += 9;
        const value = this.readUntil(']]>', 'CDATA');
        this.notices.add('Sections CDATA lues comme du texte.');
        addText(value, true);
      } else if (!this.skipMisc()) {
        if (this.startsWith('<!')) this.fail('Construction non prise en charge');
        if (this.startsWith('<')) {
          const [childName, value] = this.readElement(level + 1);
          parts.push({ name: childName, value });
        } else {
          const start = this.pos;
          const next = this.text.indexOf('<', start);
          this.pos = next === -1 ? this.text.length : next;
          const raw = this.text.slice(start, this.pos);
          if (raw.includes(']]>')) this.fail('« ]]> » interdit dans le texte', start);
          // Une référence comme &#32; compte comme du texte, pas comme de l'indentation.
          addText(this.decode(raw, start), !isBlank(raw));
        }
      }
    }
  }

  buildValue(attributes, parts) {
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
        this.notices.add('Ordre entre éléments répétés et autres éléments non conservé.');
      }
      groups.get(name).push(value);
      previous = name;
    }
    for (const [name, values] of groups) {
      result[name] = values.length === 1 ? values[0] : values;
    }
    return result;
  }
}

// Nombre de niveaux d'objets et de tableaux du modèle.
function modelDepth(value) {
  if (value === null || typeof value !== 'object') return 0;
  return 1 + Object.values(value).reduce((max, item) => Math.max(max, modelDepth(item)), 0);
}

// --- Génération XML ---

const jsonAdapter = new JsonAdapter();
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function failWrite(message) {
  throw new FormatError('XML', 'serialize', message);
}

function isXmlName(name) {
  NAME.lastIndex = 0;
  return NAME.test(name) && NAME.lastIndex === name.length;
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

// Un texte composé de blancs est écrit avec une référence pour être relu comme du texte.
function writeSegment(text) {
  if (text === '') return '<![CDATA[]]>';
  const escaped = escapeText(text);
  if (!/^[ \t\n\r]*$/.test(text)) return escaped;
  return `&#${text.charCodeAt(0)};${escapeText(text.slice(1))}`;
}

function writeMixedItem(item) {
  if (typeof item === 'string') return writeSegment(item);
  const keys = isObject(item) ? Object.keys(item) : [];
  if (keys.length !== 1 || Array.isArray(item[keys[0]])) {
    failWrite('#mixed accepte des chaînes ou des objets représentant un seul élément.');
  }
  return writeElement(keys[0], item[keys[0]], null);
}

// indent vaut null à l'intérieur d'un contenu mixte : aucun blanc n'est ajouté.
function writeElement(name, value, indent) {
  checkName(name);
  const inner = indent === null ? null : `${indent}  `;
  let attributes = '';
  const children = [];
  let text = '';
  let mixed = null;

  if (Array.isArray(value)) {
    for (const item of value) children.push(['item', item]);
  } else if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (key.startsWith('@')) {
        checkName(key.slice(1));
        if (child === null || typeof child === 'object') {
          failWrite(`L’attribut ${key} n’accepte qu’une valeur simple, pas null.`);
        }
        attributes += ` ${key.slice(1)}="${escapeAttribute(child)}"`;
      } else if (key === '#text') {
        if (child === null || typeof child === 'object') failWrite('#text n’accepte qu’une valeur simple.');
        text = escapeText(child);
      } else if (key === '#mixed') {
        if (!Array.isArray(child)) failWrite('#mixed doit être un tableau.');
        mixed = child;
      } else if (Array.isArray(child)) {
        for (const item of child) children.push([key, item]);
      } else {
        children.push([key, child]);
      }
    }
    const hasText = Object.prototype.hasOwnProperty.call(value, '#text');
    if (mixed && (hasText || children.length > 0)) {
      failWrite('#mixed ne se combine ni avec #text ni avec des éléments hors du tableau.');
    }
    // Un tableau enfant vide compte aussi comme un élément enfant.
    const hasElements = Object.keys(value).some((key) => !key.startsWith('@') && !key.startsWith('#'));
    if (hasText && hasElements) failWrite('#text ne se combine pas avec des éléments enfants.');
  } else if (value !== null) {
    text = escapeText(value);
  }

  const start = `<${name}${attributes}`;
  let content = text;
  if (mixed) {
    content = mixed.map(writeMixedItem).join('');
  } else if (children.length > 0) {
    const lines = children.map(([childName, child]) => writeElement(childName, child, inner));
    content = indent === null
      ? lines.join('')
      : `\n${lines.map((line) => inner + line).join('\n')}\n${indent}`;
  }
  return content === '' ? `${start}/>` : `${start}>${content}</${name}>`;
}

function chooseRoot(model) {
  const keys = isObject(model) ? Object.keys(model) : [];
  if (keys.length === 1 && isXmlName(keys[0]) && !Array.isArray(model[keys[0]])) {
    return [keys[0], model[keys[0]]];
  }
  return ['root', model];
}

class ManualXmlAdapter {
  serialize(model) {
    // Mêmes contrôles de types, de nombres et de profondeur que JsonAdapter.
    let clean;
    try {
      clean = jsonAdapter.parse(jsonAdapter.serialize(model)).model;
    } catch (error) {
      if (!(error instanceof FormatError)) throw error;
      failWrite(error.message);
    }
    const [name, value] = chooseRoot(clean);
    const output = `<?xml version="1.0" encoding="UTF-8"?>\n${writeElement(name, value, '')}\n`;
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
    if (typeof text !== 'string') {
      throw new FormatError('XML', 'parse', 'Le document doit être un texte.');
    }
    const reader = new XmlReader(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
    const model = reader.readDocument();
    if (modelDepth(model) > MAX_DEPTH) {
      throw new FormatError('XML', 'parse', `Profondeur maximale de ${MAX_DEPTH} niveaux dépassée.`);
    }
    return new ParsedDocument(model, [...reader.notices]);
  }
}

module.exports = { ManualXmlAdapter };