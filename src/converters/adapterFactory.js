'use strict';

const { JsonAdapter } = require('./jsonAdapter');
const { ManualXmlAdapter } = require('./manualXmlAdapter');
const { ManualYamlAdapter } = require('./manualYamlAdapter');
const { LibraryXmlAdapter } = require('./libraryXmlAdapter');
const { LibraryYamlAdapter } = require('./libraryYamlAdapter');

const FORMATS = ['json', 'xml', 'yaml'];
const METHODS = ['manual', 'library'];
// JSON utilise le même adaptateur pour les deux méthodes.
const ADAPTERS = {
  manual: { json: JsonAdapter, xml: ManualXmlAdapter, yaml: ManualYamlAdapter },
  library: { json: JsonAdapter, xml: LibraryXmlAdapter, yaml: LibraryYamlAdapter },
};

class AdapterFactory {
  get(format, method) {
    if (!FORMATS.includes(format)) {
      throw new RangeError(`Format inconnu : « ${format} » (formats : ${FORMATS.join(', ')}).`);
    }
    if (!METHODS.includes(method)) {
      throw new RangeError(`Méthode inconnue : « ${method} » (méthodes : ${METHODS.join(', ')}).`);
    }
    return new ADAPTERS[method][format]();
  }
}

module.exports = { AdapterFactory };