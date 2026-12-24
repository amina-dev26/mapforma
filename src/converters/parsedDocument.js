'use strict';

// Résultat d'une analyse : le modèle intermédiaire et les avertissements.
class ParsedDocument {
  constructor(model, notices = []) {
    this.model = model;
    this.notices = notices;
  }
}

module.exports = { ParsedDocument };