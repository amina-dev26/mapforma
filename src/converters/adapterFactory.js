'use strict';

const { JsonAdapter } = require('./jsonAdapter');
const { ManualXmlAdapter } = require('./manualXmlAdapter');
const { ManualYamlAdapter } = require('./manualYamlAdapter');

const FORMATS = ['json', 'xml', 'yaml'];
const METHODS = ['manual', 'library'];
const MANUAL = { json: JsonAdapter, xml: ManualXmlAdapter, yaml: ManualYamlAdapter };

class AdapterFactory {
  get(format, method) {
    if (!FORMATS.includes(format)) {
      throw new RangeError(`Format inconnu : « ${format} » (formats : ${FORMATS.join(', ')}).`);
    }
    if (!METHODS.includes(method)) {
      throw new RangeError(`Méthode inconnue : « ${method} » (méthodes : ${METHODS.join(', ')}).`);
    }
    // JSON utilise le même adaptateur pour les deux méthodes.
    if (method === 'library' && format !== 'json') {
      throw new RangeError(`La méthode « library » n’est pas encore disponible pour ${format}.`);
    }
    return new MANUAL[format]();
  }
}

module.exports = { AdapterFactory };
