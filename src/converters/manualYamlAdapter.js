'use strict';

const { FormatError } = require('./formatError');
const { ParsedDocument } = require('./parsedDocument');
const { isDeepStrictEqual } = require('node:util');
const { JsonAdapter, MAX_DEPTH } = require('./jsonAdapter');

const INVALID_CHAR = /[^\t\n\r\u0020-\u007E\u0085\u00A0-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
const KEYWORDS = new Map([['true', true], ['false', false], ['null', null], ['~', null]]);
// Écritures que d'autres lecteurs YAML typent : refusées plutôt qu'interprétées au hasard.
const AMBIGUOUS = /^(True|TRUE|False|FALSE|Null|NULL|0x[0-9a-fA-F]+|0o[0-7]+|\+(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|-?\.\d+([eE][+-]?\d+)?|-?\d+\.([eE][+-]?\d+)?)$/;
const NOT_FINITE = /^[-+]?\.(inf|Inf|INF|nan|NaN|NAN)$/;
const ESCAPES = new Map([['\\', '\\'], ['"', '"'], ['/', '/'], ['n', '\n'], ['t', '\t'], ['r', '\r'], ['0', '\0'], ['b', '\b'], ['f', '\f']]);
const isItem = (content) => content === '-' || content.startsWith('- ');

function fail(message, line) {
  throw new FormatError('YAML', 'parse', `${message} (ligne ${line.number})`);
}

// Lecture d'un document : une instance par analyse.
class YamlReader {
  constructor(text) {
    this.lines = [];
    this.notices = new Set();
    this.index = 0;
    text.split('\n').forEach((raw, i) => this.addLine(raw, i + 1));
  }

  addComment() {
    this.notices.add('Commentaires YAML ignorés.');
  }

  addLine(raw, number) {
    const line = { number };
    if (INVALID_CHAR.test(raw)) fail('Caractère interdit', line);
    const trimmed = raw.trim();
    if (trimmed === '') return;
    if (trimmed.startsWith('#')) {
      this.addComment();
      return;
    }
    line.indent = raw.length - raw.replace(/^ +/, '').length;
    if (raw[line.indent] === '\t') fail('Tabulation interdite dans l’indentation', line);
    line.content = raw.slice(line.indent).replace(/[ \t]+$/, '');
    if (line.indent === 0 && /^(---|\.\.\.)([ \t]|$)/.test(line.content)) {
      const rest = line.content.slice(3).trim();
      const isStart = line.content.startsWith('---') && this.lines.length === 0 && !this.started;
      if (!isStart || (rest !== '' && !rest.startsWith('#'))) {
        fail('Un seul document est pris en charge, avec « --- » seul au début', line);
      }
      if (rest !== '') this.addComment();
      this.started = true;
      return;
    }
    if (line.indent === 0 && line.content.startsWith('%')) fail('Directives non prises en charge', line);
    this.lines.push(line);
  }

  readDocument() {
    if (this.lines.length === 0) throw new FormatError('YAML', 'parse', 'Document vide.');
    const value = this.readBlock(0);
    if (this.index < this.lines.length) fail('Indentation ou structure incohérente', this.lines[this.index]);
    return value;
  }

  checkDepth(depth, line) {
    if (depth >= MAX_DEPTH) fail(`Profondeur maximale de ${MAX_DEPTH} niveaux dépassée`, line);
  }

  // Lit le bloc qui commence à la ligne courante. depth = nombre de conteneurs parents.
  readBlock(depth) {
    const line = this.lines[this.index];
    if (isItem(line.content)) return this.readSequence(line.indent, depth);
    if (this.splitEntry(line)) return this.readMapping(line.indent, depth);
    this.index += 1;
    const value = this.readValue(line.content, line, depth);
    this.refuseDeeper(line.indent);
    return value;
  }

  refuseDeeper(indent) {
    const next = this.lines[this.index];
    if (next && next.indent > indent) {
      fail('Indentation inattendue (les valeurs sur plusieurs lignes ne sont pas prises en charge)', next);
    }
  }

  // Valeur placée sur les lignes suivantes, ou null si elle est absente.
  readNested(indent, depth, allowSameIndentList) {
    const next = this.lines[this.index];
    if (next && next.indent > indent) return this.readBlock(depth);
    if (allowSameIndentList && next && next.indent === indent && isItem(next.content)) {
      return this.readSequence(indent, depth);
    }
    return null;
  }

  readSequence(indent, depth) {
    this.checkDepth(depth, this.lines[this.index]);
    const result = [];
    let line = this.lines[this.index];
    while (line && line.indent === indent && isItem(line.content)) {
      const rest = line.content.slice(1).replace(/^ +/, '');
      if (rest === '' || rest.startsWith('#')) {
        if (rest !== '') this.addComment();
        this.index += 1;
        result.push(this.readNested(indent, depth + 1, false));
      } else {
        const nested = { number: line.number, indent: indent + line.content.length - rest.length, content: rest };
        if (isItem(rest) || this.splitEntry(nested)) {
          // « - clé: valeur » : la suite forme un bloc indenté.
          this.lines[this.index] = nested;
          result.push(this.readBlock(depth + 1));
        } else {
          this.index += 1;
          result.push(this.readValue(rest, line, depth + 1));
          this.refuseDeeper(indent);
        }
      }
      line = this.lines[this.index];
    }
    this.refuseDeeper(indent);
    return result;
  }

  readMapping(indent, depth) {
    this.checkDepth(depth, this.lines[this.index]);
    const result = Object.create(null);
    let line = this.lines[this.index];
    while (line && line.indent === indent && !isItem(line.content)) {
      const entry = this.splitEntry(line);
      if (!entry) fail('« clé: valeur » attendu', line);
      if (entry.key in result) fail(`Clé en double : ${entry.key}`, line);
      this.index += 1;
      if (entry.rest === '' || entry.rest.startsWith('#')) {
        if (entry.rest !== '') this.addComment();
        result[entry.key] = this.readNested(indent, depth + 1, true);
      } else {
        result[entry.key] = this.readValue(entry.rest, line, depth + 1);
        this.refuseDeeper(indent);
      }
      line = this.lines[this.index];
    }
    this.refuseDeeper(indent);
    return result;
  }

  // Sépare « clé: valeur ». Renvoie null si la ligne n'est pas une entrée d'objet.
  splitEntry(line) {
    const { content } = line;
    if (content[0] === '"' || content[0] === "'") {
      const { value, end } = this.readQuoted(content, line);
      const colon = /^[ \t]*:([ \t]+|$)/.exec(content.slice(end));
      return colon ? { key: value, rest: content.slice(end + colon[0].length) } : null;
    }
    if (/^([[\]{},&*!|>%@`#]|[-?:]([ \t]|$))/.test(content)) return null;
    const colon = /:([ \t]+|$)/.exec(content);
    if (!colon) return null;
    const key = content.slice(0, colon.index).trimEnd();
    if (/[ \t]#/.test(key)) return null;
    if (key === '<<') fail('Clé de fusion « << » non prise en charge', line);
    return { key, rest: content.slice(colon.index + colon[0].length) };
  }

  readQuoted(text, line) {
    const quote = text[0];
    let value = '';
    for (let i = 1; i < text.length; i += 1) {
      const char = text[i];
      if (char === quote) {
        if (quote === "'" && text[i + 1] === "'") {
          value += "'";
          i += 1;
        } else {
          return { value, end: i + 1 };
        }
      } else if (quote === '"' && char === '\\') {
        const escape = /^(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))/.exec(text.slice(i + 1));
        if (escape) {
          const code = parseInt(escape[1] || escape[2] || escape[3], 16);
          if (code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF)) fail('Séquence d’échappement invalide', line);
          value += String.fromCodePoint(code);
          i += escape[0].length;
        } else {
          if (!ESCAPES.has(text[i + 1])) fail('Séquence d’échappement non prise en charge', line);
          value += ESCAPES.get(text[i + 1]);
          i += 1;
        }
      } else {
        value += char;
      }
    }
    return fail('Guillemet non fermé (les chaînes sur plusieurs lignes sont refusées)', line);
  }

  // Valeur écrite sur une seule ligne.
  readValue(text, line, depth) {
    if (text[0] === '"' || text[0] === "'") {
      const { value, end } = this.readQuoted(text, line);
      const rest = text.slice(end);
      if (rest.trim() !== '') {
        if (!/^[ \t]+#/.test(rest)) fail('Contenu inattendu après la chaîne', line);
        this.addComment();
      }
      return value;
    }
    let plain = text;
    const comment = /[ \t]#/.exec(plain);
    if (comment) {
      plain = plain.slice(0, comment.index).trimEnd();
      this.addComment();
    }
    if (plain === '[]' || plain === '{}') {
      this.checkDepth(depth, line);
      return plain === '[]' ? [] : Object.create(null);
    }
    if (/^[[{]/.test(plain)) fail('Collections en ligne non prises en charge, sauf [] et {}', line);
    if (/^[&*]/.test(plain)) fail('Ancres et alias non pris en charge', line);
    if (plain.startsWith('!')) fail('Étiquettes non prises en charge', line);
    if (/^[|>]/.test(plain)) fail('Blocs « | » et « > » non pris en charge', line);
    if (/^([\]},%@`]|[-?:]([ \t]|$))/.test(plain) || /:([ \t]|$)/.test(plain)) {
      fail('Syntaxe non prise en charge : mettez la chaîne entre guillemets', line);
    }
    if (KEYWORDS.has(plain)) return KEYWORDS.get(plain);
    if (NOT_FINITE.test(plain)) fail('Nombre non fini refusé', line);
    if (AMBIGUOUS.test(plain)) fail(`Valeur ambiguë « ${plain} » : mettez-la entre guillemets`, line);
    if (NUMBER.test(plain)) {
      const number = Number(plain);
      if (!Number.isFinite(number)) fail('Nombre non fini refusé', line);
      return number;
    }
    return plain;
  }
}

// --- Génération YAML ---

const jsonAdapter = new JsonAdapter();
// Sans guillemets seulement pour un texte sans risque : il commence par une lettre ou « _ ».
const PLAIN = /^[\p{L}_]([\p{L}\p{M}\p{N} _.\-/@()'’!?+]*[\p{L}\p{M}\p{N}_.\-/@()'’!?+])?$/u;
// Mots que certains lecteurs YAML transforment en booléen ou en null.
const RESERVED = /^(y|n|yes|no|on|off|true|false|null)$/i;

function failWrite(message) {
  throw new FormatError('YAML', 'serialize', message);
}

function writeString(text) {
  if (/[\uD800-\uDFFF]/u.test(text)) failWrite('Caractère Unicode isolé (surrogate) refusé.');
  if (PLAIN.test(text) && !RESERVED.test(text)) return text;
  // JSON.stringify échappe les guillemets et les caractères de contrôle ; on complète.
  return JSON.stringify(text).replace(
    /[\u007F-\u009F\u2028\u2029\uFEFF\uFFFE\uFFFF]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

const isBlock = (value) => value !== null && typeof value === 'object' && Object.keys(value).length > 0;

// Valeur écrite sur une seule ligne.
function writeInline(value) {
  if (typeof value === 'string') return writeString(value);
  if (Array.isArray(value)) return '[]';
  if (value !== null && typeof value === 'object') return '{}';
  return String(value);
}

// Renvoie les lignes d'un objet ou d'une liste non vide.
function writeBlock(value, indent) {
  const lines = [];
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isBlock(item)) {
        const [first, ...rest] = writeBlock(item, inner);
        lines.push(`${indent}- ${first.slice(inner.length)}`);
        for (const line of rest) lines.push(line);
      } else {
        lines.push(`${indent}- ${writeInline(item)}`);
      }
    }
  } else {
    for (const [key, child] of Object.entries(value)) {
      if (isBlock(child)) {
        lines.push(`${indent}${writeString(key)}:`);
        for (const line of writeBlock(child, inner)) lines.push(line);
      } else {
        lines.push(`${indent}${writeString(key)}: ${writeInline(child)}`);
      }
    }
  }
  return lines;
}

class ManualYamlAdapter {
  serialize(model) {
    // Mêmes contrôles de types, de nombres et de profondeur que JsonAdapter.
    let clean;
    try {
      clean = jsonAdapter.parse(jsonAdapter.serialize(model)).model;
    } catch (error) {
      if (!(error instanceof FormatError)) throw error;
      failWrite(error.message);
    }
    const lines = isBlock(clean) ? writeBlock(clean, '') : [writeInline(clean)];
    const output = `${lines.join('\n')}\n`;
    // Contrôle : le document produit doit redonner les mêmes données.
    if (!isDeepStrictEqual(this.parse(output).model, clean)) {
      failWrite('Le YAML généré ne redonne pas les mêmes données.');
    }
    return output;
  }


  parse(text) {
    if (typeof text !== 'string') {
      throw new FormatError('YAML', 'parse', 'Le document doit être un texte.');
    }
    const reader = new YamlReader(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
    const model = reader.readDocument();
    return new ParsedDocument(model, [...reader.notices]);
  }
}

module.exports = { ManualYamlAdapter };